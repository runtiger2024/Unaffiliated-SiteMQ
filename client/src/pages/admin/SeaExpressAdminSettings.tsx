import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Save, Loader2, Zap } from "lucide-react";
import { resolveSeaExpressRules, seaExpressTransferBoardNotice, type SeaExpressRules } from "@shared/seaExpress";
import {
  applySeaExpressPreset, SEA_EXPRESS_CONFIRMED_PRESET, SEA_EXPRESS_RULE_FIELDS,
  type AdminSeaExpressRates,
} from "./seaExpressAdmin";

export function SeaExpressRuleEditor({ values, inherited, onChange, idPrefix }: {
  values: Partial<SeaExpressRules>;
  inherited?: Partial<SeaExpressRules>;
  onChange: (values: Partial<SeaExpressRules>) => void;
  idPrefix: string;
}) {
  // A malformed edit is shown as entered; save validation rejects it rather than resetting other settings.
  const defaults = resolveSeaExpressRules(inherited);
  return <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
    {SEA_EXPRESS_RULE_FIELDS.map(field => <div key={field.key}>
      <Label htmlFor={`${idPrefix}-${field.key}`} className="text-xs text-muted-foreground">{field.label}</Label>
      <Input id={`${idPrefix}-${field.key}`} type="number" min={field.min} step={field.step}
        value={values[field.key] ?? defaults[field.key]}
        onChange={event => onChange({ ...values, [field.key]: event.target.value.trim() === "" ? NaN : Number(event.target.value) })}
        className="mt-1" />
      {inherited && <p className="text-xs text-muted-foreground mt-1">{values[field.key] === undefined ? "沿用共用海快規則" : "此品類明確覆寫"}</p>}
    </div>)}
  </div>;
}

export function SeaExpressAdminSettings({ rates, loadError, busy, onChange, onSave, onReload }: {
  rates: AdminSeaExpressRates | null;
  loadError: string | null;
  busy: boolean;
  onChange: (rates: AdminSeaExpressRates) => void;
  onSave: () => void;
  onReload: () => void;
}) {
  const [showPreset, setShowPreset] = useState(false);
  const preset = SEA_EXPRESS_CONFIRMED_PRESET;
  return <Card>
    <CardHeader className="pb-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <CardTitle className="text-base flex items-center gap-2"><Zap className="h-4 w-4 text-amber-500" />海快包裹費率</CardTitle>
          <CardDescription className="text-xs mt-1">以客戶打包完成的每一個最後出貨包為單位，外箱材積重與整包總實重取較高者；不是來源商品逐件計費。</CardDescription>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" disabled={!rates || busy} onClick={() => setShowPreset(true)}>確認本次海快規則草稿</Button>
          <Button size="sm" className="gap-1.5" disabled={!rates || busy} onClick={onSave}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}儲存海快費率
          </Button>
        </div>
      </div>
    </CardHeader>
    <CardContent className="space-y-5">
      {!rates && <div role="alert" className="rounded border border-destructive/30 p-3 text-sm text-destructive">
        <p>{loadError || "海快設定尚未完整載入，不能以預設單價保存。"}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={onReload}>重新載入海快設定</Button>
      </div>}
      {rates && <>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 border rounded-lg bg-amber-50/50">
          <div>
            <Label htmlFor="sea-express-rate">專用海快入口每公斤單價 (TWD/kg)</Label>
            <Input id="sea-express-rate" type="number" min={1} value={rates.ratePerKg}
              onChange={event => onChange({ ...rates, ratePerKg: event.target.value.trim() === "" ? NaN : Number(event.target.value) })} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="sea-express-minimum">專用海快入口整筆低消 (TWD)</Label>
            <Input id="sea-express-minimum" type="number" min={0} value={rates.minimumCharge}
              onChange={event => onChange({ ...rates, minimumCharge: event.target.value.trim() === "" ? NaN : Number(event.target.value) })} className="mt-1" />
          </div>
          <p className="sm:col-span-2 text-xs text-muted-foreground">保留實際載入的單價與低消；品類入口沿用各品類公斤單價及原整筆低消，不會由此同步改價。規則草稿不更動單價或低消。</p>
        </div>
        <SeaExpressRuleEditor idPrefix="sea-express-global" values={rates}
          onChange={rules => onChange({ ...rates, ...rules })} />
        <div className="p-3 rounded bg-blue-50 text-blue-700 text-xs space-y-1">
          <p className="font-medium">海快計費邏輯（以下為尚待保存的共用規則）</p>
          <p>1. 計費重量 = max(最後外箱長(cm) × 寬(cm) × 高(cm) ÷ {rates.volumeDivisor}，整包總實重(kg))，每包運費 = 計費重量 × 現有每公斤單價；沿用既有進位。</p>
          <p>2. 每一最後出貨包整包實重 &lt; {rates.minWeightForFreeDelivery}kg，加 NT${rates.underweightDeliveryFee} 一次；等於門檻不加。不逐包內原始商品加收，也不把不同出貨包重量合計免收。</p>
          <p>3. 單一最後出貨包整包實重 ≤ {rates.maxPackedWeight}kg；超過拒絕海快出貨包，請拆包或聯絡客服，不套用家具超重費。</p>
          <p>4. 最後外箱材數 = 最後外箱長 × 寬 × 高 ÷ {rates.caiVolumeDivisor}；材與材積重 kg 分開。</p>
          <p>{seaExpressTransferBoardNotice(rates)}</p>
          <p>5. 整筆低消、偏遠費與歷史快照沿用既有規則；此區規則僅適用明確選擇海快模式的品類，家具設定不變。</p>
          <p>來源商品外箱體積不能加總冒充最後外箱。客戶估填只能作預估，正式結算須倉庫核對最後外箱及含外箱／包材的整包總實重。</p>
        </div>
      </>}
    </CardContent>
    <Dialog open={showPreset} onOpenChange={setShowPreset}>
      <DialogContent>
        <DialogHeader><DialogTitle>確認套用本次海快規則草稿</DialogTitle></DialogHeader>
        <div className="text-sm space-y-2">
          <p>材積重除數 {preset.volumeDivisor}；整包實重未滿 {preset.minWeightForFreeDelivery}kg 派送費 NT${preset.underweightDeliveryFee}／最後出貨包；實重上限 {preset.maxPackedWeight}kg（含）；最後外箱超過 {preset.transferBoardThresholdCai} 材才提醒新竹貨運如收轉板費實報實銷。</p>
          <p>僅套入以上五項共用規則草稿，不修改每公斤單價、低消、材換算除數、其他家具常數或品類覆寫。套用後仍須按「儲存海快費率」才會保存。</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setShowPreset(false)}>取消</Button>
          <Button disabled={!rates} onClick={() => { if (rates) onChange(applySeaExpressPreset(rates)); setShowPreset(false); }}>確認套用草稿（不儲存）</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </Card>;
}
