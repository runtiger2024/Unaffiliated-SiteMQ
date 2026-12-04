import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "../drizzle/schema";
const boundary = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("./db", async original => ({ ...await original<typeof import("./db")>(), withTransaction: boundary.transaction }));
import { authorizeWarehouseCompletion } from "./services/warehouseCompletion";
import { getSelectableWarehouses } from "./services/warehouses";
import { createActorSelectableWarehouses, getActorSelectableWarehouses } from "./services/warehouseSelectableScope";

// Same explicit local toolchain/synthetic schema pattern as warehouseRoleSeed.pg17.spec.ts.
// No application URL, TCP listener, production object or provider request is used.
let root = "", tools = "", pool: Pool, db: ReturnType<typeof drizzle>;
const localEnv = { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" };
const pg = (command: string, args: string[]) => execFileSync(join(tools, command), args, { env: localEnv, encoding: "utf8", timeout: 30000 });
async function cleanup() {
  try { if (pool) await pool.end(); }
  finally {
    if (root && existsSync(`${root}/data/postmaster.pid`)) pg("pg_ctl", ["-D", `${root}/data`, "-m", "fast", "-w", "stop"]);
    if (root && existsSync(`${root}/data/postmaster.pid`)) throw Error("OWNED_SCOPE_PG17_STILL_RUNNING_NO_DELETE");
    if (root) { rmSync(root, { recursive: true, force: true }); console.log("SELECTABLE_SCOPE_PG17_CLEANED", root); }
  }
}
function syntheticTable(table: any) {
  const config = getTableConfig(table);
  return `CREATE TABLE public."${config.name}" (${config.columns.map(column => {
    const type = column.getSQLType(), safe = type === "serial" ? "serial" : /^(role|payment_|bank_|invoice_|line_)/.test(type) ? "text" : type;
    return `"${column.name}" ${safe}${column.primary ? " PRIMARY KEY" : ""}`;
  }).join(",")})`;
}
async function snapshot() {
  return (await pool.query(`SELECT jsonb_build_object(
    'users',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM users t),
    'roles',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM admin_roles t),
    'assignments',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM admin_role_assignments t),
    'warehouses',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM warehouses t),
    'activity',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM activity_logs t)
  ) AS value`)).rows[0].value;
}
beforeAll(async () => {
  tools = process.env.PIGGY_LOCAL_PG17_BIN ?? "";
  if (!isAbsolute(tools) || process.env.DATABASE_URL) throw Error("EXPLICIT_LOCAL_PG17_BIN_REQUIRED_NO_DATABASE_URL");
  for (const name of ["initdb", "pg_ctl", "postgres"]) { const file = join(tools, name); if (!statSync(file).isFile()) throw Error("REGULAR_LOCAL_PG_BINARY_REQUIRED"); accessSync(file, constants.X_OK); }
  expect(pg("postgres", ["--version"]).trim()).toMatch(/^postgres \(PostgreSQL\) 17\./);
  root = mkdtempSync(join(tmpdir(), "piggy-selectable-scope-pg17-"));
  try {
    mkdirSync(`${root}/socket`, { mode: 0o700 });
    pg("initdb", ["-D", `${root}/data`, "-U", "ubuntu", "-A", "trust", "--no-locale", "--encoding=UTF8"]);
    pg("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/postgres.log`, "-o", `-k ${root}/socket -p 55467 -c listen_addresses=''`, "-w", "start"]);
    pool = new Pool({ host: `${root}/socket`, port: 55467, user: "ubuntu", database: "postgres", max: 8, connectionTimeoutMillis: 2000 });
    expect((await pool.query("SHOW listen_addresses")).rows[0].listen_addresses).toBe("");
    expect((await pool.query("SHOW server_version")).rows[0].server_version).toMatch(/^17\./);
    db = drizzle(pool); boundary.transaction.mockImplementation(run => db.transaction(run));
    for (const table of [schema.users, schema.adminRoles, schema.adminRoleAssignments, schema.warehouses, schema.activityLogs]) await pool.query(syntheticTable(table));
    console.log("SELECTABLE_SCOPE_PG17_ISOLATED", JSON.stringify({ root, version: (await pool.query("SHOW server_version")).rows[0].server_version, socketOnly: true, syntheticOnly: true, providerRequests: 0 }));
  } catch (error) { await cleanup(); root = ""; throw error; }
}, 30000);
afterAll(cleanup, 30000);
beforeEach(async () => {
  boundary.transaction.mockClear();
  await pool.query(`TRUNCATE users,admin_roles,admin_role_assignments,warehouses,activity_logs RESTART IDENTITY;
    INSERT INTO users(id,role,"isActive",permissions) VALUES
      (20,'user',true,'["warehouse_find","warehouse_scope:2"]'),(30,'admin',true,'[]');
    INSERT INTO warehouses(id,code,name,recipient,phone,"postalCode",address,"isDefault","isActive") VALUES
      (1,'A-DEFAULT','合成預設倉','預設收件人','000-1','001','synthetic-address-1',true,true),
      (2,'B-SCOPED','合成授權倉','授權收件人','000-2','002','synthetic-address-2',false,true),
      (3,'C-OFF','合成停用倉','停用收件人','000-3','003','synthetic-address-3',false,false)`);
});
describe("actual socket-only PostgreSQL17 selectable warehouse persisted scope", () => {
  it("two active warehouses/scope one/nonmatching default retains the full public shape with no writes", async () => {
    const before = await snapshot();
    expect(await getActorSelectableWarehouses(20)).toEqual([{ id: 2, code: "B-SCOPED", name: "合成授權倉", recipient: "授權收件人", phone: "000-2", postalCode: "002", address: "synthetic-address-2", isDefault: false }]);
    expect(boundary.transaction).toHaveBeenCalledTimes(1); expect(await snapshot()).toEqual(before);
  });
  it.each(["warehouse_find", "warehouse_scan", "packages"])("persisted %s plus scope remains readable", async permission => {
    await pool.query('UPDATE users SET permissions=$1 WHERE id=20', [JSON.stringify([permission, "warehouse_scope:2"])]);
    expect((await getActorSelectableWarehouses(20)).map(row => row.id)).toEqual([2]);
  });
  it("multiple scope then no scope and permission revocation never fall back to default/all", async () => {
    await pool.query(`UPDATE users SET permissions='["warehouse_find","warehouse_scope:1","warehouse_scope:2"]' WHERE id=20`);
    expect((await getActorSelectableWarehouses(20)).map(row => row.id)).toEqual([1, 2]);
    await pool.query(`UPDATE users SET permissions='["warehouse_find"]' WHERE id=20`);
    expect(await getActorSelectableWarehouses(20)).toEqual([]);
    await pool.query(`UPDATE users SET permissions='["warehouse_scope:2"]' WHERE id=20`);
    expect(await getActorSelectableWarehouses(20)).toEqual([]);
  });
  it("persisted active role scope is fresh after role disable, assignment removal and permission revocation", async () => {
    await pool.query(`UPDATE users SET permissions='[]' WHERE id=20;
      INSERT INTO admin_roles(id,permissions,"isActive") VALUES(10,'["warehouse_find","warehouse_scope:2"]',true);
      INSERT INTO admin_role_assignments("userId","roleId") VALUES(20,10)`);
    expect((await getActorSelectableWarehouses(20)).map(row => row.id)).toEqual([2]);
    await pool.query('UPDATE admin_roles SET "isActive"=false WHERE id=10');
    expect(await getActorSelectableWarehouses(20)).toEqual([]);
    await pool.query('UPDATE admin_roles SET "isActive"=true WHERE id=10');
    expect(await getActorSelectableWarehouses(20)).toHaveLength(1);
    await pool.query(`UPDATE admin_roles SET permissions='["warehouse_find"]' WHERE id=10`);
    expect(await getActorSelectableWarehouses(20)).toEqual([]);
    await pool.query(`UPDATE admin_roles SET permissions='["warehouse_find","warehouse_scope:2"]' WHERE id=10; DELETE FROM admin_role_assignments WHERE "userId"=20`);
    expect(await getActorSelectableWarehouses(20)).toEqual([]);
  });
  it("admin and active assigned super_admin retain all active; disabled actor/role never bypasses", async () => {
    expect((await getActorSelectableWarehouses(30)).map(row => row.id)).toEqual([1, 2]);
    await pool.query(`UPDATE users SET permissions='[]' WHERE id=20; INSERT INTO admin_roles(id,permissions,"isActive") VALUES(10,'["super_admin"]',true); INSERT INTO admin_role_assignments("userId","roleId") VALUES(20,10)`);
    expect((await getActorSelectableWarehouses(20)).map(row => row.id)).toEqual([1, 2]);
    await pool.query('UPDATE admin_roles SET "isActive"=false WHERE id=10'); expect(await getActorSelectableWarehouses(20)).toEqual([]);
    await pool.query('UPDATE users SET "isActive"=false WHERE id IN (20,30)');
    expect(await getActorSelectableWarehouses(20)).toEqual([]); expect(await getActorSelectableWarehouses(30)).toEqual([]);
    expect(await getActorSelectableWarehouses(999)).toEqual([]);
  });
  it("find-only listing never upgrades writer authorization or changes persisted grants", async () => {
    const before = await snapshot(); expect(await getActorSelectableWarehouses(20)).toHaveLength(1);
    await expect(db.transaction(tx => authorizeWarehouseCompletion(tx, 20, 2, true))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await snapshot()).toEqual(before);
  });
  it("warehouse disabled between list and authorization propagates active-warehouse failure", async () => {
    const scoped = createActorSelectableWarehouses({ transaction: run => db.transaction(run), list: async tx => {
      const rows = await getSelectableWarehouses(tx);
      await pool.query('UPDATE warehouses SET "isActive"=false WHERE id=2'); return rows;
    }, authorize: authorizeWarehouseCompletion });
    await expect(scoped(20)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });
  it("real database failure surfaces rather than returning partial/all warehouses", async () => {
    await pool.query('ALTER TABLE admin_roles RENAME TO synthetic_unavailable_roles');
    try { await expect(getActorSelectableWarehouses(20)).rejects.toThrow(); }
    finally { await pool.query('ALTER TABLE synthetic_unavailable_roles RENAME TO admin_roles'); }
  });
  it("shared user/role/warehouse locks serialize revocation until the listing transaction ends", async () => {
    await pool.query(`UPDATE users SET permissions='[]' WHERE id=20; INSERT INTO admin_roles(id,permissions,"isActive") VALUES(10,'["warehouse_find","warehouse_scope:2"]',true); INSERT INTO admin_role_assignments("userId","roleId") VALUES(20,10)`);
    await db.transaction(async tx => {
      const scoped = createActorSelectableWarehouses({ transaction: run => run(tx), list: getSelectableWarehouses, authorize: authorizeWarehouseCompletion });
      expect((await scoped(20)).map(row => row.id)).toEqual([2]);
      const contender = await pool.connect();
      try {
        for (const statement of [
          'UPDATE users SET "isActive"=false WHERE id=20',
          'UPDATE admin_roles SET "isActive"=false WHERE id=10',
          'UPDATE admin_role_assignments SET "roleId"=11 WHERE "userId"=20',
          'UPDATE warehouses SET "isActive"=false WHERE id=2',
        ]) {
          await contender.query("BEGIN"); await contender.query("SET LOCAL lock_timeout='100ms'");
          try { await expect(contender.query(statement)).rejects.toMatchObject({ code: "55P03" }); }
          finally { await contender.query("ROLLBACK"); }
        }
      } finally { contender.release(); }
    });
    await pool.query('UPDATE admin_roles SET "isActive"=false WHERE id=10'); expect(await getActorSelectableWarehouses(20)).toEqual([]);
  });
});
