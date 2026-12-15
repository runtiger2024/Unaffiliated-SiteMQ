import { useState } from 'react';
import { trpc } from '@/lib/trpc';
import { RecoverableSection } from '@/components/RecoverableSection';
import { Button } from '@/components/ui/button';
import { useWARead, useWASession } from './core';
export function PermissionMatrixPanel() { const scope=useWASession();return <MatrixContent key={scope.epoch}/>; }
function MatrixContent() {
  const utils=trpc.useUtils(); const read=useWARead('permission-matrix',()=>utils.adminRoles.permissionMatrix.fetch());
  const [selected,setSelected]=useState<number[]>([]); const dto=read.value;
  const roles=dto?.roles.filter(r=>selected.length===0||selected.includes(r.id))??[];
  return <section aria-label="現有職務權限矩陣" className="border rounded p-4 space-y-3">
    <h2 className="font-semibold">現有職務權限矩陣（唯讀）</h2><p>以實際角色及啟用狀態顯示；角色自身授權不等於帳號多角色與直接權限聯集。具入口資格仍須原後端條件核驗，不代表可立即核款或放行。</p>
    <RecoverableSection phase={read.hasConfirmedData?'refresh':'initial'} hasConfirmedData={read.hasConfirmedData} failureKind={read.failureKind} pending={read.pending} onRetryRead={read.reload} resourceLabel="職務權限矩陣">
      {dto&&<><p>本人有效權限：{dto.currentUser.permissions.map(p=>dto.modules.find(m=>m.code===p)?.label??p).join('、')||'未授予'}</p>
      <div className="flex gap-2 flex-wrap">{dto.roles.map(r=><Button key={r.id} variant={selected.includes(r.id)?'default':'outline'} aria-pressed={selected.includes(r.id)} onClick={()=>setSelected(v=>v.includes(r.id)?v.filter(x=>x!==r.id):[...v,r.id])}>{r.name}{r.isActive?'':'（停用，不參與有效授權）'}</Button>)}</div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><caption>現有動作入口、附加條件及各角色授權</caption><thead><tr><th>動作</th><th>額外條件</th><th>本人有效摘要</th>{roles.map(r=><th key={r.id}>{r.name}{r.isActive?'':'（停用）'}</th>)}</tr></thead><tbody>{dto.actions.map(a=><tr key={a.id} className="border-b"><th className="text-left p-2">{a.label}</th><td>{a.extraConditions}</td><td>{dto.currentUser.cells[a.id]}</td>{roles.map(r=><td key={r.id}>{r.cells[a.id]}</td>)}</tr>)}</tbody></table></div>
      {!dto.roles.length&&<p>沒有已確認的角色資料；不建立預設角色。</p>}
      <p>原因、二次確認及稽核要求依各動作原服務；未逐端核實者不推定具備。商城成本、發票及履約仍有獨立權限／倉範圍守衛。此頁的退款、錢包、點數、優惠券、刷卡與虛擬帳號未開放。</p></>}
    </RecoverableSection>
  </section>;
}
