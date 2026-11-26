import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
vi.mock("./db", () => ({ getDb: async () => null, withTransaction: async () => { throw Error("NO_REAL_DB"); } }));
vi.mock("./services/ecpay", () => ({ creditCardRefund: async () => { throw Error("NO_REMOTE_PROVIDER"); } }));
import { warehousePackageSearchInput, pickingWriteInput, type PickingTask } from "../shared/warehouseCompletion";
import { applyPickingAction, warehousePackageSearchWhere, authorizeWarehouseCompletion } from "./services/warehouseCompletion";
const base = { shipmentId: 1, warehouseId: 2, expectedRevision: 3, expectedTaskRevision: 1, operationKey: "warehouse12_test_operation" };
const task = (): PickingTask => ({ shipmentId: 1, shipmentNo: "合成單", ownerId: 11, warehouseId: 2, parentRevision: 3, revision: 1, snapshotHash: "a".repeat(64), state: "OPEN", createdBy: 99, createdAt: "2026-11-25T00:00:00Z", completedAt: null, completedBy: null, boxes: [1, 2].map(id => ({ boxId: id, packageId: 101, trackingNumber: "合成物流", sourceBoxNumber: id, label: `SYNTH-BOX-${id}`, state: "PENDING", method: null, actorId: null, checkedAt: null, reason: null })) });
const at = "2026-11-25T01:00:00Z";
function authTx(user: unknown, roles: unknown[] = [], warehouse: unknown = { id: 2, isActive: true }) {
  let n = 0;
  return { select: () => { const rows = n++ === 0 ? [user] : n === 2 ? roles : [warehouse]; const chain: any = { from: () => chain, where: () => chain, innerJoin: () => chain, for: async () => rows }; return chain; } };
}
describe("12 warehouse scope/search/picking isolated unit", () => {
  it.each(["%", "_", "\\", "RP000011", "王小明"])('literal text %s is escaped and parameterized with exact warehouse', text => {
    const input = warehousePackageSearchInput.parse({ warehouseId: 2, keyword: text });
    const query = new PgDialect().sqlToQuery(warehousePackageSearchWhere(input)!);
    expect(query.sql).toContain('"packages"."warehouseId" = $1');
    expect(query.params[0]).toBe(2); expect(query.params).toContain(`%${text.replace(/[\\%_]/g, "\\$&")}%`);
    expect(query.sql).not.toContain(text === "\\" ? "NEVER" : "王小明");
    expect(query.sql.match(/ESCAPE/g)).toHaveLength(3);
  });
  it.each([0, -1, 1.1, 51, 100])('rejects invalid page size %s', limit => { expect(warehousePackageSearchInput.safeParse({ warehouseId: 2, keyword: "RP", limit }).success).toBe(false); });
  it.each([{}, { warehouseId: 2 }, { warehouseId: 2, keyword: " " }, { warehouseId: 2, keyword: "RP", ownerId: 11 }])('rejects omitted/invalid/untrusted search input %j', v => { expect(warehousePackageSearchInput.safeParse(v).success).toBe(false); });
  it.each(["PENDING", "MISSING"])('cannot complete with %s original box', state => { const t = task(); t.boxes[0].state = state as any; expect(() => applyPickingAction(t, { ...base, action: "COMPLETE" }, 99, at)).toThrow("不能完成"); });
  it('creates no implicit real-world confirmation', () => { expect(task().boxes.every(b => b.state === "PENDING" && b.actorId === null && b.method === null)).toBe(true); });
  it('scan exact original box records actor/time and does not mutate original task', () => { const before = task(); const after = applyPickingAction(before, { ...base, action: "SCAN", boxId: 1, scannedCode: "SYNTH-BOX-1" }, 99, at); expect(after.boxes[0]).toMatchObject({ state: "CONFIRMED", method: "SCAN", actorId: 99, checkedAt: at }); expect(after.revision).toBe(2); expect(before.boxes[0].state).toBe("PENDING"); });
  it.each(["SYNTH-BOX-2", "SYNTH", "synth-box-1", ""])('wrong original-box code %s cannot confirm', code => { expect(() => applyPickingAction(task(), { ...base, action: "SCAN", boxId: 1, scannedCode: code }, 99, at)).toThrow("不符"); });
  it('foreign original box cannot confirm', () => { expect(() => applyPickingAction(task(), { ...base, action: "SCAN", boxId: 9, scannedCode: "SYNTH-BOX-1" }, 99, at)).toThrow("不屬於"); });
  it('manual physical confirmation requires explicit checkbox and meaningful reason', () => { expect(pickingWriteInput.safeParse({ ...base, action: "MANUAL_CONFIRM", boxId: 1 }).success).toBe(false); expect(pickingWriteInput.safeParse({ ...base, action: "MANUAL_CONFIRM", boxId: 1, physicallyChecked: true, reason: "好" }).success).toBe(false); });
  it('missing box remains unresolved until new actual scan/manual evidence', () => { const t = applyPickingAction(task(), { ...base, action: "MISSING", boxId: 1, reason: "貨架暫時缺件" }, 99, at); expect(t.boxes[0]).toMatchObject({ state: "MISSING", method: null }); const resolved = applyPickingAction(t, { ...base, action: "MANUAL_CONFIRM", boxId: 1, physicallyChecked: true, reason: "已找到實物並核對箱標" }, 99, at); expect(resolved.boxes[0]).toMatchObject({ state: "CONFIRMED", method: "MANUAL" }); });
  it('all original boxes must be actual confirmed evidence before explicit COMPLETE', () => { let t = task(); for (const box of t.boxes) t = applyPickingAction(t, { ...base, action: "SCAN", boxId: box.boxId, scannedCode: box.label }, 99, at); expect(t.state).toBe("OPEN"); const done = applyPickingAction(t, { ...base, action: "COMPLETE" }, 99, at); expect(done).toMatchObject({ state: "COMPLETED", completedBy: 99, completedAt: at, revision: 4 }); expect(() => applyPickingAction(done, { ...base, action: "MISSING", boxId: 1, reason: "不能改寫" }, 99, at)).toThrow("不能改寫"); });
  it.each(["ownerId", "actorId", "verified", "status", "rawIDs"])('no payload trust via %s', field => { expect(pickingWriteInput.safeParse({ ...base, action: "CREATE", [field]: 11 }).success).toBe(false); });
  it('exact scope is mandatory for staff with warehouse_find', async () => { await expect(authorizeWarehouseCompletion(authTx({ id: 99, role: "user", isActive: true, permissions: ["warehouse_find"] }), 99, 2)).rejects.toMatchObject({ code: "FORBIDDEN" }); });
  it('one warehouse scope does not authorize another', async () => { await expect(authorizeWarehouseCompletion(authTx({ id: 99, role: "user", isActive: true, permissions: ["warehouse_find", "warehouse_scope:3"] }), 99, 2)).rejects.toMatchObject({ code: "FORBIDDEN" }); });
  it('search-only staff cannot write picking', async () => { await expect(authorizeWarehouseCompletion(authTx({ id: 99, role: "user", isActive: true, permissions: ["warehouse_find", "warehouse_scope:2"] }), 99, 2, true)).rejects.toMatchObject({ code: "FORBIDDEN" }); });
  it('role grant is reread and revoked single scope immediately rejects next call', async () => { const u = { id: 99, role: "user", isActive: true, permissions: [] }; await expect(authorizeWarehouseCompletion(authTx(u, [{ permissions: ["warehouse_scan", "warehouse_scope:2"] }]), 99, 2, true)).resolves.toMatchObject({ full: false }); await expect(authorizeWarehouseCompletion(authTx(u, [{ permissions: ["warehouse_scan"] }]), 99, 2, true)).rejects.toMatchObject({ code: "FORBIDDEN" }); });
  it('disabled full admin cannot bypass', async () => { await expect(authorizeWarehouseCompletion(authTx({ id: 99, role: "admin", isActive: false }), 99, 2, true)).rejects.toMatchObject({ code: "FORBIDDEN" }); });
  it('inactive original warehouse refuses full admin', async () => { await expect(authorizeWarehouseCompletion(authTx({ id: 99, role: "admin", isActive: true }, [], { id: 2, isActive: false }), 99, 2, true)).rejects.toThrow("停用"); });
  it('UI uses real scoped list, pagination and never owner-correction searchUsers', () => { const source = readFileSync(new URL('../client/src/pages/admin/WarehouseFind.tsx', import.meta.url), 'utf8'); expect(source).toContain('warehouseCompletion.searchPackages.useQuery'); expect(source).toContain('會員編號、姓名或物流單號'); expect(source).toContain('下一頁'); expect(source).not.toContain('searchUsers'); expect(source).not.toContain('這裡不能以會員資料查包裹'); });
  it('UI physical attestation unchecked by default and UNKNOWN recovery calls only original receipt', () => { const source = readFileSync(new URL('../client/src/components/warehouseOperations/PickingPanel.tsx', import.meta.url), 'utf8'); expect(source).toContain('已在此倉找到這箱實物'); expect(source).toContain('pickingReceipt.fetch'); expect(source).toContain('不要重送'); expect(source).not.toContain('setInterval'); expect(source).not.toContain('setTimeout'); expect(source).not.toContain('localStorage'); });
});
