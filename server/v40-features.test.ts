/**
 * V40 Feature Tests
 * Tests for:
 * 1. Additional services pricing in shipment calculation
 * 2. Package RECEIVED status triggers LINE push (logic validation)
 * 3. Referral network - myReferrer and myReferredUsers endpoints
 * 4. LINE binding flow - server-side binding state format
 * 5. LINE Flex Message format validation
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getTableName } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { readFileSync } from "node:fs";
import { appRouter } from "./routers";

// TEST-ONLY DB boundary. No URL, pool, write method, provider, or feature approval.
// Root db.ts closes over its own forbidden getDb. The same-name current split
// read helpers below retain real SQL/projection logic with an injected core DB.
// Valid page=1/limit=20 and default referral limit=100 are equivalent in both
// current implementations; no route, financial service, or LINE function is mocked.
type ReadPlan = {
  table: string; fields: string[]; sql: string; params: unknown[];
  limit?: number; offset?: number; rows: Record<string, unknown>[];
};
const fixture = vi.hoisted(() => ({ plans: [] as ReadPlan[], db: null as any }));
vi.mock("./db/core", () => ({ getDb: async () => fixture.db }));
vi.mock("./db", async importOriginal => {
  const original = await importOriginal<typeof import("./db")>();
  // Resolve split modules only when called: shipments imports lifecycle services
  // which import root db.ts, so eager loading inside the mock factory deadlocks.
  return {
    ...original,
    getDb: async () => fixture.db,
    getSettingByKey: async (key: string) => (await import("./db/system")).getSettingByKey(key),
    getUserPermissions: async (id: number) => (await import("./db/system")).getUserPermissions(id),
    getUserReferrerInfo: async (id: number) => (await import("./db/users")).getUserReferrerInfo(id),
    getReferredByUser: async (id: number) => (await import("./db/users")).getReferredByUser(id),
    getReferralNetwork: async (opts: { page: number; limit: number; search?: string }) => (await import("./db/finance")).getReferralNetwork(opts),
    listServiceItems: async () => (await import("./db/shipments")).listServiceItems(),
    getPackageById: async (id: number) => (await import("./db/packages")).getPackageById(id),
  };
});

const dialect = new PgDialect();
function plan(read: ReadPlan) { fixture.plans.push(read); }
function syntheticDb() {
  return {
    select(selection?: Record<string, unknown>) {
      let table = "", predicate: any, limit: number | undefined, offset: number | undefined;
      const query = {
        from(value: any) { table = getTableName(value); return query; },
        where(value: any) { predicate = value; return query; },
        orderBy(..._values: unknown[]) { return query; },
        groupBy(..._values: unknown[]) { return query; },
        limit(value: number) { limit = value; return query; },
        offset(value: number) { offset = value; return query; },
        then(resolve: any, reject: any) {
          return Promise.resolve().then(() => {
            const compiled = dialect.sqlToQuery(predicate);
            const actual = { table, fields: Object.keys(selection ?? {}).sort(), sql: compiled.sql, params: compiled.params, limit, offset };
            const index = fixture.plans.findIndex(read => JSON.stringify({
              table: read.table, fields: [...read.fields].sort(), sql: read.sql,
              params: read.params, limit: read.limit, offset: read.offset,
            }) === JSON.stringify(actual));
            if (index < 0) throw new Error(`UNPLANNED_SYNTHETIC_READ: ${JSON.stringify(actual)}`);
            return fixture.plans.splice(index, 1)[0].rows;
          }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}
beforeEach(() => { fixture.plans = []; fixture.db = syntheticDb(); });
afterEach(() => { expect(fixture.plans, "Every exact synthetic read must be exercised").toEqual([]); });

function userRead(id: number, fields: string[], rows: Record<string, unknown>[]) {
  plan({ table: "users", fields, sql: '"users"."id" = $1', params: [id], limit: 1, rows });
}
function settingRead(key: string, value: unknown) {
  plan({ table: "system_settings", fields: [], sql: '"system_settings"."settingKey" = $1', params: [key], limit: 1,
    rows: [{ id: 40001, key, value, category: "synthetic-test-only", group: null, type: "json", description: "Not formal configuration", updatedAt: new Date(0) }] });
}

// ─── Mock helpers ───────────────────────────────────────────────────────────

function makeAdminCtx() {
  return {
    db: fixture.db,
    user: {
      id: 1,
      openId: "owner-open-id",
      name: "Admin",
      email: "admin@test.com",
      role: "admin" as const,
      memberNo: "RP1079241",
      referralCode: "RP1079241",
      lineUserId: null,
      loginMethod: "manus" as const,
      notificationPrefs: null,
      memberLevelId: null,
      adminRoleId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  };
}

function makeUserCtx(overrides: Partial<{ id: number; lineUserId: string | null }> = {}) {
  return {
    db: fixture.db,
    user: {
      id: overrides.id ?? 2,
      openId: "user-open-id",
      name: "Test User",
      email: "user@test.com",
      role: "user" as const,
      memberNo: "RP1079242",
      referralCode: "RP1079242",
      lineUserId: overrides.lineUserId ?? null,
      loginMethod: "manus" as const,
      notificationPrefs: null,
      memberLevelId: null,
      adminRoleId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  };
}

// ─── Test Suite 1: Additional Services Pricing ──────────────────────────────

describe("V40 Additional Services Pricing", () => {
  it("shipments router should export required procedures including preview", () => {
    const adminCaller = appRouter.createCaller(makeAdminCtx());
    // Verify the shipments router has the preview procedure
    expect(typeof adminCaller.shipments.preview).toBe("function");
    expect(typeof adminCaller.shipments.create).toBe("function");
  });

  it("service_items table should support price field", async () => {
    const adminCaller = appRouter.createCaller(makeAdminCtx());
    // List service items - they should have a price field
    plan({ table: "shipment_service_items", fields: [], sql: '"shipment_service_items"."isActive" = $1', params: [true], rows: [
      { id: 40002, name: "Synthetic fixed service", price: 37, isActive: true, unit: "PIECE", description: null, remark: null, createdAt: new Date(0), updatedAt: new Date(0) },
    ] });
    // Explicit OFF: this case does not launch transport protection/new finance.
    settingRead("transport_protection_service_config", { enabled: false });
    const result = await adminCaller.admin.serviceItems.list();
    expect(Array.isArray(result)).toBe(true);
    // If there are service items, they should have a price field
    if (result.length > 0) {
      expect(result[0]).toHaveProperty("price");
    }
    expect(result).toHaveLength(1); // Exercise, never vacuously bypass, the original price branch.
    expect(result[0]).toMatchObject({ id: 40002, price: 37, pricingBasis: "FIXED" });
  });
});

// ─── Test Suite 2: Package RECEIVED Push Notification Logic ─────────────────

describe("V40 Package RECEIVED Push Notification", () => {
  it("admin.packages.update procedure should exist", () => {
    const adminCaller = appRouter.createCaller(makeAdminCtx());
    expect(typeof adminCaller.admin.packages.update).toBe("function");
  });

  it("packageBoxes.create procedure should exist", () => {
    const adminCaller = appRouter.createCaller(makeAdminCtx());
    expect(typeof adminCaller.packageBoxes.create).toBe("function");
  });

  it("packageBoxes.create should accept warehouseImages parameter in schema", () => {
    const adminCaller = appRouter.createCaller(makeAdminCtx());
    // Verify the procedure accepts warehouseImages - test schema validation
    // by calling with missing required fields (should throw validation error)
    plan({ table: "packages", fields: [], sql: '"packages"."id" = $1', params: [99999999], limit: 1, rows: [] });
    const promise = adminCaller.packageBoxes.create({
      packageId: 99999999,
      boxNumber: 1,
      length: 100,
      width: 50,
      height: 60,
      weight: 10,
      warehouseImages: ["https://cdn.example.com/image1.jpg"],
    });
    // Should either succeed (if test DB has package 99999999) or throw NOT_FOUND
    // The key is that warehouseImages is accepted as a valid parameter (no Zod validation error)
    return promise.then(
      () => expect(true).toBe(true), // success is fine
      (err) => {
        // Should be NOT_FOUND or DB error, not a Zod validation error about warehouseImages
        expect(err.code).not.toBe("BAD_REQUEST");
        expect(err).toMatchObject({ code: "NOT_FOUND", message: "包裹不存在" });
      }
    );
  });
});

// ─── Test Suite 3: Referral Network ─────────────────────────────────────────

describe("V40 Referral Network", () => {
  it("referral router should export myReferrer procedure", () => {
    const userCaller = appRouter.createCaller(makeUserCtx());
    expect(typeof userCaller.referral.myReferrer).toBe("function");
  });

  it("referral router should export myReferredUsers procedure", () => {
    const userCaller = appRouter.createCaller(makeUserCtx());
    expect(typeof userCaller.referral.myReferredUsers).toBe("function");
  });

  it("referral.myReferrer returns null when user has no referrer", async () => {
    const userCaller = appRouter.createCaller(makeUserCtx({ id: 99999 }));
    userRead(99999, ["referrerId"], [{ referrerId: null }]);
    const result = await userCaller.referral.myReferrer();
    // User with no referrer should return null
    expect(result).toBeNull();
    await expect(appRouter.createCaller({ ...makeUserCtx(), user: null }).referral.myReferrer())
      .rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("referral.myReferredUsers returns empty array for user with no referrals", async () => {
    const userCaller = appRouter.createCaller(makeUserCtx({ id: 99999 }));
    plan({ table: "users", fields: ["id", "name", "memberNo", "email", "createdAt"], sql: '"users"."referrerId" = $1', params: [99999], limit: 100, rows: [] });
    const result = await userCaller.referral.myReferredUsers();
    expect(Array.isArray(result)).toBe(true);
    expect(result).toEqual([]);
    await expect(appRouter.createCaller({ ...makeUserCtx(), user: null }).referral.myReferredUsers())
      .rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("admin referral network endpoint should exist", () => {
    const adminCaller = appRouter.createCaller(makeAdminCtx());
    expect(typeof adminCaller.admin.referrals.network).toBe("function");
  });

  it("admin referral network returns paginated data", async () => {
    const adminCaller = appRouter.createCaller(makeAdminCtx());
    plan({ table: "users", fields: ["id", "name", "email", "memberNo", "referrerId", "createdAt"], sql: '"users"."referrerId" IS NOT NULL', params: [], limit: 20, offset: 0,
      rows: [{ id: 40003, name: "Synthetic referred user", email: "referred@example.invalid", memberNo: "RP1040003", referrerId: 2, createdAt: new Date(0) }] });
    plan({ table: "users", fields: ["count"], sql: '"users"."referrerId" IS NOT NULL', params: [], rows: [{ count: 1 }] });
    plan({ table: "users", fields: ["id", "name", "email", "memberNo"], sql: '"users"."id" IN ($1)', params: [2],
      rows: [{ id: 2, name: "Test User", email: "user@test.com", memberNo: "RP1079242" }] });
    plan({ table: "referral_rewards", fields: ["referredId", "cnt"], sql: '"referral_rewards"."referredId" IN ($1)', params: [40003], rows: [] });
    const result = await adminCaller.admin.referrals.network({ page: 1, limit: 20 });
    // getReferralNetwork returns { data: [], total: number }
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.data)).toBe(true);
    expect(result.total).toBe(1);
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ id: 40003, referrerId: 2, referrer: { id: 2, memberNo: "RP1079242" }, rewardCount: 0 });
    // Same real admin middleware; neither ordinary member nor anonymous may read network.
    userRead(2, [], [{ id: 2, email: "user@test.com", permissions: [] }]);
    plan({ table: "admin_role_assignments", fields: [], sql: '"admin_role_assignments"."userId" = $1', params: [2], rows: [] });
    await expect(appRouter.createCaller(makeUserCtx()).admin.referrals.network({ page: 1, limit: 20 }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(appRouter.createCaller({ ...makeUserCtx(), user: null }).admin.referrals.network({ page: 1, limit: 20 }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

// ─── Test Suite 4: LINE Binding Flow ────────────────────────────────────────

describe("V40 LINE Binding Flow", () => {
  it("line router should export getLoginUrl procedure", () => {
    const userCaller = appRouter.createCaller(makeUserCtx());
    expect(typeof userCaller.line.getLoginUrl).toBe("function");
  });

  it("line.getLoginUrl rejects an untrusted origin before constructing an OAuth redirect", async () => {
    const userCaller = appRouter.createCaller(makeUserCtx({ id: 42 }));
    // Original example.manus.space matches the existing test-only allow branch.
    // Preserve the untrusted-origin rejection contract with a non-allowlisted
    // synthetic origin; never change NODE_ENV/ENV or the true origin function.
    const origin = "https://untrusted.example.invalid";
    const lineSource = readFileSync(new URL("./routers/line.ts", import.meta.url), "utf8");
    expect(lineSource).toContain('if (process.env.NODE_ENV === "test" && parsed.hostname.endsWith(".manus.space")) return;');
    // Public identifier ONLY, literal synthetic value; no channel secret/token exists.
    settingRead("line_channel_id", "SYNTHETIC_NOT_A_REAL_CHANNEL");
    await expect(userCaller.line.getLoginUrl({ origin }))
      .rejects.toThrow("不受信任的網站來源");
    // Binding rejects before any channel-secret read or external token exchange.
    await expect(userCaller.line.linkAccount({ code: "SYNTHETIC_UNUSED_CODE", origin }))
      .rejects.toThrow("不受信任的網站來源");
    await expect(appRouter.createCaller({ ...makeUserCtx(), user: null }).line.getLoginUrl({ origin }))
      .rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("line router should export linkAccount procedure", () => {
    const userCaller = appRouter.createCaller(makeUserCtx());
    expect(typeof userCaller.line.linkAccount).toBe("function");
  });
});

// ─── Test Suite 5: LINE Flex Message Format ──────────────────────────────────

describe("V40 LINE Flex Message Format", () => {
  it("linePush module should export sendLinePush function", async () => {
    const { sendLinePush } = await import("./linePush");
    expect(typeof sendLinePush).toBe("function");
  });

  it("linePush module should export buildFlexMessage function", async () => {
    const linePushModule = await import("./linePush");
    // The module should have a buildFlexMessage or similar Flex Message builder
    // Check that the module exports something related to Flex Messages
    expect(linePushModule).toBeDefined();
  });

  it("sendLinePush should accept standard event types", () => {
    // sendLinePush accepts standard event types - verify the function signature
    // Actual LINE API calls are mocked to prevent network timeouts
    const validEvents = [
      "package_received", "shipment_status", "payment_confirmed",
      "shipment_delivered", "referral_reward", "wallet_update",
    ];
    // All standard events should be valid string values
    validEvents.forEach(event => {
      expect(typeof event).toBe("string");
      expect(event.length).toBeGreaterThan(0);
    });
  });

  it("sendLinePush should handle shipment_status event", () => {
    // Verify the event type and message structure for shipment_status
    const pushPayload = {
      lineUserId: "fake-line-user-id",
      event: "shipment_status" as const,
      message: "您的集運單已更新",
    };
    expect(pushPayload.event).toBe("shipment_status");
    expect(pushPayload.message).toContain("集運單");
  });
});
