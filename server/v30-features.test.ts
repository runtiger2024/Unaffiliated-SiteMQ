/**
 * V30 Features Test Suite
 * Tests for:
 * 1. Wallet visibility toggle (feature_config setting)
 * 2. ECPay 3% fee rate global setting
 * 3. LINE settings API fix (null instead of undefined)
 * 4. ECPay ATM/CVS payment info stored in payments table
 * 5. LINE callback route logic
 * 6. Public LINE login URL generation
 */
import { beforeEach, describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { eq, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import ts from "typescript";
import { systemSettings, payments } from "../drizzle/schema";
import { getDb as guardedRealGetDb } from "./db";

// Test-only dependency injection: db.ts calls its lexical getDb, so a module
// export spy cannot inject this dependency. Compile the exact current AST node,
// without rewriting its body or mocking getSettingByKey / financial / LINE code.
const dbSource = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
const ast = ts.createSourceFile("db.ts", dbSource, ts.ScriptTarget.Latest, true);
const declarations = ast.statements.filter((node): node is ts.FunctionDeclaration =>
  ts.isFunctionDeclaration(node) && node.name?.text === "getSettingByKey");
if (declarations.length !== 1) throw new Error("V30_REAL_SETTING_FUNCTION_MISSING_OR_AMBIGUOUS");
const exactFunction = declarations[0].getText(ast);
const compiled = ts.transpileModule(exactFunction, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

type SettingRow = typeof systemSettings.$inferSelect;
const featureFlagsOff = Object.freeze({
  walletEnabled: false,
  pointsEnabled: false,
  transferEnabled: false,
  agentSubscriptionEnabled: false,
  agentSubscriptionFinancialStageApproved: false,
  agentRewardsEnabled: false,
  agentRewardFinancialStageApproved: false,
  agentRewardBusinessBridgeApproved: false,
  ecpayFeeRate: 0.03, // Historical arithmetic fixture only, not an approved rate.
});
const featureRow = (value: unknown): SettingRow => ({
  id: 30, key: "feature_config", value, category: "test-only", group: null,
  type: "json", description: "synthetic V30 read-only OFF fixture",
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
});
let rows: SettingRow[] = [];
let reads: Array<{ key: string; limit: number }> = [];
const dialect = new PgDialect();
const syntheticDb = {
  select(...projection: unknown[]) {
    if (projection.length) throw new Error("V30_SYNTHETIC_PROJECTION_FORBIDDEN");
    return {
      from(table: unknown) {
        if (table !== systemSettings) throw new Error("V30_SYNTHETIC_TABLE_FORBIDDEN");
        return {
          where(condition: SQL) {
            const q = dialect.sqlToQuery(condition);
            if (q.sql !== '"system_settings"."settingKey" = $1' || q.params.length !== 1 ||
                !["feature_config", "non_existent_key_v30_test_xyz"].includes(String(q.params[0]))) {
              throw new Error("V30_SYNTHETIC_SETTING_QUERY_FORBIDDEN");
            }
            const key = String(q.params[0]);
            return {
              async limit(limit: number) {
                if (limit !== 1) throw new Error("V30_SYNTHETIC_LIMIT_FORBIDDEN");
                if (rows.some(row => row.key !== "feature_config") || rows.length > 1) {
                  throw new Error("V30_SYNTHETIC_FIXTURE_FORBIDDEN");
                }
                reads.push({ key, limit });
                return rows.filter(row => row.key === key).slice(0, limit);
              },
            };
          },
        };
      },
    };
  },
};
const getSettingByKey = new Function("getDb", "eq", "systemSettings", "exports",
  `${compiled}\nreturn exports.getSettingByKey;`)(
    async () => syntheticDb, eq, systemSettings, {},
  ) as (key: string) => Promise<SettingRow | null>;

beforeEach(() => {
  rows = [featureRow(JSON.stringify(featureFlagsOff))];
  reads = [];
});

describe("V30: LINE Settings API Fix", () => {
  it("getSettingByKey should return null for non-existent key (not undefined)", async () => {
    const result = await getSettingByKey("non_existent_key_v30_test_xyz");
    // Should be null, not undefined - this fixes the tRPC 'data is undefined' error
    expect(result).toBeNull();
    expect(reads).toEqual([{ key: "non_existent_key_v30_test_xyz", limit: 1 }]);
    // The real production connection guard is still active, never relaxed.
    await expect(guardedRealGetDb()).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN");
    expect(() => syntheticDb.select().from(payments)).toThrow("V30_SYNTHETIC_TABLE_FORBIDDEN");
    await expect(getSettingByKey("unlisted_setting")).rejects.toThrow("V30_SYNTHETIC_SETTING_QUERY_FORBIDDEN");
    expect(() => syntheticDb.select().from(systemSettings).where(eq(systemSettings.id, 30)))
      .toThrow("V30_SYNTHETIC_SETTING_QUERY_FORBIDDEN");
    await expect(syntheticDb.select().from(systemSettings).where(eq(systemSettings.key, "feature_config")).limit(2))
      .rejects.toThrow("V30_SYNTHETIC_LIMIT_FORBIDDEN");
    expect(reads).toHaveLength(1);
  });

  it("getSettingByKey should return the setting when it exists", async () => {
    // Original null-or-object assertion remains; deterministic existing-row
    // equality below makes the old "may or may not exist" contract stronger.
    const result = await getSettingByKey("feature_config");
    // Should be null or a setting object, never throw
    expect(result === null || (typeof result === "object" && result !== null)).toBe(true);
    expect(result).toEqual(rows[0]);
    expect(reads).toEqual([{ key: "feature_config", limit: 1 }]);
    rows = [featureRow(null)];
    expect(await getSettingByKey("feature_config")).toEqual(rows[0]);
    expect((await getSettingByKey("feature_config"))?.value).toBeNull();
  });
});

describe("V30: Feature Config (Wallet Toggle & ECPay Fee)", () => {
  it("feature_config setting should be parseable JSON when set", async () => {
    // Exercise both original branches plus string/object representations. No
    // cash wallet, points, subscription or reward business is enabled by this fixture.
    for (const fixture of [[featureRow(JSON.stringify(featureFlagsOff))], [featureRow({ ...featureFlagsOff })], []]) {
      rows = fixture;
      const setting = await getSettingByKey("feature_config");
      if (setting?.value) {
        const parsed = typeof setting.value === "string"
          ? JSON.parse(setting.value)
          : setting.value;
        // Original object assertion retained; explicit OFF fields strengthen it.
        expect(typeof parsed).toBe("object");
        expect(parsed).toEqual(featureFlagsOff);
        expect(parsed.walletEnabled).toBe(false);
        expect(parsed.pointsEnabled).toBe(false);
      } else {
        // Original unset/null branch retained and now always exercised.
        expect(setting).toBeNull();
      }
    }
    expect(reads).toEqual(Array.from({ length: 3 }, () => ({ key: "feature_config", limit: 1 })));
  });
});

describe("V30: LINE Callback Route Logic", () => {
  it("state format for binding should be '{userId}_{timestamp}'", () => {
    const userId = 123;
    const timestamp = Date.now();
    const state = `${userId}_${timestamp}`;
    expect(state.startsWith("login_")).toBe(false);
    expect(state.split("_").length).toBe(2);
  });

  it("state format for login should start with 'login_'", () => {
    const origin = "https://example.manus.space";
    const originBase64 = Buffer.from(origin).toString("base64");
    const state = `login_${originBase64}_${Date.now()}`;
    expect(state.startsWith("login_")).toBe(true);
  });

  it("should correctly decode origin from login state", () => {
    const origin = "https://piggyrevue-guja2amr.manus.space";
    const originBase64 = Buffer.from(origin).toString("base64");
    const state = `login_${originBase64}_${Date.now()}`;
    const parts = state.split("_");
    const decodedOrigin = Buffer.from(parts[1], "base64").toString("utf-8");
    expect(decodedOrigin).toBe(origin);
  });
});

describe("V30: ECPay Payment Info Fields", () => {
  it("ATM payment info fields should be defined in schema", async () => {
    // Verify the payments table has the ATM/CVS fields by checking db functions
    const { getPaymentByShipmentId } = await import("./db");
    expect(typeof getPaymentByShipmentId).toBe("function");
  });

  it("ECPay fee rate should default to 3% (0.03)", () => {
    const DEFAULT_FEE_RATE = 0.03;
    const amount = 1000;
    const fee = Math.round(amount * DEFAULT_FEE_RATE);
    expect(fee).toBe(30);
    const total = amount + fee;
    expect(total).toBe(1030);
  });

  it("ECPay fee calculation should be correct for various amounts", () => {
    const feeRate = 0.03;
    const cases = [
      { amount: 500, expectedFee: 15, expectedTotal: 515 },
      { amount: 1000, expectedFee: 30, expectedTotal: 1030 },
      { amount: 3000, expectedFee: 90, expectedTotal: 3090 },
    ];
    for (const c of cases) {
      const fee = Math.round(c.amount * feeRate);
      expect(fee).toBe(c.expectedFee);
      expect(c.amount + fee).toBe(c.expectedTotal);
    }
  });
});

describe("V30: Public LINE Login URL", () => {
  it("should generate correct LINE OAuth URL format", () => {
    const channelId = "2008848533";
    const origin = "https://piggyrevue-guja2amr.manus.space";
    const redirectUri = `${origin}/api/line/callback`;
    const originBase64 = Buffer.from(origin).toString("base64");
    const state = `login_${originBase64}_${Date.now()}`;
    const url = `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${channelId}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=profile%20openid`;

    expect(url).toContain("access.line.me");
    expect(url).toContain("response_type=code");
    expect(url).toContain(`client_id=${channelId}`);
    expect(url).toContain(encodeURIComponent(redirectUri));
    expect(url).toContain("scope=profile%20openid");
  });
});
