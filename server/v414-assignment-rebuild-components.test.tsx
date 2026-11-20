import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluateV414ClaimEligibility } from '../shared/v414ClaimEligibility';

// Closed in-memory hook host: executes the real TSX, core, Button and feedback callbacks.
// No React DOM, focus, pointer, IME, layout or browser claims. No external historical harness.
const h = vi.hoisted(() => ({ host: null as any, utils: null as any, auth: { id: 11, role: 'admin' } as any }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState: (value: unknown) => h.host.state(value), useRef: (value: unknown) => h.host.ref(value),
  useEffect: (fn: any, deps: any) => h.host.effect(fn, deps), useMemo: (fn: any) => fn(),
  useSyncExternalStore: (_subscribe: any, get: any) => get(),
}));
vi.mock('../client/src/lib/trpc', () => ({ trpc: { useUtils: () => h.utils, auth: { me: { useQuery: () => ({ data: h.auth, isLoading: false, isError: false }) } } } }));
vi.mock('../client/src/components/PackagePhoto', () => ({ PackagePhotoGroups: (p: any) => <div data-opaque-photo={p.item.id}/> }));
import { ClaimActionPanel } from '../client/src/pages/admin/v402WA/ClaimActionPanel';
import { resetWebSession } from '../client/src/lib/v402W0/session';

function makeHost() {
  const fibers = new Map<string, any>(); let active: any; let cursor = 0; let dirty = false; let effects: (() => void)[] = [];
  const same = (a: any[], b: any[]) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  return {
    stateValues() { return Array.from(fibers.values()).flatMap(fiber => fiber.hooks); },
    state(initial: any) { const index = cursor++; const fiber = active; if (!(index in fiber.hooks)) fiber.hooks[index] = typeof initial === 'function' ? initial() : initial;
      return [fiber.hooks[index], (next: any) => { const value = typeof next === 'function' ? next(fiber.hooks[index]) : next; if (!Object.is(value, fiber.hooks[index])) { fiber.hooks[index] = value; dirty = true; } }]; },
    ref(initial: any) { const index = cursor++; if (!(index in active.hooks)) active.hooks[index] = { current: initial }; return active.hooks[index]; },
    effect(fn: any, deps: any[]) { const index = cursor++; const fiber = active; const previous = fiber.hooks[index]; if (!previous || !same(previous.deps, deps)) {
      fiber.hooks[index] = { deps, cleanup: previous?.cleanup }; effects.push(() => { previous?.cleanup?.(); fiber.hooks[index].cleanup = fn(); }); } },
    render(element: any) { let nodes: any[] = []; let turns = 0;
      do { dirty = false; effects = []; nodes = [];
        const visit = (value: any, path: string) => { if (Array.isArray(value)) return value.forEach((child, index) => visit(child, `${path}.${index}`)); if (!value || typeof value !== 'object' || !('props' in value)) return;
          if (typeof value.type === 'function') { const key = `${path}:${value.type.name}:${value.key ?? ''}`; const fiber = fibers.get(key) ?? { hooks: [] }; fibers.set(key, fiber); const old = active; const oldCursor = cursor; active = fiber; cursor = 0; const output = value.type(value.props); active = old; cursor = oldCursor; visit(output, `${path}.render`); }
          else if (typeof value.type === 'string') { nodes.push(value); visit(value.props.children, `${path}.children`); }
          else visit(value.props.children, `${path}.fragment`);
        }; visit(element, 'root'); effects.forEach(fn => fn());
        if (++turns > 30) throw new Error('Hook host render did not settle');
      } while (dirty);
      return nodes;
    },
  };
}
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (value: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const flush = async () => { for (let i = 0; i < 24; i++) await Promise.resolve(); };
const nodeText = (value: any): string => Array.isArray(value) ? value.map(nodeText).join('') : typeof value === 'string' || typeof value === 'number' ? String(value) : value?.props ? nodeText(value.props.children) : '';
const text = (nodes: any[]) => nodes.map(node => nodeText(node.props.children)).join('\n');
const button = (nodes: any[], name: string) => { const node = nodes.find(n => n.type === 'button' && nodeText(n.props.children) === name); if (!node) throw new Error(`Missing real Button: ${name}`); return node; };
const click = (node: any) => node.props.onClick({ preventDefault() {}, stopPropagation() {} });
const input = (nodes: any[], name: string) => { const node = nodes.find(n => n.props['aria-label'] === name); if (!node) throw new Error(`Missing input: ${name}`); return node; };
const props = { packageId: 5, mode: 'assign' as const };
const render = (p = props): any[] => h.host.render(<ClaimActionPanel {...p}/>);
const pkg = { id: 5, trackingNumber: 'LOCAL-CLAIM-5', productName: '本機包裹', userId: 0, status: 'UNCLAIMED', warehouseId: 2, claimInfoRevision: 7, shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, warehouseImages: [], productImages: [] };
const read = { hasConfirmedData: true, pending: false, failureKind: null };
const base = { mode: 'assign' as const, row: pkg, read, permission: 'allowed' as const, warehouses: { ...read, activeIds: [2] } };
beforeEach(async () => {
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  h.host = makeHost(); h.auth = { id: 11, role: 'admin' }; await resetWebSession(11);
  h.utils = { admin: { packages: { getById: { fetch: vi.fn().mockResolvedValue({ ...pkg }) }, searchUsers: { fetch: vi.fn().mockResolvedValue([{ id: 22, memberNo: 'RP0022', name: '本機會員', email: null, lineUserId: null }]) }, claimHistory: { fetch: vi.fn().mockResolvedValue({ fullAudit: true, events: [], notifications: [] }) } }, users: { getById: { fetch: vi.fn().mockResolvedValue({ id: 22, memberNo: 'RP0022', isActive: true }) } } },
    adminRoles: { myPermissions: { fetch: vi.fn().mockResolvedValue(['super_admin']) } }, warehouse: { selectableWarehouses: { fetch: vi.fn().mockResolvedValue([{ id: 2, name: '本機原倉' }]) } }, calculator: { config: { fetch: vi.fn().mockResolvedValue({ rates: { categories: { general: { name: '正式一般類別' } } } }) } },
    client: { admin: { packages: { assignUser: { mutate: vi.fn().mockResolvedValue({ success: true, packageId: 5, revision: 8 }) }, reviewClaim: { mutate: vi.fn() } } } } };
});
async function load(p = props) { render(p); await flush(); return render(p); }
async function selectMember() { let nodes = await load(); input(nodes, '認領會員搜尋').props.onChange({ target: { value: 'RP0022' } }); render(); await flush(); nodes = render(); click(button(nodes, '會員編號：RP0022 · 姓名：本機會員')); render(); await flush(); return render(); }
async function prepare() { let nodes = await selectMember(); input(nodes, '認領操作原因').props.onChange({ target: { value: '已核對 RP0022 會員與實物' } }); nodes = render(); click(button(nodes, '預覽認領操作')); return render(); }
const write = () => h.utils.client.admin.packages.assignUser.mutate;

describe('V414 conservative pure UI eligibility', () => {
  it.each(['UNCLAIMED', 'RECEIVED', 'ARRIVED'])('unowned active original warehouse %s is eligible', status => expect(evaluateV414ClaimEligibility({ ...base, row: { ...pkg, status } }).eligible).toBe(true));
  it('DPK shipped owner and shipment all have visible distinct Chinese reasons', () => {
    const result = evaluateV414ClaimEligibility({ ...base, row: { ...pkg, id: 1478, userId: 145796, shipmentId: 665, status: 'SHIPPED', warehouseId: 1, claimInfoRevision: 1 }, warehouses: { ...read, activeIds: [1] } });
    expect(result.eligible).toBe(false); expect(result.reasons).toEqual(expect.arrayContaining(['此包裹已歸戶，不能再指派其他會員。', '此包裹已關聯集運單，不能執行歸戶或認領審核。', '此包裹已出貨，不能再指派會員或變更認領。']));
  });
  it.each([{ userId: 22 }, { userId: undefined }, { shipmentId: 9 }, { shipmentId: undefined }, { shipmentId: 0 }, { sourceOrderId: 9 }, { sourceOrderItemId: 9 }, { sourceOrderId: undefined }, { sourceOrderItemId: undefined }, { warehouseId: null }, { warehouseId: 0 }, { warehouseId: 3 }, { claimInfoRevision: undefined }, { claimInfoRevision: -1 }, { claimInfoRevision: 1.5 }, { claimInfoRevision: 2147483647 }, { status: 'IN_SHIPMENT' }, { status: 'CANCELLED' }])('malformed/stale/business snapshot fails closed (%j)', patch => expect(evaluateV414ClaimEligibility({ ...base, row: { ...pkg, ...patch } }).eligible).toBe(false));
  it.each(['pending', 'failure', 'denied'] as const)('permission %s cannot prepare', permission => expect(evaluateV414ClaimEligibility({ ...base, permission }).eligible).toBe(false));
  it.each([{ ...read, pending: true }, { ...read, failureKind: 'unavailable' }, { ...read, hasConfirmedData: false }])('unconfirmed or failed read cannot prepare (%j)', read => expect(evaluateV414ClaimEligibility({ ...base, read }).eligible).toBe(false));
  it('failed or pending warehouse read does not bless retained snapshot', () => {
    expect(evaluateV414ClaimEligibility({ ...base, warehouses: { ...base.warehouses, pending: true } }).eligible).toBe(false);
    expect(evaluateV414ClaimEligibility({ ...base, warehouses: { ...base.warehouses, failureKind: 'unavailable' } }).eligible).toBe(false);
  });
});
describe('V414 real ClaimActionPanel TSX controlled callbacks, not browser DOM', () => {
  it('legal RP search, explicit result select, getById active confirmation and Chinese reason; preview writes zero, double final once', async () => {
    const nodes = await prepare(); expect(write()).not.toHaveBeenCalled(); expect(h.utils.admin.packages.searchUsers.fetch).toHaveBeenCalledWith({ keyword: 'RP0022' }); expect(h.utils.admin.users.getById.fetch).toHaveBeenCalledWith({ id: 22 });
    expect(text(nodes)).toContain('原因：已核對 RP0022 會員與實物'); const final = button(nodes, '最後確認認領操作'); click(final); click(final); await flush();
    expect(write()).toHaveBeenCalledOnce(); expect(write().mock.calls[0][0]).toMatchObject({ packageId: 5, userId: 22, expectedRevision: 7, warehouseId: 2, reason: '已核對 RP0022 會員與實物' }); expect(write().mock.calls[0][0].requestId).toMatch(/^wa_[A-Za-z0-9_-]+$/); expect(text(render())).toContain('包裹已確認歸戶');
  });
  it('DPK stays blocked without member input/reason/preview and GET retry cannot enable it', async () => {
    const dpk = { ...pkg, id: 1478, trackingNumber: 'DPK301956704211', userId: 145796, shipmentId: 665, status: 'SHIPPED', warehouseId: 1, claimInfoRevision: 1 }; h.utils.admin.packages.getById.fetch.mockResolvedValue(dpk); h.utils.warehouse.selectableWarehouses.fetch.mockResolvedValue([{ id: 1 }]);
    const p = { ...props, packageId: 1478 }; let nodes = await load(p); expect(text(nodes)).toContain('已歸戶'); expect(text(nodes)).toContain('已關聯集運單'); expect(text(nodes)).toContain('已出貨');
    expect(nodes.some(n => n.type === 'input' || n.type === 'textarea')).toBe(false); expect(nodes.find(n => n.type === 'fieldset').props.disabled).toBe(true); expect(nodes.some(n => nodeText(n.props.children) === '預覽認領操作')).toBe(false);
    await click(button(nodes, '重新讀取最新案件')); nodes = render(p); expect(nodes.some(n => n.type === 'input' || n.type === 'textarea')).toBe(false); expect(write()).not.toHaveBeenCalled(); expect(h.utils.admin.packages.searchUsers.fetch).not.toHaveBeenCalled();
  });
  it('Chinese reason required by real strict parser; no reason preview creates no final control', async () => { const nodes = await selectMember(); click(button(nodes, '預覽認領操作')); expect(text(render())).toContain('請填妥原因'); expect(render().some(n => nodeText(n.props.children) === '最後確認認領操作')).toBe(false); expect(write()).not.toHaveBeenCalled(); });
  it.each([{ isActive: false }, { isActive: undefined }, { memberNo: 'RP0099' }, { id: 99 }])('selected member read must match and be active (%j)', async patch => { h.utils.admin.users.getById.fetch.mockResolvedValue({ id: 22, memberNo: 'RP0022', isActive: true, ...patch }); const nodes = await selectMember(); expect(button(nodes, '預覽認領操作').props.disabled).toBe(true); click(button(nodes, '預覽認領操作')); expect(write()).not.toHaveBeenCalled(); expect(text(render())).toContain('不可使用或資料已變更'); });
  it('membership text alone never selects or reads target', async () => { let nodes = await load(); input(nodes, '認領會員搜尋').props.onChange({ target: { value: 'RP0022' } }); render(); await flush(); nodes = render(); expect(button(nodes, '預覽認領操作').props.disabled).toBe(true); expect(h.utils.admin.users.getById.fetch).not.toHaveBeenCalled(); });
  it('returns to modification without writes then requires fresh manual preview', async () => { let nodes = await prepare(); click(button(nodes, '返回修改')); nodes = render(); expect(input(nodes, '認領操作原因').props.value).toBe('已核對 RP0022 會員與實物'); expect(write()).not.toHaveBeenCalled(); click(button(nodes, '預覽認領操作')); expect(text(render())).toContain('確認認領操作'); });
  it('old result callback cannot select after changed search; late search is discarded', async () => {
    let nodes = await load(); input(nodes, '認領會員搜尋').props.onChange({ target: { value: 'RP0022' } }); render(); await flush(); nodes = render(); const old = button(nodes, '會員編號：RP0022 · 姓名：本機會員'); const d = deferred<any>(); h.utils.admin.packages.searchUsers.fetch.mockReturnValueOnce(d.promise);
    input(nodes, '認領會員搜尋').props.onChange({ target: { value: 'NEW' } }); render(); click(old); render(); expect(h.utils.admin.users.getById.fetch).not.toHaveBeenCalled(); d.resolve([{ id: 33, memberNo: 'RP0033', name: '新會員' }]); await flush(); expect(text(render())).not.toContain('RP0022 · 姓名'); expect(write()).not.toHaveBeenCalled();
  });
  it('late selected-member active confirmation never enables another selection/search', async () => {
    const d = deferred<any>(); h.utils.admin.users.getById.fetch.mockReturnValueOnce(d.promise); let nodes = await load(); input(nodes, '認領會員搜尋').props.onChange({ target: { value: 'RP0022' } }); render(); await flush(); click(button(render(), '會員編號：RP0022 · 姓名：本機會員')); nodes = render(); expect(button(nodes, '預覽認領操作').props.disabled).toBe(true);
    input(nodes, '認領會員搜尋').props.onChange({ target: { value: '其他姓名' } }); render(); d.resolve({ id: 22, memberNo: 'RP0022', isActive: true }); await flush(); expect(button(render(), '預覽認領操作').props.disabled).toBe(true); expect(write()).not.toHaveBeenCalled();
  });
  it('pending snapshot and changed original revision prevent retained final handlers from writing', async () => {
    let nodes = await prepare(); const oldFinal = button(nodes, '最後確認認領操作'); const d = deferred<any>(); h.utils.admin.packages.getById.fetch.mockReturnValueOnce(d.promise); const pending = click(button(nodes, '重新讀取最新案件')); render(); click(oldFinal); expect(write()).not.toHaveBeenCalled(); d.resolve({ ...pkg, claimInfoRevision: 8 }); await pending; await flush(); nodes = render(); expect(button(nodes, '最後確認認領操作').props.disabled).toBe(true); click(oldFinal); expect(write()).not.toHaveBeenCalled();
  });
  it('late blocked snapshot prevents old prepare and final callbacks from writing', async () => {
    let nodes = await selectMember(); input(nodes, '認領操作原因').props.onChange({ target: { value: '人工核對' } }); nodes = render(); const oldPrepare = button(nodes, '預覽認領操作'); click(oldPrepare); nodes = render(); const oldFinal = button(nodes, '最後確認認領操作'); h.utils.admin.packages.getById.fetch.mockResolvedValueOnce({ ...pkg, userId: 22, shipmentId: 9, status: 'SHIPPED' }); await click(button(nodes, '重新讀取最新案件')); render(); click(oldPrepare); click(oldFinal); expect(write()).not.toHaveBeenCalled(); expect(text(render())).toContain('已出貨');
  });
  it('package switch clears drafts and prevents retained previous-package final', async () => { const nodes = await prepare(); const oldFinal = button(nodes, '最後確認認領操作'); h.utils.admin.packages.getById.fetch.mockResolvedValue({ ...pkg, id: 6, trackingNumber: 'LOCAL-6' }); const p = { ...props, packageId: 6 }; render(p); await flush(); const changed = render(p); click(oldFinal); expect(write()).not.toHaveBeenCalled(); expect(input(changed, '認領會員搜尋').props.value).toBe(''); expect(input(changed, '認領操作原因').props.value).toBe(''); });
  it('late A read and callback never publish/write in account B scope', async () => {
    const d = deferred<any>(); h.utils.admin.packages.getById.fetch.mockReturnValueOnce(d.promise).mockResolvedValue({ ...pkg, productName: 'B合成資料' }); render(); await resetWebSession(22); h.auth = { id: 22, role: 'user' }; h.utils.adminRoles.myPermissions.fetch.mockResolvedValue(['packages']); render(); d.resolve({ ...pkg, productName: 'A合成資料' }); await flush(); expect(text(render())).not.toContain('A合成資料'); expect(render().some(n => n.type === 'input')).toBe(false); expect(write()).not.toHaveBeenCalled();
  });
  it('late mutation completion cannot reload/call completion under another account', async () => {
    const d = deferred<any>(); write().mockReturnValueOnce(d.promise); const nodes = await prepare(); const oldFinal = button(nodes, '最後確認認領操作'); const pending = click(oldFinal); const count = h.utils.admin.packages.getById.fetch.mock.calls.length; await resetWebSession(22); h.auth = { id: 22, role: 'user' }; d.resolve({ success: true, packageId: 5, revision: 8 }); await pending; await flush(); expect(h.utils.admin.packages.getById.fetch).toHaveBeenCalledTimes(count); expect(write()).toHaveBeenCalledOnce(); expect(text(render())).not.toContain('包裹已確認歸戶');
  });
  it('unknown retains single flight and original history read; retained prepare/back/final do not unlock or resend', async () => {
    write().mockRejectedValueOnce(new Error('synthetic timeout')); let nodes = await selectMember(); input(nodes, '認領操作原因').props.onChange({ target: { value: '人工核對' } }); nodes = render(); const oldPrepare = button(nodes, '預覽認領操作'); click(oldPrepare); nodes = render(); const oldFinal = button(nodes, '最後確認認領操作'); const oldBack = button(nodes, '返回修改'); await click(oldFinal); nodes = render(); await flush(); render(); await flush(); click(oldPrepare); click(oldBack); click(oldFinal); nodes = render(); expect(write()).toHaveBeenCalledOnce(); expect(h.utils.admin.packages.claimHistory.fetch).toHaveBeenCalledOnce(); expect(h.utils.admin.packages.claimHistory.fetch).toHaveBeenCalledWith({ packageId: 5 }, { staleTime: 0, retry: false }); expect(text(nodes)).toContain('處理結果尚未確認'); expect(nodes.some(n => nodeText(n.props.children) === '最後確認認領操作')).toBe(false);
  });
  it('read failures only offer GET retry; retained data never enables input', async () => { let nodes = await load(); h.utils.admin.packages.getById.fetch.mockRejectedValueOnce(new Error('synthetic unavailable')); await click(button(nodes, '重新讀取最新案件')); nodes = render(); expect(nodes.some(n => n.type === 'input' || n.type === 'textarea')).toBe(false); expect(text(nodes)).toContain('最新案件暫時無法確認'); expect(write()).not.toHaveBeenCalled(); await click(button(nodes, '重新讀取最新案件')); expect(input(render(), '認領會員搜尋')).toBeTruthy(); expect(write()).not.toHaveBeenCalled(); });
  it.each([{ status: 404 }, { status: 409 }, { data: { code: 'CONFLICT' } }, { status: 500 }])('unproven dispatch rejection stays unknown without unlock/replay (%j)', async failure => {
    write().mockRejectedValueOnce(failure); let nodes = await prepare(); const final = button(nodes, '最後確認認領操作'); const back = button(nodes, '返回修改'); await click(final); render(); await flush(); nodes = render(); await flush(); const original = write().mock.calls[0][0].requestId;
    click(back); click(final); nodes = render(); expect(write()).toHaveBeenCalledOnce(); expect(write().mock.calls[0][0].requestId).toBe(original); expect(text(nodes)).toContain('處理結果尚未確認'); expect(nodes.some(n => nodeText(n.props.children) === '讀取最新案件並重新確認')).toBe(false);
  });
  it('older unresolved search response never replaces newer search results', async () => {
    let nodes = await load(); const d = deferred<any>(); h.utils.admin.packages.searchUsers.fetch.mockReturnValueOnce(d.promise).mockResolvedValueOnce([{ id: 33, memberNo: 'RP0033', name: '新會員' }]); input(nodes, '認領會員搜尋').props.onChange({ target: { value: 'OLD' } }); nodes = render(); input(nodes, '認領會員搜尋').props.onChange({ target: { value: 'NEW' } }); render(); await flush(); d.resolve([{ id: 22, memberNo: 'RP0022', name: '過期會員' }]); await flush(); nodes = render(); expect(text(nodes)).toContain('RP0033 · 姓名：新會員'); expect(text(nodes)).not.toContain('過期會員'); expect(h.utils.admin.users.getById.fetch).not.toHaveBeenCalled(); expect(write()).not.toHaveBeenCalled();
  });
  it('submitting old prepare/back/final handlers cannot recreate or unlock an in-flight attempt', async () => {
    const d = deferred<any>(); write().mockReturnValueOnce(d.promise); let nodes = await selectMember(); input(nodes, '認領操作原因').props.onChange({ target: { value: '人工核對' } }); nodes = render(); const oldPrepare = button(nodes, '預覽認領操作'); click(oldPrepare); nodes = render(); const oldFinal = button(nodes, '最後確認認領操作'); const oldBack = button(nodes, '返回修改'); click(oldFinal); render(); click(oldPrepare); click(oldBack); click(oldFinal); expect(write()).toHaveBeenCalledOnce(); expect(text(render())).toContain('正在送出'); d.resolve({ success: true, packageId: 5, revision: 8 }); await flush(); expect(write()).toHaveBeenCalledOnce(); expect(text(render())).toContain('包裹已確認歸戶');
  });
  it.each(['exact', 'wrong-key', 'wrong-package', 'no-full-audit'])('unknown read confirms only exact original operation (%s)', async kind => {
    write().mockRejectedValueOnce(new Error('synthetic timeout')); h.utils.admin.packages.claimHistory.fetch.mockImplementation(async () => { const key = write().mock.calls[0][0].requestId; return { fullAudit: kind !== 'no-full-audit', events: [{ targetId: kind === 'wrong-package' ? '6' : '5', action: 'ASSIGN_PACKAGE_USER', details: JSON.stringify({ requestId: kind === 'wrong-key' ? 'other_original_key' : key, result: { packageId: 5 } }) }] }; });
    const nodes = await prepare(); await click(button(nodes, '最後確認認領操作')); render(); await flush(); render(); await flush(); const message = text(render()); expect(write()).toHaveBeenCalledOnce(); expect(h.utils.admin.packages.claimHistory.fetch).toHaveBeenCalledOnce(); if (kind === 'exact') expect(message).toContain('包裹已確認歸戶'); else { expect(message).not.toContain('包裹已確認歸戶'); expect(message).toContain('處理結果尚未確認'); }
  });
  it.each(['permission', 'warehouse', 'source', 'nonzero-owner'])('actual component hides form when current %s is not eligible', async kind => {
    if (kind === 'permission') h.utils.adminRoles.myPermissions.fetch.mockRejectedValueOnce(new Error('synthetic unavailable'));
    if (kind === 'warehouse') h.utils.warehouse.selectableWarehouses.fetch.mockResolvedValueOnce([{ id: 3 }]);
    if (kind === 'source') h.utils.admin.packages.getById.fetch.mockResolvedValueOnce({ ...pkg, sourceOrderId: 9 });
    if (kind === 'nonzero-owner') h.utils.admin.packages.getById.fetch.mockResolvedValueOnce({ ...pkg, userId: 22 });
    const nodes = await load(); expect(nodes.some(n => n.type === 'input' || n.type === 'textarea')).toBe(false); expect(nodes.find(n => n.type === 'fieldset').props.disabled).toBe(true); expect(write()).not.toHaveBeenCalled();
  });
  it('failed selected-member read retains no preview eligibility and retries only GET', async () => {
    h.utils.admin.users.getById.fetch.mockRejectedValueOnce(new Error('synthetic unavailable')); let nodes = await selectMember(); expect(button(nodes, '預覽認領操作').props.disabled).toBe(true); expect(write()).not.toHaveBeenCalled(); click(button(nodes, '重新讀取選定會員')); await flush(); nodes = render(); expect(button(nodes, '預覽認領操作').props.disabled).toBe(false); expect(h.utils.admin.users.getById.fetch).toHaveBeenCalledTimes(2); expect(write()).not.toHaveBeenCalled();
  });
});

// Inspect only the actual frozen display state to prove resets; all business decisions still run real TSX callbacks/core.
const displaySummaries = () => h.host.stateValues().filter((value: any) => value && typeof value === 'object' && Object.isFrozen(value) && Object.keys(value).sort().join(',') === 'id,memberNo,name');
const memberSummary = '會員編號：RP0022 · 姓名：本機會員';
const assignedPkg = { ...pkg, userId: 22, status: 'PENDING_INFO', claimInfoRevision: 8 };
describe('V414 real ClaimActionPanel display-only success summary regression', () => {
  it.each(['dispatch', 'exact-history'])('success fresh reload disables member readers but preserves frozen RP/name summary (%s)', async kind => {
    const completed = vi.fn(); let nodes = await prepare(); const oldFinal = button(nodes, '最後確認認領操作'); const oldBack = button(nodes, '返回修改');
    expect(displaySummaries()).toEqual([{ id: 22, memberNo: 'RP0022', name: '本機會員' }]);
    h.utils.admin.packages.getById.fetch.mockResolvedValueOnce({ ...assignedPkg });
    const readsBefore = h.utils.admin.packages.getById.fetch.mock.calls.length;
    const searchesBefore = h.utils.admin.packages.searchUsers.fetch.mock.calls.length;
    const targetsBefore = h.utils.admin.users.getById.fetch.mock.calls.length;
    if (kind === 'exact-history') {
      write().mockRejectedValueOnce(new Error('synthetic timeout'));
      h.utils.admin.packages.claimHistory.fetch.mockImplementation(async () => ({ fullAudit: true, events: [{ targetId: '5', action: 'ASSIGN_PACKAGE_USER', details: JSON.stringify({ requestId: write().mock.calls[0][0].requestId, result: { packageId: 5 } }) }] }));
    }
    nodes = render({ ...props, onCompleted: completed } as any);
    await click(button(nodes, '最後確認認領操作')); render({ ...props, onCompleted: completed } as any); await flush(); nodes = render({ ...props, onCompleted: completed } as any); await flush(); nodes = render({ ...props, onCompleted: completed } as any);
    expect(h.utils.admin.packages.getById.fetch).toHaveBeenCalledTimes(readsBefore + 1);
    expect(completed).toHaveBeenCalledOnce(); expect(text(nodes)).toContain('此包裹已歸戶，不能再指派其他會員。');
    expect(text(nodes)).toContain('包裹已確認歸戶'); expect(text(nodes)).toContain(memberSummary);
    expect(text(nodes)).not.toContain('會員編號：未提供 · 姓名：未提供');
    expect(nodes.some(n => n.type === 'input' || n.type === 'textarea')).toBe(false);
    expect(nodes.some(n => n.type === 'button' && nodeText(n.props.children) === '重新讀取選定會員')).toBe(false);
    expect(nodes.some(n => n.type === 'button' && nodeText(n.props.children) === '最後確認認領操作')).toBe(false);
    expect(h.utils.admin.packages.searchUsers.fetch).toHaveBeenCalledTimes(searchesBefore);
    expect(h.utils.admin.users.getById.fetch).toHaveBeenCalledTimes(targetsBefore);
    click(oldBack); click(oldFinal); nodes = render(); expect(text(nodes)).toContain(memberSummary);
    expect(displaySummaries()).toHaveLength(1); expect(write()).toHaveBeenCalledOnce();
    expect(Object.keys(write().mock.calls[0][0]).sort()).toEqual(['expectedRevision', 'packageId', 'reason', 'requestId', 'userId', 'warehouseId']);
  });
  it('summary copies primitive fields rather than aliasing current member data, and changed live member cannot use it as qualification', async () => {
    let nodes = await prepare(); const oldFinal = button(nodes, '最後確認認領操作');
    const result = await h.utils.admin.packages.searchUsers.fetch.mock.results[0].value;
    result[0].memberNo = 'RP0099'; result[0].name = '已變更姓名'; nodes = render();
    expect(text(nodes)).toContain(memberSummary); expect(text(nodes)).not.toContain('已變更姓名');
    expect(button(nodes, '最後確認認領操作').props.disabled).toBe(true); click(oldFinal);
    expect(displaySummaries()).toEqual([{ id: 22, memberNo: 'RP0022', name: '本機會員' }]); expect(write()).not.toHaveBeenCalled();
  });
  it('valid back clears frozen summary and new preview requires fresh selected/active member, not the prior summary', async () => {
    let nodes = await prepare(); const oldFinal = button(nodes, '最後確認認領操作'); click(button(nodes, '返回修改')); nodes = render();
    expect(displaySummaries()).toEqual([]); expect(text(nodes)).not.toContain('確認認領操作'); click(oldFinal); expect(write()).not.toHaveBeenCalled();
    h.utils.admin.packages.searchUsers.fetch.mockResolvedValueOnce([{ id: 33, memberNo: 'RP0033', name: '新會員' }]);
    h.utils.admin.users.getById.fetch.mockResolvedValueOnce({ id: 33, memberNo: 'RP0033', isActive: true });
    input(nodes, '認領會員搜尋').props.onChange({ target: { value: 'RP0033' } }); render(); await flush(); nodes = render();
    expect(button(nodes, '預覽認領操作').props.disabled).toBe(true); click(button(nodes, '預覽認領操作')); expect(displaySummaries()).toEqual([]);
    click(button(render(), '會員編號：RP0033 · 姓名：新會員')); render(); await flush(); nodes = render(); click(button(nodes, '預覽認領操作')); nodes = render();
    expect(displaySummaries()).toEqual([{ id: 33, memberNo: 'RP0033', name: '新會員' }]); expect(text(nodes)).not.toContain(memberSummary);
    expect(write()).not.toHaveBeenCalled();
  });
  it.each(['account', 'epoch', 'package', 'mode'])('scope reset clears summary and stale final/back cannot restore or submit it (%s)', async kind => {
    let nodes = await prepare(); const oldFinal = button(nodes, '最後確認認領操作'); const oldBack = button(nodes, '返回修改'); let p: any = props;
    if (kind === 'account' || kind === 'epoch') { const id = kind === 'account' ? 33 : 11; await resetWebSession(id); h.auth = { id, role: 'admin' }; }
    if (kind === 'package') { h.utils.admin.packages.getById.fetch.mockResolvedValue({ ...pkg, id: 6, trackingNumber: 'LOCAL-6' }); p = { ...props, packageId: 6 }; }
    if (kind === 'mode') { h.utils.admin.packages.getById.fetch.mockResolvedValue({ ...assignedPkg }); p = { ...props, mode: 'review' }; }
    render(p); await flush(); nodes = render(p); click(oldBack); click(oldFinal); nodes = render(p);
    expect(displaySummaries()).toEqual([]); expect(text(nodes)).not.toContain(memberSummary); expect(text(nodes)).not.toContain('確認認領操作');
    expect(write()).not.toHaveBeenCalled(); expect(h.utils.client.admin.packages.reviewClaim.mutate).not.toHaveBeenCalled();
  });
  it.each(['pending', 'failure', 'inactive', 'wrong-member', 'missing-number'])('frozen summary cannot satisfy latest active-target guard after fresh read (%s)', async kind => {
    h.utils.admin.users.getById.fetch.mockResolvedValueOnce({ id: 22, memberNo: 'RP0022', isActive: false });
    let nodes = await selectMember(); const retryTarget = button(nodes, '重新讀取選定會員');
    expect(retryTarget.props.disabled).toBe(false); await click(retryTarget); await flush(); nodes = render();
    input(nodes, '認領操作原因').props.onChange({ target: { value: '已核對 RP0022 會員與實物' } }); nodes = render(); click(button(nodes, '預覽認領操作')); nodes = render(); const oldFinal = button(nodes, '最後確認認領操作');
    const fresh = deferred<any>();
    if (kind === 'pending') h.utils.admin.users.getById.fetch.mockReturnValueOnce(fresh.promise);
    else if (kind === 'failure') h.utils.admin.users.getById.fetch.mockRejectedValueOnce(new Error('synthetic unavailable'));
    else h.utils.admin.users.getById.fetch.mockResolvedValueOnce({ id: kind === 'wrong-member' ? 99 : 22, memberNo: kind === 'missing-number' ? null : 'RP0022', isActive: kind !== 'inactive' });
    const pending = click(retryTarget); render(); click(oldFinal); expect(write()).not.toHaveBeenCalled();
    if (kind !== 'pending') { await pending; await flush(); }
    nodes = render(); expect(text(nodes)).toContain(memberSummary); expect(displaySummaries()).toHaveLength(1);
    expect(button(nodes, '最後確認認領操作').props.disabled).toBe(true); click(oldFinal); expect(write()).not.toHaveBeenCalled();
    if (kind === 'pending') { fresh.resolve({ id: 22, memberNo: 'RP0022', isActive: false }); await pending; await flush(); expect(button(render(), '最後確認認領操作').props.disabled).toBe(true); expect(write()).not.toHaveBeenCalled(); }
  });
  it('retained summary does not bless an owned PENDING_INFO package or recreate member selection after readers disable', async () => {
    let nodes = await prepare(); const oldFinal = button(nodes, '最後確認認領操作'); h.utils.admin.packages.getById.fetch.mockResolvedValueOnce({ ...assignedPkg });
    await click(button(nodes, '重新讀取最新案件')); nodes = render(); expect(text(nodes)).toContain(memberSummary);
    expect(button(nodes, '最後確認認領操作').props.disabled).toBe(true); click(oldFinal); expect(write()).not.toHaveBeenCalled();
    click(button(nodes, '返回修改')); nodes = render(); expect(displaySummaries()).toEqual([]); expect(nodes.find(n => n.type === 'fieldset').props.disabled).toBe(true);
    expect(nodes.some(n => n.type === 'input' || n.type === 'textarea')).toBe(false); expect(write()).not.toHaveBeenCalled();
  });
});
