import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import { resolveSeaExpressRules, seaExpressTransferBoardNotice, type SeaCategoryRate, type SeaExpressPackedUnit, type SeaExpressRules } from "@shared/seaExpress";
import { seaFreightComparison } from "./seaRateDisplay";

export type CalculatorOutputs = inferRouterOutputs<AppRouter>["calculator"];
export type SeaExpressQuoteResult = CalculatorOutputs["calculateSeaExpress"]["calculationResult"];
export type SeaExpressQuoteRules = CalculatorOutputs["calculateSeaExpress"]["rulesApplied"];
export type QuoteCategory = Omit<SeaCategoryRate, "description"> & { description?: string };
export interface PackingSource { id: number; name: string; type: string; weight: number; quantity: number }
export interface PackedUnitDraft {
  id: number;
  name: string;
  length: number;
  width: number;
  height: number;
  weight: number;
  allocations: Record<number, number>;
}
export function emptyPackedUnit(id: number): PackedUnitDraft {
  return { id, name: "", length: 0, width: 0, height: 0, weight: 0, allocations: {} };
}
export function packingCategory(draft: PackedUnitDraft, sources: PackingSource[], singleUnit: boolean): string | undefined {
  return sources.find(source => singleUnit || (draft.allocations[source.id] ?? 0) > 0)?.type;
}
/** Never invent outer dimensions from source CBM or dimensions. Incomplete outer measurements produce no price DTO. */
export function buildEstimatedPackedUnits(drafts: PackedUnitDraft[], sources: PackingSource[], categories: Record<string, QuoteCategory>, globalRules: Partial<SeaExpressRules>, categoryRoute: boolean): SeaExpressPackedUnit[] | undefined {
  for (const draft of drafts) {
    const type = packingCategory(draft, sources, drafts.length === 1);
    const rules = resolveSeaExpressRules(globalRules, categoryRoute && type ? categories[type] : undefined);
    if (draft.weight > rules.maxPackedWeight) throw new Error(`最後出貨包整包實重須 ≤ ${rules.maxPackedWeight}kg，請拆包或聯絡客服；不適用家具超重費。`);
    if ([draft.length, draft.width, draft.height, draft.weight].some(value => !Number.isFinite(value) || value < 0)) throw new Error("最後外箱與整包總實重須為有效非負數值。");
  }
  if (drafts.some(draft => [draft.length, draft.width, draft.height, draft.weight].some(value => value === 0))) return undefined;
  const allocated = sources.map(() => 0);
  const units = drafts.map(draft => {
    const allocations = sources.flatMap((source, itemIndex) => {
      const quantity = drafts.length === 1 ? source.quantity : draft.allocations[source.id] ?? 0;
      if (!Number.isInteger(quantity) || quantity < 0) throw new Error("來源分配數量必須是非負整數。");
      allocated[itemIndex] += quantity;
      return quantity > 0 ? [{ itemIndex, quantity }] : [];
    });
    if (allocations.length === 0) throw new Error("每個最後出貨包都須分配包內來源商品；多包不可合計重量免派送費。");
    const types = new Set(allocations.map(source => sources[source.itemIndex].type));
    if (categoryRoute && types.size !== 1) throw new Error("同一最後出貨包須使用一致海快類別，請分包試算。");
    const sourceWeight = allocations.reduce((total, source) => total + sources[source.itemIndex].weight * source.quantity, 0);
    if (draft.weight + 1e-9 < sourceWeight) throw new Error("含包材的整包總實重不得低於包內來源商品總實重。");
    return {
      packingUnit: "final_packed_unit" as const, measurementStatus: "estimated" as const,
      id: `client-packed-${draft.id}`, name: draft.name || `最後出貨包 ${draft.id}`,
      ...(categoryRoute ? { type: sources[allocations[0].itemIndex].type } : {}),
      length: draft.length, width: draft.width, height: draft.height, weight: draft.weight, sources: allocations,
    };
  });
  if (allocated.some((quantity, index) => quantity !== sources[index].quantity)) throw new Error("各最後出貨包的來源分配須恰好涵蓋所有商品數量，不可重複或遺漏。");
  return units;
}
export function seaExpressRuleLines(rules: SeaExpressRules, ratePerKg: number | null): string[] {
  return [
    `海快運費＝max(最後外箱長×寬×高 ÷ ${rules.volumeDivisor}, 整包總實重) × ${ratePerKg === null ? "待客服確認類別公斤單價" : `NT$${ratePerKg}/kg`}；尺寸 cm，重量 kg，採較高者。`,
    "計價與配送單位是每一個最後完成打包的出貨包；包內原始商品／來源箱不是配送計價單位。",
    `每包整包實重 < ${rules.minWeightForFreeDelivery}kg，派送費 NT$${rules.underweightDeliveryFee} 收一次；等於 ${rules.minWeightForFreeDelivery}kg 不加收，不逐包內商品收費。`,
    `每包整包實重須 ≤ ${rules.maxPackedWeight}kg；超過請拆包或聯絡客服，不套家具超重費。`,
    `材數＝最後外箱長×寬×高 ÷ ${rules.caiVolumeDivisor}（材與材積重 kg 不同）。${seaExpressTransferBoardNotice(rules)}`,
    "此金額為預估，實際運費以倉庫打包後核對的外箱尺寸與含包材總重量為準；偏遠地區費用請洽客服確認。",
  ];
}
export function formatQuoteTotal(value: number | null | undefined, hasQuote: boolean): string {
  return typeof value === "number" && Number.isFinite(value) ? `NT$${value.toLocaleString()}` : hasQuote ? "待最後打包量測／客服覆核" : "待重新試算";
}
/** Only explicit V398 final-pack snapshots enter the new UI/PDF; old historical sea-express quotes are not recalculated. */
export function isFinalPackedSeaExpressResult(value: unknown): value is SeaExpressQuoteResult {
  if (!value || typeof value !== "object") return false;
  return "mode" in value && value.mode === "sea_express" && "packingUnit" in value && value.packingUnit === "final_packed_unit";
}
export function seaExpressCustomerNotice(hasPrice: boolean): string {
  return hasPrice
    ? "此金額為預估，實際運費以倉庫打包後核對的外箱尺寸與含包材總重量為準。"
    : "請填寫打包後的外箱尺寸與含包材總重量；若尚未打包，請待倉庫量測後確認運費。";
}
export function seaExpressResultLines(result: SeaExpressQuoteResult): string[] {
  const lines = ["海快包裹預估報價", seaExpressCustomerNotice(typeof result.finalTotal === "number" && Number.isFinite(result.finalTotal))];
  if (result.allItemsData.length === 0) {
    lines.push("尚缺最後打包外箱長寬高及整包總實重，無法提供精確金額；請補量測並聯絡客服覆核。來源商品體積不會加總冒充最後外箱。");
    lines.push(...seaExpressRuleLines(resolveSeaExpressRules(result), result.ratePerKg));
  }
  result.allItemsData.forEach((unit, index) => lines.push(...seaExpressPackedUnitLines(unit, index)));
  if (result.finalTotal !== null) {
    lines.push(`基本運費加總 NT$${result.totalFreight?.toLocaleString()}；整筆低消 NT$${result.minimumCharge.toLocaleString()}${result.applyMinimum ? "（已套用）" : "（未觸發）"}；低消後運費 NT$${result.finalFreight?.toLocaleString()}。`);
    lines.push(`終包實重門檻派送費合計 NT$${result.totalDeliveryFee?.toLocaleString()}；偏遠地區 NT$${result.remoteAreaRate}/CBM × ${result.totalVolumeCbm?.toFixed(4)} CBM＝NT$${result.remoteFee?.toLocaleString()}。`);
    lines.push(`預估總運費：${formatQuoteTotal(result.finalTotal, true)}；轉板費未計入，如有依實際帳單實報實銷。`);
  } else lines.push("預估總運費：待最後打包量測／客服覆核（不是 NT$0 報價）。");
  return lines;
}

export function seaExpressPackedUnitLines(unit: SeaExpressQuoteResult["allItemsData"][number], index: number): string[] {
  const lines: string[] = [];
    lines.push(`${index + 1}. ${unit.name}｜最後外箱 ${unit.length}×${unit.width}×${unit.height} cm｜整包實重 ${unit.weight} kg`);
    lines.push(`材積重＝${unit.length}×${unit.width}×${unit.height} ÷ ${unit.rulesApplied.volumeDivisor}＝${unit.volumetricWeight.toFixed(4)} kg`);
    lines.push(...seaFreightComparison(unit).lines);
    lines.push(`本包派送費 NT$${unit.deliveryFee.toLocaleString()}；最後外箱 ${unit.volumeCai.toFixed(4)} 材，本包小計 NT$${unit.total.toLocaleString()}。`);
    lines.push(`本包派送門檻看整包未進位實重：< ${unit.rulesApplied.minWeightForFreeDelivery}kg 加 NT$${unit.rulesApplied.underweightDeliveryFee} 一次，等於門檻不加；每包實重上限 ${unit.rulesApplied.maxPackedWeight}kg。`);
    lines.push(`外箱材數＝L×W×H÷${unit.rulesApplied.caiVolumeDivisor}；材不是 kg。${seaExpressTransferBoardNotice(unit.rulesApplied)}`);
    if (unit.transferBoardNotice) lines.push(`本包提醒：${unit.transferBoardNotice}`);
  return lines;
}
