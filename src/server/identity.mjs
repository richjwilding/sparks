import {IdentityAccounts} from './identity-accounts.mjs';
import {oidcSettings} from './oidc-settings.mjs';
import { readFile,stat } from 'node:fs/promises';
import { randomBytes, createHash, createCipheriv, createDecipheriv, createPublicKey, verify } from 'node:crypto';
import { Fault } from './data.mjs';
export const digest = s => createHash('sha256').update(s).digest('hex');
export function seal(key, value) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv); const body = Buffer.concat([c.update(JSON.stringify(value)), c.final()]); return { iv: iv.toString('hex'), tag: c.getAuthTag().toString('hex'), body: body.toString('base64') }; }
export function unseal(key, value) { const c = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), Buffer.from(value.iv, 'hex')); c.setAuthTag(Buffer.from(value.tag, 'hex')); return JSON.parse(Buffer.concat([c.update(Buffer.from(value.body, 'base64')), c.final()]).toString()); }
export async function boundedJson(response, max = 2 * 1024 * 1024) { let size = 0; const chunks = []; for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > max)
        throw new Fault(502, 'Source response exceeded its size limit');
    chunks.push(chunk);
} return JSON.parse(Buffer.concat(chunks).toString()); }
export function validateJwt(token, jwks, { issuer, audience, nonce, subject, now = Date.now() / 1000 }) {
    try {
        const parts = token.split('.');
        if (parts.length !== 3)
            throw Error();
        const header = JSON.parse(Buffer.from(parts[0], 'base64url')), claims = JSON.parse(Buffer.from(parts[1], 'base64url'));
        if (header.alg !== 'RS256' || typeof header.kid !== 'string')
            throw Error();
        const key = jwks.keys.find(k => k.kid === header.kid && k.kty === 'RSA' && (!k.use || k.use === 'sig') && (!k.alg || k.alg === 'RS256'));
        if (!key || !verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), createPublicKey({ key, format: 'jwk' }), Buffer.from(parts[2], 'base64url')))
            throw Error();
        if (claims.iss !== issuer || !(Array.isArray(claims.aud) ? claims.aud.includes(audience) : claims.aud === audience) || typeof claims.sub !== 'string' || !claims.sub || !Number.isFinite(claims.exp) || claims.exp <= now || !Number.isFinite(claims.iat) || claims.iat > now + 30 || claims.nbf > now + 30 || (nonce !== undefined && (claims.nonce !== nonce || (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== audience))) || (subject !== undefined && claims.sub !== subject))
            throw Error();
        return claims;
    }
    catch {
        throw new Fault(401, 'Sign-in verification failed; please sign in again');
    }
}
export async function identityConfiguration({legacyConfiguration}={}) {
    if ((process.env.IDENTITY_MODE ?? 'fixture') === 'fixture')
        return null;
    if (process.env.IDENTITY_MODE !== 'oidc')
        throw Error('Unknown identity mode');
    const c = JSON.parse(await readFile(process.env.IDENTITY_CONFIG ?? '.local/identity.json', 'utf8'));
    if(c.adapter==='oidc'){if((await stat(process.env.IDENTITY_CONFIG??'.local/identity.json')).mode&0o077)throw Error('OIDC identity configuration must be owner-only');return oidcSettings(c);}
    if(!legacyConfiguration)throw Error('This sign-in adapter requires an installed private extension; configure generic OIDC instead');
    return legacyConfiguration(c);
}
export class IdentityBase {
    constructor(config, store, sessions, origin, { fetcher = fetch } = {}) { this.accounts = new IdentityAccounts(store); this.config = config; this.store = store; this.sessions = sessions; this.origin = origin; this.fetcher = fetcher; this.pending = new Map(); this.vault = new Map(); }
    async put(kind, key, value) { const encrypted = { ...seal(this.config.encryptionKey, value), expires: value.expires }; if (kind === 'oauth-state') {
        if (this.store.kind === 'postgres')
            await this.store.pool.query("DELETE FROM documents WHERE kind='oauth-state' AND COALESCE((data->>'expires')::bigint,0)<$1", [Date.now()]);
        else {
            for (const [k, v] of this.pending)
                if (v.expires < Date.now())
                    this.pending.delete(k);
            if (this.pending.size >= 1000)
                throw new Fault(429, 'Too many sign-in attempts; try again shortly');
        }
    } if (this.store.kind === 'postgres')
        await this.store.write(kind, '', key, encrypted);
    else
        (kind === 'oauth-state' ? this.pending : this.vault).set(key, encrypted); }
    async takeState(key) { if (this.store.kind === 'postgres') {
        const r = await this.store.pool.query("DELETE FROM documents WHERE kind='oauth-state' AND owner='' AND key=$1 RETURNING data", [key]);
        return r.rows[0]?.data;
    } const v = this.pending.get(key); this.pending.delete(key); return v; }
    cookie(name, value, maxAge = 300) { return `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${this.origin.startsWith('https:') ? '; Secure' : ''}`; }
    async keys() { const r = await this.fetcher(this.config.jwksUri, { redirect: 'error', signal: AbortSignal.timeout(10000) }); if (!r.ok)
        throw new Fault(503, 'Sign-in verification is temporarily unavailable'); return boundedJson(r, 128000); }
}
