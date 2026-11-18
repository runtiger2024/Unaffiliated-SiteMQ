import { getWebSession, isCurrentWebSession, registerWebSessionCleaner, type WebSession } from '@/lib/v402W0/session';

export type FinancialKind = 'shipment' | 'invoice-review' | 'transfer';
export interface FinancialLookup { id: number; key: string; eventType: 'APPROVED' | 'REJECTED' | 'RECORDED' }
interface Entry extends FinancialLookup { kind: FinancialKind; accountId: number; expiresAt: number }
export const FINANCIAL_INDEX_KEY = 'runpiggy_v402_WF_financial_lookup';
export const FINANCIAL_INDEX_TTL = 24 * 60 * 60 * 1000;
const memory = new Map<string, Entry>();
const resource = (kind: FinancialKind, id: number, accountId: number) => `${accountId}:${kind}:${id}`;
const valid = (v: unknown, now: number): v is Entry => {
  if (!v || typeof v !== 'object') return false;
  const r = v as Entry;
  return Object.keys(r).length === 6 && Object.keys(r).every(k => ['kind', 'accountId', 'id', 'key', 'eventType', 'expiresAt'].includes(k)) &&
    ['shipment', 'invoice-review', 'transfer'].includes(r.kind) && Number.isSafeInteger(r.accountId) && r.accountId > 0 && Number.isSafeInteger(r.id) && r.id > 0 &&
    typeof r.key === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(r.key) &&
    (r.kind === 'invoice-review' ? r.eventType === 'RECORDED' : ['APPROVED', 'REJECTED'].includes(r.eventType)) &&
    Number.isFinite(r.expiresAt) && r.expiresAt > now && r.expiresAt <= now + FINANCIAL_INDEX_TTL;
};
function rows(now: number): Entry[] {
  const value: unknown = JSON.parse(sessionStorage.getItem(FINANCIAL_INDEX_KEY) ?? '[]');
  return Array.isArray(value) ? value.filter(v => valid(v, now)) : [];
}
/** Identifiers only, the same sessionStorage/account/24h policy as W0. No generic operationResults kind is invented. */
export function saveFinancialLookup(kind: FinancialKind, lookup: FinancialLookup, scope: WebSession, now = Date.now()): boolean {
  if (!isCurrentWebSession(scope) || scope.accountId === null || !Number.isFinite(now)) return false;
  const entry: Entry = { kind, accountId: scope.accountId, id: lookup.id, key: lookup.key, eventType: lookup.eventType, expiresAt: now + FINANCIAL_INDEX_TTL };
  if (!valid(entry, now)) return false;
  try {
    const next = rows(now).filter(r => resource(r.kind, r.id, r.accountId) !== resource(kind, lookup.id, scope.accountId!));
    // Never overwrite a still-unconfirmed original key, even if another panel has been mounted.
    const existing = rows(now).find(r => resource(r.kind, r.id, r.accountId) === resource(kind, lookup.id, scope.accountId!));
    if (existing && (existing.key !== lookup.key || existing.eventType !== lookup.eventType)) return false;
    sessionStorage.setItem(FINANCIAL_INDEX_KEY, JSON.stringify([...next, existing ?? entry]));
    memory.set(resource(kind, lookup.id, scope.accountId), existing ?? entry);
    return true;
  } catch { return false; }
}
export function loadFinancialLookup(kind: FinancialKind, id: number, scope: WebSession, now = Date.now()): FinancialLookup | null {
  if (!isCurrentWebSession(scope) || scope.accountId === null || !Number.isFinite(now)) return null;
  const key = resource(kind, id, scope.accountId);
  const cached = memory.get(key);
  if (cached && valid(cached, now)) return { id: cached.id, key: cached.key, eventType: cached.eventType };
  memory.delete(key);
  try {
    const entry = rows(now).find(r => r.accountId === scope.accountId && r.kind === kind && r.id === id);
    if (!entry) return null;
    memory.set(key, entry);
    return { id: entry.id, key: entry.key, eventType: entry.eventType };
  } catch { return null; }
}
export function clearFinancialLookup(kind: FinancialKind, id: number, scope: WebSession): boolean {
  if (!isCurrentWebSession(scope) || scope.accountId === null) return false;
  memory.delete(resource(kind, id, scope.accountId));
  try { sessionStorage.setItem(FINANCIAL_INDEX_KEY, JSON.stringify(rows(Date.now()).filter(r => !(r.accountId === scope.accountId && r.kind === kind && r.id === id)))); return true; } catch { return false; }
}
registerWebSessionCleaner(previous => {
  memory.clear();
  // Initial null -> confirmed same-account boot must preserve reload lookups; logout or real account switch clears only WF's own key.
  if (previous.accountId !== null || getWebSession().accountId === null) {
    try { sessionStorage.removeItem(FINANCIAL_INDEX_KEY); } catch { throw new Error('金融原操作查詢索引未能清除。'); }
  }
});
