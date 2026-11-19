import { readFileSync } from 'node:fs';
import { createHmac, timingSafeEqual } from 'node:crypto';
const fixtureFiles={base:'company-financials/company-financials',pagination:'company-financials/pagination-financials',annual:'company-financials/annual-financials',communications:'openlab-project/correspondence'},loaded=new Map();
function fixture(name){if(!loaded.has(name))loaded.set(name,JSON.parse(readFileSync(new URL(`../../tests/fixtures/platform-data/${fixtureFiles[name]}.json`,import.meta.url))));return loaded.get(name)}
export const FIXTURE_REVISION='company-model-v2';
const technology = ['aurora', 'cobalt', 'ionix'];
export class Fault extends Error { constructor(status, message) { super(message); this.status = status; } }
export const users = { full: { id: 'full', label: 'Full access · editor', editor: true }, restricted: { id: 'restricted', label: 'Technology only · viewer', editor: false } };
export const artefacts = { knowledge:{id:'knowledge',title:'Connected documents',scope:'cc-brain',hidden:true,sourceOnly:true}, dashboard: { id: 'dashboard', title: 'Company performance', scope: 'all' }, calculator: { id: 'calculator', title: 'Revenue scenarios', scope: 'all' }, table: { id: 'table', title: 'Financial explorer', scope: 'all' }, timeline: {id:'timeline',title:'Project timeline',scope:'openlab'}, technology: { id: 'technology', title: 'Technology performance', scope: 'technology' } };
for(const id of ['dashboard','calculator','table'])artefacts[`bench-${id}`]={id:`bench-${id}`,title:`Benchmark ${id}`,scope:'all',hidden:true};
export function scopeFor(user, artefact) {
  if(artefact==='knowledge')throw new Fault(403,'Connected data requires authenticated source access');
  if (!Object.hasOwn(users,user) || !Object.hasOwn(artefacts,artefact)) throw new Fault(403, 'Unknown test principal or Spark');
  return user === 'restricted' || artefacts[artefact].scope === 'technology' ? technology : artefacts[artefact].scope==='openlab'?['openlab']:null;
}
function permitted(row, scope) { return !scope || scope.includes(row.companyId); }
const allowedKeys = new Set(['dataset', 'metric', 'period', 'sector', 'companyId', 'limit', 'cursor']);
export class DataGateway {
  constructor(secret,scopeResolver=scopeFor) { this.secret = secret; this.cache = new Map();this.scopeFor=scopeResolver; }
  signature(text) { return createHmac('sha256', this.secret).update(text).digest('base64url'); }
  encode(value) { const text = Buffer.from(JSON.stringify(value)).toString('base64url'); return `${text}.${this.signature(text)}`; }
  decode(cursor) {
    try {
      const [text, sig, extra] = cursor.split('.');
      const expected = this.signature(text);
      if (extra || !sig || sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) throw Error();
      const value = JSON.parse(Buffer.from(text, 'base64url').toString());
      if (value.expires < Date.now()) throw Error();
      return value;
    } catch { throw new Fault(400, 'Invalid or expired continuation'); }
  }
  schema(user, artefact) {
    this.scopeFor(user, artefact);
    const common={maxPageSize:1000,synthetic:true,filters:['companyId','sector','metric','period'],artefact:{id:artefact,title:artefacts[artefact].title},fieldSemantics:{source:'Record provenance; source.synthetic identifies invented inputs',period:'Dataset-specific reporting period or source month'}};
    if(artefact==='timeline')return {...common,datasets:['communications'],defaultDataset:'communications',fixtureRevision:fixture('communications').fixtureId,datasetInfo:{communications:'Project correspondence with separate fixture-authored classification metadata'},communicationsInfo:{notice:fixture('communications').notice,phases:fixture('communications').phases,fields:{date:'ISO source message date, not extracted event date',kind:'email | slack | document',subject:'Message/document title',sender:'Sender name',participants:'string[]',text:'Verbatim untrusted message body',phaseIds:'string[] delivery-phase assignments; use for communication activity spans, not verified work dates',topicIds:'string[] subjects mentioned; these do not assign delivery phase',milestone:'Fixture-designated milestone, not machine-verified completion',classification:'{status,method,taxonomyVersion,evidence:[{phaseId,sourceId,excerpt}]}; empty phaseIds mean unclassified',source:'{kind,synthetic,document,recordId}'},classification:'Interpretations supplied by the fixture, not a running classifier. Preserve source text and show evidence/provenance. Unclassified records remain available for review.'}};
    return {...common,datasets:['base','annual','pagination'],defaultDataset:'base',fixtureRevision:FIXTURE_REVISION,datasetInfo:{base:'Original annual revenue and margin',annual:'Annual company accounts: one row per company/year/metric; use for annual company comparisons',pagination:'Quarterly company accounts; annual period filters match fiscalYear; use for quarterly detail'},metrics:[{id:'revenue',unit:'GBP',aggregation:'flow'},{id:'operatingMargin',unit:'percent-points',aggregation:'ratio, not additive'},{id:'operatingProfit',unit:'GBP',aggregation:'flow'},{id:'freeCashFlow',unit:'GBP',aggregation:'flow'},{id:'headcount',unit:'employees',aggregation:'end-period stock'},{id:'netDebt',unit:'GBP',aggregation:'end-period stock; negative is net cash'}],periods:['FY2021','FY2022','FY2023','FY2024','FY2025']};
  }
  query(user, artefact, input = {}) {
    const scope = this.scopeFor(user, artefact);
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !allowedKeys.has(k))) throw new Fault(400, 'Unsupported query field');
    const { cursor, ...query } = input;
    const dataset = query.dataset ?? (artefact==='timeline'?'communications':'base');
    if(dataset==='communications'&&artefact!=='timeline')throw new Fault(403,'Dataset unavailable for this Spark');
    if (!Object.hasOwn(fixtureFiles, dataset)) throw new Fault(400, 'Unknown dataset');
    const limit = query.limit ?? 1000;
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Fault(400, 'Page size must be 1–1000');
    for (const key of ['metric','period','sector','companyId']) if (query[key] !== undefined && (typeof query[key] !== 'string' || query[key].length > 120)) throw new Fault(400, `Invalid ${key}`);
    const normalized = { dataset, metric: query.metric ?? null, period: query.period ?? null, sector: query.sector ?? null, companyId: query.companyId ?? null, limit };
    const binding = JSON.stringify({ user, artefact, scope, query: normalized, revision: fixture(dataset).fixtureId });
    let offset = 0;
    if (cursor) {
      if (typeof cursor !== 'string' || cursor.length > 4000) throw new Fault(400, 'Invalid continuation');
      const decoded = this.decode(cursor);
      if (decoded.binding !== binding) throw new Fault(403, 'Continuation belongs to a different user, Spark or query');
      offset = decoded.offset;
      if (!Number.isInteger(offset) || offset < 0) throw new Fault(400, 'Invalid offset');
    }
    const cacheKey = `${binding}:${offset}`;
    const hit = this.cache.get(cacheKey);
    if (hit && hit.expires > Date.now()) return structuredClone(hit.value);
    const rows = fixture(dataset).records.filter(r => permitted(r, scope) && ['metric','period','sector','companyId'].every(key => normalized[key] === null || r[key] === normalized[key] || (key === 'period' && r.fiscalYear === normalized[key]))).sort((a,b) => a.id.localeCompare(b.id));
    const page = rows.slice(offset, offset + limit);
    const next = offset + page.length < rows.length ? this.encode({ binding, offset: offset + page.length, expires: Date.now() + 60000 }) : null;
    const value = { rows: page, totalRows: rows.length, nextCursor: next, complete: next === null && offset === 0, page: { offset, count: page.length }, provenance: { synthetic: true, fixtureRevision: fixture(dataset).fixtureId, dataset, observedAt: new Date().toISOString() } };
    if (Buffer.byteLength(JSON.stringify(value)) > 2 * 1024 * 1024) throw new Fault(413, 'Response exceeds spike 2 MB limit');
    if (this.cache.size > 1000) this.cache.clear();
    this.cache.set(cacheKey, { expires: Date.now() + 60000, value });
    return structuredClone(value);
  }
  get(user, artefact, id, dataset = 'base') {
    const scope = this.scopeFor(user, artefact);
    if(dataset==='communications'&&artefact!=='timeline')throw new Fault(403,'Dataset unavailable for this Spark');
    if (!Object.hasOwn(fixtureFiles, dataset)) throw new Fault(400, 'Unknown dataset');
    const row = fixture(dataset).records.find(r => r.id === id && permitted(r, scope));
    if (!row) throw new Fault(404, 'Record unavailable');
    return structuredClone(row);
  }
}
