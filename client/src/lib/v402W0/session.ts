export type WebSession = Readonly<{ accountId: number | null; epoch: number }>;
export type SessionCleaner = (previous: WebSession) => void | Promise<void>;
export type SessionCleanupStatus = 'idle' | 'pending' | 'completed' | 'failed';
let session: WebSession = Object.freeze({ accountId: null, epoch: 0 });
const listeners = new Set<() => void>();
const cleaners = new Set<SessionCleaner>();
let cleanup: Promise<void> = Promise.resolve();
let cleanupStatus: SessionCleanupStatus = 'idle';
export function getWebSession(): WebSession { return session; }
export function getWebSessionCleanupStatus(): SessionCleanupStatus { return cleanupStatus; }
export function subscribeWebSession(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
export function isCurrentWebSession(expected: WebSession) { return expected.epoch === session.epoch && expected.accountId === session.accountId; }
export function registerWebSessionCleaner(cleaner: SessionCleaner) { cleaners.add(cleaner); return () => { cleaners.delete(cleaner); }; }
/** Synchronous invalidation first. Each registered owner invalidates its queue before awaiting its own scoped IO. */
export function resetWebSession(accountId: number | null = null): Promise<void> {
  const previous = session;
  const validId = typeof accountId === 'number' && Number.isSafeInteger(accountId) && accountId > 0 ? accountId : null;
  session = Object.freeze({ accountId: validId, epoch: session.epoch + 1 });
  const expected = session;
  cleanupStatus = 'pending';
  listeners.forEach(listener => listener());
  const tasks = Array.from(cleaners).map(cleaner => { try { return Promise.resolve(cleaner(previous)); } catch (error) { return Promise.reject(error); } });
  cleanup = Promise.allSettled([cleanup, ...tasks]).then(results => {
    if (isCurrentWebSession(expected)) cleanupStatus = results.some(result => result.status === 'rejected') ? 'failed' : 'completed';
  });
  return cleanup;
}
export function observeWebSessionAccount(value: unknown) {
  const id = typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
  if (session.accountId !== id) void resetWebSession(id);
}
/** Only private resource namespaces; public catalogue/content and announcement snooze are untouched. */
export function isPrivateWebQuery(query: { queryKey: readonly unknown[] }) {
  const head = query.queryKey[0];
  const parts = Array.isArray(head) ? head : [head];
  const root = parts[0];
  if (['cashWallet', 'agentSubscriptions', 'packages', 'shipments', 'notifications', 'onboarding', 'operationResults', 'admin', 'adminRoles', 'warehouse', 'warehouses', 'recipients', 'wallet', 'payments', 'invoices', 'profile', 'impersonate'].includes(String(root))) return true;
  return root === 'mall' && ['cart', 'orders', 'order', 'paymentInfo', 'wishlist', 'wishlistEntry'].includes(String(parts[1]));
}
const SESSION_SIGNAL = 'runpiggy_v402_session_reset';
/** Signals contain no account, draft, token or customer data; announcement keys are untouched. */
export function broadcastWebSessionReset() {
  if (typeof window === 'undefined') return;
  try { const channel = new BroadcastChannel(SESSION_SIGNAL); channel.postMessage('reset'); channel.close(); } catch {
    try { window.localStorage.setItem(SESSION_SIGNAL, String(Date.now())); window.localStorage.removeItem(SESSION_SIGNAL); } catch { /* local reset still applies */ }
  }
}
export function listenWebSessionReset(onReset: () => void) {
  if (typeof window === 'undefined') return () => {};
  let channel: BroadcastChannel | undefined;
  try { channel = new BroadcastChannel(SESSION_SIGNAL); channel.onmessage = event => { if (event.data === 'reset') onReset(); }; } catch { /* storage event fallback */ }
  const storage = (event: StorageEvent) => { if (event.key === SESSION_SIGNAL && event.newValue) onReset(); };
  window.addEventListener('storage', storage);
  return () => { channel?.close(); window.removeEventListener('storage', storage); };
}
