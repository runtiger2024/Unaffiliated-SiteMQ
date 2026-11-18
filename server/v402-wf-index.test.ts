import { beforeEach, describe, expect, it, vi } from 'vitest';
const data = new Map<string, string>();
const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
const lookup = { id: 7, key: 'original_key_007', eventType: 'APPROVED' as const };
async function boot(account = 11) {
  const session = await import('../client/src/lib/v402W0/session');
  const index = await import('../client/src/pages/admin/v402WF/financialIndex');
  await session.resetWebSession(account);
  return { session, index, scope: session.getWebSession() };
}
beforeEach(() => { data.clear(); vi.stubGlobal('sessionStorage', storage); vi.resetModules(); });
describe('WF original-key safe index true cold module reload', () => {
  it('cold reload preserves same-account original identifiers only, no credential/payload even if supplied', async () => {
    const a = await boot(); expect(a.index.saveFinancialLookup('shipment', { ...lookup, proofUrl: 'SECRET', reason: 'SECRET' } as any, a.scope)).toBe(true);
    const persisted = data.get(a.index.FINANCIAL_INDEX_KEY)!; expect(persisted).not.toContain('SECRET'); expect(Object.keys(JSON.parse(persisted)[0]).sort()).toEqual(['accountId','eventType','expiresAt','id','key','kind']);
    vi.resetModules(); const b = await boot(); expect(b.index.loadFinancialLookup('shipment', 7, b.scope)).toEqual(lookup);
  });
  it('cold reload reconstructed financial controller stays unknown and only confirms exact original-key', async () => {
    const a = await boot(); a.index.saveFinancialLookup('transfer', lookup, a.scope);
    vi.resetModules(); const b = await boot();
    const finance = await import('../client/src/pages/admin/v402WF/financeState');
    const restored = finance.retainedFinancialAttempt('transfer', 7, b.scope)!;
    expect(restored.state).toBe('unknown'); expect(restored.dispatch()).toBe(false);
    const read = vi.fn(async () => ({ state: 'unconfirmed' }));
    expect(await restored.confirm(read)).toBe(false); expect(read).toHaveBeenCalledWith(lookup); expect(restored.state).toBe('unknown');
  });
  it('same subject unknown cannot be overwritten with a fresh key, independent subject can save', async () => { const a = await boot(); expect(a.index.saveFinancialLookup('transfer', lookup, a.scope)).toBe(true); expect(a.index.saveFinancialLookup('transfer', { ...lookup, key:'different_key_007' }, a.scope)).toBe(false); expect(a.index.saveFinancialLookup('transfer', { ...lookup, id:8 }, a.scope)).toBe(true); expect(a.index.loadFinancialLookup('transfer',7,a.scope)).toEqual(lookup); });
  it('24h boundary expires lookup without proof of not sent, read never refreshes TTL', async () => { const a = await boot(); const now = Date.now(); a.index.saveFinancialLookup('shipment',lookup,a.scope,now); const raw=data.get(a.index.FINANCIAL_INDEX_KEY); expect(a.index.loadFinancialLookup('shipment',7,a.scope,now+a.index.FINANCIAL_INDEX_TTL-1)).toEqual(lookup); expect(data.get(a.index.FINANCIAL_INDEX_KEY)).toBe(raw); expect(a.index.loadFinancialLookup('shipment',7,a.scope,now+a.index.FINANCIAL_INDEX_TTL)).toBeNull(); });
  it('foreign account cold boot cannot read A; genuine switch/logout removes only WF own key', async () => { const a=await boot(); a.index.saveFinancialLookup('shipment',lookup,a.scope); data.set('announcement_snooze','unchanged'); vi.resetModules(); const b=await boot(22); expect(b.index.loadFinancialLookup('shipment',7,b.scope)).toBeNull(); await b.session.resetWebSession(null); expect(data.has(b.index.FINANCIAL_INDEX_KEY)).toBe(false); expect(data.get('announcement_snooze')).toBe('unchanged'); });
  it('storage write failure returns false before send; malformed/extra-sensitive fields never restored', async () => { const a=await boot(); vi.stubGlobal('sessionStorage',{...storage,setItem:()=>{throw new Error('private');}}); expect(a.index.saveFinancialLookup('transfer',lookup,a.scope)).toBe(false); vi.stubGlobal('sessionStorage',storage); data.set(a.index.FINANCIAL_INDEX_KEY,JSON.stringify([{...lookup,kind:'transfer',accountId:11,expiresAt:Date.now()+1000,proofUrl:'secret'}])); expect(a.index.loadFinancialLookup('transfer',7,a.scope)).toBeNull(); });
  it('kind/event mismatch and expired session are rejected, transfer cannot consume shipment lookup', async () => { const a=await boot(); expect(a.index.saveFinancialLookup('invoice-review',lookup,a.scope)).toBe(false); a.index.saveFinancialLookup('shipment',lookup,a.scope); expect(a.index.loadFinancialLookup('transfer',7,a.scope)).toBeNull(); await a.session.resetWebSession(22); expect(a.index.saveFinancialLookup('shipment',lookup,a.scope)).toBe(false); });
  it('releasing confirmed B does not erase other pending resources', async () => { const a=await boot(); a.index.saveFinancialLookup('shipment',lookup,a.scope); a.index.saveFinancialLookup('transfer',lookup,a.scope); expect(a.index.clearFinancialLookup('shipment',7,a.scope)).toBe(true); expect(a.index.loadFinancialLookup('shipment',7,a.scope)).toBeNull(); expect(a.index.loadFinancialLookup('transfer',7,a.scope)).toEqual(lookup); });
});
