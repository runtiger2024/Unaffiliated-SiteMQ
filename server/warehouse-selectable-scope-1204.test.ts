import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { PgDialect } from "drizzle-orm/pg-core";
import { users, adminRoleAssignments, warehouses } from "../drizzle/schema";
import type { PublicWarehouse } from "../shared/warehouse";
const boundary = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("./db", () => ({ getDb: async () => null, withTransaction: boundary.transaction }));
import { authorizeWarehouseCompletion } from "./services/warehouseCompletion";
import { getSelectableWarehouses, type WarehouseDb } from "./services/warehouses";
import { createActorSelectableWarehouses, getActorSelectableWarehouses } from "./services/warehouseSelectableScope";

const warehouse = (id: number, isDefault = false) => ({
  id, code: `SYNTH-${id}`, name: `合成倉${id}`, recipient: `收件人${id}`,
  phone: `000-${id}`, postalCode: `000${id}`, address: `synthetic-only-${id}`,
  isDefault, isActive: true,
});
function memory() {
  const state = {
    user: { id: 20, role: "user", isActive: true, permissions: ["warehouse_find", "warehouse_scope:2"] },
    roles: [] as { isActive: boolean; permissions: string[] | null }[],
    warehouses: [warehouse(1, true), warehouse(2), { ...warehouse(3), isActive: false }],
  };
  const locks: { table: unknown; mode: string }[] = [];
  const writes = vi.fn(() => { throw Error("UNEXPECTED_WRITE"); });
  const tx: any = {
    insert: writes, update: writes, delete: writes, execute: writes,
    select: vi.fn(() => {
      let table: unknown, parameters: unknown[] = [];
      const rows = () => {
        if (table === users) return parameters[0] === state.user.id ? [state.user] : [];
        if (table === adminRoleAssignments) {
          expect(parameters).toEqual([state.user.id, true]);
          return state.roles.filter(role => role.isActive).map(role => ({ permissions: role.permissions }));
        }
        if (table === warehouses) return state.warehouses.filter(row => row.id === parameters[0]);
        throw Error("UNEXPECTED_TABLE");
      };
      const chain: any = {
        from: (value: unknown) => { table = value; return chain; },
        where: (condition: any) => { parameters = new PgDialect().sqlToQuery(condition).params; return chain; },
        innerJoin: () => chain,
        orderBy: async () => {
          expect(table).toBe(warehouses); expect(parameters).toEqual([true]);
          return state.warehouses.filter(row => row.isActive).sort((a, b) => a.code.localeCompare(b.code));
        },
        for: async (mode: string) => { locks.push({ table, mode }); return rows(); },
      };
      return chain;
    }),
  };
  const transaction = vi.fn(async (run: (tx: WarehouseDb) => Promise<unknown>) => run(tx));
  boundary.transaction.mockImplementation(transaction);
  return { state, tx, locks, writes, transaction };
}

beforeEach(() => { boundary.transaction.mockReset(); });
describe("actor selectable scope: real persisted read authorization over memory database", () => {
  it("two active warehouses, one scope: keeps full nondefault public row, not the other default", async () => {
    const m = memory(), before = structuredClone(m.state);
    const result = await getActorSelectableWarehouses(20);
    expect(result).toEqual([{ id: 2, code: "SYNTH-2", name: "合成倉2", recipient: "收件人2", phone: "000-2", postalCode: "0002", address: "synthetic-only-2", isDefault: false }]);
    expect(m.transaction).toHaveBeenCalledTimes(1);
    expect(m.locks.every(lock => lock.mode === "share")).toBe(true);
    expect(m.locks.filter(lock => lock.table === users)).toHaveLength(2);
    expect(m.locks.filter(lock => lock.table === adminRoleAssignments)).toHaveLength(2);
    expect(m.state).toEqual(before); expect(m.writes).not.toHaveBeenCalled();
  });
  it.each(["warehouse_find", "warehouse_scan", "packages"])("%s plus exact scope can read without widening scope", async permission => {
    const m = memory(); m.state.user.permissions = [permission, "warehouse_scope:2"];
    expect((await getActorSelectableWarehouses(20)).map(row => row.id)).toEqual([2]);
  });
  it("multiple exact scopes preserve both rows and original ordering", async () => {
    const m = memory(); m.state.user.permissions.push("warehouse_scope:1");
    expect((await getActorSelectableWarehouses(20)).map(row => row.id)).toEqual([1, 2]);
  });
  it.each([
    ["warehouse_find"], ["warehouse_scope:2"], ["shipments", "warehouse_scope:2"],
    ["warehouse_find", "warehouse_scope:*"], ["warehouse_find", "warehouse_scope:999"], [],
  ].map(permissions => ({ permissions })))("no effective exact read grant $permissions returns empty without all/default fallback", async ({ permissions }) => {
    const m = memory(); m.state.user.permissions = permissions;
    expect(await getActorSelectableWarehouses(20)).toEqual([]); expect(m.writes).not.toHaveBeenCalled();
  });
  it.each(["admin", "super_admin"])("persisted full administrator %s retains every active warehouse", async kind => {
    const m = memory(); m.state.user.permissions = kind === "super_admin" ? [kind] : []; m.state.user.role = kind === "admin" ? kind : "user";
    expect((await getActorSelectableWarehouses(20)).map(row => row.id)).toEqual([1, 2]);
  });
  it("disabled staff or full administrator and nonexistent actor never leak a warehouse", async () => {
    const m = memory(); m.state.user.isActive = false;
    expect(await getActorSelectableWarehouses(20)).toEqual([]);
    m.state.user.role = "admin"; expect(await getActorSelectableWarehouses(20)).toEqual([]);
    expect(await getActorSelectableWarehouses(999)).toEqual([]);
  });
  it("active assigned role grants are reread; disabled role, scope revocation and module revocation do not fall back", async () => {
    const m = memory(); m.state.user.permissions = [];
    const role = { isActive: true, permissions: ["warehouse_find", "warehouse_scope:2"] }; m.state.roles.push(role);
    expect((await getActorSelectableWarehouses(20)).map(row => row.id)).toEqual([2]);
    role.isActive = false; expect(await getActorSelectableWarehouses(20)).toEqual([]);
    role.isActive = true; role.permissions = ["warehouse_find"]; expect(await getActorSelectableWarehouses(20)).toEqual([]);
    role.permissions = ["warehouse_scope:2"]; expect(await getActorSelectableWarehouses(20)).toEqual([]);
    expect(m.writes).not.toHaveBeenCalled();
  });
  it("direct permission revocation is fresh on the next call", async () => {
    const m = memory(); expect(await getActorSelectableWarehouses(20)).toHaveLength(1);
    m.state.user.permissions = []; expect(await getActorSelectableWarehouses(20)).toEqual([]);
  });
  it("find-only employee can list but real writer authorization is still denied with no privilege mutation", async () => {
    const m = memory(), before = structuredClone(m.state);
    expect(await getActorSelectableWarehouses(20)).toHaveLength(1);
    await expect(authorizeWarehouseCompletion(m.tx, 20, 2, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(m.state).toEqual(before); expect(m.writes).not.toHaveBeenCalled();
  });
  it("warehouse disabled after active list is read raises the real active-warehouse failure", async () => {
    const m = memory();
    const list = async (tx: WarehouseDb) => { const rows = await getSelectableWarehouses(tx); m.state.warehouses[1].isActive = false; return rows; };
    const scoped = createActorSelectableWarehouses({ transaction: run => run(m.tx), list, authorize: authorizeWarehouseCompletion });
    await expect(scoped(20)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
  it("all authorization and listing callbacks share one transaction and preserve the exact public objects", async () => {
    const tx = {} as WarehouseDb, rows: PublicWarehouse[] = [warehouse(1, true), warehouse(2)];
    const list = vi.fn(async passed => { expect(passed).toBe(tx); return rows; });
    const authorize = vi.fn(async (passed, actorId, warehouseId) => { expect(passed).toBe(tx); expect(actorId).toBe(20); if (warehouseId === 1) throw new TRPCError({ code: "FORBIDDEN" }); });
    const transaction = vi.fn(async (run: (tx: WarehouseDb) => Promise<PublicWarehouse[]>) => run(tx));
    const result = await createActorSelectableWarehouses({ transaction, list, authorize })(20);
    expect(result).toEqual([rows[1]]); expect(result[0]).toBe(rows[1]);
    expect(transaction).toHaveBeenCalledTimes(1); expect(list).toHaveBeenCalledTimes(1);
    expect(authorize.mock.calls.map(args => args.length)).toEqual([3, 3]);
  });
  it.each([new Error("DB_UNAVAILABLE"), { code: "FORBIDDEN" }, new TRPCError({ code: "PRECONDITION_FAILED" }), new TRPCError({ code: "INTERNAL_SERVER_ERROR" })])("nonexplicit forbidden errors propagate without partial/all fallback: %j", async error => {
    const tx = {} as WarehouseDb;
    const authorize = vi.fn(async (_tx, _actorId, id) => { if (id === 2) throw error; });
    const scoped = createActorSelectableWarehouses({ transaction: run => run(tx), list: async () => [warehouse(1), warehouse(2)], authorize });
    await expect(scoped(20)).rejects.toBe(error);
  });
  it("transaction/list failures propagate and an empty active list does not guess a default", async () => {
    const error = Error("LIST_DB_FAILURE"), tx = {} as WarehouseDb, authorize = vi.fn(async () => {});
    await expect(createActorSelectableWarehouses({ transaction: run => run(tx), list: async () => { throw error; }, authorize })(20)).rejects.toBe(error);
    await expect(createActorSelectableWarehouses({ transaction: async () => { throw error; }, list: async () => [], authorize })(20)).rejects.toBe(error);
    expect(await createActorSelectableWarehouses({ transaction: run => run(tx), list: async () => [], authorize })(20)).toEqual([]);
    expect(authorize).not.toHaveBeenCalled();
  });
});
