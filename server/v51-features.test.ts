/**
 * Tests for V51 features:
 * - admin.users.exportData (admin can export user data as CSV)
 * - emailPasswordLogin rate limiting with remaining attempts message
 * - LINE push notification for new shipments (admin users with LINE bound)
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { users, adminRoleAssignments } from "../drizzle/schema";

// Synthetic DB only: no Pool, connection URL, provider, wallet/master activation,
// permission bypass, or mocked security route. Exact current db.ts declarations
// run with getDb as their sole DB seam (lexical getDb cannot be spied on).
type ReadStep = { table: unknown; fields: string[] | null; condition?: unknown; limit?: number; rows: any[] };
const fixture = vi.hoisted(() => ({ steps: [] as ReadStep[], reads: [] as ReadStep[] }));
vi.mock("./db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./db")>();
  const { readFileSync } = await import("node:fs");
  const ts = await import("typescript");
  const orm = await import("drizzle-orm");
  const schema = await import("../drizzle/schema");
  const { PgDialect: Dialect } = await import("drizzle-orm/pg-core");
  const dialect = new Dialect();
  const syntheticDb = {
    select(fields?: Record<string, unknown>) {
      let table: unknown, condition: unknown, limit: number | undefined;
      const execute = () => {
        const step = fixture.steps.shift();
        if (!step) throw new Error("V51_UNPLANNED_SYNTHETIC_READ");
        const fieldNames = fields ? Object.keys(fields).sort() : null;
        expect(table).toBe(step.table);
        expect(fieldNames).toEqual(step.fields?.slice().sort() ?? null);
        for (const [key, column] of Object.entries(fields ?? {})) expect(column).toBe((table as any)[key]);
        expect(condition ? dialect.sqlToQuery(condition as any) : null)
          .toEqual(step.condition ? dialect.sqlToQuery(step.condition as any) : null);
        expect(limit).toBe(step.limit);
        fixture.reads.push(step);
        return step.rows;
      };
      const query = {
        from(value: unknown) { table = value; return query; },
        where(value: unknown) { condition = value; return query; },
        limit(value: number) { limit = value; return query; },
        then(resolve: (rows: any[]) => unknown, reject: (error: unknown) => unknown) {
          return Promise.resolve().then(execute).then(resolve, reject);
        },
      };
      return query;
    },
  };
  const getDb = vi.fn(async () => syntheticDb);
  const source = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
  const parsed = ts.createSourceFile("db.ts", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const names = ["getUserById", "getUserByEmail", "getUserByPasswordEmail", "getUserAdminRoles", "getUserPermissions", "getAdminUsersWithLine"];
  const declarations = names.map(name => {
    const nodes = parsed.statements.filter(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
    if (nodes.length !== 1) throw new Error(`V51_CURRENT_DB_DECLARATION_MISSING:${name}`);
    return nodes[0].getText(parsed).replace(/^export\s+/, "");
  }).join("\n");
  const code = ts.transpileModule(declarations, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  // This ENV object is a literal fixture, not a change to process.env or real ENV.
  const realReaders = new Function("getDb", "users", "adminRoleAssignments", "adminRoles", "ENV", "eq", "and", "sql", "inArray", "isNotNull", `${code}\nreturn {${names.join(",")}};`)(
    getDb, schema.users, schema.adminRoleAssignments, schema.adminRoles,
    { adminEmail: "v51-owner@example.test" }, orm.eq, orm.and, orm.sql, orm.inArray, orm.isNotNull,
  );
  return { ...actual, getDb, ...realReaders };
});

beforeEach(() => { fixture.steps.length = 0; fixture.reads.length = 0; });
function planRead(step: ReadStep) { fixture.steps.push(step); }
function expectReadsComplete(count: number) {
  expect(fixture.steps).toHaveLength(0);
  expect(fixture.reads).toHaveLength(count);
}

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createGuestContext(): TrpcContext {
  return {
    user: null,
    req: {
      protocol: "https",
      headers: {},
      ip: "127.0.0.1",
      socket: { remoteAddress: "127.0.0.1" },
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

function createUserContext(overrides?: Partial<AuthenticatedUser>): TrpcContext {
  const user: AuthenticatedUser = {
    id: 999,
    openId: "test-user-open-id",
    email: "testuser@example.com",
    name: "Test User",
    loginMethod: "email",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    ...overrides,
  };
  return {
    user,
    req: {
      protocol: "https",
      headers: {},
      ip: "127.0.0.1",
      socket: { remoteAddress: "127.0.0.1" },
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
      cookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
}

function createAdminContext(overrides?: Partial<AuthenticatedUser>): TrpcContext {
  return createUserContext({ id: 1, role: "admin", email: "admin@example.com", name: "Admin", ...overrides });
}

// ─── admin.users.exportData ───
describe("admin.users.exportData", () => {
  it("requires admin role", async () => {
    const ctx = createUserContext();
    // Original permission negative: real reader sees this same member, no roles.
    planRead({ table: users, fields: null, condition: eq(users.id, 999), limit: 1, rows: [{ ...ctx.user, permissions: [] }] });
    planRead({ table: adminRoleAssignments, fields: null, condition: eq(adminRoleAssignments.userId, 999), rows: [] });
    const caller = appRouter.createCaller(ctx);
    const result = caller.admin.users.exportData({ id: 999 });
    await expect(result).rejects.toThrow();
    await expect(result).rejects.toMatchObject({ code: "FORBIDDEN" });
    expectReadsComplete(2);
  });

  it("requires authentication (guest cannot export)", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.exportData({ id: 999 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" }); // Same rejection, not a DB error.
    expectReadsComplete(0);
  });

  it("returns not found for non-existent user", async () => {
    const ctx = createAdminContext({ id: 1 });
    planRead({ table: users, fields: null, condition: eq(users.id, 999999), limit: 1, rows: [] });
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.admin.users.exportData({ id: 999999 })
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "用戶不存在" });
    expectReadsComplete(1); // No shipment/transaction export on missing member.
  });
});

// ─── Rate limiter: checkRateLimit ───
describe("checkRateLimit (rate limiter utility)", () => {
  it("allows requests within the limit", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test:${Date.now()}:${Math.random()}`;
    const result1 = checkRateLimit(key, 3, 60_000);
    expect(result1.allowed).toBe(true);
    expect(result1.remaining).toBe(2);

    const result2 = checkRateLimit(key, 3, 60_000);
    expect(result2.allowed).toBe(true);
    expect(result2.remaining).toBe(1);

    const result3 = checkRateLimit(key, 3, 60_000);
    expect(result3.allowed).toBe(true);
    expect(result3.remaining).toBe(0);
  });

  it("blocks requests exceeding the limit", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test:block:${Date.now()}:${Math.random()}`;
    // Use up all 2 attempts
    checkRateLimit(key, 2, 60_000);
    checkRateLimit(key, 2, 60_000);
    // 3rd should be blocked
    const result = checkRateLimit(key, 2, 60_000);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("resets after the window expires", async () => {
    const { checkRateLimit } = await import("./_core/rateLimiter");
    const key = `test:reset:${Date.now()}:${Math.random()}`;
    // Use up all attempts with a very short window (1ms)
    checkRateLimit(key, 1, 1);
    checkRateLimit(key, 1, 1);
    // Wait for window to expire
    await new Promise(r => setTimeout(r, 10));
    // Should be allowed again
    const result = checkRateLimit(key, 1, 1);
    expect(result.allowed).toBe(true);
  });
});

// ─── emailPasswordLogin: rate limit message ───
describe("emailPasswordLogin rate limit error message", () => {
  it("returns UNAUTHORIZED for wrong password with remaining attempts in message", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    // Use a non-existent email to get NOT_FOUND (not rate limit)
    // Current password identity lookup fails closed before contact-email help.
    planRead({ table: users, fields: null, condition: and(sql`LOWER(BTRIM(${users.email})) = ${"nonexistent-xyz-v51@example.com"}`, sql`${users.passwordHash} IS NOT NULL AND ${users.passwordHash} <> ''`), limit: 2, rows: [] });
    planRead({ table: users, fields: null, condition: sql`LOWER(${users.email}) = ${"nonexistent-xyz-v51@example.com"}`, limit: 1, rows: [] });
    await expect(
      caller.public.emailPasswordLogin({
        email: "nonexistent-xyz-v51@example.com",
        password: "wrongpassword",
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "此 Email 尚未註冊，請先建立帳號" });
    // Preserve the original absent-email branch, additionally reach the safety
    // contract named by this case with a valid, public synthetic bcrypt vector.
    const email = "v51-password-fixture@example.test";
    const row = { id: 999, openId: "email:v51-fixture", email, loginMethod: "email", isActive: true, passwordHash: "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy" };
    // A distinct synthetic IP isolates the original five-attempt password vector
    // from the preceding absent-email attempt; the real IP limiter stays active.
    const passwordCtx = createGuestContext();
    passwordCtx.req = { ...passwordCtx.req, ip: "192.0.2.51" } as TrpcContext["req"];
    const passwordCaller = appRouter.createCaller(passwordCtx);
    for (let attempt = 1; attempt <= 6; attempt++) {
      if (attempt <= 5) planRead({ table: users, fields: null, condition: and(sql`LOWER(BTRIM(${users.email})) = ${email}`, sql`${users.passwordHash} IS NOT NULL AND ${users.passwordHash} <> ''`), limit: 2, rows: [row] });
      const result = passwordCaller.public.emailPasswordLogin({ email, password: "wrongpassword" });
      await expect(result).rejects.toMatchObject({ code: attempt <= 5 ? "UNAUTHORIZED" : "TOO_MANY_REQUESTS" });
      await expect(result).rejects.toThrow(attempt < 5 ? `還有 ${5 - attempt} 次嘗試機會` : attempt === 5 ? "已達到最大嘗試次數" : "登入嘗試次數過多");
    }
    expect(ctx.res.cookie).not.toHaveBeenCalled();
    expect(passwordCtx.res.cookie).not.toHaveBeenCalled();
    expectReadsComplete(7);
  });

  it("rejects invalid email format", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.public.emailPasswordLogin({
        email: "not-an-email",
        password: "somepassword",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expectReadsComplete(0);
    expect(ctx.res.cookie).not.toHaveBeenCalled();
  });

  it("rejects empty password", async () => {
    const ctx = createGuestContext();
    const caller = appRouter.createCaller(ctx);
    await expect(
      caller.public.emailPasswordLogin({
        email: "test@example.com",
        password: "",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expectReadsComplete(0);
    expect(ctx.res.cookie).not.toHaveBeenCalled();
  });
});

// ─── getAdminUsersWithLine (db helper) ───
describe("getAdminUsersWithLine (db helper)", () => {
  it("returns an array (may be empty if no admin has LINE bound)", async () => {
    const { getAdminUsersWithLine } = await import("./db");
    const first = { id: 1, name: "Admin", lineUserId: "U-v51-admin" };
    const owner = { id: 2, name: "Owner", lineUserId: "U-v51-owner" };
    const staff = { id: 3, name: "Staff", lineUserId: "U-v51-staff" };
    // Real WHERE predicates must request only privileged, non-null LINE IDs.
    // Empty IDs still reach the real final filter; duplicates reach real dedupe.
    planRead({ table: users, fields: ["id", "name", "lineUserId"], condition: and(eq(users.role, "admin"), isNotNull(users.lineUserId)), rows: [first, { id: 4, name: "Empty admin", lineUserId: "" }] });
    planRead({ table: users, fields: ["id", "name", "lineUserId"], condition: and(eq(users.email, "v51-owner@example.test"), isNotNull(users.lineUserId)), rows: [owner, first] });
    planRead({ table: adminRoleAssignments, fields: ["userId"], rows: [{ userId: 3 }, { userId: 1 }, { userId: 3 }, { userId: 5 }] });
    planRead({ table: users, fields: ["id", "name", "lineUserId"], condition: and(inArray(users.id, [3, 1, 5]), isNotNull(users.lineUserId)), rows: [staff, first, { id: 5, name: "Empty staff", lineUserId: "" }] });
    const result = await getAdminUsersWithLine();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toEqual([first, owner, staff]);
    expectReadsComplete(4);
    // Each item should have lineUserId and id
    for (const admin of result) {
      expect(typeof admin.id).toBe("number");
      expect(typeof admin.lineUserId).toBe("string");
      expect(admin.lineUserId.length).toBeGreaterThan(0);
    }
    // The original empty-audience branch remains inside the same existing case.
    planRead({ table: users, fields: ["id", "name", "lineUserId"], condition: and(eq(users.role, "admin"), isNotNull(users.lineUserId)), rows: [] });
    planRead({ table: users, fields: ["id", "name", "lineUserId"], condition: and(eq(users.email, "v51-owner@example.test"), isNotNull(users.lineUserId)), rows: [] });
    planRead({ table: adminRoleAssignments, fields: ["userId"], rows: [] });
    expect(await getAdminUsersWithLine()).toEqual([]);
    expectReadsComplete(7);
  });
});

// ─── Cash compatibility: real route, complete payload, no DB/provider seam ───
describe("wallet.deposit cash contract", () => {
  it.each([999, 999999])("forbids full legacy deposit for member %s before any DB lookup", async id => {
    const ctx = createUserContext({ id });
    const caller = appRouter.createCaller(ctx);
    const payload = {
      amount: "100.00", paymentMethod: "BANK_TRANSFER",
      proofImageBase64: "SYNTHETIC_ONLY_NOT_A_BANK_PROOF", note: "synthetic contract input",
      origin: "https://example.invalid", taxId: "12345678", invoiceTitle: "SYNTHETIC ONLY",
    };
    const before = structuredClone(payload);
    await expect(caller.wallet.deposit(payload)).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "現金錢包僅接受客服核對原集運單的溢繳結轉，請聯絡客服；此儲值入口已停用",
    });
    expect(payload).toEqual(before);
    expectReadsComplete(0);
    expect(ctx.res.cookie).not.toHaveBeenCalled();
  });

  it("retains guest authentication rejection and invalid amount validation", async () => {
    await expect(appRouter.createCaller(createGuestContext()).wallet.deposit({ amount: "100.00" }))
      .rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const caller = appRouter.createCaller(createUserContext());
    for (const amount of ["", "0", "-1", "NaN"]) {
      await expect(caller.wallet.deposit({ amount })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expectReadsComplete(0);
  });
});

describe("admin.users.adjustWallet cash contract", () => {
  it("even an administrator cannot arbitrarily add or subtract cash", async () => {
    const caller = appRouter.createCaller(createAdminContext());
    for (const amount of [100, -100]) {
      await expect(caller.admin.users.adjustWallet({ userId: 999, amount, note: "SYNTHETIC ONLY" }))
        .rejects.toMatchObject({ code: "FORBIDDEN", message: "舊儲值、提款及一般現金調整入口已停用；溢繳請至 /admin/wallet 核對原集運單收款來源" });
    }
    expectReadsComplete(0);
  });
});
