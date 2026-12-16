import { AdminRecordShell, AdminWorkSections, useAdminLeaveGuard } from '@/components/admin/AdminWorkspaces';
import { UiText } from "@/components/UiText";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { useEffect, useRef, useState } from 'react';
import { trpc } from '@/lib/trpc';
import { RecoverableSection } from '@/components/RecoverableSection';
import { OperationFeedback } from '@/components/OperationFeedback';
import { Button } from '@/components/ui/button';
import { PackagePhotoGroups } from '@/components/PackagePhoto';
import { warehouseExceptionCreateInput, warehouseExceptionAppendInput } from '@shared/warehouseExceptions';
import { createWAAttempt, requestKey, reliableTime, useWARead, useWASession } from '@/pages/admin/v402WA/core';
export function WarehouseExceptionPanel({ packageId, observedWarehouseId }: { packageId?: number; observedWarehouseId?: number | null }) {
  const utils = trpc.useUtils();
  const scope = useWASession();
  const auth = trpc.auth.me.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });
  const authenticated = scope.accountId !== null && auth.data?.id === scope.accountId && auth.data?.isActive !== false && !auth.isLoading && !auth.isError;
  const fullAdmin = authenticated && auth.data?.role === 'admin';
  // Same protected query/cache as the management shell, but never authorize from a stale cached grant.
  // Backend requireWarehouseActor still rechecks the real actor for every operation.
  const permissions = useWARead('exception:permissions', () => utils.adminRoles.myPermissions.fetch(undefined, { staleTime: 0, retry: false }), authenticated && !fullAdmin);
  if (!authenticated) return <p className="text-sm text-muted-foreground" role="status">{auth.isLoading ? '正在確認登入狀態…' : '請重新登入後查看異常包裹。'}</p>;
  if (!fullAdmin && (permissions.failureKind || permissions.pending || !permissions.hasConfirmedData)) return <section aria-label="異常包裹權限" className="rounded border p-3 text-sm">
    <RecoverableSection phase="initial" hasConfirmedData={false} pending={permissions.pending} failureKind={permissions.failureKind} onRetryRead={permissions.reload} resourceLabel="異常包裹處理權限">
      {null}
    </RecoverableSection>
    {!permissions.pending && !permissions.failureKind && <p role="status">正在確認異常包裹處理權限…</p>}
  </section>;
  const superAdmin = permissions.value?.includes('super_admin') === true;
  if (!fullAdmin && !superAdmin && !permissions.value?.includes('warehouses')) return <p className="rounded border bg-muted/20 p-3 text-sm text-muted-foreground">異常件請交由有倉庫管理權限的人員處理</p>;
  const canReadPackages = fullAdmin || superAdmin || permissions.value?.includes('packages') === true;
  return <WarehouseExceptionContent key={`${scope.accountId}:${scope.epoch}:${packageId ?? ''}:${observedWarehouseId ?? ''}`} packageId={packageId} observedWarehouseId={observedWarehouseId} canReadPackages={canReadPackages}/>;
}
function WarehouseExceptionContent({packageId, observedWarehouseId, canReadPackages}: {packageId?:number;observedWarehouseId?:number|null;canReadPackages:boolean}) {
  const utils = trpc.useUtils(); const scope = useWASession();
  const [page, setPage] = useState(1); const [search, setSearch] = useState(''); const [status,setStatus] = useState<''|'OPEN'|'IN_PROGRESS'|'RESOLVED'>(''); const [unassigned,setUnassigned]=useState(false); const [responsibleFilter,setResponsibleFilter]=useState(''); const [sort,setSort]=useState<'updated_desc'|'created_asc'>('updated_desc');
  const [caseId,setCaseId] = useState<number|null>(null); const [report,setReport]=useState(false);
  const list = useWARead(`exceptions:${JSON.stringify({page,search,status,unassigned,responsibleFilter,sort,packageId})}`,()=>utils.admin.warehouseExceptions.list.fetch({page,limit:30,search:search.trim()||undefined,status:status||undefined,unassigned:unassigned||undefined,responsibleWarehouseId:responsibleFilter ? Number(responsibleFilter) : undefined,sort,packageId}));
  const detail = useWARead(`exception:${caseId}`,()=>utils.admin.warehouseExceptions.get.fetch({id:caseId!}),caseId!==null);
  const warehouses = useWARead('exception-warehouses',()=>utils.warehouses.adminList.fetch());
  const candidates = useWARead('exception-candidates',()=>utils.admin.warehouseExceptions.candidates.fetch(),caseId!==null);
  const evidencePackageId = packageId ?? (detail.value?.case.packageId as number|null|undefined);
  const pkg = useWARead(`exception-package:${evidencePackageId}`,()=>utils.admin.packages.getById.fetch({id:evidencePackageId!}),!!evidencePackageId && canReadPackages);
  const [tracking,setTracking]=useState(''); const [category,setCategory]=useState<'WRONG_WAREHOUSE'|'LABEL_MISMATCH'|'DAMAGED'|'MISSING'|'OTHER'>('OTHER'); const [reason,setReason]=useState(''); const [notes,setNotes]=useState('');
  const [type,setType]=useState<'COMMENT'|'EVIDENCE'|'HANDOFF'|'ACCEPT'|'RESOLVE'>('COMMENT'); const [warehouseId,setWarehouseId]=useState(''); const [assigneeId,setAssigneeId]=useState(''); const [indexes,setIndexes]=useState<number[]>([]); const [resolution,setResolution]=useState<'CONFIRMED_ORIGINAL_WAREHOUSE'|'DATA_RECONFIRMED'|'LEGACY_ASSIGNMENT_CONFIRMED'>('CONFIRMED_ORIGINAL_WAREHOUSE');
  const [preview,setPreview]=useState(false); const [error,setError]=useState(''); const [,render]=useState(0);
  const attempt=useRef<ReturnType<typeof createWAAttempt<{requestId:string}>>|null>(null); const reporting=useRef(false);
  useEffect(()=>()=>attempt.current?.invalidate(),[]);
  const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const currentOperation = () => alive.current && isCurrentWebSession(scope);
  const locked=attempt.current && !['not_sent','rejected'].includes(attempt.current.state);
  const blocked = !!attempt.current && !['not_sent','rejected','succeeded'].includes(attempt.current.state);
  const dirty = attempt.current?.state !== 'succeeded' && !!(reason || notes || indexes.length || (report && tracking));
  const canLeave = useAdminLeaveGuard(dirty, blocked);
  const row=detail.value?.case;
  const warehouseName=(id:number|null|undefined)=>id==null?'待指派':warehouses.value?.find(w=>w.id===id)?.name ?? '倉庫資料待確認';
  const prepare=()=>{
    try {
      if(report && evidencePackageId && (!pkg.hasConfirmedData || pkg.failureKind)) throw new Error();
      if(!report && (!row || detail.failureKind || !detail.hasConfirmedData)) throw new Error();
      const input=report?warehouseExceptionCreateInput.parse({packageId,trackingNumber:packageId?undefined:tracking,category,reason,observedWarehouseId,requestId:requestKey()}):warehouseExceptionAppendInput.parse({id:caseId,expectedRevision:row!.revision,requestId:requestKey(),type,reason,details:notes||undefined,...(type==='HANDOFF'?{responsibleWarehouseId:Number(warehouseId),assigneeId:Number(assigneeId)}:{}),...(type==='RESOLVE'?{resolutionCode:resolution,confirmedWarehouseId:Number(warehouseId)}:{}),...(type==='EVIDENCE'?{evidencePackagePhotoIndexes:indexes}:{})});
      if(!report && type==='HANDOFF' && (!candidates.value?.some(c=>c.id===Number(assigneeId)) || candidates.failureKind || !warehouses.value?.some(w=>w.id===Number(warehouseId)&&w.isActive))) throw new Error();
      reporting.current=report; attempt.current?.invalidate(); attempt.current=createWAAttempt(input,scope,value=>{const r=value as {case?:{id?:number};event?:{id?:number};resultRevision?:number};return Number.isSafeInteger(r?.case?.id)&&Number.isSafeInteger(r?.event?.id)&&Number.isSafeInteger(r?.resultRevision);}); setPreview(true);setError('');
    } catch {setError('請確認包裹、原因、候選責任人與核對欄位；案件尚未送出。');}
  };
  const refresh=async()=>{await list.reload();await detail.reload();};
  const submit=async()=>{
    const a=attempt.current;if(!a || !currentOperation())return;
    const p=a.submit(input=>reporting.current?utils.client.admin.warehouseExceptions.create.mutate(warehouseExceptionCreateInput.parse(input)):utils.client.admin.warehouseExceptions.append.mutate(warehouseExceptionAppendInput.parse(input)));render(n=>n+1);
    const ok=await p;if(a!==attempt.current)return;render(n=>n+1);if(ok)await refresh();
  };
  const confirm=async()=>{const a=attempt.current;if(!a || !currentOperation())return;const p=a.confirm(async requestId=>(await utils.admin.warehouseExceptions.receipt.fetch({requestId}, { staleTime: 0, retry: false })).state==='confirmed');render(n=>n+1);const ok=await p;if(!currentOperation() || a!==attempt.current)return;render(n=>n+1);if(ok)await refresh();};
  const reset=()=>{attempt.current?.invalidate();attempt.current=null;setPreview(false);setReason('');setNotes('');setIndexes([]);setError('');};
  const activeWarehouses = warehouses.failureKind || !warehouses.hasConfirmedData ? [] : warehouses.value?.filter(w=>w.isActive) ?? [];
  return <section aria-label="異常包裹與處理交接" className="min-w-0 rounded border p-4 space-y-3 break-words [&_label]:block [&_label]:min-w-0 [&_input:not([type=checkbox])]:block [&_input:not([type=checkbox])]:w-full [&_input:not([type=checkbox])]:min-w-0 [&_input:not([type=checkbox])]:min-h-[44px] [&_select]:block [&_select]:w-full [&_select]:min-w-0 [&_select]:max-w-full [&_select]:min-h-[44px] [&_textarea]:block [&_textarea]:w-full [&_textarea]:min-w-0 [&_textarea]:min-h-[44px] [&_fieldset]:min-w-0 [&_button]:max-w-full">
    <div hidden={report || caseId !== null} inert={report || caseId !== null ? true : undefined} className="space-y-3">
    <h2 className="font-semibold">異常包裹與處理交接</h2><p className="text-sm text-muted-foreground"><UiText id="copy.4b6390de0da77f36edc0" fallback={"記錄破損、缺件、標籤不符等問題，並交接給處理人員。不會移轉包裹、變更原倉、歸戶或入庫狀態；處理倉庫與人員需自行選擇。"} /></p>
    {activeWarehouses.length===1&&<p className="text-sm text-muted-foreground">目前只有一個啟用倉庫「{activeWarehouses[0].name}<UiText id="copy.276a30659565eb0c950d" fallback={"」，仍可記錄異常與交接，不代表包裹放錯倉。"} /></p>}
    <Button disabled={blocked} onClick={()=>{if (!canLeave()) return; reset();setReport(true);setCaseId(null);}}>登記異常包裹</Button>
    <div className="flex flex-wrap gap-2"><label>物流單號<input aria-label="例外搜尋" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label><label>案件狀態<select aria-label="例外狀態" value={status} onChange={e=>{setStatus(e.target.value as typeof status);setPage(1);}}><option value="">未結案</option><option value="OPEN">待確認</option><option value="IN_PROGRESS">已承接</option><option value="RESOLVED">已結案</option></select></label><label>責任倉篩選<select value={responsibleFilter} onChange={e=>{setResponsibleFilter(e.target.value);setPage(1);}}><option value="">全部責任倉</option>{warehouses.value?.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label><input type="checkbox" checked={unassigned} onChange={e=>{setUnassigned(e.target.checked);setPage(1);}}/>僅未指派</label><label>排序<select value={sort} onChange={e=>{setSort(e.target.value as typeof sort);setPage(1);}}><option value="updated_desc">最近異動</option><option value="created_asc">最早建案</option></select></label></div>
    <RecoverableSection phase={list.hasConfirmedData?'refresh':'initial'} hasConfirmedData={list.hasConfirmedData} pending={list.pending} failureKind={list.failureKind} onRetryRead={list.reload} resourceLabel="異常包裹案件">
      {list.value?.items.map((c:{id:number;trackingNumber:string;status:string;responsibleWarehouseId:number|null;assigneeId:number|null;createdAt:unknown})=><div key={c.id} className="border p-2"><p>{c.trackingNumber} · {({OPEN:'待確認',IN_PROGRESS:'已承接',RESOLVED:'已結案'} as Record<string,string>)[c.status]??'待確認'} · 責任倉：{warehouseName(c.responsibleWarehouseId)} · 承接人：{c.assigneeId??'未指派'} · 建案：{reliableTime(c.createdAt)}</p><Button disabled={blocked} onClick={()=>{if (!canLeave()) return; reset();setCaseId(c.id);setReport(false);}}>查看例外案件 {c.id}</Button></div>)}
      {list.hasConfirmedData&&!list.value?.items.length&&<p>目前沒有符合條件的案件</p>}
    </RecoverableSection>
    <div className="flex flex-wrap items-center gap-2"><Button disabled={page<=1||list.pending} onClick={()=>setPage(p=>p-1)}>例外上一頁</Button><span>第 {page} 頁／共 {list.value?.total??'待確認'} 件</span><Button disabled={!list.value?.hasMore||list.pending} onClick={()=>setPage(p=>p+1)}>例外下一頁</Button></div>
    </div>
    {(report || caseId !== null) && <AdminRecordShell title={report ? "登記異常包裹" : `異常案件 ${caseId}`} summary={row ? `${row.trackingNumber} · ${warehouseName(row.responsibleWarehouseId)}` : undefined} dirty={dirty} blocked={blocked} onBack={() => { reset(); setReport(false); setCaseId(null); }} backLabel="返回異常案件清單">
      <AdminWorkSections sections={[
        { id: "operation", label: "處理案件", content: <>
    {(report||row)&&!preview&&<fieldset disabled={!!locked||(!report&&!!detail.failureKind)} className="space-y-2">
      {report?<><h3>登記例外</h3><p>已確認包裹：{packageId??'尚無可靠包裹關聯'} · 觀察倉：{warehouseName(observedWarehouseId)}</p>{!packageId&&<label>實物物流單號<input aria-label="實物物流單號" value={tracking} onChange={e=>setTracking(e.target.value)}/></label>}<label>分類<select value={category} onChange={e=>setCategory(e.target.value as typeof category)}>{[['WRONG_WAREHOUSE','倉庫待確認'],['LABEL_MISMATCH','標籤不符'],['DAMAGED','破損'],['MISSING','缺件'],['OTHER','其他']].map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label></>:<><label>追加操作<select aria-label="例外追加操作" value={type} onChange={e=>{setType(e.target.value as typeof type);setIndexes([]);setWarehouseId('');setAssigneeId('');}}><option value="COMMENT">追加說明</option><option value="EVIDENCE">引用既有包裹照片</option>{detail.value?.capabilities.handoff&&<option value="HANDOFF">責任交接</option>}{detail.value?.capabilities.accept&&<option value="ACCEPT">本人承接</option>}{detail.value?.capabilities.resolve&&<option value="RESOLVE">人工核對結案</option>}</select></label>
      {(type==='HANDOFF'||type==='RESOLVE')&&<label>{type==='HANDOFF'?'責任倉':'實際核對原倉'}<select aria-label="例外責任倉" value={warehouseId} onChange={e=>setWarehouseId(e.target.value)}><option value="">請選擇</option>{warehouses.value?.filter(w=>w.isActive).map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
      {type==='HANDOFF'&&<label>既有可承接者<select aria-label="例外承接人" value={assigneeId} onChange={e=>setAssigneeId(e.target.value)}><option value="">請選擇</option>{candidates.value?.map(c=><option key={c.id} value={c.id}>{c.memberNo||'未提供編號'} · {c.name||'未提供姓名'}</option>)}</select>{candidates.failureKind&&<Button onClick={candidates.reload}>重讀候選人</Button>}</label>}
      {type==='RESOLVE'&&<label>核對結論<select value={resolution} onChange={e=>setResolution(e.target.value as typeof resolution)}><option value="CONFIRMED_ORIGINAL_WAREHOUSE">實物已核對在原倉</option><option value="DATA_RECONFIRMED">資料恢復並核對一致</option><option value="LEGACY_ASSIGNMENT_CONFIRMED"><UiText id="copy.ba24bacd3cc5a3479b07" fallback={"既有受控舊件指派已另行完成"} /></option></select></label>}
      {type==='EVIDENCE'&&<>{!canReadPackages&&<p className="text-sm text-muted-foreground">引用包裹照片需具包裹管理權限，請交由有權限的人員處理。</p>}<PackagePhotoGroups item={pkg.value??{}}/>{pkg.value?.warehouseImages?.map((_url:string,i:number)=><label key={i}><input type="checkbox" checked={indexes.includes(i)} onChange={e=>setIndexes(v=>e.target.checked?[...v,i]:v.filter(n=>n!==i))}/>引用本案倉庫照片 {i+1}</label>)}</>}
      <label>補充說明<textarea maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)}/></label></>}
      {report&&evidencePackageId&&!canReadPackages&&<p className="text-sm text-muted-foreground">尚無包裹管理權限可核對此包裹，請交由有權限的人員登記。</p>}
      <label>原因／核對結論（必填）<textarea aria-label="例外原因" maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label><Button disabled={!report&&row?.status==='RESOLVED'} onClick={prepare}>預覽例外操作</Button>
    </fieldset>}
    {preview&&<div className="border p-3"><h3>二次確認例外操作</h3><p>{report?'登記例外':({COMMENT:'追加說明',EVIDENCE:'引用照片',HANDOFF:'責任交接',ACCEPT:'本人承接',RESOLVE:'核對結案'} as Record<string,string>)[type]} · 物流單號：{packageId?pkg.value?.trackingNumber:report?tracking:row?.trackingNumber}</p><p><UiText id="copy.175ae5c28b64e8ca3115" fallback={"原倉與觀察倉保持原值；責任倉："} />{warehouseName(Number(warehouseId)||null)} · 原因：{reason}</p><p><UiText id="copy.dcc2b711d05cccebfeeb" fallback={"這不是實物移轉或入庫放行。"} /></p>{attempt.current?.state==='not_sent'&&<><Button onClick={submit}>最後確認例外操作</Button><Button variant="outline" onClick={()=>{attempt.current?.invalidate();attempt.current=null;setPreview(false);}}>返回例外修改</Button></>}<OperationFeedback operationIdentity={attempt.current} state={attempt.current?.state??'not_sent'} onConfirmResult={confirm} successLabel="例外操作已有保存紀錄"/>{attempt.current?.state==='rejected'&&<><p role="alert">案件或權限已更新，請重新讀取再確認；目前輸入保留。</p><Button onClick={async()=>{await refresh();attempt.current?.invalidate();attempt.current=null;setPreview(false);}}>重新讀取例外案件</Button></>}</div>}
    {error&&<p role="alert">{error}</p>}
        </> },
        { id: "history", label: "資料與處理紀錄", content: <>
    {caseId!==null&&<RecoverableSection phase={detail.hasConfirmedData?'refresh':'initial'} hasConfirmedData={detail.hasConfirmedData} failureKind={detail.failureKind} pending={detail.pending} onRetryRead={detail.reload} resourceLabel="例外詳情">{row&&<><h3>案件 {row.id}：{row.trackingNumber}</h3><p>原倉：{warehouseName(row.originalWarehouseId)} · 觀察倉：{warehouseName(row.observedWarehouseId)} · 責任倉：{warehouseName(row.responsibleWarehouseId)} · 承接人：{row.assigneeId??'未指派'}</p><p>{row.reason}</p>{detail.value?.events.map((e:{id:number;eventType:string;reason:string;createdAt:unknown;attachments?:string[]})=><div key={e.id}><p>{({COMMENT:'追加說明',EVIDENCE:'照片紀錄',HANDOFF:'責任交接',ACCEPT:'本人承接',RESOLVE:'人工核對結案',CREATED:'登記案件'} as Record<string,string>)[e.eventType]??'案件紀錄'} · {reliableTime(e.createdAt)} · {e.reason}</p><PackagePhotoGroups item={{warehouseImages:e.attachments}}/></div>)}</>}</RecoverableSection>}
        </> },
      ]} />
    </AdminRecordShell>}
  </section>;
}
export default WarehouseExceptionPanel;
