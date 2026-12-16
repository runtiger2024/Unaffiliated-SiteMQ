import { ImageUpload } from "@/components/ImageUpload";
import { WarehouseMark } from "@/components/WarehouseMark";
import { UiText } from "@/components/UiText";
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import { useWACurrent } from "./v402WA/core";
import { WAPageScope } from "./v402WA/PageScope";
import { WarehouseExceptionPanel } from "@/components/WarehouseExceptionPanel";
import { officialWarehouseAddress, sameOfficialWarehouse, warehouseUiMessage } from "@/lib/warehouseUi";
import { WAREHOUSE_RECIPIENT_RULE } from "@/lib/warehouseRecipient";
import { useState } from "react";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AdminActionBar, AdminRuleHelp, AdminWorkSections, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
import { filterWarehouseRecords, initialWarehouseWork, warehouseDraftChanged, warehouseWorkEntries, type WarehouseWork } from "@/components/admin/workspace-7-warehouses";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import type { WarehouseDTO, WarehouseSaveInput } from "@shared/warehouse";
import { warehouseDraft, buildWarehouse, errorMessage } from "./v394/helpers";
import { Field, Loading, Failure, actionClass } from "./v394/ui";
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
  const [iconUploading, setIconUploading] = useState(false);
  const [copying, setCopying] = useState(false);
  const [editor, setEditor] = useState<WarehouseSaveInput | null>(null);
  const [originalEditor, setOriginalEditor] = useState<WarehouseSaveInput | null>(null);
  const [search, setSearch] = useState("");
  const [work, setWork] = useState<WarehouseWork>(() => initialWarehouseWork(typeof window === "undefined" ? "" : window.location.search));
  const [legacyState, setLegacyState] = useState({ dirty: false, blocked: false });
  const [operationMessage, setOperationMessage] = useState("");
  const [operationError, setOperationError] = useState("");
  const [confirm, setConfirm] = useState<{
    row: WarehouseDTO;
    action: "active" | "default";
  } | null>(null);
  const refresh = async () => {
    await utils.warehouses.invalidate();
    await utils.mallAdmin.products.invalidate();
  };
  const save = trpc.warehouses.save.useMutation({
    onSuccess: async () => { if (!waCurrent()) return;
      toast.success("倉庫已儲存");
      setOperationMessage("倉庫已儲存"); setOperationError("");
      setEditor(null);
      setOriginalEditor(null);
      await refresh();
    },
    onError: error => { if (waCurrent()) { const message = warehouseUiMessage(error); setOperationError(message); toast.error(message); } },
  });
  const active = trpc.warehouses.setActive.useMutation({
    onSuccess: async () => { if (!waCurrent()) return;
      toast.success("倉庫狀態已更新");
      setOperationMessage("倉庫狀態已更新"); setOperationError("");
      setConfirm(null);
      await refresh();
    },
    onError: error => { if (waCurrent()) { const message = warehouseUiMessage(error); setOperationError(message); toast.error(message); } },
  });
  const defaultMutation = trpc.warehouses.setDefault.useMutation({
    onSuccess: async () => { if (!waCurrent()) return;
      toast.success("預設倉庫已更新");
      setOperationMessage("預設倉庫已更新"); setOperationError("");
      setConfirm(null);
      await refresh();
    },
    onError: error => { if (waCurrent()) { const message = warehouseUiMessage(error); setOperationError(message); toast.error(message); } },
  });
  const busy = iconUploading || save.isPending || active.isPending || defaultMutation.isPending;
  const editorDirty = warehouseDraftChanged(editor, originalEditor);
  const canLeaveWarehouse = useAdminLeaveGuard(editorDirty, busy);
  const canLeaveLegacy = useAdminLeaveGuard(legacyState.dirty, legacyState.blocked);
  const beginEditor = (row?: WarehouseDTO) => {
    const draft = warehouseDraft(row);
    setConfirm(null); setOperationError(""); setOperationMessage("");
    setOriginalEditor(draft); setEditor(draft);
  };
  const patch = (value: Partial<WarehouseSaveInput>) =>
    setEditor(current => (current ? { ...current, ...value } : current));
  const warehouseContent = <>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 space-y-2 text-sm font-medium">搜尋倉庫資料
          <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="倉庫名稱、代碼、收件人、電話或地址" className="min-h-11" />
        </label>
        <Button
          className={actionClass}
          disabled={busy || !!editor}
          onClick={() => beginEditor()}
        >
          <Plus className="mr-2 h-4 w-4" />
          新增倉庫
        </Button>
      </div>
      {operationError && <p role="alert" className="break-words text-sm text-destructive">{operationError}</p>}
      {operationMessage && <p role="status" className="text-sm">{operationMessage}</p>}
      <AdminRuleHelp title="操作提醒">
        <p><UiText id="copy.07789043742b51a6914c" fallback={"切換預設倉庫不會改動已成立訂單的收件地址。預設倉、仍有商品或未完成作業的倉庫不能停用。停用只是不再提供新選倉，不刪除舊紀錄、不自動改倉。"} /></p>
      </AdminRuleHelp>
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
                if (!waCurrent() || busy) return;
                try {
                  save.mutate(buildWarehouse(editor));
                } catch (error) {
                  const message = warehouseUiMessage(errorMessage(error));
                  setOperationError(message); toast.error(message);
                }
              }}
            >
              <p className="text-sm leading-6">收件人固定使用「{WAREHOUSE_RECIPIENT_RULE}」，客戶寄貨時由本人收件卡套用會員編號，不使用姓名，也不套用管理員的會員編號。無須填寫收件人模板。</p>
              <p className="text-sm leading-6">請填倉庫代碼、名稱、收件電話、郵遞區號與完整倉址，再按「儲存倉庫」。請勿填會員在台灣的到府收貨地址。</p>
              <p className="text-sm leading-6"><UiText id="copy.00eb7dab28b6c2f9b200" fallback={"倉庫代碼、啟用狀態與預設選倉供後台作業使用；新增倉庫不會自動替舊件歸倉。"} /></p>
              <ImageUpload key={editor.id ?? "new"} label="倉庫圖標（選填）" value={editor.iconUrl ? [editor.iconUrl] : []} maxFiles={1} purpose="warehouse-icon" disabled={save.isPending} isCurrent={waCurrent} onBusyChange={setIconUploading} onUpload={({ url, iconUploadToken }) => { if (waCurrent()) patch({ iconUrl: url, iconUploadToken }); }} onChange={() => { if (waCurrent()) patch({ iconUrl: null, iconUploadToken: undefined }); }} />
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
                <label className="min-w-0 space-y-2 text-sm font-medium">倉庫收件人規則（固定）
                  <Input value={WAREHOUSE_RECIPIENT_RULE} readOnly aria-describedby="warehouse-recipient-help" className="min-h-11" />
                  <span id="warehouse-recipient-help" className="block text-sm font-normal text-muted-foreground">系統套用寄貨會員本人的會員編號，無須輸入姓名或會員編號。</span>
                </label>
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
                <label className="flex min-h-11 items-center gap-3 text-base">
                  <Switch checked={editor.isActive ?? true} onCheckedChange={isActive => patch({ isActive })} />
                  <span>啟用倉庫：{(editor.isActive ?? true) ? "已啟用" : "未啟用"}（儲存後生效）</span>
                </label>
              </fieldset>
              <AdminActionBar status={operationError ? <span role="alert" className="text-destructive">{operationError}</span> : editorDirty ? "本次變更尚未儲存，僅儲存目前倉庫的圖標、收件資料及啟用狀態。" : "僅儲存目前倉庫的圖標、收件資料及啟用狀態。"}>
                <Button className={actionClass} type="submit" disabled={busy}>
                  {save.isPending ? "儲存中…" : "儲存倉庫"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={actionClass}
                  disabled={busy}
                  onClick={() => { if (canLeaveWarehouse()) { setEditor(null); setOriginalEditor(null); } }}
                >
                  取消編輯
                </Button>
              </AdminActionBar>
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
            {operationError && <p role="alert" className="text-sm text-destructive">{operationError}</p>}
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
                {confirm.action === "default" ? "確認設為預設倉庫" : confirm.row.isActive ? "確認停用倉庫" : "確認啟用倉庫"}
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
            <FeatureEmpty><p><UiText id="copy.c54d8b1515e35cc44652" fallback={"尚未建立倉庫。請新增確認過的收件資訊後再安排商品。"} /></p></FeatureEmpty>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filterWarehouseRecords(query.data, search).length === 0 && <p className="text-sm text-muted-foreground">沒有符合搜尋條件的倉庫。</p>}
          {filterWarehouseRecords(query.data, search).map((row: WarehouseDTO) => (
            <Card key={row.id} className="min-w-0 rounded-2xl">
              <CardHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="break-words text-lg">
                    <WarehouseMark warehouse={row} />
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
                      {WAREHOUSE_RECIPIENT_RULE} · {row.phone}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">地址</dt>
                    <dd className="whitespace-pre-wrap break-words">
                      {row.postalCode} {row.address}
                    </dd>
                  </div>
                </dl>
                <p className="text-sm text-muted-foreground">以下只複製官方倉庫地址模板，尚未套用客戶會員編號，不能直接寄貨；客戶請使用本人收件卡取得完整寄倉資料。</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" className={actionClass} disabled={busy || copying || !!editor} onClick={async () => {
                    if (!waCurrent()) return; setCopying(true);
                    try { const latest = await query.refetch(); if (!waCurrent()) return; const fresh = latest.data?.find(w => w.id === row.id); if (latest.error || !fresh || !sameOfficialWarehouse(row, fresh)) { toast.error("倉庫資料已更新或讀取失敗，請核對最新資料後再複製。"); return; } await navigator.clipboard.writeText(officialWarehouseAddress(fresh)); if (waCurrent()) toast.success("已複製倉庫地址模板；寄貨前仍須套用客戶本人會員編號。"); } catch (error) { if (waCurrent()) toast.error(warehouseUiMessage(error, "無法複製，請手動選取完整收件資料。")); } finally { if (waCurrent()) setCopying(false); }
                  }}>複製官方倉庫地址模板</Button>
                  <Button
                    variant="outline"
                    className={actionClass}
                    disabled={busy || !!editor}
                    onClick={() => beginEditor(row)}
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
    </>;
  return (
    <div className="feature-page space-y-6">
      <FeatureHero title="倉庫資料" description={<UiText id="copy.71fc3054c75fb5f6a6b1" fallback={"維護客戶寄貨使用的收件倉址。新增或設為預設只影響後續選倉，不會搬移舊包裹。"} />} />
      <AdminWorkSections
        label="選擇倉庫工作"
        active={work}
        onSelect={id => setWork(id as WarehouseWork)}
        beforeSelect={(_next, current) => current === "warehouses" ? canLeaveWarehouse() : current === "legacy" ? canLeaveLegacy() : true}
        sections={warehouseWorkEntries.map(entry => ({ ...entry, content: entry.id === "warehouses" ? warehouseContent : entry.id === "exceptions" ? <WarehouseExceptionPanel /> : <LegacyWarehouseAssignment warehouses={query.data ?? []} ready={!!query.data && !query.isLoading && !query.error} initialPackageId={typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("legacyPackageId") ?? ""} onLeaveStateChange={setLegacyState} onRefresh={async () => { await query.refetch(); }} /> }))}
      />
    </div>
  );
}
