import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Checkbox } from "./ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";

export default function WarehouseAccountDialog() {
  const [open, setOpen] = useState(false);
  const [memberNo, setMemberNo] = useState("");
  const [existingId, setExistingId] = useState<number | undefined>();
  const [account, setAccount] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [ids, setIds] = useState<number[]>([]);
  const utils = trpc.useUtils();
  const scopes = trpc.adminRoles.warehouseScopeOptions.useQuery(undefined, { enabled: open, retry: false });
  const save = trpc.admin.users.provisionWarehouseAccount.useMutation({ retry: false,
    onSuccess: result => { setPassword(""); toast.success(`已${result.reusedIdentity ? "設定原會員" : "新增"}倉庫帳號：${result.memberNo ?? result.account}`); setOpen(false); utils.admin.users.list.invalidate(); },
    onError: e => { setPassword(""); toast.error(e.message); },
  });
  const lookup = async () => {
    try { const row = await utils.admin.users.getByMemberNo.fetch({ memberNo }); setExistingId(row.id); setName(row.name ?? ""); toast.success(`已選擇原會員 ${row.memberNo}，不另建身份`); }
    catch (e) { setExistingId(undefined); toast.error(e instanceof Error ? e.message : "找不到會員"); }
  };
  return <><Button variant="outline" onClick={() => { setExistingId(undefined); setMemberNo(""); setPassword(""); setAccount(""); setName(""); setIds([]); setOpen(true); }}>新增／沿用倉庫帳號</Button>
    <Dialog open={open} onOpenChange={value => { if (!save.isPending) { setOpen(value); setPassword(""); } }}><DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>設定不用 LINE 的倉庫登入帳號</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">僅完整系統管理員可操作。新帳號保留一般會員身份，僅新增到貨入庫、倉庫查件及指定倉庫範圍；可在原倉做開箱驗貨與海快報價，不授予全站包裹管理、集運單管理／核款或完整管理員權限。</p>
      <div className="space-y-2"><Label htmlFor="warehouse-existing">已有會員？輸入會員編號後先核對</Label><div className="flex gap-2"><Input id="warehouse-existing" value={memberNo} onChange={e => { setMemberNo(e.target.value); setExistingId(undefined); }} disabled={save.isPending} /><Button variant="outline" onClick={lookup} disabled={!memberNo.trim() || save.isPending}>核對會員</Button></div>{existingId && <p className="text-sm text-primary">將沿用原會員身份，不建立第二個帳號。原有其他權限及職務不會撤銷，包含既有倉庫範圍；此操作不會將原會員縮減為最小權限，請先核對其既有授權。</p>}</div>
      <div className="space-y-2"><Label htmlFor="warehouse-account">登入帳號</Label><Input id="warehouse-account" autoComplete="off" value={account} onChange={e => setAccount(e.target.value)} disabled={save.isPending} maxLength={64} /></div>
      <div className="space-y-2"><Label htmlFor="warehouse-name">姓名</Label><Input id="warehouse-name" value={name} onChange={e => setName(e.target.value)} disabled={save.isPending} maxLength={50} /></div>
      <div className="space-y-2"><Label htmlFor="warehouse-new-password">新密碼（至少 12 字元，請安全交付本人）</Label><Input id="warehouse-new-password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} disabled={save.isPending} maxLength={128} /><p className="text-xs text-muted-foreground">不提供固定預設密碼，不顯示儲存內容。沿用會員時會更換該會員登入密碼，請先確認本人。</p></div>
      <fieldset disabled={save.isPending}><legend className="mb-2 text-sm font-medium">可操作的倉庫範圍</legend>{scopes.isError ? <p role="alert" className="text-sm text-destructive">倉庫範圍讀取失敗，請關閉後重試。</p> : scopes.isLoading ? <p role="status">載入倉庫中…</p> : scopes.data?.filter(w => w.isActive).map(w => <label key={w.id} className="flex items-center gap-2 py-2"><Checkbox checked={ids.includes(w.id)} onCheckedChange={checked => setIds(current => checked === true ? [...current, w.id] : current.filter(id => id !== w.id))} />{w.code} · {w.name}</label>)}</fieldset>
      <Button disabled={save.isPending || !account || !name.trim() || password.length < 12 || !ids.length || !!memberNo.trim() && !existingId} onClick={() => save.mutate({ existingUserId: existingId, account, name, password, warehouseIds: ids })}>{save.isPending ? "設定結果確認中…" : existingId ? "確認設定原會員倉庫登入" : "確認新增倉庫帳號"}</Button>
    </DialogContent></Dialog>
  </>;
}
