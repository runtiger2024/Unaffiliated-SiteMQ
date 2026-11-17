import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2, Package } from "lucide-react";
import { resolveSeaExpressRules, type SeaExpressRules } from "@shared/seaExpress";
import { emptyPackedUnit, packingCategory, seaExpressRuleLines, type PackedUnitDraft, type PackingSource, type QuoteCategory } from "@/lib/seaExpressQuoteUi";

export function SeaExpressPackingFields({ id, drafts, sources, categories, globalRules, ratePerKg, categoryRoute, onChange }: {
  id: string; drafts: PackedUnitDraft[]; sources: PackingSource[]; categories: Record<string, QuoteCategory>;
  globalRules: Partial<SeaExpressRules>; ratePerKg: number | null; categoryRoute: boolean; onChange: (value: PackedUnitDraft[]) => void;
}) {
  const update = (draftId: number, value: Partial<PackedUnitDraft>) => onChange(drafts.map(draft => draft.id === draftId ? { ...draft, ...value } : draft));
  return <section className="space-y-3 rounded-2xl border border-primary/20 bg-primary/[0.025] p-4" aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`} className="flex items-center gap-2 font-bold text-primary"><Package className="h-4 w-4" />最後打包出貨包（海快專用）</h3>
    <p className="text-sm leading-6">一張卡代表一個真正完成打包的出貨包，可以內含多件來源商品。請填最後外箱長寬高與含包材的整包總實重；包內商品不是配送計價單位，不會自動加總來源體積作為最後外箱。</p>
    <p className="text-sm leading-6 text-amber-800">尚未打包可暫留空，試算僅顯示待量測／客服覆核，不提供假精確金額。已估填仍是預估，須倉庫與客服正式核對。</p>
    {drafts.map((draft, index) => {
      const type = packingCategory(draft, sources, drafts.length === 1);
      const category = categoryRoute && type ? categories[type] : undefined;
      const rules = resolveSeaExpressRules(globalRules, category);
      const price = category?.weightRate ?? ratePerKg;
      return <div key={draft.id} className="space-y-3 rounded-xl border border-primary/15 bg-card p-4 shadow-sm">
        <div className="flex items-center justify-between"><span className="font-semibold">最後出貨包 #{index + 1}{category ? ` · ${category.name}（海快）` : ""}</span>{drafts.length > 1 && <Button type="button" variant="ghost" size="icon" aria-label={`移除最後出貨包 ${index + 1}`} onClick={() => onChange(drafts.filter(unit => unit.id !== draft.id))}><Trash2 className="h-4 w-4" /></Button>}</div>
        <Label htmlFor={`${id}-${draft.id}-name`}>出貨包名稱（選填）</Label>
        <Input id={`${id}-${draft.id}-name`} value={draft.name} placeholder="例：合包後衣物箱" onChange={event => update(draft.id, { name: event.target.value })} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([['length', '最後外箱長 (cm)'], ['width', '最後外箱寬 (cm)'], ['height', '最後外箱高 (cm)'], ['weight', '整包總實重 (kg)']] as const).map(([key, label]) => <div key={key}>
            <Label htmlFor={`${id}-${draft.id}-${key}`} className="text-xs">{label}</Label>
            <Input id={`${id}-${draft.id}-${key}`} type="number" min="0" step="any" value={draft[key] || ""} placeholder="尚待量測" onChange={event => update(draft.id, { [key]: event.target.value === "" ? 0 : Number(event.target.value) })} />
          </div>)}
        </div>
        {draft.weight > rules.maxPackedWeight && <p role="alert" className="text-sm text-destructive">整包實重超過 {rules.maxPackedWeight}kg，請拆包或聯絡客服；不適用家具超重費。</p>}
        {drafts.length === 1 ? <p className="text-xs text-muted-foreground">本包包含上方全部來源商品及數量；如實際分成多個出貨包，請新增出貨包並逐包分配，不可合計重量免派送費。</p> : <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">包內來源商品分配（件數，不是派送計費次數）</legend>
          {sources.map(source => <div key={source.id} className="flex items-center gap-3">
            <Label htmlFor={`${id}-${draft.id}-source-${source.id}`} className="flex-1 text-xs">{source.name || `來源商品 ${source.id}`} · 可分配 {source.quantity} 件</Label>
            <Input id={`${id}-${draft.id}-source-${source.id}`} className="w-20" type="number" min="0" max={source.quantity} step="1" value={draft.allocations[source.id] ?? 0} onChange={event => update(draft.id, { allocations: { ...draft.allocations, [source.id]: Number(event.target.value) } })} />
          </div>)}
        </fieldset>}
        <div className="space-y-1 rounded-lg bg-blue-50 p-3 text-xs leading-5 text-blue-800 dark:bg-blue-950/30 dark:text-blue-200">
          {seaExpressRuleLines(rules, price).map(line => <p key={line}>{line}</p>)}
        </div>
      </div>;
    })}
    <Button type="button" variant="outline" className="w-full gap-2 border-dashed border-primary/35 text-primary" onClick={() => onChange([...drafts, emptyPackedUnit(Math.max(0, ...drafts.map(draft => draft.id)) + 1)])}><Plus className="h-4 w-4" />新增另一個最後出貨包</Button>
  </section>;
}
