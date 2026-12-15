import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { readAutomaticCoinRankingTx } from "./ranking";

/** SQL/projection contract only: this captures emitted SQL, never claims to execute PostgreSQL. */
const capture = (rows: Record<string, unknown>[] = []) => {
  const queries: ReturnType<PgDialect["sqlToQuery"]>[] = [];
  const dialect = new PgDialect();
  const tx = { execute: async (q: any) => {
    queries.push(dialect.sqlToQuery(q));
    return { rows: queries.length === 1 ? [{ total: rows.length }] : rows };
  } };
  return { tx, queries };
};
describe("V2.2 emitted ranking SQL and public projection (not PG integration)", () => {
  it("accepts an explicit Taipei Monday week and returns period metadata", async () => {
    const { tx, queries } = capture();
    const r = await readAutomaticCoinRankingTx(tx, 11, { period: "week", week: "2026-12-14" } as any);
    expect(r).toMatchObject({ period: "week", week: "2026-12-14", timezone: "Asia/Taipei" });
    expect(queries[0].params).toContain("2026-12-13T16:00:00.000Z");
    expect(queries[0].params).toContain("2026-12-20T16:00:00.000Z");
  });
  it("uses ledger reversals, trustworthy attainment and confirmed LINE binding authority", async () => {
    const { tx, queries } = capture();
    await readAutomaticCoinRankingTx(tx, 11, { period: "month", month: "2026-12" });
    const text = queries.map(q => q.sql).join("\n");
    expect(text).toMatch(/reverses_id/);
    expect(text).toMatch(/achieved_at ASC NULLS LAST/);
    expect(text).toMatch(/user_external_identities/);
    expect(text).toMatch(/subject=u\."lineUserId"/);
    expect(text).not.toMatch(/display_name|updated_at|updatedAt/);
  });
  it("projects only masked memberNo, rank, safe bound avatar and value", async () => {
    const { tx } = capture([{ rank: 1, member_no: "RP123456", display_name: "本名PRIVATE", line_bound: false,
      line_picture_url: "https://profile.line-scdn.net/opaque/large", value: 300, promotions: 1,
      phone: "0912345678", email: "private@example.invalid", user_id: 11 }]);
    const r = await readAutomaticCoinRankingTx(tx, 11);
    expect(r.items[0]).toEqual({ rank: 1, maskedMemberNo: "RP***56", maskedName: "RP***56", avatarUrl: null, coins: 300 });
    expect(JSON.stringify(r)).not.toMatch(/PRIVATE|RP123456|0912345678|example|displayName|promotionCount|user_id/);
  });
});
