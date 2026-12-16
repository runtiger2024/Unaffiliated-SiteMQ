import { UiText } from "@/components/UiText";
import { formatMoney } from "@/lib/money";
import { FeatureDecoration } from "@/components/brand/FeatureArtwork";
import { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Save, Loader2, Zap } from "lucide-react";
import {
  resolveSeaExpressRules,
  seaExpressTransferBoardNotice,
  type SeaExpressRules,
} from "@shared/seaExpress";
import {
  applySeaExpressPreset,
  SEA_EXPRESS_CONFIRMED_PRESET,
  SEA_EXPRESS_RULE_FIELDS,
  type AdminSeaExpressRates,
} from "./seaExpressAdmin";
import {
  AdminActionBar,
  AdminRuleHelp,
} from "@/components/admin/AdminWorkspaces";

export function SeaExpressRuleEditor({
  values,
  inherited,
  onChange,
  idPrefix,
}: {
  values: Partial<SeaExpressRules>;
  inherited?: Partial<SeaExpressRules>;
  onChange: (values: Partial<SeaExpressRules>) => void;
  idPrefix: string;
}) {
  // A malformed edit is shown as entered; save validation rejects it rather than resetting other settings.
  const defaults = resolveSeaExpressRules(inherited);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {SEA_EXPRESS_RULE_FIELDS.map(field => (
        <div key={field.key}>
          <Label
            htmlFor={`${idPrefix}-${field.key}`}
            className="text-xs text-muted-foreground"
          >
            {field.label}
          </Label>
          <Input
            id={`${idPrefix}-${field.key}`}
            type="number"
            min={field.min}
            step={field.step}
            value={values[field.key] ?? defaults[field.key]}
            onChange={event =>
              onChange({
                ...values,
                [field.key]:
                  event.target.value.trim() === ""
                    ? NaN
                    : Number(event.target.value),
              })
            }
            className="mt-1"
          />
          {inherited && (
            <p className="text-xs text-muted-foreground mt-1">
              {values[field.key] === undefined
                ? "沿用共用海快規則"
                : "此品類明確覆寫"}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

export function SeaExpressAdminSettings({
  rates,
  loadError,
  busy,
  onChange,
  onSave,
  onReload,
  dirty = false,
  saveError,
  saved = false,
}: {
  rates: AdminSeaExpressRates | null;
  loadError: string | null;
  busy: boolean;
  dirty?: boolean;
  saveError?: string | null;
  saved?: boolean;
  onChange: (rates: AdminSeaExpressRates) => void;
  onSave: () => void;
  onReload: () => void;
}) {
  const [showPreset, setShowPreset] = useState(false);
  const preset = SEA_EXPRESS_CONFIRMED_PRESET;
  return (
    <Card className="feature-page feature-panel">
      <CardHeader className="pb-3">
        <div className="brand-live-header">
          <FeatureDecoration name="logo" />
          <div className="brand-live-copy space-y-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" />
                海快包裹費率
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                <UiText
                  id="copy.d2dbda796acda64b2f65"
                  fallback={
                    "以客戶打包完成的每一個最後出貨包為單位，外箱材積重與整包總實重取較高者；不是來源商品逐件計費。"
                  }
                />
              </CardDescription>
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                disabled={!rates || busy}
                onClick={() => setShowPreset(true)}
              >
                確認本次海快規則草稿
              </Button>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {!rates && (
          <div
            role="alert"
            className="rounded border border-destructive/30 p-3 text-sm text-destructive"
          >
            <p>{loadError || "海快設定尚未完整載入，不能以預設單價保存。"}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={onReload}
            >
              重新載入海快設定
            </Button>
          </div>
        )}
        {rates && (
          <>
            <fieldset disabled={busy} className="min-w-0 space-y-5">
              <div className="feature-form grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="sea-express-rate">
                    <UiText
                      id="copy.f348aa5453d83069cdf5"
                      fallback={"專用海快入口每公斤單價 (TWD/kg)"}
                    />
                  </Label>
                  <Input
                    id="sea-express-rate"
                    type="number"
                    min={1}
                    value={rates.ratePerKg}
                    onChange={event =>
                      onChange({
                        ...rates,
                        ratePerKg:
                          event.target.value.trim() === ""
                            ? NaN
                            : Number(event.target.value),
                      })
                    }
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="sea-express-minimum">
                    <UiText
                      id="copy.2a12824513aee2f54259"
                      fallback={"整筆海快最低計費重量 (kg)"}
                    />
                  </Label>
                  <Input
                    id="sea-express-minimum"
                    type="number"
                    min={0}
                    step="0.1"
                    value={rates.minimumChargeableWeightKg ?? ""}
                    onChange={event =>
                      onChange({
                        ...rates,
                        minimumChargeableWeightKg:
                          event.target.value.trim() === ""
                            ? NaN
                            : Number(event.target.value),
                      })
                    }
                    className="mt-1"
                  />
                  {rates.minimumChargeableWeightKg === undefined && (
                    <p className="text-xs mt-1">
                      <UiText
                        id="copy.2602236109c3dfafc25c"
                        fallback={"目前沿用原最低運費 NT$"}
                      />
                      {formatMoney(rates.minimumCharge)}；儲存公斤數後才切換。
                    </p>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    className="mt-2"
                    onClick={() =>
                      onChange({ ...rates, minimumChargeableWeightKg: 5 })
                    }
                  >
                    套用整筆5kg低消（不儲存）
                  </Button>
                </div>
                <p className="sm:col-span-2 text-xs text-muted-foreground">
                  <UiText
                    id="copy.a67afebd918fb915fc0f"
                    fallback={
                      "低消只套整筆海快一次，以最低公斤數 × 共用每公斤單價換算，取代原最低金額；各外箱仍以實重與材積重取高計費。單價及其他費率不變。"
                    }
                  />
                </p>
              </div>
              <section className="feature-panel space-y-4 p-5">
                <h2 className="feature-section-title font-bold">
                  最後外箱與整包實重規則
                </h2>
                <SeaExpressRuleEditor
                  idPrefix="sea-express-global"
                  values={rates}
                  onChange={rules => onChange({ ...rates, ...rules })}
                />
              </section>
              <AdminRuleHelp title="海快計費規則與歷史費用">
                <p className="font-medium">
                  <UiText
                    id="copy.c5d1e6608b3c2ef85cf7"
                    fallback={"海快計費邏輯（以下為尚待保存的共用規則）"}
                  />
                </p>
                <p>
                  <UiText
                    id="copy.99264c0083d4b1417144"
                    fallback={
                      "1. 計費重量 = max(最後外箱長(cm) × 寬(cm) × 高(cm) ÷ "
                    }
                  />
                  {rates.volumeDivisor}
                  <UiText
                    id="copy.0321fc8fa3b33cc47f18"
                    fallback={
                      "，整包總實重(kg))，每包運費 = 計費重量 × 現有每公斤單價；沿用既有進位。"
                    }
                  />
                </p>
                <p>
                  <UiText
                    id="copy.38d7c2dd18272e60db54"
                    fallback={"2. 每一最後出貨包整包實重 < "}
                  />
                  {rates.minWeightForFreeDelivery}kg，加 NT$
                  {formatMoney(rates.underweightDeliveryFee)}
                  <UiText
                    id="copy.773c804c64f80528f664"
                    fallback={
                      "一次；等於門檻不加。不逐包內原始商品加收，也不把不同出貨包重量合計免收。"
                    }
                  />
                </p>
                <p>
                  <UiText
                    id="copy.1c81b552f9987a0fbea4"
                    fallback={"3. 單一最後出貨包整包實重 ≤ "}
                  />
                  {rates.maxPackedWeight}
                  <UiText
                    id="copy.0d79df5b3f730235a057"
                    fallback={
                      "kg；超過拒絕海快出貨包，請拆包或聯絡客服，不套用家具超重費。"
                    }
                  />
                </p>
                <p>
                  <UiText
                    id="copy.cbceb24b4538cafd16e2"
                    fallback={"4. 最後外箱材數 = 最後外箱長 × 寬 × 高 ÷ "}
                  />
                  {rates.caiVolumeDivisor}
                  <UiText
                    id="copy.da78f737cbaa762f7be6"
                    fallback={"；材與材積重 kg 分開。"}
                  />
                </p>
                <p>{seaExpressTransferBoardNotice(rates)}</p>
                <p>
                  <UiText
                    id="copy.a9469e4417eb74347991"
                    fallback={
                      "5. 整筆最低公斤數不逐箱重複收取；偏遠費另計，歷史費用不重新計算，家具設定不變。"
                    }
                  />
                </p>
                <p>
                  <UiText
                    id="copy.1b84f378648312fb6a17"
                    fallback={
                      "來源商品外箱體積不能加總冒充最後外箱。客戶估填只能作預估，正式結算須倉庫核對最後外箱及含外箱／包材的整包總實重。"
                    }
                  />
                </p>
              </AdminRuleHelp>
            </fieldset>
          </>
        )}
        {saveError && (
          <p role="alert" className="text-sm text-destructive">
            海快費率未儲存：{saveError}；草稿已保留。
          </p>
        )}
        <AdminActionBar
          status={
            busy
              ? "海快費率儲存中，請勿離開或重複送出。"
              : dirty
                ? "海快費率尚未儲存。"
                : saved
                  ? "海快費率已儲存。"
                  : !rates
                    ? "海快設定尚未載入，禁止儲存。"
                    : "已載入海快設定。"
          }
        >
          <Button
            size="sm"
            className="gap-1.5"
            disabled={!rates || busy}
            onClick={onSave}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            儲存海快費率
          </Button>
          <p className="text-xs text-muted-foreground">
            僅儲存共用海快費率及規則，不變更品類覆寫、家具費率或歷史費用。
          </p>
        </AdminActionBar>
      </CardContent>
      <Dialog open={showPreset} onOpenChange={setShowPreset}>
        <DialogContent className="feature-page">
          <DialogHeader>
            <DialogTitle>
              <UiText
                id="copy.16aa635d911efd9756a9"
                fallback={"確認套用本次海快規則草稿"}
              />
            </DialogTitle>
          </DialogHeader>
          <div className="text-sm space-y-2">
            <p>
              材積重除數 {preset.volumeDivisor}；整包實重未滿{" "}
              {preset.minWeightForFreeDelivery}kg 派送費 NT$
              {formatMoney(
                preset.underweightDeliveryFee
              )}／最後出貨包；實重上限 {preset.maxPackedWeight}
              <UiText
                id="copy.afb4912b79c6915be262"
                fallback={"kg（含）；最後外箱超過 "}
              />
              {preset.transferBoardThresholdCai}
              <UiText
                id="copy.3b99a81538ff2a971343"
                fallback={"材才提醒新竹貨運如收轉板費實報實銷。"}
              />
            </p>
            <p>
              <UiText
                id="copy.5f02ea8223f84d3086cf"
                fallback={
                  "僅套入以上五項共用規則草稿，不修改每公斤單價、低消、材換算除數、其他家具常數或品類覆寫。套用後仍須按「儲存海快費率」才會保存。"
                }
              />
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPreset(false)}>
              取消
            </Button>
            <Button
              disabled={!rates}
              onClick={() => {
                if (rates) onChange(applySeaExpressPreset(rates));
                setShowPreset(false);
              }}
            >
              確認套用草稿（不儲存）
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
