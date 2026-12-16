import { UiText } from "@/components/UiText";
import { useState, type FormEvent } from "react";
import { trpc } from "@/lib/trpc";
import { resetWebSession } from "@/lib/v402W0/session";
import { clearPrivateAuthCache, verifiedManagementLanding } from "@/lib/managementAuth";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Loader2 } from "lucide-react";

export default function ManagementPasswordLogin() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const utils = trpc.useUtils();
  const queryClient = useQueryClient();
  const login = trpc.public.managementPasswordLogin.useMutation({ retry: false });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await login.mutateAsync({ identifier: identifier.trim(), password, clientType: "web" });
      setPassword("");
      // Clear private caches without changing the Router epoch until the cookie is verified.
      // resetWebSession before verification would unmount this form and hide its failure.
      await utils.auth.me.cancel();
      utils.auth.me.setData(undefined, null);
      await clearPrivateAuthCache(queryClient);
      const landing = await verifiedManagementLanding(result, () => utils.client.auth.me.query(), identifier);
      await resetWebSession();
      // A new page isolates all remaining caches. Only use the server-owned route.
      window.location.assign(landing);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "登入暫時無法完成，請稍後重試。");
    } finally {
      setPassword("");
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="w-full space-y-4" aria-label="管理員／倉庫登入">
      <h2 className="text-lg font-bold">倉庫帳號登入</h2>
      <div className="space-y-2"><Label htmlFor="management-account"><UiText id="copy.1915dff96b071457a5f1" fallback={"會員編號、帳號或 Email"} /></Label><Input id="management-account" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={e => setIdentifier(e.target.value)} required maxLength={320} disabled={busy} /></div>
      <div className="space-y-2"><Label htmlFor="management-password">密碼</Label><Input id="management-password" name="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required maxLength={128} disabled={busy} /></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full rounded-xl" disabled={busy || !identifier.trim() || !password}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{busy ? "登入中…" : "管理員／倉庫登入"}</Button>
      <p className="text-xs leading-5 text-muted-foreground"><UiText id="copy.1821f31153e1e4780b51" fallback={"不需要 LINE。帳號必須由系統管理員建立或在原會員帳號上指派職務；此處不提供管理員自助註冊。"} /></p>
      <a href="/forgot-password" className="block text-center text-sm text-primary hover:underline"><UiText id="copy.7223aeb6de11692f3ae2" fallback={"忘記密碼（已設定 Email）"} /></a>
    </form>
  );
}
