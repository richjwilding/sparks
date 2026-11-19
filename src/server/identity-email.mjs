// Address matching only: no provider-specific alias or plus-address rewriting.
export function normalizeEmail(value){if(typeof value!=='string')return null;const email=value.trim().toLowerCase();return email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:null}
// Generic OIDC accepts only an explicitly verified email claim.
export function verifiedOidcEmail(claims){return claims.email_verified===true?normalizeEmail(claims.email):null}
