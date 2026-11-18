import { getWebSession, isCurrentWebSession, registerWebSessionCleaner, type WebSession } from './v402W0/session';
export const HOME_ENTRY_PREFERENCE_KEY = 'runpiggy_home_entry_preference_v1';
export type PreferredHomeEntry = 'prealert' | 'packages' | 'shipments' | null;
const valid = (v: unknown): v is PreferredHomeEntry => v === null || ['prealert', 'packages', 'shipments'].includes(String(v));
export function parseHomeEntryPreference(raw: string | null, accountId: number): PreferredHomeEntry {
  if (!raw) return null;
  try { const row = JSON.parse(raw); return row.format === 1 && row.accountId === accountId && valid(row.preferredEntry) ? row.preferredEntry : null; } catch { return null; }
}
let queue: Promise<unknown> = Promise.resolve();
const enqueue = <T>(work: () => T): Promise<T> => { const next = queue.then(work, work); queue = next.catch(() => {}); return next; };
const check = (scope: WebSession) => { if (!isCurrentWebSession(scope) || scope.accountId === null) throw new Error('請重新確認會員身分'); };
export const homeEntryPreferenceStore = {
  read(scope = getWebSession()) { return enqueue(() => { check(scope); return parseHomeEntryPreference(localStorage.getItem(HOME_ENTRY_PREFERENCE_KEY), scope.accountId!); }); },
  save(entry: PreferredHomeEntry, scope = getWebSession()) { return enqueue(() => { check(scope); if (!valid(entry)) throw new Error('入口無效'); if (entry === null) localStorage.removeItem(HOME_ENTRY_PREFERENCE_KEY); else localStorage.setItem(HOME_ENTRY_PREFERENCE_KEY, JSON.stringify({ format: 1, accountId: scope.accountId, preferredEntry: entry })); return entry; }); },
  clear(previousAccountId: number | null) { return enqueue(() => { const raw = localStorage.getItem(HOME_ENTRY_PREFERENCE_KEY); if (!raw) return; let owner: unknown; try { owner = JSON.parse(raw).accountId; } catch { owner = previousAccountId; } if (owner === previousAccountId) localStorage.removeItem(HOME_ENTRY_PREFERENCE_KEY); }); },
};
registerWebSessionCleaner(previous => homeEntryPreferenceStore.clear(previous.accountId));
