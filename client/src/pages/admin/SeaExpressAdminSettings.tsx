import { formatMoney } from "@/lib/money";
import { FeatureDecoration } from "@/components/brand/FeatureArtwork";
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
  return <Card className="feature-page feature-panel">
    <CardHeader className="pb-3">
      <div className="brand-live-header"><FeatureDecoration name="logo" /><div className="brand-live-copy space-y-3">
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
      </div></div>
    </CardHeader>
    <CardContent className="space-y-5">
      {!rates && <div role="alert" className="rounded border border-destructive/30 p-3 text-sm text-destructive">
        <p>{loadError || "海快設定尚未完整載入，不能以預設單價保存。"}</p>
        <Button variant="outline" size="sm" className="mt-2" onClick={onReload}>重新載入海快設定</Button>
      </div>}
      {rates && <>
        <div className="feature-form grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="sea-express-rate">專用海快入口每公斤單價 (TWD/kg)</Label>
            <Input id="sea-express-rate" type="number" min={1} value={rates.ratePerKg}
              onChange={event => onChange({ ...rates, ratePerKg: event.target.value.trim() === "" ? NaN : Number(event.target.value) })} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="sea-express-minimum">整筆海快最低計費重量 (kg)</Label>
            <Input id="sea-express-minimum" type="number" min={0} step="0.1" value={rates.minimumChargeableWeightKg ?? ""}
              onChange={event => onChange({ ...rates, minimumChargeableWeightKg: event.target.value.trim() === "" ? NaN : Number(event.target.value) })} className="mt-1" />
            {rates.minimumChargeableWeightKg === undefined && <p className="text-xs mt-1">目前沿用原最低運費 NT${formatMoney(rates.minimumCharge)}；儲存公斤數後才切換。</p>}
            <Button variant="outline" size="sm" disabled={busy} className="mt-2" onClick={() => onChange({ ...rates, minimumChargeableWeightKg: 5 })}>套用整筆5kg低消（不儲存）</Button>
          </div>
          <p className="sm:col-span-2 text-xs text-muted-foreground">低消只套整筆海快一次，以最低公斤數 × 共用每公斤單價換算，取代原最低金額；各外箱仍以實重與材積重取高計費。單價及其他費率不變。</p>
        </div>
        <section className="feature-panel space-y-4 p-5"><h2 className="feature-section-title font-bold">最後外箱與整包實重規則</h2><SeaExpressRuleEditor idPrefix="sea-express-global" values={rates}
          onChange={rules => onChange({ ...rates, ...rules })} /></section>
        <div className="feature-notice p-4 text-sm space-y-2">
          <p className="font-medium">海快計費邏輯（以下為尚待保存的共用規則）</p>
          <p>1. 計費重量 = max(最後外箱長(cm) × 寬(cm) × 高(cm) ÷ {rates.volumeDivisor}，整包總實重(kg))，每包運費 = 計費重量 × 現有每公斤單價；沿用既有進位。</p>
          <p>2. 每一最後出貨包整包實重 &lt; {rates.minWeightForFreeDelivery}kg，加 NT${formatMoney(rates.underweightDeliveryFee)} 一次；等於門檻不加。不逐包內原始商品加收，也不把不同出貨包重量合計免收。</p>
          <p>3. 單一最後出貨包整包實重 ≤ {rates.maxPackedWeight}kg；超過拒絕海快出貨包，請拆包或聯絡客服，不套用家具超重費。</p>
          <p>4. 最後外箱材數 = 最後外箱長 × 寬 × 高 ÷ {rates.caiVolumeDivisor}；材與材積重 kg 分開。</p>
          <p>{seaExpressTransferBoardNotice(rates)}</p>
          <p>5. 整筆最低公斤數不逐箱重複收取；偏遠費另計，歷史費用不重新計算，家具設定不變。</p>
          <p>來源商品外箱體積不能加總冒充最後外箱。客戶估填只能作預估，正式結算須倉庫核對最後外箱及含外箱／包材的整包總實重。</p>
        </div>
      </>}
    </CardContent>
    <Dialog open={showPreset} onOpenChange={setShowPreset}>
      <DialogContent className="feature-page">
        <DialogHeader><DialogTitle>確認套用本次海快規則草稿</DialogTitle></DialogHeader>
        <div className="text-sm space-y-2">
          <p>材積重除數 {preset.volumeDivisor}；整包實重未滿 {preset.minWeightForFreeDelivery}kg 派送費 NT${formatMoney(preset.underweightDeliveryFee)}／最後出貨包；實重上限 {preset.maxPackedWeight}kg（含）；最後外箱超過 {preset.transferBoardThresholdCai} 材才提醒新竹貨運如收轉板費實報實銷。</p>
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
