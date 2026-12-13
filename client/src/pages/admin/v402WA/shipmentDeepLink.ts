/** Read-only navigation target, still subject to existing detail authorization. */
export function shipmentDetailIdFromSearch(search: string): number | null {
  const query = new URLSearchParams(search);
  const id = query.get("id") ?? query.get("shipmentId");
  if (!id || !/^[1-9]\d*$/.test(id)) return null;
  const value = Number(id);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}
