import { describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/pg-proxy";
const mocks = vi.hoisted(() => {
  delete process.env.DATABASE_URL;
  delete process.env.V394_TEST_DATABASE_URL;
  for (const key of Object.keys(process.env)) if (/^PG/i.test(key) || /DATABASE_URL$/i.test(key)) delete process.env[key];
  const forbidden = () => { throw new Error("PAYMENT_SQL_REAL_DB_FORBIDDEN"); };
  globalThis.fetch = forbidden;
  return { getDb: vi.fn(forbidden), withTransaction: vi.fn(forbidden) };
});
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => mocks);
import { listOrders } from "/home/ubuntu/piggy-code-review/server/services/mallQueries.ts";
import { pendingPaymentCount } from "/home/ubuntu/piggy-code-review/server/services/mallPayments.ts";
describe("V394 payment 真 PostgreSQL dialect＋mock driver SQL", () => {
  it("真 service 以 correlated EXISTS 列單/算單 total；count 查款筆數，不做 join 或覆寫 BASE", async () => {
    const statements: { sql: string; params: unknown[] }[] = [];
    // This callback is the entire in-memory driver: it never opens a socket or a DB.
    const db = drizzle(async (sql, params) => {
      statements.push({ sql, params });
      if (sql.startsWith("select count(*)")) return { rows: [[0]] };
      if (sql.startsWith("select ") && sql.includes('from "mall_orders"')) return { rows: [] };
      throw new Error(`UNSUPPORTED_MOCK_DRIVER_SQL:${sql}`);
    });
    mocks.getDb.mockResolvedValue(db as never);
    expect(await listOrders({ paymentStatus: "REVIEWING", page: 2, limit: 1 })).toMatchObject({ items: [], total: 0, page: 2, limit: 1 });
    expect(await pendingPaymentCount()).toEqual({ count: 0 });
    expect(statements).toHaveLength(3);
    for (const query of statements.slice(0, 2)) {
      expect(query.sql).toMatch(/exists \(select "id" from "mall_payments" where \("mall_payments"\."orderId" = "mall_orders"\."id" and "mall_payments"\."status" = \$1\)\)/);
      expect(query.sql).not.toMatch(/\bjoin\b|"paymentStatus" =|update /);
      expect(query.params[0]).toBe("REVIEWING");
    }
    expect(statements[0].sql).toMatch(/limit \$2 offset \$3$/);
    expect(statements[0].params).toEqual(["REVIEWING", 1, 1]);
    expect(statements[1].sql).toMatch(/^select count\(\*\) from "mall_orders"/);
    expect(statements[2]).toEqual({ sql: 'select count(*) from "mall_payments" where "mall_payments"."status" = $1', params: ["REVIEWING"] });
  });
});
