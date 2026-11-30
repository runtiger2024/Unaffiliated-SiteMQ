import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { packages } from "../../drizzle/schema";

/** SQL equivalent of shared isShippablePackageStatus for persisted JSON box arrays.
 * Keep rows and totals under the same status/review/pricing guard; never mutate old rows.
 */
export function shippablePackagePredicate() {
  const packageCategory = sql`NULLIF(BTRIM(${packages.billingCategory}), '') IS NOT NULL AND BTRIM(${packages.billingCategory}) <> 'pending_review'`;
  const rawBoxes = sql`${packages.arrivedBoxesJson}::jsonb`;
  // Older readers/pricing also accept a serialized JSON-array string stored in the JSON column.
  const boxes = sql`CASE WHEN jsonb_typeof(${rawBoxes}) = 'string' AND pg_input_is_valid(${rawBoxes} #>> '{}', 'jsonb')
    THEN (${rawBoxes} #>> '{}')::jsonb ELSE ${rawBoxes} END`;
  return and(
    sql`${packages.userId} > 0`, isNull(packages.shipmentId),
    sql`CASE WHEN ${boxes} IS NULL OR ${boxes} = 'null'::jsonb THEN ${packageCategory}
      WHEN jsonb_typeof(${boxes}) <> 'array' THEN FALSE
      WHEN jsonb_array_length(${boxes}) = 0 THEN ${packageCategory}
      ELSE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(${boxes}) AS priced_box WHERE
        jsonb_typeof(priced_box) <> 'object' OR
        COALESCE(CASE WHEN jsonb_typeof(priced_box->'type') = 'string' THEN NULLIF(BTRIM(priced_box->>'type'), '') ELSE NULL END,
          NULLIF(BTRIM(${packages.billingCategory}), ''), 'pending_review') = 'pending_review') END`,
    or(
      and(eq(packages.status, "ARRIVED"), eq(packages.claimReviewStatus, "approved")),
      and(inArray(packages.status, ["RECEIVED", "RETURNED"]),
        or(isNull(packages.claimReviewStatus), eq(packages.claimReviewStatus, "approved"))),
    ),
  )!;
}
