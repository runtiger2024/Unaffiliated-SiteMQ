import { useMemo, useState } from "react";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ShoppingBag, Plus } from "lucide-react";
import { toast } from "sonner";
import type { MallAdminProductDTO } from "@shared/mall";
import type { WarehouseDTO } from "@shared/warehouse";
import { ProductEditor } from "./v394/ProductEditor";
import { CommerceSettings } from "./v394/CommerceSettings";
import { money } from "./v394/helpers";
import { Field, Choice, Loading, Failure, Pager, actionClass } from "./v394/ui";
import { hasPermission } from "@shared/permissions";
import { ProductTable } from "./v397/productTable";

export default function AdminMallProducts() {
  return (
    <AdminDashboardLayout>
      <AdminMallProductsContent />
    </AdminDashboardLayout>
  );
}
export function AdminMallProductsContent() {
  const utils = trpc.useUtils();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [editor, setEditor] = useState<MallAdminProductDTO | "new" | null>(
    null
  );
  const [confirm, setConfirm] = useState<MallAdminProductDTO | null>(null);
  const input = useMemo(
    () => ({
      page,
      limit: 20,
      search: submittedSearch || undefined,
      isActive: filter === "all" ? undefined : filter === "active",
    }),
    [page, submittedSearch, filter]
  );
  const query = trpc.mallAdmin.products.useQuery(input);
  const warehouseQuery = trpc.warehouses.adminList.useQuery();
  const permissions = trpc.adminRoles.myPermissions.useQuery();
  const canCosts =
    !permissions.isLoading &&
    !permissions.isError &&
    hasPermission(permissions.data, "mall_costs");
  const refresh = async () => {
    await utils.mallAdmin.products.invalidate();
    await utils.mall.invalidate();
  };
  const save = trpc.mallAdmin.saveProduct.useMutation({
    onSuccess: async () => {
      toast.success("商品已儲存");
      setEditor(null);
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const active = trpc.mallAdmin.setProductActive.useMutation({
    onSuccess: async () => {
      toast.success("商品狀態已更新");
      setConfirm(null);
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const busy = save.isPending || active.isPending;
  const warehouses: WarehouseDTO[] = warehouseQuery.data ?? [];
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <ShoppingBag className="h-6 w-6 text-primary" />
            商城商品管理
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            管理商品圖片、規格、兩種配送售價與可售數量。
          </p>
          <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            新商品先儲存取得SKU
            ID，再設定獨立活動與有權限的私有成本；不混入批次售價／庫存。
          </p>
        </div>
        <Button
          className={actionClass}
          disabled={busy || !!editor || !warehouses.some(w => w.isActive)}
          onClick={() => {
            setConfirm(null);
            setEditor("new");
          }}
        >
          <Plus className="mr-2 h-4 w-4" />
          新增商品
        </Button>
      </header>
      <CommerceSettings />
      {warehouseQuery.error && (
        <Failure
          message={warehouseQuery.error.message}
          retry={() => void warehouseQuery.refetch()}
        />
      )}
      {!warehouseQuery.isLoading &&
        !warehouseQuery.error &&
        !warehouses.some(w => w.isActive) && (
          <p
            role="status"
            className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900"
          >
            請先在倉庫管理建立並啟用倉庫，再新增或上架商品。
          </p>
        )}
      {editor && (
        <ProductEditor
          key={editor === "new" ? "new" : editor.id}
          product={editor === "new" ? undefined : editor}
          warehouses={warehouses}
          busy={busy}
          onSave={data => save.mutate(data)}
          onCancel={() => setEditor(null)}
        />
      )}
      {confirm && (
        <Card className="border-primary/20">
          <CardContent className="space-y-4 p-5">
            <h2 className="text-lg font-semibold">
              確認{confirm.isActive ? "下架" : "上架"}「{confirm.name}」
            </h2>
            <p className="text-sm leading-6">
              {confirm.isActive
                ? "停止新購買，不會改動已成立訂單。"
                : "儲存時將檢查圖片、啟用規格與指定倉庫。"}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                className={actionClass}
                disabled={busy}
                onClick={() =>
                  active.mutate({
                    id: confirm.id,
                    expectedRevision: confirm.revision,
                    isActive: !confirm.isActive,
                  })
                }
              >
                確認{confirm.isActive ? "下架" : "上架"}
              </Button>
              <Button
                variant="outline"
                className={actionClass}
                disabled={busy}
                onClick={() => setConfirm(null)}
              >
                返回
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      <form
        className="grid items-end gap-3 sm:grid-cols-[1fr_12rem_auto]"
        onSubmit={event => {
          event.preventDefault();
          setPage(1);
          setSubmittedSearch(search.trim());
        }}
      >
        <Field label="搜尋商品" value={search} onChange={setSearch} />
        <Choice
          label="商品狀態"
          value={filter}
          onChange={value => {
            setFilter(value);
            setPage(1);
          }}
        >
          <option value="all">全部</option>
          <option value="active">已上架</option>
          <option value="draft">草稿／下架</option>
        </Choice>
        <Button type="submit" variant="outline" className={actionClass}>
          搜尋
        </Button>
      </form>
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <Failure
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : !query.data?.items.length ? (
        <Card>
          <CardContent className="p-6 text-muted-foreground">
            沒有符合條件的商品。
          </CardContent>
        </Card>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            共 {query.data.total} 項商品
          </p>
          <ProductTable
            products={query.data.items}
            busy={busy || !!editor}
            canCosts={canCosts}
            edit={product => {
              setConfirm(null);
              setEditor(product);
            }}
            onChanged={refresh}
          />
          <Pager
            page={page}
            hasMore={query.data.hasMore}
            busy={query.isFetching}
            onPage={setPage}
          />
        </>
      )}
    </div>
  );
}
export function ProductCard({
  product,
  busy,
  edit,
  toggle,
}: {
  product: MallAdminProductDTO;
  busy: boolean;
  edit: () => void;
  toggle: () => void;
}) {
  return (
    <Card className="min-w-0 overflow-hidden rounded-2xl">
      {product.imageUrls[0] && (
        <img
          src={product.imageUrls[0]}
          alt={product.name}
          loading="lazy"
          className="h-52 w-full bg-muted object-contain"
        />
      )}
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="break-words text-lg">{product.name}</CardTitle>
          <Badge variant={product.isActive ? "default" : "secondary"}>
            {product.isActive ? "已上架" : "草稿／下架"}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {product.warehouse.name} · {product.warehouse.code}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-medium">
            查看 {product.skus.length} 組規格與售價
          </summary>
          <div className="space-y-3">
            {product.skus.map(sku => (
              <div
                key={sku.id}
                className="rounded-xl bg-primary/5 p-3 text-sm leading-6"
              >
                <p className="break-words font-semibold">
                  {[sku.color, sku.size, sku.style]
                    .filter(Boolean)
                    .join("／") || "標準規格"}{" "}
                  · {sku.skuCode}
                </p>
                <p>
                  送倉 {money(sku.warehousePrice)} · 直送台灣{" "}
                  {money(sku.directPrice)}
                </p>
                <p>
                  {sku.saleMode === "PREORDER"
                    ? `預購 · 交期 ${sku.leadTimeDays} 天`
                    : "現貨"}{" "}
                  · 可售 {sku.availableQuantity} 件 ·{" "}
                  {sku.isActive ? "啟用" : "停用"}
                </p>
              </div>
            ))}
          </div>
        </details>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            className={actionClass}
            disabled={busy}
            onClick={edit}
          >
            編輯商品
          </Button>
          <Button
            variant="outline"
            className={actionClass}
            disabled={busy}
            onClick={toggle}
          >
            {product.isActive ? "下架" : "上架"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
