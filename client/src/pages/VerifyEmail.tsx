import { UiText } from "@/components/UiText";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { CheckCircle2, XCircle, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * VerifyEmail page
 * Handles the /verify-email?token=xxx route.
 * Calls trpc.auth.verifyEmail with the token and shows success/error state.
 */
export default function VerifyEmail() {
  const [, navigate] = useLocation();
  const [token, setToken] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "success" | "error" | "already">("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [email, setEmail] = useState("");

  const verifyMutation = trpc.auth.verifyEmail.useMutation({
    onSuccess: (data) => {
      if (data.alreadyVerified) {
        setStatus("already");
      } else {
        setStatus("success");
        setEmail(data.email || "");
      }
    },
    onError: (err) => {
      setStatus("error");
      setErrorMsg(err.message || "驗證失敗，請重試");
    },
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("token");
    setToken(t);
    if (t) {
      verifyMutation.mutate({ token: t });
    } else {
      setStatus("error");
      setErrorMsg("驗證連結不完整，請重新開啟驗證郵件中的連結");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
      <Card className="w-full max-w-md bg-slate-800/80 border-slate-700 shadow-2xl">
        <CardHeader className="text-center pb-4">
          <div className="flex justify-center mb-4">
            <div className="w-16 h-16 rounded-full bg-blue-500/10 flex items-center justify-center">
              <Mail className="w-8 h-8 text-blue-400" />
            </div>
          </div>
          <CardTitle className="text-2xl text-white">Email 驗證</CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-6">
          {status === "loading" && (
            <div className="space-y-3">
              <Loader2 className="w-10 h-10 animate-spin text-blue-400 mx-auto" />
              <p className="text-slate-300"><UiText id="copy.de854e58b0736527011b" fallback={"正在驗證您的 Email，請稍候..."} /></p>
            </div>
          )}

          {status === "success" && (
            <div className="space-y-4">
              <div className="flex justify-center">
                <CheckCircle2 className="w-14 h-14 text-emerald-400" />
              </div>
              <div className="space-y-2">
                <p className="text-xl font-semibold text-white">驗證成功！</p>
                {email && (
                  <p className="text-slate-300 text-sm">
                    <span className="text-blue-400 font-medium">{email}</span> 已完成驗證
                  </p>
                )}
                <p className="text-slate-400 text-sm"><UiText id="copy.99ea8a34a5fe3cd58d19" fallback={"您的電子發票將寄送至此信箱，感謝您完成驗證。"} /></p>
              </div>
              <Button
                className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                onClick={() => navigate("/dashboard")}
              >
                返回系統
              </Button>
            </div>
          )}

          {status === "already" && (
            <div className="space-y-4">
              <div className="flex justify-center">
                <CheckCircle2 className="w-14 h-14 text-emerald-400" />
              </div>
              <div className="space-y-2">
                <p className="text-xl font-semibold text-white">Email 已驗證</p>
                <p className="text-slate-400 text-sm"><UiText id="copy.1b24598dd459ab9aea9d" fallback={"您的 Email 已完成驗證，無需重複操作。"} /></p>
              </div>
              <Button
                className="w-full bg-blue-600 hover:bg-blue-700 text-white"
                onClick={() => navigate("/dashboard")}
              >
                返回系統
              </Button>
            </div>
          )}

          {status === "error" && (
            <div className="space-y-4">
              <div className="flex justify-center">
                <XCircle className="w-14 h-14 text-red-400" />
              </div>
              <div className="space-y-2">
                <p className="text-xl font-semibold text-white">驗證失敗</p>
                <p className="text-slate-400 text-sm">{errorMsg}</p>
              </div>
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1 border-slate-600 text-slate-300 hover:bg-slate-700"
                  onClick={() => navigate("/dashboard")}
                >
                  返回系統
                </Button>
                <Button
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
                  onClick={() => navigate("/dashboard/profile")}
                >
                  重新驗證
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
