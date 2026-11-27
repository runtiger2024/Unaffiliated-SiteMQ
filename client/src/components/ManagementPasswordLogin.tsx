import { useState, type FormEvent } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Loader2 } from "lucide-react";

export default function ManagementPasswordLogin() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const utils = trpc.useUtils();
  const login = trpc.public.managementPasswordLogin.useMutation({
    retry: false,
    onSuccess: async result => {
      setPassword("");
      await utils.auth.me.invalidate();
      // New page load isolates prior account caches, using only a server-owned route.
      window.location.assign(result.redirectTo);
    },
    onError: () => setPassword(""),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!login.isPending) login.mutate({ identifier: identifier.trim(), password, clientType: "web" });
  };
  return (
    <form onSubmit={submit} className="w-full space-y-4" aria-label="管理員／倉庫登入">
      <h2 className="text-lg font-bold">倉庫帳號登入</h2>
      <div className="space-y-2"><Label htmlFor="management-account">會員編號、帳號或 Email</Label><Input id="management-account" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={e => setIdentifier(e.target.value)} required maxLength={320} disabled={login.isPending} /></div>
      <div className="space-y-2"><Label htmlFor="management-password">密碼</Label><Input id="management-password" name="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required maxLength={128} disabled={login.isPending} /></div>
      {login.error && <p role="alert" className="text-sm text-destructive">{login.error.message}</p>}
      <Button type="submit" className="w-full rounded-xl" disabled={login.isPending || !identifier.trim() || !password}>{login.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{login.isPending ? "登入中…" : "管理員／倉庫登入"}</Button>
      <p className="text-xs leading-5 text-muted-foreground">不需要 LINE。帳號必須由系統管理員建立或在原會員帳號上指派職務；此處不提供管理員自助註冊。</p>
      <a href="/forgot-password" className="block text-center text-sm text-primary hover:underline">忘記密碼（已設定 Email）</a>
    </form>
  );
}
