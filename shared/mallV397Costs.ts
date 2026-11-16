import { z } from "zod";
import { decimalUnits, unitsDecimal, roundHalfUp } from "./mallV397Pricing";
import { hasPermission } from "./permissions";
export const mallCostFields = ["productCostCny", "chinaFreightCny", "reinforcementCny", "taiwanFreightTwd", "exchangeRate"] as const;
export type MallCostField = typeof mallCostFields[number];
const decimal = (scale: number, digits: number) => z.string().refine(v => { try { decimalUnits(v, scale, digits); return true; } catch { return false; } }, "成本精度或格式無效").transform(v => unitsDecimal(decimalUnits(v, scale, digits), scale));
export const costAmountSchema = decimal(4, 12);
export const costRateSchema = decimal(8, 10).refine(v => decimalUnits(v, 8, 10) > BigInt(0), "匯率須大於零");
export const costSaveSchema = z.object({ skuId: z.number().int().positive(), expectedRevision: z.number().int().min(0).max(2147483647), expectedSkuRevision: z.number().int().positive(), productCostCny: costAmountSchema.nullable(), chinaFreightCny: costAmountSchema.nullable(), reinforcementCny: costAmountSchema.nullable(), taiwanFreightTwd: costAmountSchema.nullable(), exchangeRate: costRateSchema.nullable(), rateSource: z.string().trim().min(1).max(256).nullable(), rateAsOf: z.string().datetime({ offset: true }).transform(v => new Date(v).toISOString()).nullable(), reason: z.string().trim().min(1).max(2000) }).strict();
export interface MallCostAmounts { productCostCny: string | null; chinaFreightCny: string | null; reinforcementCny: string | null; taiwanFreightTwd: string | null; exchangeRate: string | null }
export interface MallCostEstimate { complete: boolean; perUnitTotal: string | null; total: string | null; missingFields: MallCostField[]; quantity: number; currency: "TWD" }
/** Never export via mall.ts/public DTO or copy into public order snapshots. */
export interface MallSkuCostDTO extends MallCostAmounts { skuId: number; revision: number; rateSource: string | null; rateAsOf: string | null; updatedAt: string | null; estimate: MallCostEstimate }
export function estimateMallCost(input: MallCostAmounts, quantity = 1): MallCostEstimate {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000) throw new Error("COST_QUANTITY_INVALID");
  for (const key of mallCostFields) if (input[key] !== null) (key === "exchangeRate" ? costRateSchema : costAmountSchema).parse(input[key]);
  const missingFields = mallCostFields.filter(key => input[key] === null);
  if (missingFields.length) return { complete: false, perUnitTotal: null, total: null, missingFields, quantity, currency: "TWD" };
  const cny = decimalUnits(input.productCostCny!, 4) + decimalUnits(input.chinaFreightCny!, 4) + decimalUnits(input.reinforcementCny!, 4);
  const unrounded = cny * decimalUnits(input.exchangeRate!, 8, 10) + decimalUnits(input.taiwanFreightTwd!, 4) * BigInt(100000000);
  const divisor = BigInt(10000000000);
  return { complete: true, perUnitTotal: unitsDecimal(roundHalfUp(unrounded, divisor), 2), total: unitsDecimal(roundHalfUp(unrounded * BigInt(quantity), divisor), 2), missingFields: [], quantity, currency: "TWD" };
}
/** Costs require an explicit independent grant, even when a generic role is admin. */
export function assertMallCostsPermission(permissions: string[] | null | undefined): void {
  if (!hasPermission(permissions, "mall_costs")) throw new Error("MALL_COSTS_FORBIDDEN");
}
export const mallCostInputs = { cost: z.object({ skuId: z.number().int().positive() }).strict(), saveCost: costSaveSchema } as const;
export type MallCostInputs = { [K in keyof typeof mallCostInputs]: z.input<typeof mallCostInputs[K]> };
export interface MallCostOutputs { cost: MallSkuCostDTO; saveCost: MallSkuCostDTO }
