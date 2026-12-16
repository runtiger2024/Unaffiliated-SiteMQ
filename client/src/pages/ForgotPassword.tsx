import { UiText } from "@/components/UiText";
import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Loader2, Mail, CheckCircle2, ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

/**
 * ForgotPassword page
 * User enters their email to receive a password reset link.
 * Route: /forgot-password
 */
export default function ForgotPassword() {
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const forgotPasswordMutation = trpc.auth.forgotPassword.useMutation({
    onSuccess: () => {
      setSubmitted(true);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    forgotPasswordMutation.mutate({
      email: email.trim().toLowerCase(),
      origin: window.location.origin,
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
      <Card className="w-full max-w-md bg-slate-800/80 border-slate-700 shadow-2xl">
        <CardHeader className="text-center pb-4">
          <div className="flex justify-center mb-4">
            <div className="w-16 h-16 rounded-full bg-blue-500/10 flex items-center justify-center">
              <Mail className="w-8 h-8 text-blue-400" />
            </div>
          </div>
          <CardTitle className="text-2xl text-white">忘記密碼</CardTitle>
          <CardDescription className="text-slate-400"><UiText id="copy.d945bbdbb31f343c5409" fallback={"請輸入已設定密碼的登入 Email，以申請密碼重設連結。"} /></CardDescription>
        </CardHeader>

        <CardContent>
          <p className="mb-5 text-slate-400 text-sm"><UiText id="copy.b8950d68e8a08b570e59" fallback={"原使用 LINE、Apple 或 Google 且未設定密碼，請沿用原本的登入方式。 發票寄送 Email 不等於登入 Email；此功能不會建立登入密碼或合併帳號。"} /></p>
          {submitted ? (
            <div className="text-center space-y-6">
              <div className="flex justify-center">
                <div className="w-16 h-16 rounded-full bg-green-500/10 flex items-center justify-center">
                  <CheckCircle2 className="w-8 h-8 text-green-400" />
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-white font-medium">密碼重設申請已受理</p>
                <p className="text-slate-400 text-sm"><UiText id="copy.935b8e4b097215c127d6" fallback={"若此登入 Email 已設定密碼，您將收到密碼重設郵件。"} /></p>
                <p className="text-slate-500 text-xs"><UiText id="copy.899175eddbaeffa13901" fallback={"請檢查垃圾郵件資料夾，連結有效期為 2 小時。"} /></p>
              </div>
              <Link href="/?showLogin=1">
                <Button variant="outline" className="w-full border-slate-600 text-slate-300 hover:bg-slate-700">
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  返回登入
                </Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label className="text-slate-300">{t("Email")}</Label>
                <Input
                  type="email"
                  placeholder="請輸入您的 Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                  className="bg-slate-700/50 border-slate-600 text-white placeholder:text-slate-500 focus:border-blue-500"
                />
              </div>

              {forgotPasswordMutation.error && (
                <p className="text-red-400 text-sm text-center">
                  {forgotPasswordMutation.error.message}
                </p>
              )}

              <Button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                disabled={forgotPasswordMutation.isPending || !email.trim()}
              >
                {forgotPasswordMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                發送重設連結
              </Button>

              <div className="text-center">
                <Link href="/?showLogin=1">
                  <button type="button" className="text-slate-400 hover:text-slate-300 text-sm transition-colors">
                    <ArrowLeft className="h-3 w-3 inline mr-1" />
                    返回登入
                  </button>
                </Link>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
