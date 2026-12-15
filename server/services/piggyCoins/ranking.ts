import { sql } from "drizzle-orm";
import type { PiggyCoinTx } from "../piggyCoinsFunding";
import { coinRankingWindow, maskCoinMemberNo, safeRankingInteger, type RankingPeriod, type RankingWindow } from "./rankingPolicy";
export { coinRankingWindow, maskCoinMemberNo, compareCoinRanking } from "./rankingPolicy";

export type CoinRankingInput = {
  kind?: "wealth" | "ambassador";
  period?: RankingPeriod;
  month?: string;
  /** ISO local date of Monday, not locale-dependent week numbering. */
  week?: string;
  page?: number;
  pageSize?: number;
};
export type CoinRankingDto = RankingWindow & {
  items: Array<{
    rank: number;
    maskedMemberNo: string;
    /** Compatibility label for existing clients; contains only the same masked memberNo. */
    maskedName: string;
    avatarUrl: string | null;
    coins?: number;
    referrals?: number;
  }>;
  valueBasis: "AVAILABLE_BALANCE" | "PERIOD_NET_CREDITS" | "QUALIFIED_DIRECT_BINDINGS";
  page: number; pageSize: number; total: number;
  myRank: number | null; myValue: number | null;
  automatic: true;
};
/** Legacy import compatibility, fail closed; never disclose even the first letter of a name. */
export function maskCoinNickname(_value: unknown): string { return "會員***"; }
/** Only the LINE OAuth profile CDN; URL alone is NOT evidence of a binding. */
export function safePublicLineAvatar(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048 || value !== value.trim()) return null;
  if (!/^https:\/\/profile\.line-scdn\.net\/[A-Za-z0-9_-]+(?:\/(?:large|small))?$/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "profile.line-scdn.net" && !url.port && !url.username && !url.password && !url.search && !url.hash ? url.href : null;
  } catch { return null; }
}
/** Read-only ranking. Period income is effective original positive ledger credits, NOT
 * spendable balance and NOT gross refunds: a CHECKOUT reversal never earns points.
 * A linked negative reversal reduces the original credit in its ORIGINAL period, even
 * across months/weeks; it never becomes income in the reversal period. Future-dated
 * rows are excluded by one DB transaction timestamp. No settings/awards are changed.
 *
 * All-time uses canonical available account balance; attainment needs matching ledger
 * evidence AND ledger sum reconciliation. Unknown historical timestamps sort last,
 * never substituted with profile/account updatedAt or a snapshot timestamp.
 */
export async function readAutomaticCoinRankingTx(tx: PiggyCoinTx, actorId: number, input: CoinRankingInput = {}): Promise<CoinRankingDto> {
  const window = coinRankingWindow(input);
  if (input.kind !== undefined && !["wealth", "ambassador"].includes(input.kind)) throw new Error("COIN_RANKING_KIND_INVALID");
  const page = Math.max(1, Math.min(10000, Number.isSafeInteger(input.page) ? input.page! : 1));
  const pageSize = Math.max(1, Math.min(10, Number.isSafeInteger(input.pageSize) ? input.pageSize! : 6));
  const inPeriod = (at: ReturnType<typeof sql>) => window.startAt
    ? sql`AND ${at}>=${window.startAt}::timestamptz AND ${at}<${window.endAt}::timestamptz` : sql``;
  const referral = input.kind === "ambassador";
  const metric = referral
    ? sql`SELECT q.user_id,COALESCE(b.referrals,0)::bigint AS value,b.achieved_at
        FROM participants q LEFT JOIN binding_values b ON b.user_id=q.user_id`
    : window.period === "all"
      ? sql`SELECT q.user_id,COALESCE(a.balance_coins,0)::bigint AS value,
          CASE WHEN a.balance_coins>0 AND t.ledger_total=a.balance_coins
            THEN (SELECT min(e.created_at) FROM ledger_events e WHERE e.user_id=q.user_id AND e.delta_coins>0 AND e.balance_coins>=a.balance_coins)
            ELSE NULL END AS achieved_at
         FROM participants q LEFT JOIN piggy_coin_accounts a ON a.user_id=q.user_id
         LEFT JOIN ledger_totals t ON t.user_id=q.user_id`
      : sql`SELECT q.user_id,COALESCE(c.value,0)::bigint AS value,c.achieved_at FROM participants q
          LEFT JOIN (SELECT user_id,sum(effective_coins)::bigint AS value,max(created_at) AS achieved_at
            FROM effective_credits WHERE effective_coins>0 ${inPeriod(sql`created_at`)} GROUP BY user_id) c ON c.user_id=q.user_id`;
  const source = sql`WITH ledger_events AS (
    SELECT id,user_id,delta_coins,balance_coins,reverses_id,created_at FROM piggy_coin_ledger
    WHERE unit='COIN_V1' AND created_at<=transaction_timestamp()
  ), ledger_totals AS (
    SELECT user_id,sum(delta_coins)::bigint AS ledger_total FROM ledger_events GROUP BY user_id
  ), effective_credits AS (
    SELECT c.user_id,c.created_at,
      greatest(0,c.delta_coins+COALESCE((SELECT sum(r.delta_coins) FROM ledger_events r
        WHERE r.reverses_id=c.id AND r.user_id=c.user_id AND r.delta_coins<0),0))::bigint AS effective_coins
    FROM ledger_events c WHERE c.delta_coins>0 AND c.reverses_id IS NULL
  ), binding_values AS (
    SELECT b.owner_id AS user_id,count(*)::bigint AS referrals,max(b.referred_at) AS achieved_at
    FROM piggy_coin_bindings b JOIN users customer ON customer.id=b.customer_id
      AND customer."referrerId"=b.owner_id AND customer."isActive"=true
    WHERE b.mode IN ('ORDINARY','AMBASSADOR') AND b.owner_id<>b.customer_id
      AND b.referred_at<=transaction_timestamp() ${inPeriod(sql`b.referred_at`)} GROUP BY b.owner_id
  ), participants AS (
    SELECT user_id FROM ledger_events UNION SELECT user_id FROM piggy_coin_submissions
    WHERE status IN ('PENDING','ACTIVE','COMPLETED','APPROVED','STOPPED') AND created_at<=transaction_timestamp()
    UNION SELECT owner_id FROM piggy_coin_bindings WHERE referred_at<=transaction_timestamp()
  ), values_with_time AS (${metric}), ranked AS (
    SELECT m.user_id,u."memberNo" AS member_no,
      EXISTS(SELECT 1 FROM user_external_identities i WHERE i."userId"=u.id
        AND i.provider='line' AND i.subject=u."lineUserId"
        AND u."lineUserId"<>'' AND u."lineLinkedAt" IS NOT NULL) AS line_bound,
      CASE WHEN u."lineLinkedAt" IS NOT NULL AND EXISTS(SELECT 1 FROM user_external_identities i
        WHERE i."userId"=u.id AND i.provider='line' AND i.subject=u."lineUserId" AND i.subject<>'')
        THEN u."linePictureUrl" ELSE NULL END AS line_picture_url,
      m.value,row_number() OVER (ORDER BY m.value DESC,m.achieved_at ASC NULLS LAST,m.user_id ASC)::integer AS rank
    FROM values_with_time m JOIN users u ON u.id=m.user_id AND u."isActive"=true
  )`;
  const cap = referral ? 10 : 100000;
  const meta = (await tx.execute(sql`${source} SELECT count(*) FILTER (WHERE rank<=${cap})::integer AS total,
    max(rank) FILTER (WHERE user_id=${actorId}) AS my_rank,max(value) FILTER (WHERE user_id=${actorId}) AS my_value FROM ranked`)).rows[0];
  const rows = (await tx.execute(sql`${source} SELECT member_no,line_bound,line_picture_url,value,rank FROM ranked
    WHERE rank<=${cap} ORDER BY rank LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`)).rows;
  return {
    ...window,
    valueBasis: referral ? "QUALIFIED_DIRECT_BINDINGS" : window.period === "all" ? "AVAILABLE_BALANCE" : "PERIOD_NET_CREDITS",
    items: rows.map(r => {
      const maskedMemberNo = maskCoinMemberNo(r.member_no);
      const rank = safeRankingInteger(r.rank);
      if (rank < 1) throw new Error("COIN_RANKING_RANK_INVALID");
      return {
        rank, maskedMemberNo, maskedName: maskedMemberNo,
        avatarUrl: r.line_bound === true ? safePublicLineAvatar(r.line_picture_url) : null,
        ...(referral ? { referrals: safeRankingInteger(r.value) } : { coins: safeRankingInteger(r.value) }),
      };
    }),
    page, pageSize, total: safeRankingInteger(meta?.total ?? 0),
    myRank: meta?.my_rank == null ? null : safeRankingInteger(meta.my_rank),
    myValue: meta?.my_value == null ? null : safeRankingInteger(meta.my_value), automatic: true,
  };
}
