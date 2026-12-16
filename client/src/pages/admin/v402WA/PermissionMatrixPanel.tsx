import { UiText } from "@/components/UiText";
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { RecoverableSection } from "@/components/RecoverableSection";
import { Button } from "@/components/ui/button";
import { AdminRuleHelp } from "@/components/admin/AdminWorkspaces";
import { useWARead, useWASession } from "./core";

export function PermissionMatrixPanel() { const scope = useWASession(); return <MatrixContent key={scope.epoch} />; }
function MatrixContent() {
  const utils = trpc.useUtils();
  const read = useWARead("permission-matrix", () => utils.adminRoles.permissionMatrix.fetch());
  const [selected, setSelected] = useState<number[]>([]);
  const dto = read.value;
  const roles = dto?.roles.filter(r => selected.length === 0 || selected.includes(r.id)) ?? [];
  return <section aria-label="角色權限對照" className="min-w-0 space-y-4 rounded-lg border p-4">
    <h2 className="font-semibold">角色權限對照（僅供查閱）</h2>
    <p className="text-sm text-muted-foreground">依實際角色與啟停狀態查閱，不變更角色或指派人員。選取角色可縮小對照範圍；未選取時顯示全部角色。</p>
    <AdminRuleHelp title="有效權限與操作限制">
      <p>角色自身授權不等於帳號多角色與直接權限聯集。具入口資格仍須原後端條件核驗，不代表可立即核款或放行。</p>
      <p>原因、二次確認及稽核要求依各動作原服務；未逐端核實者不推定具備。商城成本、發票及履約仍有獨立權限與倉範圍守衛。此頁的退款、錢包、點數、優惠券、刷卡與虛擬帳號未開放。</p>
    </AdminRuleHelp>
    <RecoverableSection phase={read.hasConfirmedData ? "refresh" : "initial"} hasConfirmedData={read.hasConfirmedData} failureKind={read.failureKind} pending={read.pending} onRetryRead={read.reload} resourceLabel="職務權限矩陣">
      {dto && <>
        <p className="break-words text-sm">本人有效權限：{dto.currentUser.permissions.map(p => dto.modules.find(m => m.code === p)?.label ?? p).join("、") || "未授予"}</p>
        <nav aria-label="選取對照角色" className="flex flex-wrap gap-2">
          <Button type="button" variant={selected.length === 0 ? "default" : "outline"} className="min-h-11 whitespace-normal" aria-pressed={selected.length === 0} onClick={() => setSelected([])}>全部角色</Button>
          {dto.roles.map(r => <Button type="button" key={r.id} variant={selected.includes(r.id) ? "default" : "outline"} className="h-auto min-h-11 max-w-full whitespace-normal" aria-pressed={selected.includes(r.id)} onClick={() => setSelected(v => v.includes(r.id) ? v.filter(x => x !== r.id) : [...v, r.id])}>{r.name}{r.isActive ? "" : "（停用，不參與有效授權）"}</Button>)}
        </nav>
        <div className="overflow-x-auto" role="region" aria-label="權限對照表" tabIndex={0}>
          <table className="w-full text-sm">
            <caption className="pb-3 text-left"><UiText id="copy.e4d70c8f265b748b185d" fallback="現有動作入口、附加條件及各角色授權" /></caption>
            <thead><tr><th scope="col">動作</th><th scope="col">額外條件</th><th scope="col">本人有效摘要</th>{roles.map(r => <th key={r.id} scope="col">{r.name}{r.isActive ? "" : "（停用）"}</th>)}</tr></thead>
            <tbody>{dto.actions.map(a => <tr key={a.id} className="border-b"><th scope="row" className="p-2 text-left">{a.label}</th><td className="p-2">{a.extraConditions}</td><td className="p-2">{dto.currentUser.cells[a.id]}</td>{roles.map(r => <td key={r.id} className="p-2">{r.cells[a.id]}</td>)}</tr>)}</tbody>
          </table>
        </div>
        {!dto.roles.length && <p><UiText id="copy.7bce59cf250be5c02f0c" fallback="沒有已確認的角色資料；不建立預設角色。" /></p>}
      </>}
    </RecoverableSection>
  </section>;
}
