import { expectedCartLineSchema, toUtcIso, type MallCartUnavailableCode } from "./mall";
import type { z } from "zod";
export const cartUnavailableCopy: Record<MallCartUnavailableCode, string> = {
  MALL_DISABLED: "商城目前未開放，您仍可取消選取或移除品項。",
  PRODUCT_INACTIVE: "商品目前無法選購，請取消選取或移除品項。",
  SKU_INACTIVE: "此規格目前無法選購，請重新選擇同商品規格。",
  WAREHOUSE_UNAVAILABLE: "商品指定倉目前無法使用，請取消選取或聯絡客服；不會自動轉倉。",
  INSUFFICIENT_QUANTITY: "可售數量不足，請確認最新數量後調整。",
};
export function cartUnavailableReasons(input: { enabled: boolean; productActive: boolean; skuActive: boolean; warehouseActive: boolean; quantity: number; availableQuantity: number }): MallCartUnavailableCode[] {
  const codes: MallCartUnavailableCode[] = [];
  if (!input.enabled) codes.push("MALL_DISABLED");
  if (!input.productActive) codes.push("PRODUCT_INACTIVE");
  if (!input.skuActive) codes.push("SKU_INACTIVE");
  if (!input.warehouseActive) codes.push("WAREHOUSE_UNAVAILABLE");
  if (input.quantity > input.availableQuantity) codes.push("INSUFFICIENT_QUANTITY");
  return codes;
}
export function assertExpectedCartLine(line: { skuId: number; quantity: number; deliveryMode: string; selected: boolean; updatedAt: Date | string }, expected: z.input<typeof expectedCartLineSchema> | undefined): void {
  if (!expected) return;
  const data = expectedCartLineSchema.parse(expected);
  if (line.skuId !== data.skuId || line.quantity !== data.quantity || line.deliveryMode !== data.deliveryMode || line.selected !== data.selected || toUtcIso(line.updatedAt) !== toUtcIso(data.updatedAt)) throw new Error("購物車已更新，請重新讀取並確認後再修改");
}
