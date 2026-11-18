import { asc, desc, sql, type SQL } from "drizzle-orm";
import { shipments } from "../../drizzle/schema";
import { shipmentListQuerySchema, shipmentProgressOrder, type ShipmentListSort } from "../../shared/shipmentListQuery";
export { shipmentListQuerySchema };
/** Apply to the authorized query BEFORE limit/offset. No caller-supplied SQL or column names. */
export function shipmentListOrderBy(sort: ShipmentListSort = "created_desc"): SQL[] {
  const parsed = shipmentListQuerySchema.parse({ sort }).sort;
  if (parsed === "created_asc") return [asc(shipments.createdAt), asc(shipments.id)];
  if (parsed === "updated_desc") return [desc(shipments.updatedAt), desc(shipments.createdAt), desc(shipments.id)];
  if (parsed === "progress_asc") {
    const ranks = shipmentProgressOrder.map((status, index) => sql`WHEN ${status} THEN ${index}`);
    return [sql`CASE ${shipments.status} ${sql.join(ranks, sql` `)} ELSE ${shipmentProgressOrder.length} END ASC`, desc(shipments.updatedAt), desc(shipments.id)];
  }
  return [desc(shipments.createdAt), desc(shipments.id)];
}
