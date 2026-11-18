import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ImageUpload } from "@/components/ImageUpload";
import { toast } from "sonner";
import type { MallAdminInputs, MallAdminProductDTO } from "@shared/mall";
import type { WarehouseDTO } from "@shared/warehouse";
import { canonicalYouTubeUrl } from "@shared/mallV397Media";
import {
  buildProduct,
  productDraft,
  newSku,
  errorMessage,
  type ProductDraft,
  type SkuDraft,
} from "./helpers";
import { Field, Choice, Check, Info, actionClass } from "./ui";

export function ProductEditor({
  product,
  warehouses,
  busy,
  onSave,
  onCancel,
}: {
  product?: MallAdminProductDTO;
  warehouses: WarehouseDTO[];
  busy: boolean;
  onSave: (data: MallAdminInputs["saveProduct"]) => void;
  onCancel: () => void;
}) {
  // A background refetch must not pair old editable stock with newer revisions.
  // Cancel/reopen the editor to adopt a newly loaded product snapshot.
  const [original] = useState(() => product);
  const [draft, setDraft] = useState<ProductDraft>(() =>
    productDraft(original)
  );
  const patch = (value: Partial<ProductDraft>) =>
    setDraft(current => ({ ...current, ...value }));
  const patchSku = (index: number, value: Partial<SkuDraft>) =>
    setDraft(current => ({
      ...current,
      skus: current.skus.map((sku, i) =>
        i === index ? { ...sku, ...value } : sku
      ),
    }));
  return (
    <Card className="rounded-2xl border-primary/20">
      <CardHeader>
        <CardTitle>{original ? "編輯商品" : "新增商品"}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-6"
          onSubmit={event => {
            event.preventDefault();
            try {
              onSave(buildProduct(draft, warehouses, original));
            } catch (error) {
              toast.error(errorMessage(error));
            }
          }}
        >
          <fieldset disabled={busy} className="space-y-5">
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
              <Field
                label="商品名稱"
                required
                value={draft.name}
                onChange={name => patch({ name })}
              />
              <Choice
                label="指定出貨倉庫"
                value={draft.warehouseId}
                onChange={warehouseId => patch({ warehouseId })}
              >
                <option value="">請選擇啟用中的倉庫</option>
                {warehouses
                  .filter(w => w.isActive || String(w.id) === draft.warehouseId)
                  .map(w => (
                    <option key={w.id} value={w.id} disabled={!w.isActive}>
                      {w.name}（{w.code}）{!w.isActive ? " · 已停用" : ""}
                    </option>
                  ))}
              </Choice>
              <Field
                label="排序"
                value={draft.sortOrder}
                type="number"
                required
                onChange={sortOrder => patch({ sortOrder })}
              />
              <Check
                label="上架商品（取消勾選為草稿／下架）"
                checked={draft.isActive}
                onChange={isActive => patch({ isActive })}
              />
            </div>
            <Field
              label="商品詳細說明"
              multiline
              value={draft.description}
              onChange={description => patch({ description })}
              hint="依商品實際內容填寫尺寸、材質與使用說明；以純文字顯示。"
            />
            <ImageUpload
              label="商品圖片"
              maxFiles={20}
              value={draft.imageUrls}
              onChange={imageUrls => patch({ imageUrls })}
            />
            <Field
              label="YouTube影片canonical URL（可選）"
              value={draft.youtubeUrl}
              onChange={youtubeUrl => patch({ youtubeUrl })}
              hint="僅安全HTTPS youtube.com/watch?v= 或 youtu.be/ 11碼影片ID；不接受iframe、轉址參數、帳密或port。空白會清除影片。"
            />
            {draft.youtubeUrl && (
              <p role="status" className="break-all text-sm leading-6">
                {canonicalYouTubeUrl(draft.youtubeUrl.trim())
                  ? `儲存canonical：${canonicalYouTubeUrl(draft.youtubeUrl.trim())}`
                  : "影片連結無效，不能儲存商品。"}
              </p>
            )}
            <Info title="成本與活動使用獨立SKU專用表單">
              <p>
                請先儲存商品及新規格，取得伺服器SKU
                ID與revision；回到清單再逐SKU設定雙配送活動及（有獨立權限時）私有成本。
              </p>
              <p>
                商品儲存不等於成本或活動已儲存。新規格尚無ID，不提供假設定入口；任何失敗須明確處理，不以0代填成本。
              </p>
            </Info>
            <Info title="售價包含範圍">
              <p>送倉價：商品＋工廠到指定倉庫的派送費；後續集運另計。</p>
              <p>
                直送台灣價：商品＋已含物流全包；偏遠、上樓、組裝由客服另行確認報價。
              </p>
            </Info>
            <div className="space-y-4">
              <h3 className="text-lg font-semibold">規格組合與可售設定</h3>
              {draft.skus.map((sku, index) => {
                const existing = original?.skus.find(s => s.id === sku.id);
                return (
                  <Card
                    key={sku.id ?? `new-${index}`}
                    className="min-w-0 bg-primary/[0.02]"
                  >
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <CardTitle className="text-base">
                          規格 {index + 1}
                          {sku.skuCode ? ` · ${sku.skuCode}` : ""}
                        </CardTitle>
                        {!sku.id && (
                          <Button
                            type="button"
                            variant="outline"
                            className={actionClass}
                            disabled={draft.skus.length <= 1}
                            onClick={() =>
                              patch({
                                skus: draft.skus.filter((_, i) => i !== index),
                              })
                            }
                          >
                            移除此新規格
                          </Button>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        <Field
                          label="SKU 編號"
                          required
                          value={sku.skuCode}
                          onChange={skuCode => patchSku(index, { skuCode })}
                        />
                        <Field
                          label="顏色"
                          value={sku.color}
                          onChange={color => patchSku(index, { color })}
                        />
                        <Field
                          label="尺寸"
                          value={sku.size}
                          onChange={size => patchSku(index, { size })}
                        />
                        <Field
                          label="款式"
                          value={sku.style}
                          onChange={style => patchSku(index, { style })}
                        />
                        <Field
                          label="送倉價（TWD）"
                          required
                          value={sku.warehousePrice}
                          onChange={warehousePrice =>
                            patchSku(index, { warehousePrice })
                          }
                          hint="最多兩位小數，售價須大於零。"
                        />
                        <Field
                          label="直送台灣價（TWD）"
                          required
                          value={sku.directPrice}
                          onChange={directPrice =>
                            patchSku(index, { directPrice })
                          }
                        />
                        <Choice
                          label="銷售方式"
                          value={sku.saleMode}
                          onChange={saleMode =>
                            patchSku(index, {
                              saleMode:
                                saleMode === "PREORDER"
                                  ? "PREORDER"
                                  : "IN_STOCK",
                            })
                          }
                        >
                          <option value="IN_STOCK">現貨</option>
                          <option value="PREORDER">預購</option>
                        </Choice>
                        <Field
                          label="實體庫存"
                          required
                          type="number"
                          value={sku.stockOnHand}
                          onChange={stockOnHand =>
                            patchSku(index, { stockOnHand })
                          }
                          hint={
                            existing
                              ? `已預留 ${existing.stockReserved} 件，不可降至此數以下。`
                              : "依實際庫存填寫。"
                          }
                        />
                        <Field
                          label="分批代碼"
                          value={sku.batchKey}
                          onChange={batchKey => patchSku(index, { batchKey })}
                          hint="需要分批交貨時填寫，留白依配送方式、倉庫與交期分組。"
                        />
                        {sku.saleMode === "PREORDER" && (
                          <>
                            <Field
                              label="預購可售上限"
                              required
                              type="number"
                              value={sku.preorderLimit}
                              onChange={preorderLimit =>
                                patchSku(index, { preorderLimit })
                              }
                              hint={
                                existing
                                  ? `預購已預留 ${existing.preorderReserved} 件。`
                                  : "須明確填寫上限，不使用無限庫存。"
                              }
                            />
                            <Field
                              label="預購交期（天）"
                              required
                              type="number"
                              value={sku.leadTimeDays}
                              onChange={leadTimeDays =>
                                patchSku(index, { leadTimeDays })
                              }
                              hint="1–3650 天。"
                            />
                          </>
                        )}
                      </div>
                      <Field label="核實色票 HEX（可選）" value={sku.swatchHex ?? ""} onChange={swatchHex=>patchSku(index,{swatchHex})} hint="僅填核實 #RRGGBB，須有文字顏色；不從名稱或圖片推測。清空將移除色票。"/>
                      <Field label="對客外觀差異說明（可選）" multiline value={sku.appearanceSummary ?? ""} onChange={appearanceSummary=>patchSku(index,{appearanceSummary})} hint="公開純文字描述，最多500字；不能填內部備註，未知請留空。"/>
                      <ImageUpload
                        label="此規格圖片（可選）"
                        maxFiles={1}
                        value={sku.imageUrl ? [sku.imageUrl] : []}
                        onChange={urls =>
                          patchSku(index, { imageUrl: urls[0] ?? null })
                        }
                      />
                      <Check
                        label="啟用此規格"
                        checked={sku.isActive}
                        onChange={isActive => patchSku(index, { isActive })}
                      />
                      {existing && (
                        <p className="text-sm text-muted-foreground">
                          既有規格須停用保留，不可刪除已成立訂單的商品關聯。
                        </p>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
              <Button
                type="button"
                variant="outline"
                className={actionClass}
                disabled={draft.skus.length >= 500}
                onClick={() => patch({ skus: [...draft.skus, newSku()] })}
              >
                新增規格組合
              </Button>
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" className={actionClass} disabled={busy}>
              {busy ? "儲存中…" : "儲存商品"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={actionClass}
              disabled={busy}
              onClick={onCancel}
            >
              取消編輯
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
