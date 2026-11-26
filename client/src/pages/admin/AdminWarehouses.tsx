import { useWACurrent } from "./v402WA/core";
import { WAPageScope } from "./v402WA/PageScope";
import { WarehouseExceptionPanel } from "@/components/WarehouseExceptionPanel";
import { officialWarehouseAddress, sameOfficialWarehouse, warehouseUiMessage } from "@/lib/warehouseUi";
import { useState } from "react";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Plus, Warehouse } from "lucide-react";
import type { WarehouseDTO, WarehouseSaveInput } from "@shared/warehouse";
import { warehouseDraft, buildWarehouse, errorMessage } from "./v394/helpers";
import { Field, Check, Loading, Failure, Info, actionClass } from "./v394/ui";
import { LegacyWarehouseAssignment } from "@/components/LegacyWarehouseAssignment";

export default function AdminWarehouses() {
  return (
    <AdminDashboardLayout>
      <WAPageScope><AdminWarehousesContent /></WAPageScope>
    </AdminDashboardLayout>
  );
}
export function AdminWarehousesContent() {
  const waCurrent = useWACurrent();
  const utils = trpc.useUtils();
  const query = trpc.warehouses.adminList.useQuery();
  const [copying, setCopying] = useState(false);
  const [editor, setEditor] = useState<WarehouseSaveInput | null>(null);
  const [confirm, setConfirm] = useState<{
    row: WarehouseDTO;
    action: "active" | "default";
  } | null>(null);
  const [legacyOpen, setLegacyOpen] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("legacyPackageId"));
  const refresh = async () => {
    await utils.warehouses.invalidate();
    await utils.mallAdmin.products.invalidate();
  };
  const save = trpc.warehouses.save.useMutation({
    onSuccess: async () => { if (!waCurrent()) return;
      toast.success("倉庫已儲存");
      setEditor(null);
      await refresh();
    },
    onError: error => { if (waCurrent()) toast.error(warehouseUiMessage(error)); },
  });
  const active = trpc.warehouses.setActive.useMutation({
    onSuccess: async () => { if (!waCurrent()) return;
      toast.success("倉庫狀態已更新");
      setConfirm(null);
      await refresh();
    },
    onError: error => { if (waCurrent()) toast.error(warehouseUiMessage(error)); },
  });
  const defaultMutation = trpc.warehouses.setDefault.useMutation({
    onSuccess: async () => { if (!waCurrent()) return;
      toast.success("預設倉庫已更新");
      setConfirm(null);
      await refresh();
    },
    onError: error => { if (waCurrent()) toast.error(warehouseUiMessage(error)); },
  });
  const busy = save.isPending || active.isPending || defaultMutation.isPending;
  const patch = (value: Partial<WarehouseSaveInput>) =>
    setEditor(current => (current ? { ...current, ...value } : current));
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Warehouse className="h-6 w-6 text-primary" />
            倉庫資料
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            維護客戶寄貨使用的收件倉址。新增或設為預設只影響後續選倉，不會搬移舊包裹。
          </p>
        </div>
        <Button
          className={actionClass}
          disabled={busy || !!editor}
          onClick={() => {
            setConfirm(null);
            setEditor(warehouseDraft());
          }}
        >
          <Plus className="mr-2 h-4 w-4" />
          新增倉庫
        </Button>
      </header>
      <WarehouseExceptionPanel/>
      <Info title="操作提醒">
        <p>
          切換預設倉庫不會改動已成立訂單的收件地址。預設倉、仍有商品或未完成作業的倉庫不能停用。停用只是不再提供新選倉，不刪除舊紀錄、不自動改倉。
        </p>
      </Info>
      <Button variant="outline" className={actionClass} onClick={() => setLegacyOpen(value => !value)} aria-expanded={legacyOpen} aria-controls="legacy-assignment">確認舊包裹所屬倉庫</Button>
      {legacyOpen && <LegacyWarehouseAssignment warehouses={query.data ?? []} ready={!!query.data && !query.isLoading && !query.error} initialPackageId={typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("legacyPackageId") ?? ""} onRefresh={async () => { await query.refetch(); }} />}
      {editor && (
        <Card className="border-primary/20">
          <CardHeader>
            <CardTitle>{editor.id ? "編輯倉庫" : "新增倉庫"}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-5"
              onSubmit={event => {
                event.preventDefault();
                try {
                  save.mutate(buildWarehouse(editor));
                } catch (error) {
                  toast.error(warehouseUiMessage(errorMessage(error)));
                }
              }}
            >
              <p className="text-sm leading-6">下列收件人、電話、郵遞區號與地址會提供給客戶寄貨。請填倉庫收件資料，不是會員在台灣的到府收貨地址。會員寄貨時需沿既有收件卡規則附上會員編號。</p>
              <p className="text-sm leading-6">倉庫代碼、啟用狀態與預設選倉供後台作業使用；新增倉庫不會自動替舊件歸倉。</p>
              <fieldset
                disabled={busy}
                className="grid min-w-0 gap-4 sm:grid-cols-2"
              >
                <Field
                  label="倉庫代碼"
                  value={editor.code}
                  required
                  onChange={code => patch({ code })}
                  hint="英文字母、數字、底線或連字號；儲存時統一大寫。"
                />
                <Field
                  label="倉庫名稱"
                  value={editor.name}
                  required
                  onChange={name => patch({ name })}
                />
                <Field
                  label="倉庫收件人"
                  value={editor.recipient}
                  required
                  onChange={recipient => patch({ recipient })}
                />
                <Field
                  label="倉庫收件電話"
                  value={editor.phone}
                  type="tel"
                  required
                  onChange={phone => patch({ phone })}
                />
                <Field
                  label="郵遞區號"
                  value={editor.postalCode ?? ""}
                  onChange={postalCode => patch({ postalCode })}
                />
                <div className="sm:col-span-2">
                  <Field
                    label="客戶寄貨使用的完整倉址"
                    value={editor.address}
                    multiline
                    required
                    onChange={address => patch({ address })}
                  />
                </div>
                <Check
                  label="啟用倉庫"
                  checked={editor.isActive ?? true}
                  onChange={isActive => patch({ isActive })}
                />
              </fieldset>
              <div className="flex flex-wrap gap-3">
                <Button className={actionClass} type="submit" disabled={busy}>
                  {save.isPending ? "儲存中…" : "儲存倉庫"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={actionClass}
                  disabled={busy}
                  onClick={() => setEditor(null)}
                >
                  取消編輯
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
      {confirm && (
        <Card className="border-amber-200">
          <CardContent className="space-y-4 p-5">
            <h2 className="text-lg font-semibold">
              {confirm.action === "default"
                ? "確認切換預設倉庫"
                : confirm.row.isActive
                  ? "確認停用倉庫"
                  : "確認啟用倉庫"}
              ：{confirm.row.name}
            </h2>
            <p className="text-sm leading-6">
              {confirm.action === "default"
                ? "僅影響後續新作業；已成立訂單與歷史包裹不會自動改倉。"
                : "儲存時會重新檢查作業與資料是否更新，無法停用時請依提示處理。"}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                className={actionClass}
                disabled={busy}
                onClick={() =>
                  confirm.action === "default"
                    ? defaultMutation.mutate({
                        id: confirm.row.id,
                        expectedRevision: confirm.row.revision,
                      })
                    : active.mutate({
                        id: confirm.row.id,
                        expectedRevision: confirm.row.revision,
                        isActive: !confirm.row.isActive,
                      })
                }
              >
                確認操作
              </Button>
              <Button
                className={actionClass}
                variant="outline"
                disabled={busy}
                onClick={() => setConfirm(null)}
              >
                返回
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <Failure
          message={warehouseUiMessage(query.error)}
          retry={() => void query.refetch()}
        />
      ) : !query.data?.length ? (
        <Card>
          <CardContent className="p-6 text-muted-foreground">
            尚未建立倉庫。請新增確認過的收件資訊後再安排商品。
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {query.data.map((row: WarehouseDTO) => (
            <Card key={row.id} className="min-w-0 rounded-2xl">
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="break-words text-lg">
                    {row.name}
                  </CardTitle>
                  <Badge variant={row.isActive ? "default" : "secondary"}>
                    {row.isActive ? "啟用" : "停用"}
                  </Badge>
                  {row.isDefault && <Badge variant="outline">預設倉庫</Badge>}
                </div>
                <p className="break-all text-sm text-muted-foreground">
                  {row.code}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <dl className="space-y-2 text-base leading-7">
                  <div>
                    <dt className="text-sm text-muted-foreground">
                      收件人／電話
                    </dt>
                    <dd className="break-words">
                      {row.recipient} · {row.phone}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">地址</dt>
                    <dd className="whitespace-pre-wrap break-words">
                      {row.postalCode} {row.address}
                    </dd>
                  </div>
                </dl>
                <p className="text-sm text-muted-foreground">以下複製的是完整倉庫收件資料；客戶請使用本人收件卡附上會員編號，不能用此卡代替本人收件卡。</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" className={actionClass} disabled={busy || copying || !!editor} onClick={async () => {
                    if (!waCurrent()) return; setCopying(true);
                    try { const latest = await query.refetch(); if (!waCurrent()) return; const fresh = latest.data?.find(w => w.id === row.id); if (latest.error || !fresh || !sameOfficialWarehouse(row, fresh)) { toast.error("倉庫資料已更新或讀取失敗，請核對最新資料後再複製。"); return; } await navigator.clipboard.writeText(officialWarehouseAddress(fresh)); if (waCurrent()) toast.success("已複製收件人、電話與完整倉址。"); } catch (error) { if (waCurrent()) toast.error(warehouseUiMessage(error, "無法複製，請手動選取完整收件資料。")); } finally { if (waCurrent()) setCopying(false); }
                  }}>一鍵複製完整收件資料</Button>
                  <Button
                    variant="outline"
                    className={actionClass}
                    disabled={busy || !!editor}
                    onClick={() => {
                      setConfirm(null);
                      setEditor(warehouseDraft(row));
                    }}
                  >
                    編輯
                  </Button>
                  <Button
                    variant="outline"
                    className={actionClass}
                    disabled={busy || !!editor || row.isDefault}
                    onClick={() => setConfirm({ row, action: "active" })}
                  >
                    {row.isActive ? "停用" : "啟用"}
                  </Button>
                  <Button
                    variant="outline"
                    className={actionClass}
                    disabled={
                      busy || !!editor || row.isDefault || !row.isActive
                    }
                    onClick={() => setConfirm({ row, action: "default" })}
                  >
                    設為預設
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
