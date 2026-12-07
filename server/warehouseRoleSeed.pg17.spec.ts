import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "../drizzle/schema";
const h = vi.hoisted(() => ({ db: vi.fn() }));
vi.mock("./db", async original => ({ ...await original<typeof import("./db")>(), getDb: h.db }));
vi.mock("./_core/env", async original => ({ ENV: { ...(await original<any>()).ENV, adminEmail: "" } }));
import { warehouseRouter } from "./routers/warehouse";
import { seedWarehouseRole } from "./services/warehouseRoleSeed";
import { provisionWarehouseAccount } from "./services/warehouseAccountProvisioning";
let root = "", tools = "", pool: Pool, db: ReturnType<typeof drizzle>;
const connectedClients = new Set<any>();
const localEnv = { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" };
const pg = (command: string, args: string[]) => execFileSync(join(tools, command), args, { env: localEnv, encoding: "utf8", timeout: 30000 });
async function cleanup() {
  try {
    if (pool) {
      // Pool removal precedes the underlying Client end event in pg 8.x.
      // Register before end(), then drain every owned socket before pg_ctl stop.
      const ended = Array.from(connectedClients, client => client.connection.stream.destroyed
        ? Promise.resolve() : new Promise<void>(resolve => client.once("end", resolve)));
      await pool.end(); await Promise.all(ended);
    }
  }
  finally {
    if (root && existsSync(`${root}/data/postmaster.pid`)) pg("pg_ctl", ["-D", `${root}/data`, "-m", "fast", "-w", "stop"]);
    if (root && existsSync(`${root}/data/postmaster.pid`)) throw Error("OWNED_PG17_STILL_RUNNING_NO_DELETE");
    if (root) { rmSync(root, { recursive: true, force: true }); console.log("ROLE_SEED_PG17_CLEANED", root); }
  }
}
function syntheticTable(table: any) {
  const config = getTableConfig(table);
  return `CREATE TABLE public."${config.name}" (${config.columns.map(column => {
    const type = column.getSQLType();
    const safe = type === "serial" ? "serial" : /^(role|payment_|bank_|invoice_|line_)/.test(type) ? "text" : type;
    return `"${column.name}" ${safe}${column.primary ? " PRIMARY KEY" : ""}`;
  }).join(",")})`;
}
const caller = (id: number, role = "admin") => warehouseRouter.createCaller({ user: { id, role, email: null }, req: { headers: {} }, res: {} } as any);
const employeeInput = () => ({ account: "synthetic-new-worker", name: "合成倉庫員工", password: crypto.randomBytes(24).toString("base64url"), warehouseIds: [1] });
beforeAll(async () => {
  tools = process.env.PIGGY_LOCAL_PG17_BIN ?? "";
  if (!isAbsolute(tools) || process.env.DATABASE_URL) throw Error("EXPLICIT_LOCAL_PG17_BIN_REQUIRED_NO_DATABASE_URL");
  for (const name of ["initdb", "pg_ctl", "postgres"]) { const file = join(tools, name); if (!statSync(file).isFile()) throw Error("REGULAR_LOCAL_PG_BINARY_REQUIRED"); accessSync(file, constants.X_OK); }
  expect(pg("postgres", ["--version"]).trim()).toMatch(/^postgres \(PostgreSQL\) 17\./);
  root = mkdtempSync(join(tmpdir(), "piggy-role-seed-pg17-"));
  try {
    mkdirSync(`${root}/socket`, { mode: 0o700 });
    pg("initdb", ["-D", `${root}/data`, "-U", "ubuntu", "-A", "trust", "--no-locale", "--encoding=UTF8"]);
    pg("pg_ctl", ["-D", `${root}/data`, "-l", `${root}/postgres.log`, "-o", `-k ${root}/socket -p 55461 -c listen_addresses=''`, "-w", "start"]);
    pool = new Pool({ host: `${root}/socket`, port: 55461, user: "ubuntu", database: "postgres", max: 12, connectionTimeoutMillis: 2000 });
    pool.on("connect", client => connectedClients.add(client));
    expect((await pool.query("SHOW listen_addresses")).rows[0].listen_addresses).toBe("");
    expect((await pool.query("SHOW server_version")).rows[0].server_version).toMatch(/^17\./);
    db = drizzle(pool); h.db.mockResolvedValue(db);
    for (const table of [schema.users, schema.adminRoles, schema.adminRoleAssignments, schema.activityLogs, schema.warehouses]) await pool.query(syntheticTable(table));
    await pool.query(`ALTER TABLE public.admin_roles ADD CONSTRAINT admin_roles_name_unique UNIQUE(name), ALTER COLUMN "createdAt" SET DEFAULT now(), ALTER COLUMN "updatedAt" SET DEFAULT now();
      ALTER TABLE public.activity_logs ALTER COLUMN "createdAt" SET DEFAULT now();
      ALTER TABLE public.users ALTER COLUMN "createdAt" SET DEFAULT now(), ALTER COLUMN "updatedAt" SET DEFAULT now(), ALTER COLUMN "lastSignedIn" SET DEFAULT now();
      CREATE UNIQUE INDEX synthetic_users_member_unique ON public.users("memberNo"); CREATE UNIQUE INDEX synthetic_users_open_unique ON public.users("openId");`);
    console.log("ROLE_SEED_PG17_ISOLATED", JSON.stringify({ root, version: (await pool.query("SHOW server_version")).rows[0].server_version, socketOnly: true, syntheticOnly: true, providerRequests: 0 }));
  } catch (error) { await cleanup(); root = ""; throw error; }
}, 30000);
afterAll(cleanup, 30000);
beforeEach(async () => {
  h.db.mockResolvedValue(db);
  await pool.query(`DROP TRIGGER IF EXISTS synthetic_fail_seed_audit ON public.activity_logs;
    TRUNCATE public.users,public.admin_roles,public.admin_role_assignments,public.activity_logs,public.warehouses RESTART IDENTITY;
    INSERT INTO public.users(id,role,"isActive",permissions,"openId","memberNo","piggyId",name) VALUES
    (1,'admin',true,'[]','synthetic:admin:1','RP9000001','synthetic-admin-1','管理員一'),
    (2,'admin',true,'[]','synthetic:admin:2','RP9000002','synthetic-admin-2','管理員二'),
    (3,'user',true,'["users","roles"]','synthetic:delegated','RP9000003',null,'委派職務'),
    (4,'user',true,'[]','synthetic:ordinary','RP9000004',null,'一般會員'),
    (5,'admin',false,'[]','synthetic:inactive','RP9000005',null,'停用管理員'),
    (9,'user',true,'[]','synthetic:legacy:no-rp',null,'runpiggy','舊帳號');
    INSERT INTO public.warehouses(id,code,name,"isActive") VALUES(1,'SYNTH','合成倉',true),(2,'OFF','合成停用倉',false);
    SELECT setval(pg_get_serial_sequence('public.users','id'),10);`);
});
describe("actual socket-only PostgreSQL17 role seeding and employee provisioning", () => {
  it("same name preserves every setting, permissions, assignment and both timestamps without audit writes", async () => {
    await pool.query(`INSERT INTO public.admin_roles(id,name,description,permissions,"isActive","isSystem","createdAt","updatedAt") VALUES(2,'倉庫員工','自訂原職務','["warehouse_scan","packages","warehouse_find","warehouse_scope:1","warehouses"]',true,false,'2020-01-01','2021-02-03'); INSERT INTO public.admin_role_assignments("userId","roleId") VALUES(9,2)`);
    const before = (await pool.query("SELECT row_to_json(r) value FROM public.admin_roles r")).rows;
    for (let i = 0; i < 3; i++) expect(await caller(1).seedWarehouseRole()).toMatchObject({ roleId: 2, created: false, reused: true, isActive: true });
    expect((await pool.query("SELECT row_to_json(r) value FROM public.admin_roles r")).rows).toEqual(before);
    expect((await pool.query("SELECT * FROM public.activity_logs")).rowCount).toBe(0);
    expect((await pool.query('SELECT "userId","roleId" FROM public.admin_role_assignments')).rows).toEqual([{ userId: 9, roleId: 2 }]);
  });
  it("inactive same-name role is reused inactive, never silently reactivated or normalized", async () => {
    await pool.query(`INSERT INTO public.admin_roles(name,description,permissions,"isActive","isSystem") VALUES('倉庫員工','原設定','["packages","warehouse_scope:1"]',false,true)`);
    const before = (await pool.query("SELECT row_to_json(r) value FROM public.admin_roles r")).rows;
    const result = await caller(1).seedWarehouseRole(); expect(result).toMatchObject({ reused: true, isActive: false }); expect(result.message).toContain("已停用");
    expect((await pool.query("SELECT row_to_json(r) value FROM public.admin_roles r")).rows).toEqual(before); expect((await pool.query("SELECT * FROM public.activity_logs")).rowCount).toBe(0);
  });
  it("missing role creates only scan/find; no global packages, wildcard scope, assignment or user mutation", async () => {
    const beforeUsers = (await pool.query("SELECT row_to_json(u) value FROM public.users u ORDER BY id")).rows;
    const result = await caller(1).seedWarehouseRole(); expect(result).toMatchObject({ created: true, reused: false });
    const role = (await pool.query("SELECT * FROM public.admin_roles")).rows[0]; expect(role.permissions).toEqual(["warehouse_scan", "warehouse_find"]); expect(role.isActive).toBe(true);
    expect((await pool.query("SELECT * FROM public.admin_role_assignments")).rowCount).toBe(0); expect((await pool.query("SELECT row_to_json(u) value FROM public.users u ORDER BY id")).rows).toEqual(beforeUsers);
    expect((await pool.query("SELECT action,details FROM public.activity_logs")).rows).toEqual([{ action: "SEED_WAREHOUSE_ROLE", details: JSON.stringify({ roleName: "倉庫員工", permissions: ["warehouse_scan", "warehouse_find"], created: true }) }]);
  });
  it("12 concurrent clicks across two full admins create one row and exactly one meaningful audit", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, (_, index) => caller(index % 2 + 1).seedWarehouseRole()));
    expect(new Set(results.map(result => result.roleId)).size).toBe(1); expect(results.filter(result => result.created)).toHaveLength(1);
    expect((await pool.query("SELECT * FROM public.admin_roles")).rowCount).toBe(1); expect((await pool.query("SELECT * FROM public.activity_logs")).rowCount).toBe(1);
    const before = (await pool.query("SELECT row_to_json(r) value FROM public.admin_roles r")).rows;
    await caller(2).seedWarehouseRole(); expect((await pool.query("SELECT row_to_json(r) value FROM public.admin_roles r")).rows).toEqual(before); expect((await pool.query("SELECT * FROM public.activity_logs")).rowCount).toBe(1);
  });
  it("normal role creator wins after seed's missing read; ON CONFLICT preserves winner without audit or rewrite", async () => {
    h.db.mockResolvedValue({ transaction: (run: any) => db.transaction(async tx => {
      const guarded = new Proxy(tx, { get(target, key) {
        if (key === "insert") return (table: any) => {
          const real = target.insert(table);
          if (table !== schema.adminRoles) return real;
          return { values: (data: any) => ({ onConflictDoNothing: (conflict: any) => ({ returning: async () => {
            // Separate connection models a concurrent generic creator between SELECT and INSERT.
            await pool.query(`INSERT INTO public.admin_roles(name,description,permissions,"isActive","isSystem") VALUES('倉庫員工','另一建立程序原設定','["packages","warehouses","warehouse_scope:1"]',false,true)`);
            return real.values(data).onConflictDoNothing(conflict).returning();
          } }) }) };
        };
        const value = Reflect.get(target, key); return typeof value === "function" ? value.bind(target) : value;
      } });
      return run(guarded);
    }) });
    expect(await caller(1).seedWarehouseRole()).toMatchObject({ reused: true, created: false, isActive: false });
    expect((await pool.query("SELECT description,permissions,\"isActive\",\"isSystem\" FROM public.admin_roles")).rows).toEqual([{ description: "另一建立程序原設定", permissions: ["packages","warehouses","warehouse_scope:1"], isActive: false, isSystem: true }]);
    expect((await pool.query("SELECT * FROM public.activity_logs")).rowCount).toBe(0);
  });
  it.each([3,4,5])("nonfull or inactive actor %s is denied, including forged stale admin context, with no writes", async id => {
    await expect(caller(id, "admin").seedWarehouseRole()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await pool.query("SELECT * FROM public.admin_roles")).rowCount).toBe(0); expect((await pool.query("SELECT * FROM public.activity_logs")).rowCount).toBe(0);
  });
  it("delegated assigned roles/users never seed; inactive super_admin role never authorizes", async () => {
    await pool.query(`INSERT INTO public.admin_roles(id,name,permissions,"isActive") VALUES(10,'委派管理','["users","roles"]',true),(11,'停用全管','["super_admin"]',false); INSERT INTO public.admin_role_assignments("userId","roleId") VALUES(4,10),(4,11)`);
    await expect(caller(4, "user").seedWarehouseRole()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await pool.query("SELECT * FROM public.admin_roles WHERE name='倉庫員工'")).rowCount).toBe(0); expect((await pool.query("SELECT * FROM public.activity_logs")).rowCount).toBe(0);
  });
  it("active assigned super_admin remains an existing full administrator", async () => {
    await pool.query(`INSERT INTO public.admin_roles(id,name,permissions,"isActive") VALUES(10,'既有全管','["super_admin"]',true); INSERT INTO public.admin_role_assignments("userId","roleId") VALUES(4,10)`);
    expect(await caller(4, "user").seedWarehouseRole()).toMatchObject({ created: true });
  });
  it("unauthenticated caller cannot seed", async () => {
    await expect(warehouseRouter.createCaller({ user: null, req: {}, res: {} } as any).seedWarehouseRole()).rejects.toMatchObject({ code: "UNAUTHORIZED" }); expect((await pool.query("SELECT * FROM public.admin_roles")).rowCount).toBe(0);
  });
  it("audit failure atomically rolls back role insert and does not expose database details", async () => {
    await pool.query(`CREATE OR REPLACE FUNCTION synthetic_fail_seed_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_SQL_PRIVATE_DETAIL'; END $$; CREATE TRIGGER synthetic_fail_seed_audit BEFORE INSERT ON public.activity_logs FOR EACH ROW EXECUTE FUNCTION synthetic_fail_seed_audit()`);
    await expect(caller(1).seedWarehouseRole()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: "角色建立結果尚未確認，請重新載入角色列表後再試" });
    expect((await pool.query("SELECT * FROM public.admin_roles")).rowCount).toBe(0); expect((await pool.query("SELECT * FROM public.activity_logs")).rowCount).toBe(0);
  });
  it("DB unavailable fails safely", async () => { h.db.mockResolvedValue(null); await expect(seedWarehouseRole(1)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" }); });
  it("new employee needs no RP input, generates RP with minimal scoped grants and leaves legacy noRP untouched", async () => {
    const before = (await pool.query("SELECT row_to_json(u) value FROM public.users u WHERE id=9")).rows;
    const input = employeeInput(); const result = await provisionWarehouseAccount(1, input); expect(result.memberNo).toMatch(/^RP[0-9]+$/); expect(result.reusedIdentity).toBe(false);
    const created = (await pool.query("SELECT * FROM public.users WHERE id=$1", [result.id])).rows[0]; expect(created.role).toBe("user"); expect(created.permissions).toEqual(["warehouse_scan","warehouse_find","warehouse_scope:1"]); expect(await bcrypt.compare(input.password, created.passwordHash)).toBe(true);
    expect((await pool.query("SELECT row_to_json(u) value FROM public.users u WHERE id=9")).rows).toEqual(before);
    expect(JSON.stringify(result)).not.toContain(input.password); const audit = JSON.stringify((await pool.query("SELECT * FROM public.activity_logs")).rows); expect(audit).not.toContain(input.password); expect(audit).not.toContain(created.passwordHash);
  });
  it("existing member provisioning updates one identity, preserves RP and other permissions; nonexistent id never falls back", async () => {
    await pool.query(`UPDATE public.users SET permissions='["packages","warehouse_scope:8"]' WHERE id=4`);
    const result = await provisionWarehouseAccount(1, { ...employeeInput(), existingUserId: 4 }); expect(result).toMatchObject({ id: 4, memberNo: "RP9000004", reusedIdentity: true });
    const user = (await pool.query("SELECT * FROM public.users WHERE id=4")).rows[0]; expect(user.openId).toBe("synthetic:ordinary"); expect(user.permissions).toEqual(["packages","warehouse_scope:8","warehouse_scan","warehouse_find","warehouse_scope:1"]);
    const count = (await pool.query("SELECT count(*)::int n FROM public.users")).rows[0].n;
    await expect(provisionWarehouseAccount(1, { ...employeeInput(), account: "synthetic-nonexistent", existingUserId: 999 })).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect((await pool.query("SELECT count(*)::int n FROM public.users")).rows[0].n).toBe(count);
  });
  it("invalid scope, account collision and delegated manager cannot create employees", async () => {
    await expect(provisionWarehouseAccount(1, { ...employeeInput(), warehouseIds: [2] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(provisionWarehouseAccount(1, { ...employeeInput(), account: "runpiggy" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(provisionWarehouseAccount(3, employeeInput())).rejects.toMatchObject({ code: "FORBIDDEN" }); expect((await pool.query("SELECT * FROM public.activity_logs")).rowCount).toBe(0);
  });
});
