import { z } from "zod";
export const swatchHexSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "色票須為六位 HEX 色碼").transform(v => v.toUpperCase());
export const appearanceSummarySchema = z.string().trim().min(1).max(500).refine(v => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v), "外觀說明須為可讀文字");
export interface SkuVisualFields { color: string; swatchHex?: string | null; appearanceSummary?: string | null }
/** Omission preserves locked values; explicit null clears. Never infer a swatch from an image/name. */
export function skuVisualWrite(input: SkuVisualFields, before?: SkuVisualFields): { swatchHex: string | null; appearanceSummary: string | null } {
  const swatchHex = input.swatchHex === undefined ? before?.swatchHex ?? null : input.swatchHex;
  const appearanceSummary = input.appearanceSummary === undefined ? before?.appearanceSummary ?? null : input.appearanceSummary;
  if (swatchHex !== null && !input.color.trim()) throw new Error("保存色票時須提供文字顏色；如需移除顏色，請明確清除色票");
  return { swatchHex: swatchHex === null ? null : swatchHexSchema.parse(swatchHex), appearanceSummary: appearanceSummary === null ? null : appearanceSummarySchema.parse(appearanceSummary) };
}
export interface SkuVisualSource extends SkuVisualFields { id: number; productId: number; size: string; style: string; imageUrl: string | null }
export function skuVisualSummary(current: SkuVisualSource, previous?: SkuVisualSource | null) {
  const fields = (["color", "size", "style"] as const).map(key => ({ key, label: { color: "顏色", size: "尺寸", style: "款式" }[key], value: current[key].trim() || null }));
  const comparable = previous && previous.productId === current.productId && previous.id !== current.id;
  return { skuId: current.id, fields, imageUrl: current.imageUrl, swatchHex: current.color.trim() && swatchHexSchema.safeParse(current.swatchHex).success ? swatchHexSchema.parse(current.swatchHex) : null,
    appearanceSummary: appearanceSummarySchema.safeParse(current.appearanceSummary).success ? appearanceSummarySchema.parse(current.appearanceSummary) : null,
    changedFields: comparable ? fields.filter(f => (previous[f.key].trim() || null) !== f.value).map(f => ({ ...f, before: previous[f.key].trim() || null, after: f.value })) : [] };
}
