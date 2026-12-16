import { UiText } from "@/components/UiText";
import { useMemo, useState } from "react";
import {
  AdminActionBar,
  AdminRuleHelp,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import { Switch } from "@/components/ui/switch";
import {
  useWorkspace11State,
  workspace11Changed,
  type Workspace11StateChange,
} from "@/components/admin/workspace-11-state";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import type { MallAdminSkuDTO } from "@shared/mall";
import {
  estimateMallCost,
  mallCostFields,
  type MallCostInputs,
  type MallSkuCostDTO,
} from "@shared/mallV397Costs";
import {
  assertNoPromotionOverlap,
  promotionSalePrice,
  promotionIsActive,
  type MallPromotionDTO,
} from "@shared/mallV397Pricing";
import { Field, Choice, Loading, Failure, actionClass } from "../v394/ui";
import { errorMessage, dateTime, money } from "../v394/helpers";
import {
  buildCost,
  buildPromotion,
  costDraft,
  promotionDraft,
  type CostDraft,
  type PromotionDraft,
} from "./productHelpers";

export const costLabels = {
  productCostCny: "商品成本（CNY／件）",
  chinaFreightCny: "大陸境內運費（CNY／件）",
  reinforcementCny: "加固包裝（CNY／件）",
  taiwanFreightTwd: "赴台運費（TWD／件）",
  exchangeRate: "匯率（1 CNY＝多少 TWD）",
} as const;
export const promotionLabels = {
  DIRECT_PRICE: "指定活動價（TWD）",
  AMOUNT_OFF: "減固定金額（TWD）",
  PERCENT_OFF: "降低百分比（20＝便宜20%）",
} as const;
const critical =
  "rounded-xl border border-red-200 bg-red-50 p-3 font-bold text-red-900";

// Only mount this boundary after an explicit independent mall_costs/super_admin grant.
export function ProductCostPanel({
  sku,
  onChanged,
  onStateChange,
}: {
  sku: MallAdminSkuDTO;
  onChanged: () => Promise<void>;
  onStateChange?: Workspace11StateChange;
}) {
  const input = useMemo(() => ({ skuId: sku.id }), [sku.id]);
  const query = trpc.mallAdmin.cost.useQuery(input);
  const save = trpc.mallAdmin.saveCost.useMutation();
  const [generation, setGeneration] = useState(0);
  const [saved, setSaved] = useState(false);
  if (query.isLoading && !query.data) return <Loading label="讀取私有成本中" />;
  if (query.error && !query.data)
    return (
      <Failure
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data)
    return (
      <p role="alert" className={critical}>
        <UiText
          id="copy.17cd48fa41bc3e7befc1"
          fallback={"缺少成本回應，未以零代填。"}
        />
      </p>
    );
  return (
    <section className="space-y-3">
      {saved && (
        <p role="status" className="rounded-lg border p-3">
          本規格私有成本已儲存。
        </p>
      )}
      <ProductCostForm
        key={`${sku.id}-${generation}`}
        sku={sku}
        original={query.data}
        onStateChange={onStateChange}
        busy={save.isPending}
        onSave={async data => {
          await save.mutateAsync(data);
          toast.success("私有成本已儲存。");
          setSaved(true);
          await query.refetch();
          setGeneration(current => current + 1);
          await onChanged();
        }}
      />
    </section>
  );
}
export function ProductCostForm({
  sku,
  original,
  busy,
  onSave,
  onStateChange,
}: {
  sku: MallAdminSkuDTO;
  original: MallSkuCostDTO;
  busy: boolean;
  onStateChange?: Workspace11StateChange;
  onSave: (data: MallCostInputs["saveCost"]) => Promise<void>;
}) {
  const [snapshot] = useState(original);
  const [draft, setDraft] = useState(() => costDraft(snapshot));
  const [working, setWorking] = useState(false);
  const dirty = workspace11Changed(draft, costDraft(snapshot));
  const blocked = busy || working;
  useWorkspace11State(onStateChange, dirty, blocked);
  const canLeave = useAdminLeaveGuard(dirty, blocked);
  const [quantity, setQuantity] = useState("1");
  const [failure, setFailure] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const patch = (value: Partial<CostDraft>) => {
    setDraft(d => ({ ...d, ...value }));
    setFailure(null);
    setSuccess(false);
  };
  const estimate = (() => {
    try {
      if (!/^\d+$/.test(quantity)) throw new Error("估算數量須為1–10000的整數");
      return {
        value: estimateMallCost(
          {
            productCostCny: draft.productCostCny.trim() || null,
            chinaFreightCny: draft.chinaFreightCny.trim() || null,
            reinforcementCny: draft.reinforcementCny.trim() || null,
            taiwanFreightTwd: draft.taiwanFreightTwd.trim() || null,
            exchangeRate: draft.exchangeRate.trim() || null,
          },
          Number(quantity)
        ),
        error: null,
      };
    } catch (error) {
      return { value: null, error: errorMessage(error) };
    }
  })();
  return (
    <form
      className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/40 p-4"
      aria-label={`${sku.skuCode} 私有成本`}
      onSubmit={async event => {
        event.preventDefault();
        if (blocked) return;
        setFailure(null);
        setSuccess(false);
        try {
          setWorking(true);
          await onSave(buildCost(sku, snapshot, draft));
          setSuccess(true);
        } catch (error) {
          setFailure(errorMessage(error));
        } finally {
          setWorking(false);
        }
      }}
    >
      <h3 className="font-semibold text-blue-900">
        私有每件成本 · {sku.skuCode}
      </h3>
      <p className="text-sm leading-6">
        成本版本 {snapshot.revision} · SKU版本 {sku.revision}
        <UiText
          id="copy.28e8a1d4ab31873d51bf"
          fallback={
            "。空白保存為 NULL，明確 0 才代表免費。僅內部估算，完全不更改售價。"
          }
        />
      </p>
      <fieldset disabled={blocked} className="grid gap-4 sm:grid-cols-2">
        {mallCostFields.map(field => (
          <Field
            key={field}
            label={costLabels[field]}
            value={draft[field]}
            onChange={value => patch({ [field]: value })}
            hint={
              field === "exchangeRate"
                ? "最多八位小數，必須大於零；未填仍為NULL。"
                : "最多四位小數，每件金額；留白為NULL。"
            }
          />
        ))}
        <Field
          label="匯率來源"
          value={draft.rateSource}
          onChange={rateSource => patch({ rateSource })}
        />
        <Field
          label="匯率日期（台灣時間）"
          type="datetime-local"
          value={draft.rateAsOf}
          onChange={rateAsOf => patch({ rateAsOf })}
        />
        <Field
          label="估算數量（不儲存）"
          value={quantity}
          onChange={setQuantity}
          type="number"
        />
        <Field
          label="成本變更原因"
          required
          value={draft.reason}
          onChange={reason => patch({ reason })}
        />
      </fieldset>
      <div role="status" className="rounded-xl bg-white p-3 text-sm leading-6">
        {estimate.error ? (
          <p className="font-bold text-red-900">{estimate.error}</p>
        ) : estimate.value?.complete ? (
          <>
            <p>
              每件估算 {money(estimate.value.perUnitTotal!)}；
              {estimate.value.quantity} 件總估算 {money(estimate.value.total!)}
            </p>
            <p>
              <UiText
                id="copy.c0e36c981064e91a407d"
                fallback={
                  "三項CNY合計 × 匯率 ＋ 赴台TWD；總額以未四捨五入每件值乘數量，最後取TWD兩位。"
                }
              />
            </p>
          </>
        ) : (
          <p>
            <UiText
              id="copy.6ee8d4ceb27d5372e904"
              fallback={"估算不完整（NULL），尚缺："}
            />
            {estimate.value?.missingFields.map(f => costLabels[f]).join("、")}
            <UiText
              id="copy.399ac6bb44790a8335e8"
              fallback={"。總額未計算，不默算0。"}
            />
          </p>
        )}
      </div>
      {failure && (
        <p role="alert" className={critical}>
          {failure}
          <UiText
            id="copy.35c8df5608be104481bb"
            fallback={"；未宣稱儲存成功。若版號衝突請重新載入並重填。"}
          />
        </p>
      )}
      {success && <p role="status">私有成本已儲存。</p>}
      <AdminActionBar status="僅儲存本規格私有成本；不更改售價、活動或庫存。">
        <Button
          type="submit"
          disabled={blocked || !!estimate.error}
          className={`${actionClass} bg-blue-700 text-white`}
        >
          {blocked ? "儲存中…" : "儲存私有成本"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={blocked}
          className={actionClass}
          onClick={() => {
            if (!canLeave()) return;
            setDraft(costDraft(snapshot));
            setFailure(null);
            setSuccess(false);
          }}
        >
          取消成本修改
        </Button>
      </AdminActionBar>
    </form>
  );
}
export function ProductPromotionPanel({
  sku,
  onChanged,
  onStateChange,
}: {
  sku: MallAdminSkuDTO;
  onChanged: () => Promise<void>;
  onStateChange?: Workspace11StateChange;
}) {
  const input = useMemo(() => ({ skuId: sku.id }), [sku.id]);
  const query = trpc.mallAdmin.promotions.useQuery(input);
  const save = trpc.mallAdmin.savePromotion.useMutation();
  const [saved, setSaved] = useState(false);
  const [editor, setEditor] = useState<
    MallPromotionDTO | "WAREHOUSE" | "DIRECT_TW" | null
  >(null);
  if (query.isLoading && !query.data)
    return <Loading label="讀取 SKU 雙配送活動中" />;
  if (query.error && !query.data)
    return (
      <Failure
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data)
    return (
      <p role="alert" className={critical}>
        <UiText
          id="copy.9cd304d55f215a4a841f"
          fallback={"缺少活動回應，不能提交。"}
        />
      </p>
    );
  const rows: MallPromotionDTO[] = query.data;
  return (
    <section
      className="space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-4"
      aria-label={`${sku.skuCode} 活動`}
    >
      {saved && (
        <p role="status" className="rounded-lg border p-3">
          本規格活動與啟停已儲存。
        </p>
      )}
      <h3 className="font-semibold">
        SKU雙配送活動 · {sku.skuCode} · SKU版本 {sku.revision}
      </h3>
      <AdminRuleHelp title="活動時間與生效規則">
        <UiText
          id="copy.136a7152c12f31e414dd"
          fallback={
            "原價不覆寫；開始包含、結束不包含（UTC半開期間）。畫面使用台灣時間，儲存轉UTC。同SKU同配送啟用活動不可重疊。"
          }
        />
      </AdminRuleHelp>
      <div className="flex flex-wrap gap-3">
        {(["WAREHOUSE", "DIRECT_TW"] as const).map(mode => (
          <Button
            type="button"
            key={mode}
            variant="outline"
            className={actionClass}
            disabled={save.isPending || !!editor}
            onClick={() => setEditor(mode)}
          >
            新增{mode === "WAREHOUSE" ? "送倉" : "直送台灣"}活動
          </Button>
        ))}
      </div>
      {!rows.length && (
        <p>
          <UiText
            id="copy.eb7174627d31ceea52e2"
            fallback={"尚無活動；依原雙售價販售。"}
          />
        </p>
      )}
      {rows.map(p => (
        <article
          key={p.id}
          className="rounded-xl bg-white p-3 text-sm leading-6"
        >
          <p className="font-semibold">
            {p.deliveryMode === "WAREHOUSE" ? "送倉" : "直送台灣"} ·{" "}
            {promotionLabels[p.type]} {p.value} · 活動版本 {p.revision}
          </p>
          <p>
            {dateTime(p.startsAt)}（含）→ {dateTime(p.endsAt)}（不含）
          </p>
          <p>
            {!p.isEnabled
              ? "已停用"
              : promotionIsActive(p, new Date())
                ? "活動生效中"
                : new Date(p.startsAt).getTime() > Date.now()
                  ? "已啟用／尚未開始"
                  : "已啟用／已結束"}
          </p>
          <Button
            type="button"
            variant="outline"
            className={actionClass}
            disabled={save.isPending || !!editor}
            onClick={() => setEditor(p)}
          >
            編輯／啟停此活動
          </Button>
        </article>
      ))}
      {editor && (
        <ProductPromotionForm
          key={
            typeof editor === "string"
              ? editor
              : `${editor.id}-${editor.revision}`
          }
          sku={sku}
          rows={rows}
          onStateChange={onStateChange}
          original={typeof editor === "string" ? undefined : editor}
          deliveryMode={
            typeof editor === "string" ? editor : editor.deliveryMode
          }
          busy={save.isPending}
          onCancel={() => setEditor(null)}
          onSave={async data => {
            await save.mutateAsync(data);
            setSaved(true);
            setEditor(null);
            await query.refetch();
            await onChanged();
          }}
        />
      )}
    </section>
  );
}
export function ProductPromotionForm({
  sku,
  rows,
  original,
  deliveryMode,
  busy,
  onSave,
  onStateChange,
  onCancel,
}: {
  sku: MallAdminSkuDTO;
  rows: readonly MallPromotionDTO[];
  original?: MallPromotionDTO;
  deliveryMode: PromotionDraft["deliveryMode"];
  busy: boolean;
  onStateChange?: Workspace11StateChange;
  onSave: (data: ReturnType<typeof buildPromotion>) => Promise<void>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<PromotionDraft>(() => ({
    ...promotionDraft(original),
    deliveryMode,
  }));
  const [failure, setFailure] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const dirty = workspace11Changed(draft, {
    ...promotionDraft(original),
    deliveryMode,
  });
  const blocked = busy || working;
  useWorkspace11State(onStateChange, dirty, blocked);
  const canLeave = useAdminLeaveGuard(dirty, blocked);
  const patch = (value: Partial<PromotionDraft>) => {
    setDraft(d => ({ ...d, ...value }));
    setFailure(null);
  };
  const preview = (() => {
    try {
      const data = buildPromotion(
        sku,
        { ...draft, reason: draft.reason || "活動預覽" },
        original
      );
      assertNoPromotionOverlap(
        { ...data, id: original?.id ?? -1, revision: original?.revision ?? 1 },
        rows
      );
      const price = promotionSalePrice(
        draft.deliveryMode === "WAREHOUSE"
          ? sku.warehousePrice
          : sku.directPrice,
        data.type,
        data.value
      );
      return { price, error: null };
    } catch (error) {
      return { price: null, error: errorMessage(error) };
    }
  })();
  return (
    <form
      className="space-y-4 rounded-xl border bg-white p-4"
      aria-label="活動專用編輯"
      onSubmit={async event => {
        event.preventDefault();
        if (blocked) return;
        setFailure(null);
        try {
          if (preview.error) throw new Error(preview.error);
          setWorking(true);
          await onSave(buildPromotion(sku, draft, original));
        } catch (error) {
          setFailure(errorMessage(error));
        } finally {
          setWorking(false);
        }
      }}
    >
      <fieldset disabled={blocked} className="grid gap-4 sm:grid-cols-2">
        <Choice
          label="活動配送"
          value={draft.deliveryMode}
          disabled={!!original}
          onChange={v =>
            patch({
              deliveryMode: v === "DIRECT_TW" ? "DIRECT_TW" : "WAREHOUSE",
            })
          }
        >
          <option value="WAREHOUSE">送倉</option>
          <option value="DIRECT_TW">直送台灣</option>
        </Choice>
        <Choice
          label="活動類型"
          value={draft.type}
          onChange={v =>
            patch({
              type:
                v === "PERCENT_OFF"
                  ? v
                  : v === "AMOUNT_OFF"
                    ? v
                    : "DIRECT_PRICE",
            })
          }
        >
          {Object.entries(promotionLabels).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </Choice>
        <Field
          label={promotionLabels[draft.type]}
          required
          value={draft.value}
          onChange={value => patch({ value })}
        />
        <label className="flex min-h-11 items-center gap-3">
          <Switch
            aria-label="啟用此活動"
            checked={draft.isEnabled}
            onCheckedChange={isEnabled => patch({ isEnabled })}
          />
          <span>
            此活動 · {draft.isEnabled ? "已啟用" : "已停用"}（儲存後生效）
          </span>
        </label>
        <Field
          label="活動開始（台灣時間，含）"
          hint="以台灣時間填寫；從此刻開始生效。"
          required
          type="datetime-local"
          value={draft.startsAt}
          onChange={startsAt => patch({ startsAt })}
        />
        <Field
          label="活動結束（台灣時間，不含）"
          hint="台灣時間；結束時間不含當刻。"
          required
          type="datetime-local"
          value={draft.endsAt}
          onChange={endsAt => patch({ endsAt })}
        />
        <Field
          label="活動變更原因"
          required
          value={draft.reason}
          onChange={reason => patch({ reason })}
        />
      </fieldset>
      <div
        role="status"
        className="rounded-xl bg-amber-50 p-3 text-sm leading-6"
      >
        原價{" "}
        {money(
          draft.deliveryMode === "WAREHOUSE"
            ? sku.warehousePrice
            : sku.directPrice
        )}{" "}
        →{" "}
        {preview.price
          ? `期間活動價 ${money(preview.price)}${draft.isEnabled ? "" : "（停用，實際仍用原價）"}`
          : "尚無有效活動預覽"}
        。
        {preview.error && (
          <span className="font-bold text-red-900">{preview.error}</span>
        )}
      </div>
      {failure && (
        <p role="alert" className={critical}>
          {failure}
          <UiText
            id="copy.22380c90bec34fc6fb62"
            fallback={"。未儲存活動；請處理錯誤或重新載入版本。"}
          />
        </p>
      )}
      <AdminActionBar status="僅儲存本規格活動與啟停；不更改商品原價或成本。">
        <Button
          type="submit"
          disabled={blocked || !!preview.error}
          className={`${actionClass} bg-blue-700 text-white`}
        >
          儲存活動／啟停
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={blocked}
          className={actionClass}
          onClick={() => {
            if (canLeave()) onCancel();
          }}
        >
          取消活動編輯
        </Button>
      </AdminActionBar>
    </form>
  );
}
