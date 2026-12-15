import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { maskCoinNickname, readAutomaticCoinRankingTx, safePublicLineAvatar } from "./ranking";

const valid = "https://profile.line-scdn.net/opaque_image-token/large";
describe("LINE ranking projection migrated from V2 to V2.2 (original saved in review)", () => {
  it("accepts only documented HTTPS LINE profile image and thumbnails", () => {
    expect(safePublicLineAvatar(valid)).toBe(valid);
    expect(safePublicLineAvatar("https://profile.line-scdn.net/opaque_image-token")).toBeTruthy();
    expect(safePublicLineAvatar("https://profile.line-scdn.net/opaque_image-token/small")).toBeTruthy();
  });
  it.each([null, undefined, "", "http://profile.line-scdn.net/a", "https://profile.line-scdn.net.evil.invalid/a", "https://evil.invalid/profile.line-scdn.net/a", "https://profile.line-scdn.net:443/a", "https://user:secret@profile.line-scdn.net/a", "https://profile.line-scdn.net/a?token=secret", "https://profile.line-scdn.net/a#private", "https://private-bucket.invalid/identity.png", "file:///identity.png", "data:image/png;base64,abc", "https://profile.line-scdn.net/a/../private", "https://profile.line-scdn.net/a%2fprivate", " https://profile.line-scdn.net/a", "https://profile.line-scdn.net/a\n"])("fails closed for private or malformed avatar %s", value => {
    expect(safePublicLineAvatar(value)).toBeNull();
  });
  it("requires LINE binding authority and projects memberNo mask rather than nickname", async () => {
    const execute = vi.fn().mockResolvedValueOnce({ rows: [{ total: 2, my_rank: 1, my_value: 300 }] }).mockResolvedValueOnce({ rows: [
      { rank: 1, member_no: "RP12345", display_name: "本名PRIVATE", line_bound: true, line_picture_url: valid, value: 300, promotions: 1, phone: "0912345678", address: "PRIVATE ADDRESS", avatar: "https://private.invalid/id.png" },
      { rank: 2, member_no: "RP123", display_name: "私人", line_bound: false, line_picture_url: valid, value: 300, promotions: 2 },
    ] });
    const result = await readAutomaticCoinRankingTx({ execute }, 11, { period: "month", month: "2026-12" });
    expect(result.items[0]).toEqual({ rank: 1, maskedMemberNo: "RP***45", maskedName: "RP***45", avatarUrl: valid, coins: 300 });
    expect(result.items[1].avatarUrl).toBeNull();
    expect(result.items[1].maskedName).toBe("會員***");
    expect(JSON.stringify(result)).not.toMatch(/PRIVATE|0912345678|RP12345|private\.invalid|displayName|promotionCount/);
    const dialect = new PgDialect();
    const text = execute.mock.calls.map(([q]) => dialect.sqlToQuery(q).sql).join("\n");
    expect(text).toContain('u."linePictureUrl"');
    expect(text).toContain('u."isActive"=true');
    expect(text).toContain("row_number() OVER (ORDER BY");
    expect(text).toContain("m.achieved_at ASC NULLS LAST,m.user_id ASC");
    expect(text).toContain("user_external_identities");
    expect(text).not.toMatch(/ranking_opt_in|u\.avatar|phone|defaultAddress|display_name|updated_at|updatedAt/);
  });
  it("keeps empty ranking and null own rank, validates month before any query", async () => {
    const execute = vi.fn().mockResolvedValueOnce({ rows: [{ total: 0 }] }).mockResolvedValueOnce({ rows: [] });
    expect(await readAutomaticCoinRankingTx({ execute }, 11)).toMatchObject({ items: [], total: 0, myRank: null, myValue: null, automatic: true });
    execute.mockClear();
    await expect(readAutomaticCoinRankingTx({ execute }, 11, { period: "month", month: "2026-13" })).rejects.toThrow("COIN_RANKING_MONTH_INVALID");
    expect(execute).not.toHaveBeenCalled();
  });
  it("retired nickname mask never reveals name initials or private numeric identifiers", () => {
    for (const value of ["本名私人", "0912345678", "RP-123", "name@example.invalid", "https://private.invalid/a", null]) expect(maskCoinNickname(value)).toBe("會員***");
  });
});
