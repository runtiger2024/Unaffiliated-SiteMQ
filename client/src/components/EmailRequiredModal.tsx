import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Mail, Receipt, ShieldCheck, AlertCircle } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";

/**
 * EmailRequiredModal
 * 顯示給 LINE 登入後尚未設定 email 的用戶。
 * 強制填寫 email，告知用途（發票寄送），完成後關閉。
 */
export function EmailRequiredModal() {
  const { user, refresh } = useAuth();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  const needsEmailQuery = trpc.auth.needsEmail.useQuery(undefined, {
    enabled: !!user,
    staleTime: 30_000,
  });

  const updateEmailMutation = trpc.auth.updateEmail.useMutation({
    onSuccess: async () => {
      // 重新載入用戶資料，讓 Modal 消失
      await refresh?.();
      needsEmailQuery.refetch();
    },
    onError: (err) => {
      setError(err.message || "儲存失敗，請稍後再試");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email.trim()) {
      setError("請輸入 Email");
      return;
    }
    updateEmailMutation.mutate({ email: email.trim() });
  };

  // 只在需要時顯示
  const isOpen = !!user && needsEmailQuery.data?.needsEmail === true;

  return (
    <Dialog open={isOpen} onOpenChange={() => {/* 強制不可關閉 */}}>
      <DialogContent
        className="sm:max-w-md"
        // 禁止點擊外部關閉、禁止 ESC 關閉
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
        // 隱藏右上角關閉按鈕
        showCloseButton={false}
      >
        <DialogHeader>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
              <Mail className="w-5 h-5 text-primary" />
            </div>
            <DialogTitle className="text-xl">請設定您的 Email</DialogTitle>
          </div>
          <DialogDescription className="text-base text-foreground/80">
            您使用 LINE 帳號登入，請設定 Email 以完成帳號設定。
          </DialogDescription>
        </DialogHeader>

        {/* 說明區塊 */}
        <div className="space-y-3 my-2">
          <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
            <p className="text-sm font-medium text-foreground">為什麼需要 Email？</p>
            <div className="space-y-2">
              <div className="flex items-start gap-2.5">
                <Receipt className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium">電子發票寄送</p>
                  <p className="text-xs text-muted-foreground">集運完成後，發票將寄送至此 Email，請務必填寫正確。</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium">重要通知接收</p>
                  <p className="text-xs text-muted-foreground">包裹狀態更新、帳單通知等重要訊息將透過 Email 告知。</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Email 輸入表單 */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email-required-input">
              Email <span className="text-destructive">*</span>
            </Label>
            <Input
              id="email-required-input"
              type="email"
              placeholder="example@email.com"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(""); }}
              autoFocus
              disabled={updateEmailMutation.isPending}
            />
          </div>

          {error && (
            <Alert variant="destructive" className="py-2">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <Button
            type="submit"
            className="w-full"
            disabled={updateEmailMutation.isPending || !email.trim()}
          >
            {updateEmailMutation.isPending ? "儲存中..." : "確認並繼續"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
