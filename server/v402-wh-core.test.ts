import { describe, it, expect, beforeEach, vi } from 'vitest';
import { resolveWHHomeNextStep, loadWHHomeMetrics } from '../client/src/lib/v402WH/homeNextStep';
import { quoteDocumentLines } from '../client/src/lib/v402WH/quoteDocument';
import { createWHAnnouncementSaveController } from '../client/src/lib/v402WH/announcementSave';
import { resetWebSession } from '../client/src/lib/v402W0/session';
import { parseHomeEntryPreference, homeEntryPreferenceStore, HOME_ENTRY_PREFERENCE_KEY } from '../client/src/lib/homeEntryPreferenceStore';
import { validOnboarding } from '../client/src/components/MemberOnboarding';
const ready = (value: number) => ({ value, status: 'ready' }); const stale = { value: null, status: 'stale' };
beforeEach(async () => { const memory = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => memory.set(k, v), removeItem: (k: string) => memory.delete(k) }); await resetWebSession(11); });
describe('WH next step precedence', () => {
  it.each([
    [{ pendingInfo: ready(2), readyToShip: ready(3), unread: ready(4) }, '前往補件'],
    [{ pendingInfo: ready(0), readyToShip: ready(3), unread: ready(4) }, '挑選包裹建立集運'],
    [{ pendingInfo: ready(0), readyToShip: ready(0), unread: ready(4) }, '查看通知'],
    [{ pendingInfo: ready(0), readyToShip: ready(0), unread: ready(0) }, '預報新包裹'],
    [{ pendingInfo: stale, readyToShip: ready(3), unread: ready(4) }, '更新待辦'],
    [{ pendingInfo: ready(0), readyToShip: stale, unread: ready(4) }, '更新待辦'],
    [{ pendingInfo: ready(0), readyToShip: ready(0), unread: stale }, '更新待辦'],
    [{ pendingInfo: ready(2), readyToShip: stale, unread: stale }, '前往補件'],
  ])('uses latest priority, unknown cannot be bypassed %j', (latest, label) => { expect(resolveWHHomeNextStep(latest, false).label).toBe(label); });
  it('refreshing never recommends retained totals', () => expect(resolveWHHomeNextStep({ pendingInfo: ready(2), readyToShip: ready(3), unread: ready(4) }, true).route).toBeNull());
  it('bound pending package fails metric closed and noShipment is actually sent', async () => { const load = vi.fn().mockImplementation((input: any) => Promise.resolve({ data: input.status === 'PENDING_INFO' ? [{ id: 1, status: input.status, shipmentId: 9 }] : [], total: input.status === 'PENDING_INFO' ? 1 : 0 })); const result = await loadWHHomeMetrics(load); expect(result.pendingInfo.status).toBe('stale'); expect(load.mock.calls.find(c => c[0].status === 'PENDING_INFO')![0]).toMatchObject({ noShipment: true }); });
});
describe('WH safe quote document true returned data', () => {
  const meta = { kind: 'estimate' as const, quoteNo: '123', shipmentNo: null, quotedAt: '2026-11-17T15:59:00Z', checkedAt: null, checkStatus: 'estimated' as const };
  it('next-day export changes only document time not original quotation date', () => { const before = quoteDocumentLines({ finalTotal: 500, initialSeaFreightCost: 500, finalSeaFreightCost: 500 }, meta, null, new Date('2026-11-18T01:00:00Z')); const after = quoteDocumentLines({ finalTotal: 500, initialSeaFreightCost: 500, finalSeaFreightCost: 500 }, meta, null, new Date('2026-11-19T01:00:00Z')); expect(before.find(x => x.startsWith('報價日期'))).toBe(after.find(x => x.startsWith('報價日期'))); expect(before.find(x => x.startsWith('文件產生'))).not.toBe(after.find(x => x.startsWith('文件產生'))); });
  it('missing date and amount stay unknown, no internal metadata/PII included', () => { const lines = quoteDocumentLines({ finalTotal: null, snapshot: 'PRIVATE', revision: 77, note: 'PRIVATE', phone: 'PRIVATE' }); const text = lines.join('\n'); expect(text).toContain('報價日期：未提供'); expect(text).toContain('预估'.replace('预', '預')); expect(text).toContain('待確認'); expect(text).not.toContain('NT$ 0'); expect(text).not.toContain('PRIVATE'); expect(text).not.toContain('77'); });
});
describe('WH actual announcement saving controller', () => {
  const value = { enabled: true, text: '本機公告', color: 'info' as const, imageUrl: '' };
  it('explicit valid DTO success only and no double flight', async () => { let resolve!: (v: any) => void; const write = vi.fn(() => new Promise(r => resolve = r)); const c = createWHAnnouncementSaveController(); const pending = c.save(value, write); expect(c.state).toBe('saving'); expect(await c.save(value, write)).toBe('ignored'); resolve({ success: true }); expect(await pending).toBe('saved'); expect(write).toHaveBeenCalledOnce(); });
  it('empty success is unknown; read never writes or declares previous operation confirmed', async () => { const write = vi.fn().mockResolvedValue({}); const c = createWHAnnouncementSaveController(); expect(await c.save(value, write)).toBe('unknown'); expect(c.state).toBe('unknown'); expect(await c.save(value, write)).toBe('ignored'); const read = vi.fn().mockResolvedValue({ key: 'announcement', value }); expect(await c.confirm(read)).toBe(true); expect(write).toHaveBeenCalledOnce(); expect(read).toHaveBeenCalledOnce(); });
  it('read failure keeps unknown; late success on account change ignored', async () => { const c = createWHAnnouncementSaveController(); await c.save(value, vi.fn().mockRejectedValue(new Error('timeout'))); expect(await c.confirm(vi.fn().mockRejectedValue(new Error('read')))).toBe(false); expect(c.state).toBe('unknown'); const d = createWHAnnouncementSaveController(); let resolve!: (v: any) => void; const flight = d.save(value, () => new Promise(r => resolve = r)); await resetWebSession(22); resolve({ success: true }); expect(await flight).toBe('ignored'); });
  it('invalid metadata fails before dispatch without relaxing validator', async () => { const write = vi.fn(); const c = createWHAnnouncementSaveController(); expect(await c.save({ ...value, startsAt: 'invalid' }, write)).toBe('invalid'); expect(write).not.toHaveBeenCalled(); });
});
describe('WH scope and storage parsing', () => {
  it('foreign scope/malformed/unknown preference always defaults', () => { for (const raw of [null, '{}', '{', JSON.stringify({ format: 1, accountId: 22, preferredEntry: 'shipments' }), JSON.stringify({ format: 1, accountId: 11, preferredEntry: 'wallet' })]) expect(parseHomeEntryPreference(raw, 11)).toBeNull(); });
  it('save queued before account reset cannot resurrect preference', async () => { const save = homeEntryPreferenceStore.save('shipments'); await resetWebSession(null); await expect(save).rejects.toThrow(); expect(localStorage.getItem(HOME_ENTRY_PREFERENCE_KEY)).toBeNull(); });
  it('fake step3 done without evidence fails DTO, genuine server evidence permitted', () => { const p = { tutorialRevision: 'v402-1', status: 'in_progress' as const, doneMask: 4, deferredMask: 0, firstPrealertRecordedAt: null, revision: 1, eligible: true }; expect(() => validOnboarding(p)).toThrow(); expect(validOnboarding({ ...p, firstPrealertRecordedAt: '2026-11-17T01:00:00Z' }).doneMask).toBe(4); });
});
