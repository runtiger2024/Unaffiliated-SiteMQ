import { sql } from "drizzle-orm";
import { requireFullActor } from "./adminPermissionMatrix";
import { coinInt, type PiggyCoinTx } from "./piggyCoinsFunding";
import { coinIso } from "./piggyCoinsRules";
export async function readCoinReferralSourcesTx(
  tx: PiggyCoinTx,
  actorId: number,
  input: {
    month?: string;
    status?: "PENDING" | "AWARDED" | "EXPIRED";
    limit?: number;
  } = {},
) {
  await requireFullActor(tx, actorId);
  const month = input.month
    ? sql`AND to_char(paid_at AT TIME ZONE 'Asia/Taipei','YYYY-MM')=${input.month}`
    : sql``;
  const status = input.status ? sql`AND status=${input.status}` : sql``;
  const rows = (
    await tx.execute(
      sql`SELECT shipment_id,customer_id,owner_id,payment_id,paid_at,status,ordinal,coins,ledger_id,completion_event_id,metadata->>'version' AS policy_version,metadata->'dailyQuote'->'quote'->'rewards'->>'referralBps' AS referral_bps FROM piggy_coin_referral_sources WHERE TRUE ${month} ${status} ORDER BY paid_at DESC,shipment_id DESC LIMIT ${input.limit ?? 100}`,
    )
  ).rows;
  return {
    items: rows.map((r) => ({
      shipmentId: coinInt(r.shipment_id, 1),
      customerId: coinInt(r.customer_id, 1),
      ownerId: coinInt(r.owner_id, 1),
      paymentId: coinInt(r.payment_id, 1),
      paidAt: coinIso(r.paid_at),
      status: r.status,
      ordinal: r.ordinal == null ? null : coinInt(r.ordinal, 1),
      coins: r.coins == null ? null : coinInt(r.coins),
      ledgerId: r.ledger_id ?? null,
      completionEventId:
        r.completion_event_id == null
          ? null
          : coinInt(r.completion_event_id, 1),
      policyVersion: r.policy_version === "2" ? "DAILY_FIXED" : "ORIGINAL",
      referralBps: r.referral_bps == null ? null : coinInt(r.referral_bps),
    })),
    readOnly: true as const,
  };
}
