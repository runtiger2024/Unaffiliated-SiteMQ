import { beforeEach, describe, expect, it, vi } from 'vitest';
// Unit-level state/lifecycle harness: no DOM, browser, DB or external requests.
const h = vi.hoisted(() => ({ slots: [] as any[], cursor: 0, effects: [] as Array<() => void | (() => void)>, cleanups: [] as Array<() => void>, refetch: vi.fn(), values: new Map<string, string>(), remove: vi.fn() }));
vi.mock('react', async (load) => ({
  ...await load<typeof import('react')>(),
  useState(initial: any) { const i = h.cursor++; if (!(i in h.slots)) h.slots[i] = typeof initial === 'function' ? initial() : initial; return [h.slots[i], (value: any) => { h.slots[i] = typeof value === 'function' ? value(h.slots[i]) : value; }]; },
  useRef(initial: any) { const i = h.cursor++; if (!(i in h.slots)) h.slots[i] = { current: initial }; return h.slots[i]; },
  useEffect(effect: any) { const i = h.cursor++; if (!(i in h.slots)) { h.slots[i] = true; h.effects.push(effect); } },
}));
vi.mock('@/lib/trpc', () => ({ trpc: { inviteCampaign: { getOperationReceipt: { useQuery: () => ({ refetch: h.refetch }) } } } }));
import { useCampaignOperation } from '../hooks';
const key = 'invite-campaign-operation:1';
const original = { operationKey: 'original-key', kind: 'CLAIM' };
const next = { operationKey: 'next-key-123', kind: 'CLAIM' };
function render() { h.cursor = 0; const operation = useCampaignOperation(1); for (const effect of h.effects.splice(0)) { const cleanup = effect(); if (cleanup) h.cleanups.push(cleanup); } return operation; }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
beforeEach(() => {
  h.slots = []; h.cursor = 0; h.effects = []; h.cleanups = []; h.values.clear(); h.refetch.mockReset(); h.remove.mockReset();
  h.remove.mockImplementation((k: string) => h.values.delete(k));
  vi.stubGlobal('localStorage', { getItem: (k: string) => h.values.get(k) ?? null, setItem: (k: string, v: string) => h.values.set(k, v), removeItem: h.remove });
});
describe('invite campaign original-operation recovery boundaries', () => {
  it('retains original pending key if CONFIRMED belongs to another operation', async () => {
    h.values.set(key, JSON.stringify(original)); h.refetch.mockResolvedValue({ data: { state: 'CONFIRMED', operationKey: 'other-key', result: {} } });
    await render().recover(); expect(h.values.get(key)).toBe(JSON.stringify(original)); expect(render().locked).toBe(true);
  });
  it('clears only the matching confirmed original operation', async () => {
    h.values.set(key, JSON.stringify(original)); h.refetch.mockResolvedValue({ data: { state: 'CONFIRMED', operationKey: original.operationKey, result: {} } });
    await render().recover(); expect(h.values.has(key)).toBe(false); expect(render().locked).toBe(false);
  });
  it('UNKNOWN receipt is not absence or permission to resend', async () => {
    h.values.set(key, JSON.stringify(original)); h.refetch.mockResolvedValue({ data: { state: 'UNKNOWN', operationKey: original.operationKey, retryAllowed: false } });
    await render().recover(); const fn = vi.fn(); await render().send('CLAIM', 'replacement-key', fn);
    expect(h.values.get(key)).toBe(JSON.stringify(original)); expect(fn).not.toHaveBeenCalled();
  });
  it.each(['', 'null', '{}', '"opaque"', '{"operationKey":"x","kind":"CLAIM"}', '{"operationKey":"valid-key","kind":"INVALID"}'])('corrupt pending storage %s must fail closed before any write', async raw => {
    h.values.set(key, raw); const op = render(); const fn = vi.fn(); expect(op.locked).toBe(true); await op.send('CLAIM', 'replacement-key', fn); expect(fn).not.toHaveBeenCalled(); expect(h.values.get(key)).toBe(raw);
  });
  it('unmounted delayed recovery cannot clear the later session pending identity', async () => {
    h.values.set(key, JSON.stringify(original)); const wait = deferred<any>(); h.refetch.mockReturnValue(wait.promise); const op = render(); const recovery = op.recover();
    for (const cleanup of h.cleanups) cleanup(); h.values.set(key, JSON.stringify(next)); wait.resolve({ data: { state: 'CONFIRMED', operationKey: original.operationKey } }); await recovery;
    expect(h.values.get(key)).toBe(JSON.stringify(next)); expect(h.remove).not.toHaveBeenCalled();
  });
  it('replacement pending storage is never erased by recovery for the old identity', async () => {
    h.values.set(key, JSON.stringify(original)); const wait = deferred<any>(); h.refetch.mockReturnValue(wait.promise); const recovery = render().recover(); h.values.set(key, JSON.stringify(next));
    wait.resolve({ data: { state: 'CONFIRMED', operationKey: original.operationKey } }); await recovery; expect(h.values.get(key)).toBe(JSON.stringify(next)); expect(render().locked).toBe(true);
  });
  it('two immediate recovery clicks use a synchronous flight guard', async () => {
    h.values.set(key, JSON.stringify(original)); const wait = deferred<any>(); h.refetch.mockReturnValue(wait.promise); const op = render(); const first = op.recover(); const second = op.recover();
    expect(h.refetch).toHaveBeenCalledTimes(1); wait.resolve({ data: { state: 'UNKNOWN', operationKey: original.operationKey } }); await Promise.all([first, second]);
  });
  it('cached CONFIRMED data with a current refetch error does not release the lock', async () => {
    h.values.set(key, JSON.stringify(original)); h.refetch.mockResolvedValue({ error: new Error('synthetic unavailable'), data: { state: 'CONFIRMED', operationKey: original.operationKey } });
    await render().recover(); expect(h.values.get(key)).toBe(JSON.stringify(original)); expect(render().locked).toBe(true);
  });
  it('delayed send result cannot erase a replacement pending operation', async () => {
    const wait = deferred<any>(); const sent = render().send('CLAIM', original.operationKey, () => wait.promise); h.values.set(key, JSON.stringify(next));
    wait.resolve({ state: 'CONFIRMED', operationKey: original.operationKey, result: { id: 'synthetic-claim' } }); expect(await sent).toBeNull(); expect(h.values.get(key)).toBe(JSON.stringify(next)); expect(render().locked).toBe(true);
  });
  it('storage save failure never invokes the write callback', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('synthetic storage denied'); }, removeItem: h.remove });
    const fn = vi.fn(); await render().send('CLAIM', 'write-key-123', fn); expect(fn).not.toHaveBeenCalled(); expect(render().error).toContain('未送出');
  });
});
