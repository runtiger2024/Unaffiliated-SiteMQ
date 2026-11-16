import { describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { applyV394Migration, parseLegacyWarehouseInfo, validateV394MigrationAuthorization, type V394MigrationClient } from "../scripts/apply-v394-migration.mjs";
const snapshot = { recipient: "TEST_RECIPIENT", phone: "TEST_PHONE", zip: "TEST_ZIP", address: "TEST_ADDRESS" };
const hash = createHash("sha256").update(JSON.stringify(parseLegacyWarehouseInfo(snapshot))).digest("hex");
const env = { V394_DATABASE_URL: "postgres://test:test@localhost/v394_test", V394_MIGRATION_APPROVAL: "I_HAVE_SEPARATE_V394_MIGRATION_AUTHORIZATION", V394_WAREHOUSE_IMPORT_APPROVAL: "I_HAVE_SEPARATE_LEGACY_WAREHOUSE_IMPORT_AUTHORIZATION", V394_EFFECTIVE_WAREHOUSE_INFO: JSON.stringify(snapshot), V394_EFFECTIVE_WAREHOUSE_SHA256: hash };
const args = ["--apply", "--target=isolated", "--confirm-database=v394_test", "--import-warehouse-info", "--warehouse-code=CN_MAIN", "--warehouse-name=測試倉", "--make-default", "--allow-effective-warehouse-fallback"];
function memory(setting: unknown[] = []) {
  const calls: { sql: string; params?: readonly unknown[] }[] = [];
  const client: V394MigrationClient = {
    connect: vi.fn(), end: vi.fn(),
    query: async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('SELECT "value"')) return { rows: setting.map(value => ({ value })) };
      return { rows: [] };
    },
  };
  return { calls, client, factory: vi.fn(async () => client) };
}
describe("V394 effective production warehouse snapshot: explicitly authorized migration fallback", () => {
  it("accepts complete snapshot only with import authorization and matching canonical fingerprint", () => {
    expect(validateV394MigrationAuthorization(args, env).effectiveFallback).toBe(true);
    expect(() => validateV394MigrationAuthorization(args, { ...env, V394_WAREHOUSE_IMPORT_APPROVAL: "" })).toThrow("另外授權");
  });
  it("rejects missing snapshot, missing fingerprint and forged fingerprint before connecting", async () => {
    for (const patch of [{ V394_EFFECTIVE_WAREHOUSE_INFO: "" }, { V394_EFFECTIVE_WAREHOUSE_SHA256: "" }, { V394_EFFECTIVE_WAREHOUSE_SHA256: "a".repeat(64) }]) {
      const m = memory();
      await expect(applyV394Migration(args, { ...env, ...patch }, m.factory)).rejects.toThrow();
      expect(m.factory).not.toHaveBeenCalled();
    }
  });
  it("imports exact effective warehouse when legacy setting is absent; never writes original setting or historical packages", async () => {
    const m = memory();
    await applyV394Migration(args, env, m.factory);
    const insert = m.calls.find(c => c.sql.startsWith('INSERT INTO "warehouses"'));
    expect(insert?.params).toEqual(["CN_MAIN", "測試倉", snapshot.recipient, snapshot.phone, snapshot.zip, snapshot.address, true]);
    expect(m.calls.filter(c => /^(UPDATE|DELETE|TRUNCATE|DROP|INSERT INTO "system_settings")/.test(c.sql))).toHaveLength(0);
    expect(m.calls.at(-1)?.sql).toBe("COMMIT");
  });
  it("missing legacy setting without explicit fallback rolls back rather than guessing", async () => {
    const m = memory();
    await expect(applyV394Migration(args.filter(a => a !== "--allow-effective-warehouse-fallback"), env, m.factory)).rejects.toThrow("不存在");
    expect(m.calls.at(-1)?.sql).toBe("ROLLBACK");
    expect(m.calls.some(c => c.sql.startsWith('INSERT INTO "warehouses"'))).toBe(false);
  });
  it("changed authoritative setting rolls back and cannot silently override snapshot", async () => {
    const m = memory([{ ...snapshot, address: "CHANGED_ADDRESS" }]);
    await expect(applyV394Migration(args, env, m.factory)).rejects.toThrow("已變更");
    expect(m.calls.at(-1)?.sql).toBe("ROLLBACK");
  });
});
