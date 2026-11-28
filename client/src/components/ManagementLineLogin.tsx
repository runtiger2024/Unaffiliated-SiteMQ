import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "./ui/button";
import { useLanguage } from "@/contexts/LanguageContext";

const ERROR_MESSAGES: Record<string, string> = {
  cancelled: "已取消 LINE 登入，可重新嘗試。",
  provider_rejected: "LINE 暫時無法完成授權，請重新嘗試。",
  permission_denied: "此 LINE 帳號尚未綁定啟用中的管理或倉庫職務，請聯絡系統管理員。",
  identity_conflict: "此 LINE 帳號的綁定資料需要確認，請聯絡系統管理員。",
  state_expired: "LINE 登入已逾時，請重新開始。",
  state_used_or_expired: "此次 LINE 登入已使用或逾時，請重新開始。",
  invalid_state: "無法驗證此次 LINE 登入，請從本頁重新開始。",
  missing_nonce: "無法確認登入工作階段，請在同一個視窗重新開始。",
  untrusted_origin: "請從正式管理後台開始 LINE 登入。",
  not_configured: "管理端 LINE 登入尚未設定完成，請使用帳號密碼登入。",
};

/** Browser and Android WebView both navigate in-place; no native bridge or member dialog. */
export default function ManagementLineLogin() {
  const { t } = useLanguage();
  const [pending, setPending] = useState(false);
  const error = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("line_error");
  const message = error ? ERROR_MESSAGES[error] ?? "LINE 登入暫時無法完成，請重新嘗試或使用帳號密碼登入。" : null;
  return (
    <div className="w-full space-y-3">
      {message && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-900">{t(message)}</p>}
      <Button
        type="button"
        disabled={pending}
        size="lg"
        className="min-h-12 w-full rounded-xl bg-[#06C755] py-6 font-bold text-white hover:bg-[#05B34C]"
        onClick={() => {
          setPending(true);
          window.location.assign("/api/admin/line/start");
        }}
      >
        {pending && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />}
        {t(pending ? "正在前往 LINE 登入…" : "使用 LINE 登入管理後台")}
      </Button>
      <p className="text-center text-xs leading-5 text-muted-foreground">{t("僅限已綁定管理或倉庫職務的 LINE 帳號，不會建立新帳號。")}</p>
    </div>
  );
}
