import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import type { MallAdminProductDTO, MallAdminSkuDTO } from "@shared/mall";
import type {
  MallBulkInput,
  MallBulkPreviewDTO,
  MallBulkResult,
} from "@shared/mallV397Bulk";
import { Field, Check, actionClass } from "../v394/ui";
import { money, errorMessage } from "../v394/helpers";
import {
  buildBulk,
  productBulkPatch,
  skuBulkPatch,
  productInlineDraft,
  skuInlineDraft,
  type ProductInlineDraft,
  type SkuInlineDraft,
} from "./productHelpers";
import { ProductCostPanel, ProductPromotionPanel } from "./productSpecialForms";
interface SkuEdit {
  product: MallAdminProductDTO;
  sku: MallAdminSkuDTO;
  draft: SkuInlineDraft;
}
interface ProductEdit {
  product: MallAdminProductDTO;
  draft: ProductInlineDraft;
}
export function ProductBulkPreview({
  preview,
}: {
  preview: MallBulkPreviewDTO;
}) {
  return (
    <section
      className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4"
      aria-label="全批原子預覽"
    >
      <h3 className="font-bold text-blue-900">
        全批原子預覽 · {preview.skus.length} SKU／{preview.products.length} 商品
      </h3>
      <p>
        原值 →
        新值；版本與預留量將在提交交易再次檢查。任何一筆錯誤，全批不寫入，不會部分成功。
      </p>
      {preview.skus.map(row => (
        <div
          key={row.skuId}
          className="rounded-xl bg-white p-3 text-sm leading-6"
        >
          <p className="font-semibold">
            SKU #{row.skuId}／商品 #{row.productId} · SKU版本{" "}
            {row.before.revision} → {row.after.revision} · 商品版本{" "}
            {row.before.productRevision} → {row.after.productRevision}
          </p>
          <p>
            送倉 {money(row.before.warehousePrice)} →{" "}
            {money(row.after.warehousePrice)}；直送{" "}
            {money(row.before.directPrice)} → {money(row.after.directPrice)}
          </p>
          <p>
            實體庫存 {row.before.stockOnHand} → {row.after.stockOnHand}（已預留{" "}
            {row.before.stockReserved}）；預購上限{" "}
            {row.before.preorderLimit ?? "NULL"} →{" "}
            {row.after.preorderLimit ?? "NULL"}（預購預留{" "}
            {row.before.preorderReserved}）
          </p>
          <p>
            SKU啟用 {row.before.isActive ? "是" : "否"} →{" "}
            {row.after.isActive ? "是" : "否"}
          </p>
        </div>
      ))}
      {preview.products.map(row => (
        <p key={row.productId}>
          商品 #{row.productId} · 版本 {row.before.revision} →{" "}
          {row.after.revision}；排序 {row.before.sortOrder} →{" "}
          {row.after.sortOrder}；上架 {row.before.isActive ? "是" : "否"} →{" "}
          {row.after.isActive ? "是" : "否"}
        </p>
      ))}
      {!!preview.errors.length && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 p-3 font-bold text-red-900"
        >
          <p>全批拒絕；請修正全部錯誤後重新預覽。</p>
          {preview.errors.map((e, i) => (
            <p key={i}>
              {e.entity} #{e.id} · {e.field ?? "整筆"} · {e.code}：{e.message}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
export function ProductTable({
  products,
  busy,
  canCosts,
  edit,
  onChanged,
}: {
  products: MallAdminProductDTO[];
  busy: boolean;
  canCosts: boolean;
  edit: (p: MallAdminProductDTO) => void;
  onChanged: () => Promise<void>;
}) {
  const [skuEdits, setSkuEdits] = useState<Record<number, SkuEdit>>({});
  const [productEdits, setProductEdits] = useState<Record<number, ProductEdit>>(
    {}
  );
  const [reason, setReason] = useState("");
  const [batch, setBatch] = useState({
    stockDelta: "0",
    warehousePrice: "",
    directPrice: "",
    preorderLimit: "",
    isActive: "keep",
  });
  const [special, setSpecial] = useState<{
    sku: MallAdminSkuDTO;
    type: "cost" | "promotion";
  } | null>(null);
  const [frozen, setFrozen] = useState<{
    input: MallBulkInput;
    preview: MallBulkPreviewDTO;
  } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const preview = trpc.mallAdmin.previewBulk.useMutation();
  const update = trpc.mallAdmin.bulkUpdate.useMutation();
  const mutationBusy = busy || working || preview.isPending || update.isPending;
  const locked = mutationBusy || uncertain;
  const resetPreview = () => {
    setFrozen(null);
    setFailure(null);
    setSuccess(null);
  };
  const patchSku = (id: number, value: Partial<SkuInlineDraft>) => {
    resetPreview();
    setSkuEdits(rows => ({
      ...rows,
      [id]: { ...rows[id], draft: { ...rows[id].draft, ...value } },
    }));
  };
  const patchProduct = (id: number, value: Partial<ProductInlineDraft>) => {
    resetPreview();
    setProductEdits(rows => ({
      ...rows,
      [id]: { ...rows[id], draft: { ...rows[id].draft, ...value } },
    }));
  };
  const cancelSku = (id: number) => {
    resetPreview();
    setSkuEdits(rows => {
      const next = { ...rows };
      delete next[id];
      return next;
    });
  };
  const cancelProduct = (id: number) => {
    resetPreview();
    setProductEdits(rows => {
      const next = { ...rows };
      delete next[id];
      return next;
    });
  };
  const requestPreview = async (only?: {
    skuId?: number;
    productId?: number;
  }) => {
    resetPreview();
    setWorking(true);
    try {
      const skus = Object.values(skuEdits)
        .filter(e => !only || only.skuId === e.sku.id)
        .map(e => skuBulkPatch(e.product, e.sku, e.draft));
      const productRows = Object.values(productEdits)
        .filter(e => !only || only.productId === e.product.id)
        .map(e => productBulkPatch(e.product, e.draft));
      const input = buildBulk({
        requestKey: crypto.randomUUID(),
        skus,
        products: productRows,
        reason,
      });
      const result = await preview.mutateAsync(input);
      setFrozen({ input, preview: result });
    } catch (error) {
      setFailure(`${errorMessage(error)}；全批未提交。`);
    } finally {
      setWorking(false);
    }
  };
  const confirm = async () => {
    if (
      !frozen ||
      !frozen.preview.canApply ||
      frozen.preview.errors.length ||
      mutationBusy
    )
      return;
    setWorking(true);
    setFailure(null);
    try {
      const result: MallBulkResult = await update.mutateAsync(frozen.input);
      setUncertain(false);
      if (!result.success) {
        setFailure(
          `全批拒絕，沒有部分成功：${result.errors.map(e => `${e.entity} #${e.id} ${e.code} ${e.message}`).join("；")}`
        );
        setFrozen(null);
        return;
      }
      const skuIds = frozen.input.skus.map(s => s.skuId),
        productIds = frozen.input.products.map(p => p.productId);
      setSkuEdits(rows =>
        Object.fromEntries(
          Object.entries(rows).filter(([, e]) => !skuIds.includes(e.sku.id))
        )
      );
      setProductEdits(rows =>
        Object.fromEntries(
          Object.entries(rows).filter(
            ([, e]) => !productIds.includes(e.product.id)
          )
        )
      );
      setFrozen(null);
      setSuccess("本次全批已原子儲存；既有訂單快照不變。");
      try {
        await onChanged();
      } catch (error) {
        setFailure(
          `本次全批已確認儲存，但重新載入失敗：${errorMessage(error)}。請重新載入核對，不要重送新差額請求。`
        );
      }
    } catch (error) {
      setUncertain(true);
      setFailure(
        `${errorMessage(error)}；結果未確認，保留相同requestKey與原預覽，已鎖住草稿；勿重建差額請求，請用同一確認安全重送核對結果。`
      );
    } finally {
      setWorking(false);
    }
  };
  const staged =
    Object.keys(skuEdits).length + Object.keys(productEdits).length;
  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="font-bold">列內編輯與全批調整</h2>
        <p className="text-sm leading-6">
          已選 {Object.keys(skuEdits).length} SKU／
          {Object.keys(productEdits).length}{" "}
          商品。庫存預設「差額」；選取時凍結原值和雙版號，背景重載不自動合併。圖片、影片、描述、倉、活動與成本使用專用編輯器。
        </p>
        <fieldset
          disabled={locked}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <Field
            label="批量庫存差額（加／減）"
            value={batch.stockDelta}
            onChange={stockDelta => setBatch(b => ({ ...b, stockDelta }))}
          />
          <Field
            label="批量送倉原價（空白不改）"
            value={batch.warehousePrice}
            onChange={warehousePrice =>
              setBatch(b => ({ ...b, warehousePrice }))
            }
          />
          <Field
            label="批量直送原價（空白不改）"
            value={batch.directPrice}
            onChange={directPrice => setBatch(b => ({ ...b, directPrice }))}
          />
          <Field
            label="批量預購上限（空白不改）"
            value={batch.preorderLimit}
            onChange={preorderLimit => setBatch(b => ({ ...b, preorderLimit }))}
          />
          <label className="space-y-2 text-sm font-medium">
            批量SKU啟停
            <select
              aria-label="批量SKU啟停"
              value={batch.isActive}
              onChange={e =>
                setBatch(b => ({ ...b, isActive: e.target.value }))
              }
              className="block min-h-11 w-full rounded-xl border bg-white px-3"
            >
              <option value="keep">保持原狀</option>
              <option value="active">啟用</option>
              <option value="inactive">停用</option>
            </select>
          </label>
          <Field
            label="本次變更原因（必填）"
            required
            value={reason}
            onChange={v => {
              setReason(v);
              resetPreview();
            }}
          />
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            className={actionClass}
            disabled={locked || !Object.keys(skuEdits).length}
            onClick={() => {
              resetPreview();
              setSkuEdits(rows =>
                Object.fromEntries(
                  Object.entries(rows).map(([id, e]) => [
                    id,
                    {
                      ...e,
                      draft: {
                        ...e.draft,
                        stockDelta: batch.stockDelta,
                        ...(batch.warehousePrice.trim()
                          ? { warehousePrice: batch.warehousePrice }
                          : {}),
                        ...(batch.directPrice.trim()
                          ? { directPrice: batch.directPrice }
                          : {}),
                        ...(batch.preorderLimit.trim()
                          ? { preorderLimit: batch.preorderLimit }
                          : {}),
                        ...(batch.isActive !== "keep"
                          ? { isActive: batch.isActive === "active" }
                          : {}),
                      },
                    },
                  ])
                )
              );
            }}
          >
            套用到已選SKU草稿（未儲存）
          </Button>
          <Button
            type="button"
            className={`${actionClass} bg-blue-700 text-white`}
            disabled={locked || !staged}
            onClick={() => void requestPreview()}
          >
            預覽全批 {staged} 筆修改
          </Button>
          <Button
            type="button"
            variant="outline"
            className={actionClass}
            disabled={locked || !staged}
            onClick={() => {
              setSkuEdits({});
              setProductEdits({});
              resetPreview();
            }}
          >
            取消全批草稿
          </Button>
        </div>
      </section>
      {failure && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 font-bold text-red-900"
        >
          {failure} 版號或庫存衝突請取消並重新載入，不自動合併。
        </p>
      )}
      {success && (
        <p role="status" className="rounded-xl bg-blue-50 p-4 text-blue-900">
          {success}
        </p>
      )}
      {frozen && (
        <>
          <ProductBulkPreview preview={frozen.preview} />
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              className={`${actionClass} bg-blue-700 text-white`}
              disabled={
                mutationBusy ||
                !frozen.preview.canApply ||
                !!frozen.preview.errors.length
              }
              onClick={() => void confirm()}
            >
              二次確認：全批原子儲存
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              className={actionClass}
              onClick={() => setFrozen(null)}
            >
              返回修改，不提交
            </Button>
          </div>
        </>
      )}
      <table
        className="block w-full border-separate border-spacing-y-3 lg:table"
        aria-label="商品與SKU列內編輯"
      >
        <thead className="hidden lg:table-header-group">
          <tr className="text-left text-sm text-blue-900">
            <th className="p-3">商品／SKU</th>
            <th className="p-3">雙配送原售價</th>
            <th className="p-3">庫存／預購預留</th>
            <th className="p-3">狀態／操作</th>
          </tr>
        </thead>
        <tbody className="block lg:table-row-group">
          {products.map(p => (
            <ProductRows
              key={p.id}
              product={p}
              skuEdits={skuEdits}
              productEdit={productEdits[p.id]}
              locked={locked}
              canCosts={canCosts}
              onEdit={() => edit(p)}
              onProductStart={() => {
                resetPreview();
                setProductEdits(rows => ({
                  ...rows,
                  [p.id]: { product: p, draft: productInlineDraft(p) },
                }));
              }}
              onProductPatch={v => patchProduct(p.id, v)}
              onProductCancel={() => cancelProduct(p.id)}
              onProductSave={() => void requestPreview({ productId: p.id })}
              onSkuStart={sku => {
                resetPreview();
                setSkuEdits(rows => ({
                  ...rows,
                  [sku.id]: { product: p, sku, draft: skuInlineDraft(sku) },
                }));
              }}
              onSkuPatch={patchSku}
              onSkuCancel={cancelSku}
              onSkuSave={id => void requestPreview({ skuId: id })}
              onSpecial={(sku, type) => setSpecial({ sku, type })}
            />
          ))}
        </tbody>
      </table>
      {special && (
        <section className="space-y-3">
          <Button
            type="button"
            variant="outline"
            disabled={locked}
            className={actionClass}
            onClick={() => setSpecial(null)}
          >
            關閉SKU專用表單
          </Button>
          {special.type === "cost" ? (
            canCosts && (
              <ProductCostPanel
                key={special.sku.id}
                sku={special.sku}
                onChanged={onChanged}
              />
            )
          ) : (
            <ProductPromotionPanel
              key={special.sku.id}
              sku={special.sku}
              onChanged={onChanged}
            />
          )}
        </section>
      )}
    </div>
  );
}
function ProductRows({
  product: p,
  skuEdits,
  productEdit,
  locked,
  canCosts,
  onEdit,
  onProductStart,
  onProductPatch,
  onProductCancel,
  onProductSave,
  onSkuStart,
  onSkuPatch,
  onSkuCancel,
  onSkuSave,
  onSpecial,
}: {
  product: MallAdminProductDTO;
  skuEdits: Record<number, SkuEdit>;
  productEdit?: ProductEdit;
  locked: boolean;
  canCosts: boolean;
  onEdit: () => void;
  onProductStart: () => void;
  onProductPatch: (v: Partial<ProductInlineDraft>) => void;
  onProductCancel: () => void;
  onProductSave: () => void;
  onSkuStart: (s: MallAdminSkuDTO) => void;
  onSkuPatch: (id: number, v: Partial<SkuInlineDraft>) => void;
  onSkuCancel: (id: number) => void;
  onSkuSave: (id: number) => void;
  onSpecial: (s: MallAdminSkuDTO, type: "cost" | "promotion") => void;
}) {
  const cell = "block p-3 align-top lg:table-cell";
  return (
    <>
      <tr className="mb-3 block rounded-xl bg-blue-50 lg:table-row">
        <td className={cell} colSpan={2}>
          <h3 className="break-words font-semibold text-blue-900">
            {p.name} · #{p.id}
          </h3>
          <p className="text-sm">
            {p.warehouse.name}（{p.warehouse.code}）· 商品版本{" "}
            {productEdit?.product.revision ?? p.revision}
          </p>
          <Button
            type="button"
            variant="outline"
            className={actionClass}
            disabled={locked}
            onClick={onEdit}
          >
            完整編輯／影片
          </Button>
        </td>
        <td className={cell}>
          {productEdit ? (
            <Field
              label={`${p.name} 排序`}
              value={productEdit.draft.sortOrder}
              disabled={locked}
              onChange={sortOrder => onProductPatch({ sortOrder })}
            />
          ) : (
            <p>
              排序 {p.sortOrder} · {p.isActive ? "已上架" : "草稿／下架"}
            </p>
          )}
        </td>
        <td className={cell}>
          {productEdit ? (
            <>
              <Check
                label={`${p.name} 上架`}
                checked={productEdit.draft.isActive}
                disabled={locked}
                onChange={isActive => onProductPatch({ isActive })}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={locked}
                  className={actionClass}
                  onClick={onProductSave}
                >
                  儲存商品列（先預覽）
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={locked}
                  className={actionClass}
                  onClick={onProductCancel}
                >
                  取消商品列
                </Button>
              </div>
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              className={actionClass}
              onClick={onProductStart}
            >
              編輯排序／上架
            </Button>
          )}
        </td>
      </tr>
      {p.skus.map(live => {
        const e = skuEdits[live.id];
        const sku = e?.sku ?? live;
        return (
          <tr
            key={sku.id}
            className="mb-3 block rounded-xl border bg-white shadow-sm lg:table-row"
          >
            <td className={cell}>
              <Check
                label={`選取 ${sku.skuCode}`}
                checked={!!e}
                disabled={locked}
                onChange={selected =>
                  selected ? onSkuStart(live) : onSkuCancel(sku.id)
                }
              />
              <p className="break-words font-semibold">
                {[sku.color, sku.size, sku.style].filter(Boolean).join("／") ||
                  "標準規格"}
              </p>
              <p className="text-sm">
                SKU #{sku.id} · 版本 {sku.revision} ·{" "}
                {sku.saleMode === "PREORDER" ? "預購" : "現貨"}
              </p>
            </td>
            <td className={cell}>
              {e ? (
                <div className="space-y-3">
                  <Field
                    label={`${sku.skuCode} 送倉原價`}
                    disabled={locked}
                    value={e.draft.warehousePrice}
                    onChange={warehousePrice =>
                      onSkuPatch(sku.id, { warehousePrice })
                    }
                  />
                  <Field
                    label={`${sku.skuCode} 直送原價`}
                    disabled={locked}
                    value={e.draft.directPrice}
                    onChange={directPrice =>
                      onSkuPatch(sku.id, { directPrice })
                    }
                  />
                </div>
              ) : (
                <>
                  <p>送倉 {money(sku.warehousePrice)}</p>
                  <p>直送 {money(sku.directPrice)}</p>
                  {sku.warehousePricing?.salePrice && (
                    <p className="font-bold text-amber-900">
                      送倉活動 {money(sku.warehousePricing.salePrice)}
                    </p>
                  )}
                  {sku.directPricing?.salePrice && (
                    <p className="font-bold text-amber-900">
                      直送活動 {money(sku.directPricing.salePrice)}
                    </p>
                  )}
                </>
              )}
            </td>
            <td className={cell}>
              <p className="text-sm leading-6">
                實體 {sku.stockOnHand}／已預留 {sku.stockReserved}
                <br />
                預購上限 {sku.preorderLimit ?? "NULL"}／預購已預留{" "}
                {sku.preorderReserved}
                <br />
                可售 {sku.availableQuantity}
              </p>
              {e && (
                <div className="mt-3 space-y-3">
                  <Field
                    label={`${sku.skuCode} 庫存差額`}
                    disabled={locked}
                    value={e.draft.stockDelta}
                    onChange={stockDelta => onSkuPatch(sku.id, { stockDelta })}
                    hint="加減差額，後端鎖定後重驗預留量。"
                  />
                  <Field
                    label={`${sku.skuCode} 預購上限`}
                    disabled={locked}
                    value={e.draft.preorderLimit}
                    onChange={preorderLimit =>
                      onSkuPatch(sku.id, { preorderLimit })
                    }
                    hint="空白為NULL，預購不可缺上限。"
                  />
                </div>
              )}
            </td>
            <td className={cell}>
              {e ? (
                <>
                  <Check
                    label={`${sku.skuCode} 啟用`}
                    disabled={locked}
                    checked={e.draft.isActive}
                    onChange={isActive => onSkuPatch(sku.id, { isActive })}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={locked}
                      className={actionClass}
                      onClick={() => onSkuSave(sku.id)}
                    >
                      儲存SKU列（先預覽）
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={locked}
                      className={actionClass}
                      onClick={() => onSkuCancel(sku.id)}
                    >
                      取消SKU列
                    </Button>
                  </div>
                </>
              ) : (
                <p>{sku.isActive ? "啟用" : "停用"}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={locked || !!e}
                  className={actionClass}
                  onClick={() => onSpecial(sku, "promotion")}
                >
                  {sku.skuCode} 活動
                </Button>
                {canCosts && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={locked || !!e}
                    className={actionClass}
                    onClick={() => onSpecial(sku, "cost")}
                  >
                    {sku.skuCode} 私有成本
                  </Button>
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </>
  );
}
