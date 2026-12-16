import { useCallback, useEffect, useState } from "react";
import type { MallAdminProductDTO } from "@shared/mall";
import { Choice } from "@/pages/admin/v394/ui";
import {
  ProductCostPanel,
  ProductPromotionPanel,
} from "@/pages/admin/v397/productSpecialForms";
import {
  useWorkspace11State,
  workspace11Combined,
  type Workspace11State,
  type Workspace11StateChange,
} from "./workspace-11-state";

export function Workspace11SkuWork({
  product,
  type,
  enabled,
  initialSkuId,
  onChanged,
  onStateChange,
}: {
  product?: MallAdminProductDTO;
  type: "promotion" | "cost";
  enabled: boolean;
  initialSkuId?: number;
  onChanged: () => Promise<void>;
  onStateChange?: Workspace11StateChange;
}) {
  const [selected, setSelected] = useState(
    String(product?.skus.find(sku => sku.id === initialSkuId)?.id ?? "")
  );
  const [visited, setVisited] = useState<number[]>([]);
  const [states, setStates] = useState<Record<string, Workspace11State>>({});
  const aggregate = workspace11Combined(states);
  useWorkspace11State(onStateChange, aggregate.dirty, aggregate.blocked);
  useEffect(() => {
    if (enabled && selected && !visited.includes(Number(selected)))
      setVisited(current => [...current, Number(selected)]);
  }, [enabled, selected, visited]);
  if (!product)
    return (
      <p role="status" className="rounded-lg border p-4">
        請先儲存商品與新規格，再從商品清單開啟
        {type === "promotion" ? "活動" : "私有成本"}
        。新規格尚未取得編號，不提供設定入口。
      </p>
    );
  return (
    <div className="space-y-4">
      <Choice
        label={type === "promotion" ? "選擇活動規格" : "選擇成本規格"}
        value={selected}
        onChange={setSelected}
        disabled={aggregate.blocked}
      >
        <option value="">請先選擇一組已儲存規格</option>
        {product.skus.map(sku => (
          <option key={sku.id} value={sku.id}>
            {sku.skuCode} ·{" "}
            {[sku.color, sku.size, sku.style].filter(Boolean).join("／") ||
              "標準規格"}
          </option>
        ))}
      </Choice>
      {!selected && (
        <p className="text-sm text-muted-foreground">
          本項與商品、庫存分開儲存；只處理選中的規格。
        </p>
      )}
      {product.skus
        .filter(sku => visited.includes(sku.id))
        .map(sku => (
          <SkuPanel
            key={sku.id}
            sku={sku}
            type={type}
            hidden={selected !== String(sku.id)}
            onChanged={onChanged}
            report={state =>
              setStates(current => ({ ...current, [sku.id]: state }))
            }
          />
        ))}
    </div>
  );
}

function SkuPanel({
  sku,
  type,
  hidden,
  onChanged,
  report,
}: {
  sku: NonNullable<
    Parameters<typeof Workspace11SkuWork>[0]["product"]
  >["skus"][number];
  type: "promotion" | "cost";
  hidden: boolean;
  onChanged: () => Promise<void>;
  report: Workspace11StateChange;
}) {
  // Keep one stable reporter per mounted SKU so parent state updates do not loop.
  const [reporter] = useState(() => report);
  const onStateChange = useCallback(
    (state: Workspace11State) => reporter(state),
    [reporter]
  );
  return (
    <section
      hidden={hidden}
      inert={hidden ? true : undefined}
      data-workspace-11-sku={sku.id}
    >
      {type === "cost" ? (
        <ProductCostPanel
          sku={sku}
          onChanged={onChanged}
          onStateChange={onStateChange}
        />
      ) : (
        <ProductPromotionPanel
          sku={sku}
          onChanged={onChanged}
          onStateChange={onStateChange}
        />
      )}
    </section>
  );
}
