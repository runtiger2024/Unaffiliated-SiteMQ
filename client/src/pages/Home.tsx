import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import SEOHead from "@/components/SEOHead";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getLoginUrl } from "@/const";
import { useLocation } from "wouter";
import { toast } from "sonner";
import {
  Warehouse, Copy, Tags, Calculator, Plus, Trash2, MapPin,
  ArrowRight, Loader2, ChevronDown, ChevronUp, Info, Download,
  AlertTriangle, CheckCircle2, Package, Sofa, Menu, X,
  Send, Share2, ClipboardCopy, ExternalLink, Search, Mail,
} from "lucide-react";
import { RemoteAreaBadge } from "@/components/RemoteAreaBadge";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useLanguage } from "@/contexts/LanguageContext";
import { getWarehouseRecipient } from "@/lib/warehouseRecipient";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";

const PIGGY_LOGO = "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png";
const IOS_APP_DOWNLOAD_URL = "https://reurl.cc/yWOykl";
const ANDROID_APP_DOWNLOAD_URL = "https://reurl.cc/DYx1mN";

function AppDownloadLinks({ compact = false }: { compact?: boolean }) {
  const buttonClass = compact
    ? "inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-bold text-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    : "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white px-4 py-3 text-sm font-bold text-[#203EAA] shadow-sm transition-all hover:-translate-y-0.5 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-primary";

  return (
    <div className={compact ? "flex flex-wrap items-center justify-center gap-2" : "flex flex-col gap-2 sm:flex-row"}>
      <a href={IOS_APP_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer" className={buttonClass} data-testid="download-ios-app" aria-label="前往 iOS App 下載頁面">
        <Download className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> iOS 系統下載
      </a>
      <a href={ANDROID_APP_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer" className={buttonClass} data-testid="download-android-app" aria-label="前往 Android App 下載頁面">
        <Download className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} /> Android 系統下載
      </a>
    </div>
  );
}

function AppDownloadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Download className="h-5 w-5 text-primary" />下載小跑豬 App</DialogTitle>
          <DialogDescription>選擇您的手機系統前往正式下載頁面；下載後可使用帳號管理包裹、集運與通知。</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 pt-1">
          <a href={IOS_APP_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-sm font-bold transition-colors hover:border-primary/40 hover:bg-primary/5" data-testid="navbar-download-ios-app">
            <span>iOS 系統下載</span><ExternalLink className="h-4 w-4 text-primary" />
          </a>
          <a href={ANDROID_APP_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-sm font-bold transition-colors hover:border-primary/40 hover:bg-primary/5" data-testid="navbar-download-android-app">
            <span>Android 系統下載</span><ExternalLink className="h-4 w-4 text-primary" />
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Types ───
interface ItemData {
  id: number;
  name: string;
  type: string;
  calcMethod: "dimensions" | "cbm";
  length: number;
  width: number;
  height: number;
  cbm: number;
  weight: number;
  quantity: number;
}

interface CategoryRate {
  name: string;
  description?: string;
  weightRate: number;
  volumeRate: number;
  color?: string;
}

function createEmptyItem(id: number): ItemData {
  return { id, name: "", type: "general", calcMethod: "dimensions", length: 0, width: 0, height: 0, cbm: 0, weight: 0, quantity: 1 };
}

// ─── LINE Login Icon ───
const LINE_ICON = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
    <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
  </svg>
);

// ─── Login Dialog Component ───
function LoginDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const refCode = typeof localStorage !== "undefined" ? localStorage.getItem("pendingRefCode") || undefined : undefined;
  const { data: lineLoginData } = trpc.public.lineLoginUrl.useQuery(
    { origin: window.location.origin, refCode },
    { enabled: open }
  );
  // mode: 'login' | 'register'
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { refetch: refetchMe } = trpc.auth.me.useQuery(undefined, { enabled: false });
  const loginMut = trpc.public.emailPasswordLogin.useMutation();
  const registerMut = trpc.public.register.useMutation();
  const stagingLoginMut = trpc.public.stagingTestLogin.useMutation();
  const isStagingBuild = import.meta.env.VITE_STAGING_MODE === "true";

  const resetForm = () => {
    setEmail(""); setPassword(""); setConfirmPassword(""); setName(""); setShowPassword(false);
  };

  const handleClose = () => { resetForm(); setMode("login"); onClose(); };

  // After login/register, redirect admin users directly to admin panel
  const redirectAfterAuth = async () => {
    const result = await refetchMe();
    handleClose();
    const user = result.data;
    if (user?.role === "admin") {
      window.location.href = "/admin";
    } else {
      window.location.href = "/dashboard";
    }
  };

  const handleLogin = async () => {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast.error("請輸入有效的 Email"); return; }
    if (!password) { toast.error("請輸入密碼"); return; }
    setLoading(true);
    try {
      await loginMut.mutateAsync({ email, password, refCode });
      toast.success("登入成功！");
      await redirectAfterAuth();
    } catch (e: any) {
      toast.error(e?.message || "登入失敗，請稍後再試");
    } finally { setLoading(false); }
  };

  const handleStagingTestLogin = async () => {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("請輸入 staging 白名單中的 Email");
      return;
    }
    setLoading(true);
    try {
      await stagingLoginMut.mutateAsync({ email });
      toast.success("staging 測試登入成功！");
      await redirectAfterAuth();
    } catch (e: any) {
      toast.error(e?.message || "staging 測試登入失敗");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast.error("請輸入有效的 Email"); return; }
    if (password.length < 8) { toast.error("密碼至少 8 個字元"); return; }
    if (password !== confirmPassword) { toast.error("兩次輸入的密碼不一致"); return; }
    setLoading(true);
    try {
      await registerMut.mutateAsync({ email, password, name: name || undefined, refCode });
      toast.success("註冊成功，歡迎加入小跑豬！");
      await redirectAfterAuth();
    } catch (e: any) {
      toast.error(e?.message || "註冊失敗，請稍後再試");
    } finally { setLoading(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-center">
            {mode === "login" ? "登入帳號" : "建立新帳號"}
          </DialogTitle>
          <DialogDescription className="text-center text-sm">
            {mode === "login" ? "請輸入您的 Email 和密碼" : "註冊小跑豬會員，引進家具更方便"}
          </DialogDescription>
        </DialogHeader>

        {mode === "login" && (
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-center text-xs leading-5 text-blue-900">
            使用 Apple 或 LINE 建立的會員，若已設定登入密碼，也可用同一個 Email 在此登入。
          </p>
        )}

        <div className="space-y-3 py-2">
          {/* Email */}
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email 地址</Label>
            <Input
              id="login-email"
              type="email"
              placeholder="your@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
            />
          </div>

          {/* Name (register only) */}
          {mode === "register" && (
            <div className="space-y-1.5">
              <Label htmlFor="login-name">姓名（選填）</Label>
              <Input
                id="login-name"
                type="text"
                placeholder="您的姓名"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}

          {/* Password */}
          <div className="space-y-1.5">
            <Label htmlFor="login-password">密碼{mode === "register" && <span className="text-muted-foreground text-xs ml-1">(至少 8 個字元)</span>}</Label>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                placeholder={mode === "register" ? "設定登入密碼" : "請輸入密碼"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && mode === "login" && handleLogin()}
                className="pr-10"
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
              >
                {showPassword ? <span className="text-xs">隱藏</span> : <span className="text-xs">顯示</span>}
              </button>
            </div>
          </div>

          {/* Confirm Password (register only) */}
          {mode === "register" && (
            <div className="space-y-1.5">
              <Label htmlFor="login-confirm-password">確認密碼</Label>
              <Input
                id="login-confirm-password"
                type={showPassword ? "text" : "password"}
                placeholder="再次輸入密碼"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleRegister()}
              />
            </div>
          )}

          {/* Submit button */}
          <Button
            className="w-full h-11 mt-1"
            onClick={mode === "login" ? handleLogin : handleRegister}
            disabled={loading}
          >
            {loading
              ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />{mode === "login" ? "登入中..." : "註冊中..."}</>
              : mode === "login" ? "登入" : "建立帳號"
            }
          </Button>

          {isStagingBuild && mode === "login" && (
            <Button
              type="button"
              variant="outline"
              className="w-full h-10 border-amber-300 text-amber-800 hover:bg-amber-50"
              onClick={handleStagingTestLogin}
              disabled={loading}
            >
              Staging 測試登入
            </Button>
          )}

          {/* Forgot password link (login mode only) */}
          {mode === "login" && (
            <div className="text-center">
              <a
                href="/forgot-password"
                className="text-xs text-muted-foreground hover:text-primary transition-colors"
              >
                忘記密碼？
              </a>
            </div>
          )}

          {/* Switch mode */}
          <div className="text-center text-sm">
            {mode === "login" ? (
              <span className="text-muted-foreground">
                還沒有帳號？ 
                <button
                  type="button"
                  className="text-primary hover:underline font-medium"
                  onClick={() => { resetForm(); setMode("register"); }}
                >
                  立即註冊
                </button>
              </span>
            ) : (
              <span className="text-muted-foreground">
                已有帳號？ 
                <button
                  type="button"
                  className="text-primary hover:underline font-medium"
                  onClick={() => { resetForm(); setMode("login"); }}
                >
                  直接登入
                </button>
              </span>
            )}
          </div>

          {/* Divider */}
          {lineLoginData?.configured !== false && (
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground">或使用</span>
              </div>
            </div>
          )}

          {/* LINE login */}
          {lineLoginData?.configured && lineLoginData?.url ? (
            <Button
              variant="outline"
              className="w-full h-11 gap-3 bg-[#06C755] hover:bg-[#05a847] text-white border-[#06C755] hover:border-[#05a847]"
              onClick={() => { window.location.href = lineLoginData.url!; }}
            >
              <LINE_ICON />
              LINE 帳號登入
            </Button>
          ) : lineLoginData?.configured === false ? null : (
            <Button variant="outline" className="w-full h-11 gap-3" disabled>
              <LINE_ICON />
              LINE 帳號登入（設定中）
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Navbar Component ───
function Navbar() {
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showDownloadDialog, setShowDownloadDialog] = useState(false);
  const { t } = useLanguage();
  const { data: featureConfigSetting } = trpc.public.setting.useQuery({ key: "feature_config" });
  const furnitureEnabled = (() => {
    try {
      const raw = (featureConfigSetting as any)?.value;
      const cfg = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : {};
      return cfg?.furnitureEnabled !== false;
    } catch { return true; }
  })();
  const [showLoginDialog, setShowLoginDialog] = useState(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("showLogin") === "1";
    }
    return false;
  });
  useEffect(() => {
    if (showLoginDialog && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("showLogin");
      window.history.replaceState({}, "", url.toString());
    }
  }, [showLoginDialog]);
  return (
    <nav className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container flex h-14 items-center justify-between">
        <a href="/" className="flex items-center gap-2" onClick={(e) => { e.preventDefault(); setLocation("/"); }}>
          <img src={PIGGY_LOGO} alt="小跑豬" className="h-8 w-auto object-contain" />
          <span className="font-bold text-base leading-tight">
            小跑豬<br /><span className="text-xs font-normal text-muted-foreground">傢俱海運專線</span>
          </span>
        </a>
        <div className="hidden md:flex items-center gap-5 text-sm">
          <button onClick={() => setLocation("/")} className="text-muted-foreground hover:text-foreground transition-colors">{t("運費試算")}</button>
          <button onClick={() => setLocation("/dashboard")} className="text-muted-foreground hover:text-foreground transition-colors">{t("會員中心")}</button>
          {furnitureEnabled && <button onClick={() => setLocation("/dashboard/furniture")} className="text-muted-foreground hover:text-foreground transition-colors">{t("傢俱代採")}</button>}
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher variant="compact" />
          <Button variant="outline" size="sm" className="hidden sm:inline-flex gap-1.5" onClick={() => setShowDownloadDialog(true)} data-testid="navbar-download-app">
            <Download className="h-3.5 w-3.5" /> 下載 App
          </Button>
          {isAuthenticated ? (
            <Button size="sm" onClick={() => setLocation("/dashboard")}>進入面板 <ArrowRight className="ml-1 h-3.5 w-3.5" /></Button>
          ) : (
            <Button size="sm" onClick={() => setShowLoginDialog(true)}>{t("會員登入")}</Button>
          )}
          <Button variant="ghost" size="icon" className="md:hidden h-9 w-9" onClick={() => setMobileOpen(!mobileOpen)}>
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </div>
      <LoginDialog open={showLoginDialog} onClose={() => setShowLoginDialog(false)} />
      <AppDownloadDialog open={showDownloadDialog} onOpenChange={setShowDownloadDialog} />
      {mobileOpen && (
        <div className="md:hidden border-t bg-background px-4 py-3 space-y-2">
          <button onClick={() => { setLocation("/"); setMobileOpen(false); }} className="block w-full text-left py-2 text-sm">{t("運費試算")}</button>
          <button onClick={() => { setLocation("/dashboard"); setMobileOpen(false); }} className="block w-full text-left py-2 text-sm">{t("會員中心")}</button>
          {furnitureEnabled && <button onClick={() => { setLocation("/dashboard/furniture"); setMobileOpen(false); }} className="block w-full text-left py-2 text-sm">{t("傢俱代採")}</button>}
          <button onClick={() => { setMobileOpen(false); setShowDownloadDialog(true); }} className="block w-full text-left py-2 text-sm font-medium text-primary">下載 App</button>
          {!isAuthenticated && (
            <button onClick={() => { setMobileOpen(false); setShowLoginDialog(true); }} className="block w-full text-left py-2 text-sm font-medium text-primary">{t("會員登入")}</button>
          )}
        </div>
      )}
    </nav>
  );
}

// ─── Warehouse Card ───
function WarehouseCard({ info }: { info: any }) {
  const handleCopy = () => {
    const txt = `收件：${info.recipient}\n電話：${info.phone}\n郵編：${info.zip}\n地址：${info.address}`;
    navigator.clipboard.writeText(txt).then(() => toast.success("倉庫地址已複製到剪貼簿！"));
  };
  const fields = [
    { icon: "👤", label: "收件人", value: info.recipient, highlight: true },
    { icon: "📞", label: "電話", value: info.phone },
    { icon: "📮", label: "郵編", value: info.zip },
    { icon: "📍", label: "地址", value: info.address },
  ];
  return (
    <div className="relative overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-br from-primary/8 via-background to-primary/3 shadow-sm">
      {/* Decorative background circles */}
      <div className="absolute -top-8 -right-8 w-32 h-32 rounded-full bg-primary/5 pointer-events-none" />
      <div className="absolute -bottom-4 -left-4 w-20 h-20 rounded-full bg-primary/5 pointer-events-none" />
      <div className="relative p-4">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/15 flex items-center justify-center shadow-sm">
              <Warehouse className="h-5 w-5 text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base">傢俱倉地址</h3>
                <span className="text-[10px] bg-primary text-primary-foreground font-semibold px-1.5 py-0.5 rounded-full">官方認證</span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">廣東東莞虎門倉庫</p>
            </div>
          </div>
          <Button size="sm" onClick={handleCopy} className="gap-1.5 shadow-sm">
            <Copy className="h-3.5 w-3.5" /> 一鍵複製
          </Button>
        </div>
        {/* Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
          {fields.map((f) => (
            <div key={f.label} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${f.highlight ? 'bg-primary/10 border border-primary/20' : 'bg-background/60 border border-border/50'}`}>
              <span className="text-base leading-none mt-0.5">{f.icon}</span>
              <div className="min-w-0">
                <div className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide">{f.label}</div>
                <div className={`font-semibold text-sm truncate ${f.highlight ? 'text-primary' : ''}`}>{f.value}</div>
              </div>
            </div>
          ))}
        </div>
        {/* Warning */}
        <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-800 dark:text-amber-300 rounded-lg p-2.5 text-xs">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5 text-amber-500" />
          <span><strong>重要：</strong>登入後會自動帶入您的會員編號，請勿自行刪除或修改，以免包裹無法識別。</span>
        </div>
      </div>
    </div>
  );
}

// ─── Rate Table ───
// Dynamic color palette — must stay in sync with PRESET_COLORS in AdminRates.tsx
const DYNAMIC_COLORS: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  blue:    { bg: "bg-blue-50 dark:bg-blue-950/30",     text: "text-blue-700 dark:text-blue-300",     border: "border-blue-200 dark:border-blue-800",     dot: "bg-blue-500" },
  amber:   { bg: "bg-amber-50 dark:bg-amber-950/30",   text: "text-amber-700 dark:text-amber-300",   border: "border-amber-200 dark:border-amber-800",   dot: "bg-amber-500" },
  purple:  { bg: "bg-purple-50 dark:bg-purple-950/30", text: "text-purple-700 dark:text-purple-300", border: "border-purple-200 dark:border-purple-800", dot: "bg-purple-500" },
  red:     { bg: "bg-red-50 dark:bg-red-950/30",       text: "text-red-700 dark:text-red-300",       border: "border-red-200 dark:border-red-800",       dot: "bg-red-500" },
  emerald: { bg: "bg-emerald-50 dark:bg-emerald-950/30", text: "text-emerald-700 dark:text-emerald-300", border: "border-emerald-200 dark:border-emerald-800", dot: "bg-emerald-500" },
  rose:    { bg: "bg-rose-50 dark:bg-rose-950/30",     text: "text-rose-700 dark:text-rose-300",     border: "border-rose-200 dark:border-rose-800",     dot: "bg-rose-500" },
  cyan:    { bg: "bg-cyan-50 dark:bg-cyan-950/30",     text: "text-cyan-700 dark:text-cyan-300",     border: "border-cyan-200 dark:border-cyan-800",     dot: "bg-cyan-500" },
  orange:  { bg: "bg-orange-50 dark:bg-orange-950/30", text: "text-orange-700 dark:text-orange-300", border: "border-orange-200 dark:border-orange-800", dot: "bg-orange-500" },
  gray:    { bg: "bg-muted/40",                        text: "text-foreground",                     border: "border-border",                           dot: "bg-muted-foreground" },
};
// Legacy key → color mapping for backward compatibility (categories without a color field)
const LEGACY_COLOR_MAP: Record<string, string> = {
  general: "blue", special_a: "amber", special_b: "purple", special_c: "red",
};
const DEFAULT_COLOR = DYNAMIC_COLORS.gray;

function getCatColor(key: string, cat: CategoryRate) {
  const colorKey = (cat).color || LEGACY_COLOR_MAP[key] || "gray";
  return DYNAMIC_COLORS[colorKey] || DEFAULT_COLOR;
}

function RateTable({ categories, categoryOrder }: { categories: Record<string, CategoryRate>; categoryOrder: string[] }) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(true);
  const orderedKeys = categoryOrder.length > 0 ? categoryOrder.filter(k => k in categories) : Object.keys(categories);
  return (
    <div className="rounded-xl border border-border/60 bg-card shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/30">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center">
            <Tags className="h-4 w-4 text-primary" />
          </div>
          <div>
            <h3 className="font-bold text-sm">收費標準</h3>
            <p className="text-[10px] text-muted-foreground">重量費 vs 材積費，取較高者</p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setExpanded(!expanded)} className="gap-1 text-xs h-7">
          {expanded ? "收起" : "展開"} {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </Button>
      </div>
      {expanded && (
        <div className="p-4 space-y-3">
          {/* Category cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {orderedKeys.map((key, idx) => {
              const cat = categories[key];
              if (!cat) return null;
              const colors = getCatColor(key, cat);
              return (
                <div key={key} className={`rounded-lg border p-3 ${colors.bg} ${colors.border}`}>
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <div className={`w-2 h-2 rounded-full ${colors.dot}`} />
                      <span className={`text-xs font-bold ${colors.text}`}>{cat.name}</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground bg-background/60 px-1.5 py-0.5 rounded">類別 {idx + 1}</span>
                  </div>
                  {cat.description && (
                    <p className="text-[10px] text-muted-foreground mb-2 leading-relaxed line-clamp-2">{cat.description}</p>
                  )}
                  <div className="flex gap-2">
                    <div className="flex-1 bg-background/70 rounded px-2 py-1 text-center">
                      <div className="text-[9px] text-muted-foreground">{t("重量")}</div>
                      <div className={`text-sm font-bold font-mono ${colors.text}`}>${cat.weightRate}<span className="text-[9px] font-normal">/kg</span></div>
                    </div>
                    <div className="flex-1 bg-background/70 rounded px-2 py-1 text-center">
                      <div className="text-[9px] text-muted-foreground">材積</div>
                      <div className={`text-sm font-bold font-mono ${colors.text}`}>${cat.volumeRate}<span className="text-[9px] font-normal">/材</span></div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {/* Notes */}
          <div className="bg-muted/40 rounded-lg p-3 text-xs text-muted-foreground space-y-1.5">
            <div className="flex items-start gap-1.5"><Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5 text-primary" /><span>運費以「重量費」和「材積費」兩者取較高者計費。</span></div>
            <div className="flex items-start gap-1.5"><Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5 text-primary" /><span>材積計算：長(cm) x 寬(cm) x 高(cm) / 28,317 = 材數。</span></div>
            <div className="flex items-start gap-1.5"><Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5 text-primary" /><span>1 CBM (立方米) ≈ 35.3 材。</span></div>
            <div className="flex items-start gap-1.5"><Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5 text-primary" /><span>整筆訂單設有單筆低消，超長費及超重費各僅收取一次。</span></div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Item Input Card ───
function ItemInput({
  item, index, categories, categoryOrder, onUpdate, onRemove, canRemove,
}: {
  item: ItemData; index: number; categories: Record<string, CategoryRate>; categoryOrder: string[];
  onUpdate: (id: number, data: Partial<ItemData>) => void;
  onRemove: (id: number) => void; canRemove: boolean;
}) {
  const { t } = useLanguage();
  return (
    <div className="rounded-lg border border-border/60 bg-card overflow-hidden shadow-sm">
      {/* Item header */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-primary/5 border-b border-primary/10">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <div className="h-6 w-6 rounded-full bg-primary/15 flex items-center justify-center">
            <span className="text-xs font-bold text-primary">{index + 1}</span>
          </div>
          <Package className="h-4 w-4 text-primary" />
          <span>商品 #{index + 1}</span>
        </div>
        {canRemove && (
          <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => onRemove(item.id)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      <div className="p-4 space-y-3">

        <div className="space-y-3">
          <div>
            <Label className="text-xs">商品名稱 (選填)</Label>
            <Input placeholder="例如：三人座沙發" value={item.name} onChange={(e) => onUpdate(item.id, { name: e.target.value })} className="h-9 mt-1" />
          </div>

          <div>
            <Label className="text-xs">商品種類 <span className="text-destructive">*</span></Label>
            <Select value={item.type} onValueChange={(v) => onUpdate(item.id, { type: v })}>
              <SelectTrigger className="h-9 mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(categoryOrder.length > 0 ? categoryOrder : Object.keys(categories)).map((key) => {
                  const cat = categories[key];
                  if (!cat) return null;
                  return <SelectItem key={key} value={key}>{cat.name}</SelectItem>;
                })}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-xs mb-1.5 block">計算方式</Label>
            <div className="flex gap-4 text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="radio" checked={item.calcMethod === "dimensions"} onChange={() => onUpdate(item.id, { calcMethod: "dimensions" })} className="accent-primary" />
                輸入尺寸 (cm)
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="radio" checked={item.calcMethod === "cbm"} onChange={() => onUpdate(item.id, { calcMethod: "cbm" })} className="accent-primary" />
                輸入體積 (CBM)
              </label>
            </div>
          </div>

          {item.calcMethod === "dimensions" ? (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">{t("長")}</Label>
                <div className="relative mt-1">
                  <Input type="number" placeholder="0" value={item.length || ""} onChange={(e) => onUpdate(item.id, { length: parseFloat(e.target.value) || 0 })} className="h-9 pr-8" />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">cm</span>
                </div>
              </div>
              <div>
                <Label className="text-xs">{t("寬")}</Label>
                <div className="relative mt-1">
                  <Input type="number" placeholder="0" value={item.width || ""} onChange={(e) => onUpdate(item.id, { width: parseFloat(e.target.value) || 0 })} className="h-9 pr-8" />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">cm</span>
                </div>
              </div>
              <div>
                <Label className="text-xs">{t("高")}</Label>
                <div className="relative mt-1">
                  <Input type="number" placeholder="0" value={item.height || ""} onChange={(e) => onUpdate(item.id, { height: parseFloat(e.target.value) || 0 })} className="h-9 pr-8" />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">cm</span>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <Label className="text-xs">立方米 (CBM)</Label>
              <div className="relative mt-1">
                <Input type="number" placeholder="0.000" step="0.001" value={item.cbm || ""} onChange={(e) => onUpdate(item.id, { cbm: parseFloat(e.target.value) || 0 })} className="h-9 pr-8" />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">m³</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">單件重量 <span className="text-destructive">*</span></Label>
              <div className="relative mt-1">
                <Input type="number" placeholder="kg" value={item.weight || ""} onChange={(e) => onUpdate(item.id, { weight: parseFloat(e.target.value) || 0 })} className="h-9 pr-8" />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">kg</span>
              </div>
            </div>
            <div>
              <Label className="text-xs">{t("數量")}</Label>
              <Input type="number" min={1} value={item.quantity} onChange={(e) => onUpdate(item.id, { quantity: parseInt(e.target.value) || 1 })} className="h-9 mt-1" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Sea Express Results Display ───
function SeaExpressResultsDisplay({ result, quoteId }: { result: any; quoteId?: number }) {
  const { t } = useLanguage();
  const [showShareDialog, setShowShareDialog] = useState(false);

  const generateShareText = () => {
    const items = result.allItemsData || [];
    let text = `《小跡豬海快包裹運費試算》\n`;
    text += `報僷編號：#${quoteId || "-"}\n`;
    text += `報僷日期：${new Date().toLocaleDateString("zh-TW")}\n\n`;
    items.forEach((item: any, i: number) => {
      text += `${i + 1}. ${item.name || `包裹 #${i + 1}`}\n`;
      text += `   尺寸：${item.length}x${item.width}x${item.height}cm | 實重：${item.singleWeight}kg\n`;
      text += `   體積重：${item.volumetricWeight}kg + 實重計入：${item.actualWeightComponent}kg = 計費重：${item.chargeableWeight}kg\n`;
      text += `   運費：NT$${item.freight?.toLocaleString()}${item.deliveryFee > 0 ? ` + 派送費 NT$${item.deliveryFee}` : ""}\n\n`;
    });
    text += `─────────────\n`;
    text += `總運費：NT$ ${result.finalTotal?.toLocaleString()}\n`;
    if (result.isDiscounted) text += `會員折扣：${result.userLevelName} (${Math.round((1 - result.discountRate) * 100)}% off)\n`;
    text += `\n線上試算：${window.location.origin}\n`;
    return text;
  };

  const items = result.allItemsData || [];
  const deliveryFeeCount = items.filter((it: any) => it.deliveryFee > 0).length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-green-500" /> 海快包裹試算結果
        </h3>
        <Button variant="outline" size="sm" onClick={() => setShowShareDialog(true)} className="gap-1.5 text-xs">
          <Share2 className="h-3.5 w-3.5" /> 分享
        </Button>
      </div>

      {/* Share Dialog */}
      <Dialog open={showShareDialog} onOpenChange={setShowShareDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>分享試算結果</DialogTitle>
            <DialogDescription>選擇分享方式，將試算結果傳送給朋友或客戶</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="bg-muted/50 rounded-lg p-3 text-xs font-mono max-h-48 overflow-y-auto whitespace-pre-wrap">
              {generateShareText()}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => { navigator.clipboard.writeText(generateShareText()); toast.success("試算結果已複製！"); setShowShareDialog(false); }} className="gap-2">
                <ClipboardCopy className="h-4 w-4" /> 複製文字
              </Button>
              <Button variant="outline" onClick={() => { const t = generateShareText(); window.open(`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(window.location.origin)}&text=${encodeURIComponent(t)}`, "_blank"); }} className="gap-2">
                <ExternalLink className="h-4 w-4" /> LINE 分享
              </Button>
            </div>
          </div>
          <DialogFooter><Button variant="ghost" onClick={() => setShowShareDialog(false)}>{t("關閉")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Summary badges */}
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-700">
          <Package className="h-3 w-3" /> 計費重＝體積重＋實重 × {result.actualWeightFactor ?? 0.5}
        </span>
        {deliveryFeeCount > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700">
            <Package className="h-3 w-3" /> {deliveryFeeCount} 件未滿 11kg 加收 NT$100 派送費
          </span>
        )}
        {result.isDiscounted && (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-700">
            會員折扣 {Math.round((1 - result.discountRate) * 100)}% off
          </span>
        )}
      </div>

      {/* Per-item cards */}
      {items.map((item: any, i: number) => (
        <Card key={i} className="overflow-hidden">
          <div className="bg-muted/50 px-4 py-2.5 flex items-center justify-between text-sm">
            <span className="font-semibold flex items-center gap-1.5">
              <Package className="h-4 w-4 text-primary" />
              {item.name || `包裹 #${i + 1}`}
            </span>
            <div className="flex items-center gap-1.5">
              {item.deliveryFee > 0 && (
                <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-700">未滿 11kg</span>
              )}
            </div>
          </div>
          <CardContent className="p-4 space-y-3 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="bg-muted/30 rounded-lg p-2">
                <div className="text-xs text-muted-foreground">實重</div>
                <div className="font-semibold">{item.singleWeight} kg</div>
              </div>
              <div className="rounded-lg p-2 bg-orange-50 dark:bg-orange-950/30">
                <div className="text-xs text-muted-foreground">體積重</div>
                <div className="font-semibold text-orange-600 dark:text-orange-400">{item.volumetricWeight} kg</div>
              </div>
              <div className="rounded-lg p-2 bg-blue-50 dark:bg-blue-950/30">
                <div className="text-xs text-muted-foreground">實重計入</div>
                <div className="font-semibold text-blue-600 dark:text-blue-400">{item.actualWeightComponent} kg</div>
              </div>
              <div className="bg-primary/10 rounded-lg p-2">
                <div className="text-xs text-muted-foreground">計費重</div>
                <div className="font-semibold text-primary">{item.chargeableWeight} kg</div>
              </div>
            </div>
            <div className="text-xs text-muted-foreground font-mono">
              {item.length}cm × {item.width}cm × {item.height}cm
              <span className="ml-2 text-orange-500">→ {item.volumetricWeight}kg +（實重 {item.singleWeight}kg × {item.actualWeightFactor ?? result.actualWeightFactor ?? 0.5}）= {item.chargeableWeight}kg</span>
            </div>
            <div className="flex justify-between items-center border-t pt-2">
              <div className="text-muted-foreground">運費</div>
              <div className="font-semibold">NT$ {item.freight?.toLocaleString()}</div>
            </div>
            {item.deliveryFee > 0 && (
              <div className="flex justify-between items-center text-blue-600 dark:text-blue-400">
                <div>未滿 11kg 台灣端派送費</div>
                <div className="font-semibold">+NT$ {item.deliveryFee?.toLocaleString()}</div>
              </div>
            )}
            <div className="flex justify-between items-center bg-primary/5 rounded-lg px-3 py-2">
              <div className="font-medium">本件小計</div>
              <div className="font-bold text-primary">NT$ {item.total?.toLocaleString()}</div>
            </div>
          </CardContent>
        </Card>
      ))}

      {/* Summary Card */}
      <Card className="border-primary/20">
        <CardContent className="p-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">總運費（計費重 {result.totalChargeableWeight?.toFixed(2)} kg × NT${result.ratePerKg}/kg）</span>
            <span>NT$ {result.totalFreight?.toLocaleString()}</span>
          </div>
          {result.totalDeliveryFee > 0 && (
            <div className="flex justify-between text-blue-600 dark:text-blue-400">
              <span>台灣端派送費（{items.filter((it: any) => it.deliveryFee > 0).length} 件 × NT$100）</span>
              <span>+NT$ {result.totalDeliveryFee?.toLocaleString()}</span>
            </div>
          )}
          {result.remoteFee > 0 && (
            <div className="flex justify-between text-amber-600 dark:text-amber-400">
              <div className="flex flex-col">
                <span>偏遠地區派送費（NT${result.remoteAreaRate?.toLocaleString()}/方 × {result.totalVolumeCbm?.toFixed(4)} CBM）</span>
                <span className="text-xs text-amber-500 flex items-center gap-1 mt-0.5">
                  <AlertTriangle className="h-3 w-3" /> 僅供參考，實際費用依客服提供為準
                </span>
              </div>
              <span>+NT$ {result.remoteFee?.toLocaleString()}</span>
            </div>
          )}
          {result.remoteFee === 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>派送費</span>
              <span>NT$0（一般地區）</span>
            </div>
          )}
          {result.applyMinimum && (
            <div className="flex justify-between text-amber-600 dark:text-amber-400 text-xs">
              <span>低消門滿（NT${result.minimumCharge?.toLocaleString()}）</span>
              <span>已適用</span>
            </div>
          )}
          {result.isDiscounted && (
            <div className="flex justify-between text-green-600 dark:text-green-400">
              <span>會員折扣（{result.userLevelName}，{Math.round((1 - result.discountRate) * 100)}% off）</span>
              <span>-NT$ {Math.round(result.totalFreight * (1 - result.discountRate))?.toLocaleString()}</span>
            </div>
          )}
          <div className="border-t pt-3 mt-1 text-center">
            <div className="text-xs text-muted-foreground mb-1">預估總運費 (台幣)</div>
            <div className="text-3xl font-bold text-primary">NT$ {result.finalTotal?.toLocaleString()}</div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Results Display ───
function ResultsDisplay({ result, rules, quoteId, onForecast }: { result: any; rules: any; quoteId?: number; onForecast?: (items: any[]) => void }) {
  const { t } = useLanguage();
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [isExporting, setIsExporting] = useState(false);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [isForecastLoading, setIsForecastLoading] = useState(false);
  const batchCreateMutation = trpc.packages.batchCreate.useMutation();

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      const { generateQuotePdf } = await import("@/lib/generateQuotePdf");
      await generateQuotePdf({ result, rules, quoteId });
      toast.success("PDF 報價單已下載！");
    } catch (err) {
      console.error(err);
      toast.error("PDF 產生失敗，請稍後再試");
    } finally {
      setIsExporting(false);
    }
  };

  const handleForecast = async () => {
    if (!isAuthenticated) {
      toast.error("請先登入會員才能預報包裹");
      window.location.href = getLoginUrl("/", localStorage.getItem("pendingRefCode") || undefined);
      return;
    }
    setIsForecastLoading(true);
    try {
      const items = result.allItemsData || [];
      const pkgs = items.map((item: any) => ({
        trackingNumber: "",
        productName: item.name || "試算商品",
        quantity: item.quantity || 1,
        spec: [
          item.calcMethod === "dimensions" ? `${item.length}x${item.width}x${item.height}cm` : `${item.cbm}CBM`,
          `${item.singleWeight}kg`,
          item.rateInfo?.name || "",
        ].filter(Boolean).join(" / "),
        remark: `試算預估運費 NT$${item.itemFinalCost?.toLocaleString()}（報價編號 #${quoteId || "-"}）`,
      }));
      const res = await batchCreateMutation.mutateAsync({ packages: pkgs });
      toast.success(`已成功預報 ${res.count} 件包裹！即將跳轉至包裹管理頁面...`);
      setTimeout(() => setLocation("/dashboard/packages"), 1500);
    } catch (err: any) {
      toast.error(err.message || "預報失敗，請稍後再試");
    } finally {
      setIsForecastLoading(false);
    }
  };

  const generateShareText = () => {
    const items = result.allItemsData || [];
    let text = `【小跑豬海運運費試算】\n`;
    text += `報價編號：#${quoteId || "-"}\n`;
    text += `報價日期：${new Date().toLocaleDateString("zh-TW")}\n\n`;
    items.forEach((item: any, i: number) => {
      const isVolWin = item.itemVolumeCost >= item.itemWeightCost;
      text += `${i + 1}. ${item.name || `商品 #${i + 1}`}\n`;
      text += `   數量：${item.quantity} 件 | 重量：${item.singleWeight}kg\n`;
      if (item.calcMethod === "dimensions") {
        text += `   尺寸：${item.length}x${item.width}x${item.height}cm\n`;
      }
      text += `   計費方式：${isVolWin ? "材積計費" : "重量計費"} → NT$${item.itemFinalCost?.toLocaleString()}\n\n`;
    });
    text += `─────────────\n`;
    text += `預估總運費：NT$ ${result.finalTotal?.toLocaleString()}\n`;
    if (result.isDiscounted) {
      text += `會員折扣：${result.userLevelName} (${Math.round((1 - result.discountRate) * 100)}% off)\n`;
    }
    text += `\n線上試算：${window.location.origin}\n`;
    return text;
  };

  const handleCopyShareText = () => {
    const text = generateShareText();
    navigator.clipboard.writeText(text).then(() => {
      toast.success("試算結果已複製到剪貼簿！");
      setShowShareDialog(false);
    });
  };

  const handleShareLine = () => {
    const text = generateShareText();
    const url = `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(window.location.origin)}&text=${encodeURIComponent(text)}`;
    window.open(url, "_blank");
  };

  if (!result) return null;
  const items = result.allItemsData || [];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-green-500" /> 試算結果
        </h3>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowShareDialog(true)}
            className="gap-1.5 text-xs"
          >
            <Share2 className="h-3.5 w-3.5" />
            分享
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportPdf}
            disabled={isExporting}
            className="gap-1.5 text-xs"
          >
            {isExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            PDF
          </Button>
        </div>
      </div>

      {/* Share Dialog */}
      <Dialog open={showShareDialog} onOpenChange={setShowShareDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>分享試算結果</DialogTitle>
            <DialogDescription>選擇分享方式，將試算結果傳送給朋友或客戶</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="bg-muted/50 rounded-lg p-3 text-xs font-mono max-h-48 overflow-y-auto whitespace-pre-wrap">
              {generateShareText()}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={handleCopyShareText} className="gap-2">
                <ClipboardCopy className="h-4 w-4" /> 複製文字
              </Button>
              <Button variant="outline" onClick={handleShareLine} className="gap-2">
                <ExternalLink className="h-4 w-4" /> LINE 分享
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setShowShareDialog(false)}>{t("關閉")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {items.map((item: any, i: number) => {
        const isVolWin = item.itemVolumeCost >= item.itemWeightCost;
        const volRate = item.rateInfo?.volumeRate || 0;
        const wgtRate = item.rateInfo?.weightRate || 0;
        return (
          <Card key={i} className="overflow-hidden">
            <div className="bg-muted/50 px-4 py-2.5 flex items-center justify-between text-sm">
              <span className="font-semibold flex items-center gap-1.5">
                <Package className="h-4 w-4 text-primary" />
                {item.name || `商品 #${i + 1}`}
              </span>
              <span className="text-xs text-muted-foreground">
                {item.rateInfo?.name || item.type}
              </span>
            </div>
            <CardContent className="p-4 space-y-3 text-sm">
              {/* Basic info */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-muted/30 rounded p-2">
                  <span className="text-muted-foreground">{t("數量")}</span>
                  <div className="font-semibold">{item.quantity} 件</div>
                </div>
                <div className="bg-muted/30 rounded p-2">
                  <span className="text-muted-foreground">單件重量</span>
                  <div className="font-semibold">{item.singleWeight} kg</div>
                </div>
                {item.calcMethod === "dimensions" && (
                  <div className="bg-muted/30 rounded p-2">
                    <span className="text-muted-foreground">單件尺寸</span>
                    <div className="font-semibold">{item.length} x {item.width} x {item.height} cm</div>
                  </div>
                )}
                {item.calcMethod === "cbm" && (
                  <div className="bg-muted/30 rounded p-2">
                    <span className="text-muted-foreground">單件體積</span>
                    <div className="font-semibold">{item.cbm} CBM</div>
                  </div>
                )}
                <div className="bg-muted/30 rounded p-2">
                  <span className="text-muted-foreground">單件材積</span>
                  <div className="font-semibold">{item.singleVolume} 材</div>
                </div>
              </div>

              {/* Detailed calculation formula */}
              <div className="bg-slate-50 dark:bg-slate-900/50 border rounded-lg p-3 space-y-2">
                <div className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5 mb-2">
                  <Calculator className="h-3.5 w-3.5" /> 計算公式明細
                </div>

                {/* Volume calculation */}
                {item.calcMethod === "dimensions" ? (
                  <div className="text-xs space-y-0.5">
                    <div className="text-muted-foreground">材積計算：</div>
                    <div className="font-mono bg-background rounded px-2 py-1">
                      {item.length} x {item.width} x {item.height} / 28,317 = <span className="font-semibold text-primary">{item.singleVolume} 材</span>/件
                    </div>
                    {item.quantity > 1 && (
                      <div className="font-mono bg-background rounded px-2 py-1">
                        總材積：{item.singleVolume} 材 x {item.quantity} 件 = <span className="font-semibold text-primary">{item.totalVolume} 材</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs space-y-0.5">
                    <div className="text-muted-foreground">材積計算（CBM 換算）：</div>
                    <div className="font-mono bg-background rounded px-2 py-1">
                      {item.cbm} CBM x 35.3 = <span className="font-semibold text-primary">{item.singleVolume} 材</span>/件
                    </div>
                    {item.quantity > 1 && (
                      <div className="font-mono bg-background rounded px-2 py-1">
                        總材積：{item.singleVolume} 材 x {item.quantity} 件 = <span className="font-semibold text-primary">{item.totalVolume} 材</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Weight total */}
                {item.quantity > 1 && (
                  <div className="text-xs space-y-0.5">
                    <div className="text-muted-foreground">總重量：</div>
                    <div className="font-mono bg-background rounded px-2 py-1">
                      {item.singleWeight} kg x {item.quantity} 件 = <span className="font-semibold text-primary">{item.totalWeight} kg</span>
                    </div>
                  </div>
                )}

                {/* Two pricing methods comparison */}
                <div className="text-xs space-y-0.5 pt-1 border-t">
                  <div className="text-muted-foreground">兩種計費方式比較（取較高者）：</div>
                  <div className={`font-mono rounded px-2 py-1 flex justify-between ${isVolWin ? "bg-primary/10 font-semibold" : "bg-background"}`}>
                    <span>材積費：{item.totalVolume} 材 x ${volRate}/材</span>
                    <span>= ${item.itemVolumeCost?.toLocaleString()} {isVolWin && <span className="text-primary">✓ 採用</span>}</span>
                  </div>
                  <div className={`font-mono rounded px-2 py-1 flex justify-between ${!isVolWin ? "bg-primary/10 font-semibold" : "bg-background"}`}>
                    <span>重量費：{item.totalWeight} kg x ${wgtRate}/kg</span>
                    <span>= ${item.itemWeightCost?.toLocaleString()} {!isVolWin && <span className="text-primary">✓ 採用</span>}</span>
                  </div>
                </div>

                {/* Final for this item */}
                <div className="text-xs pt-1 border-t">
                  <div className="font-mono bg-primary/5 rounded px-2 py-1.5 flex justify-between font-semibold">
                    <span>本項運費（{isVolWin ? "以材積計費" : "以重量計費"}）</span>
                    <span className="text-primary">${item.itemFinalCost?.toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {item.hasOversizedItem && (
                <div className="bg-destructive/10 text-destructive text-xs rounded p-2 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" /> 此商品尺寸達超長門檻，整單將依全單最長邊採最高級距加收一次
                </div>
              )}
              {item.isOverweight && (
                <div className="bg-destructive/10 text-destructive text-xs rounded p-2 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" /> 此商品單件超重（≥ {result.overweightLimit}kg），整單將加收超重費
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {/* Summary */}
      <Card className="border-primary/30 bg-gradient-to-br from-primary/5 to-background">
        <CardContent className="p-5 space-y-3">
          <h4 className="font-bold text-base flex items-center gap-2">💰 費用總結</h4>

          {/* Itemized breakdown */}
          <div className="space-y-1.5 text-sm">
            {items.map((item: any, i: number) => {
              const isVolWin = item.itemVolumeCost >= item.itemWeightCost;
              return (
                <div key={i} className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">
                    {item.name || `商品 #${i + 1}`}
                    <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-muted">{isVolWin ? "材積計費" : "重量計費"}</span>
                  </span>
                  <span className="font-mono font-semibold">${item.itemFinalCost?.toLocaleString()}</span>
                </div>
              );
            })}
          </div>

          <div className="border-t pt-2 space-y-2 text-sm">
            <div className="flex justify-between"><span>基本運費加總</span><span className="font-semibold">${result.initialSeaFreightCost?.toLocaleString()}</span></div>
            {result.finalSeaFreightCost > result.initialSeaFreightCost && (
              <div className="flex justify-between text-amber-600 bg-amber-50 dark:bg-amber-950/30 rounded px-2 py-1">
                <span>未達單筆低消 (NT${result.minimumCharge?.toLocaleString()})，以低消計</span>
                <span className="font-semibold">NT${result.minimumCharge?.toLocaleString()}</span>
              </div>
            )}
            {result.remoteFee > 0 && (
              <div className="flex justify-between">
                <span>偏遠地區派送費 (${result.remoteAreaRate}/CBM x {result.totalCbm?.toFixed(2)} CBM)</span>
                <span className="font-semibold">+${result.remoteFee?.toLocaleString()}</span>
              </div>
            )}
            {result.remoteFee === 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>偏遠地區派送費</span>
                <span>$0（一般地區）</span>
              </div>
            )}
            {result.totalOverweightFee > 0 && (
              <div className="flex justify-between text-orange-600 bg-orange-50 dark:bg-orange-950/30 rounded px-2 py-1">
                <span>超重費（單件 ≥ {result.overweightLimit}kg，整單收一次）</span>
                <span className="font-semibold">+${result.totalOverweightFee?.toLocaleString()}</span>
              </div>
            )}
            {result.totalOversizedFee > 0 && (
              <div className="flex justify-between text-red-600 bg-red-50 dark:bg-red-950/30 rounded px-2 py-1">
                <span>超長費（最長邊 ≥ {result.oversizedTier?.threshold ?? result.oversizedLimit}cm，整單收一次）</span>
                <span className="font-semibold">+${result.totalOversizedFee?.toLocaleString()}</span>
              </div>
            )}
            {result.isDiscounted && (
              <div className="flex justify-between text-green-600">
                <span>會員折扣 ({result.userLevel}，{Math.round((1 - result.discountRate) * 100)}% off)</span>
                <span className="font-semibold">-${result.totalSaved?.toLocaleString()}</span>
              </div>
            )}
          </div>

          {/* Final total formula */}
          <div className="border-t pt-3 mt-1">
            <div className="text-xs text-muted-foreground text-center mb-2 font-mono">
              {result.finalSeaFreightCost > result.initialSeaFreightCost
                ? `低消 $${result.minimumCharge?.toLocaleString()}`
                : `運費 $${result.initialSeaFreightCost?.toLocaleString()}`}
              {result.remoteFee > 0 && ` + 派送費 $${result.remoteFee?.toLocaleString()}`}
              {result.totalOverweightFee > 0 && ` + 超重費 $${result.totalOverweightFee?.toLocaleString()}`}
              {result.totalOversizedFee > 0 && ` + 超長費 $${result.totalOversizedFee?.toLocaleString()}`}
              {` = NT$ ${result.finalTotal?.toLocaleString()}`}
            </div>
            <div className="text-center">
              <div className="text-xs text-muted-foreground mb-1">預估總運費 (台幣)</div>
              <div className="text-3xl font-bold text-primary">NT$ {result.finalTotal?.toLocaleString()}</div>
            </div>
          </div>
          {result.hasAnyOverweightItem && (
            <div className="bg-destructive/10 border border-destructive/30 text-destructive text-xs rounded-md p-3 text-center font-semibold">
              ⚠️ 該貨物超重（單件 ≥ {result.overweightLimit}kg），請客戶於台灣端自行安排堆高機。
            </div>
          )}

          {/* Forecast + Share Action Buttons */}
          <div className="border-t pt-4 mt-2 flex flex-col sm:flex-row gap-2">
            <Button
              onClick={handleForecast}
              disabled={isForecastLoading}
              className="flex-1 gap-2"
            >
              {isForecastLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {isForecastLoading ? "預報中..." : "直接預報包裹"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setShowShareDialog(true)}
              className="flex-1 gap-2"
            >
              <Share2 className="h-4 w-4" /> 分享試算結果
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground text-center">
            點擊「直接預報」將自動把試算商品建立為預報包裹{!isAuthenticated && "（需先登入會員）"}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Main Home Page ───
export default function Home() {
  const { t } = useLanguage();
  const { isAuthenticated, user } = useAuth();
  const [, setLocation] = useLocation();

  // Capture referral code from URL ?ref=XXXX and store in localStorage for OAuth flow
  // Also handle LINE login errors
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refCode = params.get("ref");
    if (refCode) {
      localStorage.setItem("pendingRefCode", refCode);
    }
    const lineError = params.get("line_error");
    if (lineError) {
      const errorMessages: Record<string, string> = {
        missing_code: "LINE 登入失敗：未收到授權碼，請再試一次",
        token_failed: "LINE 登入失敗：無法取得授權令牌，請再試一次",
        profile_failed: "LINE 登入失敗：無法取得用戶資料，請再試一次",
        server_error: "LINE 登入失敗：伺服器錯誤，請稍後再試",
      };
      const msg = errorMessages[lineError] || `LINE 登入失敗：${lineError}`;
      toast.error(msg);
      // Clean up URL
      const newUrl = window.location.pathname;
      window.history.replaceState({}, "", newUrl);
    }
  }, []);

  const { data: config, isLoading: configLoading } = trpc.calculator.config.useQuery();
  const calculateMutation = trpc.calculator.calculateSea.useMutation();
  const calculateSeaExpressMutation = trpc.calculator.calculateSeaExpress.useMutation();
  // 計費模式： sea = 傢俱海運, sea_express = 海快包裹
  const [calcMode, setCalcMode] = useState<"sea" | "sea_express">("sea");

  const [items, setItems] = useState<ItemData[]>([createEmptyItem(1)]);
  const [nextId, setNextId] = useState(2);
  const [deliveryRate, setDeliveryRate] = useState<string>("");
  const [calcResult, setCalcResult] = useState<any>(null);
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [addressDetecting, setAddressDetecting] = useState(false);
  const [remoteDetectResult, setRemoteDetectResult] = useState<any>(null);
  const addressDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detectMutation = trpc.calculator.detectRemoteArea.useMutation();

  const categories = useMemo(() => {
    if (!config?.rates?.categories) return {};
    return config.rates.categories as Record<string, CategoryRate>;
  }, [config]);

  const categoryOrder = useMemo(() => {
    const rates = config?.rates;
    if (rates?.categoryOrder && Array.isArray(rates.categoryOrder)) {
      return (rates.categoryOrder as string[]).filter((k: string) => k in (rates.categories || {}));
    }
    return Object.keys(categories);
  }, [config, categories]);

  const remoteAreas = useMemo(() => {
    if (!config?.remoteAreas) return {};
    return config.remoteAreas as Record<string, string[]>;
  }, [config]);

  const warehouseInfo = useMemo(() => {
    const base = config?.warehouseInfo || { recipient: "小跑豬+會員", phone: "載入中...", zip: "載入中...", address: "載入中..." };
    return { ...base, recipient: getWarehouseRecipient(isAuthenticated, user?.memberNo) };
  }, [config, isAuthenticated, user?.memberNo]);

  const updateItem = useCallback((id: number, data: Partial<ItemData>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...data } : it)));
  }, []);

  const removeItem = useCallback((id: number) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  const addItem = useCallback(() => {
    setItems((prev) => [...prev, createEmptyItem(nextId)]);
    setNextId((n) => n + 1);
  }, [nextId]);

  const handleCalculate = async () => {
    if (deliveryRate === "" && !remoteDetectResult) {
      toast.error("請輸入台灣派送地址以判別偏遠地區！");
      return;
    }
    const finalRate = deliveryRate !== "" ? deliveryRate : String(remoteDetectResult?.fee || 0);
    const hasInvalidWeight = items.some((it) => !it.weight || it.weight <= 0);
    if (hasInvalidWeight) {
      toast.error("請填寫每件商品的重量（必須大於 0）");
      return;
    }
    if (calcMode === "sea_express") {
      const missingDims = items.some((it) => it.length <= 0 || it.width <= 0 || it.height <= 0);
      if (missingDims) {
        toast.error("海快包裹計費需要填寫每件商品的長、寬、高（用於拋貨判斷）");
        return;
      }
    }
    try {
      if (calcMode === "sea_express") {
        const res = await calculateSeaExpressMutation.mutateAsync({
          items: items.map((it) => ({
            name: it.name || `包裹 ${it.id}`,
            length: it.length,
            width: it.width,
            height: it.height,
            weight: it.weight,
            quantity: it.quantity,
          })),
          deliveryLocationRate: parseFloat(finalRate),
        });
        if (res.success) {
          setCalcResult(res);
          toast.success("海快運費計算完成！");
          setTimeout(() => { document.getElementById("results-section")?.scrollIntoView({ behavior: "smooth" }); }, 100);
        }
      } else {
        const res = await calculateMutation.mutateAsync({
          items: items.map((it) => ({
            name: it.name || `商品 ${it.id}`,
            type: it.type,
            calcMethod: it.calcMethod,
            length: it.length,
            width: it.width,
            height: it.height,
            cbm: it.cbm,
            weight: it.weight,
            quantity: it.quantity,
          })),
          deliveryLocationRate: parseFloat(finalRate),
        });
        if (res.success) {
          setCalcResult(res);
          toast.success("運費計算完成！");
          setTimeout(() => { document.getElementById("results-section")?.scrollIntoView({ behavior: "smooth" }); }, 100);
        }
      }
    } catch (err: any) {
      toast.error(err.message || "計算失敗，請檢查輸入");
    }
  };

  // Build delivery options from remoteAreas
  const deliveryOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    for (const [fee, areas] of Object.entries(remoteAreas)) {
      const feeNum = parseInt(fee);
      const feeLabel = feeNum === 0 ? "免偏遠費" : `+$${feeNum}/方`;
      for (const area of areas as string[]) {
        opts.push({ value: fee, label: `${area} (${feeLabel})` });
      }
    }
    return opts;
  }, [remoteAreas]);

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="小跑豬海運 - Piggy Express | 台灣最便利的集運代購服務"
        description="小跑豬海運提供專業的海運集運、傢俱代購服務。即時運費試算、透明報價、安全包裝、快速送達。"
        keywords="集運,海運,代購,傢俱代購,中國集運,台灣集運,運費試算,小跑豬"
      />
      <Navbar />

      {/* Announcement */}
      {config?.announcement?.enabled && (() => {
        const ANNOUNCEMENT_COLORS: Record<string, { bg: string; text: string; border: string; icon: string }> = {
          info:    { bg: "bg-blue-50 dark:bg-blue-950/40",       text: "text-blue-800 dark:text-blue-200",    border: "border-blue-200 dark:border-blue-700",    icon: "ℹ️" },
          warning: { bg: "bg-amber-50 dark:bg-amber-950/40",     text: "text-amber-800 dark:text-amber-200",  border: "border-amber-200 dark:border-amber-700",  icon: "⚠️" },
          success: { bg: "bg-emerald-50 dark:bg-emerald-950/40", text: "text-emerald-800 dark:text-emerald-200", border: "border-emerald-200 dark:border-emerald-700", icon: "✅" },
          error:   { bg: "bg-red-50 dark:bg-red-950/40",         text: "text-red-800 dark:text-red-200",      border: "border-red-200 dark:border-red-700",      icon: "🚨" },
        };
        const colorKey = (config.announcement.color as string) || "info";
        const c = ANNOUNCEMENT_COLORS[colorKey] ?? ANNOUNCEMENT_COLORS.info;
        const text = typeof config.announcement.text === "string" ? config.announcement.text.trim() : "";
        const imageUrl = typeof config.announcement.imageUrl === "string" ? config.announcement.imageUrl : "";
        if (!text && !imageUrl) return null;
        return (
          <div className={`border-b ${c.bg} ${c.border}`}>
            <div className={`mx-auto flex max-w-3xl flex-col items-center gap-3 px-4 py-3 text-center text-sm font-medium ${c.text}`}>
              <div className="flex items-center justify-center gap-2">
                <span className="shrink-0 text-base leading-none">{c.icon}</span>
                <span>小跑豬重要公告</span>
              </div>
              {imageUrl ? <img src={imageUrl} alt="首頁公告圖片" className="max-h-80 w-full rounded-xl border border-black/10 bg-white/70 object-contain shadow-sm" /> : null}
              {text ? <span className="max-w-2xl whitespace-pre-wrap">{text}</span> : null}
            </div>
          </div>
        );
      })()}

      <div className="container max-w-3xl py-6 space-y-5 pb-24">
        <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#203EAA] via-primary to-[#5075E5] px-5 py-6 text-white shadow-[0_18px_42px_rgba(49,86,211,0.25)] sm:px-7 sm:py-7">
          <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-16 right-20 h-32 w-32 rounded-full border border-white/15" />
          <div className="relative flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/15 shadow-sm"><Calculator className="h-7 w-7" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold tracking-[0.18em] text-blue-100">RUN PIGGY · SMART QUOTE</p>
              <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">傢俱海運與海快試算</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100">運費規則、偏遠地區與費用明細都透明呈現；完成輸入後即可取得即時預估。</p>
            </div>
            <div className="hidden rounded-2xl border border-white/15 bg-white/10 px-3 py-2 text-right sm:block"><div className="text-xl font-black">{items.length}</div><div className="text-[10px] text-blue-100">件商品</div></div>
          </div>
        </section>
        {/* Warehouse Card */}
        {configLoading ? (
          <Card className="overflow-hidden border-primary/15 shadow-sm"><CardContent className="space-y-4 p-5"><div className="flex items-center gap-3"><div className="h-10 w-10 animate-pulse rounded-xl bg-primary/10" /><div className="flex-1 space-y-2"><div className="h-3 w-28 animate-pulse rounded bg-primary/10" /><div className="h-2.5 w-44 animate-pulse rounded bg-muted" /></div></div><div className="grid grid-cols-2 gap-2"><div className="h-12 animate-pulse rounded-xl bg-muted/70" /><div className="h-12 animate-pulse rounded-xl bg-muted/70" /></div><p className="text-center text-xs font-medium text-muted-foreground">正在同步倉庫與費率資訊…</p></CardContent></Card>
        ) : (
          <WarehouseCard info={warehouseInfo} />
        )}

        {/* Rate Table */}
        {Object.keys(categories).length > 0 && <RateTable categories={categories} categoryOrder={categoryOrder} />}

        <section aria-labelledby="app-download-title" className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-[#203EAA] via-primary to-[#5075E5] p-5 text-white shadow-[0_14px_36px_rgba(32,62,170,0.2)] sm:p-6">
          <div className="pointer-events-none absolute -right-8 top-1/2 h-36 w-36 -translate-y-1/2 rounded-full border border-white/15" />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-lg">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-blue-100"><Download className="h-4 w-4" />RUN PIGGY APP</div>
              <h2 id="app-download-title" className="text-xl font-black tracking-tight">下載小跑豬 App，隨時掌握包裹進度</h2>
              <p className="mt-2 text-sm leading-6 text-blue-100">使用 App 可管理預報包裹、集運單與物流通知；網頁與 App 使用同一個帳號與正式資料。</p>
            </div>
            <AppDownloadLinks />
          </div>
        </section>

        {/* Calculator Section */}
        <Card className="overflow-hidden border-primary/20 shadow-[0_12px_32px_rgba(32,62,170,0.08)]">
          <CardHeader className="border-b border-primary/10 bg-gradient-to-r from-primary/[0.07] to-transparent pb-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calculator className="h-5 w-5 text-primary" />
                <CardTitle className="text-base">{t("運費試算")}</CardTitle>
              </div>
              {config?.usageCount && (
                <span className="text-xs text-muted-foreground">
                  已有 <span className="text-primary font-semibold">{config.usageCount.toLocaleString()}+</span> 人使用
                </span>
              )}
            </div>
            {/* 計費模式切換 */}
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-primary/[0.05] p-1.5">
              <button
                onClick={() => { setCalcMode("sea"); setCalcResult(null); }}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-sm font-bold transition-all ${
                  calcMode === "sea"
                    ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/20"
                    : "border-transparent bg-background text-muted-foreground hover:border-primary/30 hover:text-foreground"
                }`}
              >
                <Sofa className="h-4 w-4" />
                {t("傢俱海運")}
              </button>
              <button
                onClick={() => { setCalcMode("sea_express"); setCalcResult(null); }}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-sm font-bold transition-all ${
                  calcMode === "sea_express"
                    ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/20"
                    : "border-transparent bg-background text-muted-foreground hover:border-primary/30 hover:text-foreground"
                }`}
              >
                <Package className="h-4 w-4" />
                {t("海快包裹")}
              </button>
            </div>
            {calcMode === "sea_express" && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs leading-5 text-blue-800 dark:bg-blue-950/30 dark:text-blue-300">
                <Info className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                <span>海快計費重＝長×寬×高÷9000＋實重×0.5。未滿 11 kg 的包裹加收 NT$100 台灣端派送費。</span>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Item List */}
            <div className="space-y-3">
              {items.map((item, i) => (
                <ItemInput
                  key={item.id} item={item} index={i}
                  categories={categories}
                  categoryOrder={categoryOrder}
                  onUpdate={updateItem} onRemove={removeItem}
                  canRemove={items.length > 1}
                />
              ))}
            </div>

            <Button variant="outline" className="w-full gap-2 border-dashed border-primary/35 bg-primary/[0.02] py-5 font-bold text-primary hover:bg-primary/[0.07]" onClick={addItem}>
              <Plus className="h-4 w-4" /> 加入下一件商品
            </Button>

            {/* Delivery Location - Auto Detect */}
            <div className="rounded-2xl border border-primary/10 bg-primary/[0.025] p-4">
              <Label className="text-sm flex items-center gap-1.5 mb-2">
                <MapPin className="h-4 w-4 text-primary" />
                台灣派送地址 <span className="text-destructive">*</span>
                <span className="text-xs text-muted-foreground font-normal ml-1">（系統自動判別偏遠地區）</span>
              </Label>
              <div className="relative">
                <Input
                  value={deliveryAddress}
                  onChange={(e) => {
                    const addr = e.target.value;
                    setDeliveryAddress(addr);
                    // Debounce auto-detect
                    if (addressDebounceRef.current) clearTimeout(addressDebounceRef.current);
                    if (addr.length < 2) {
                      setRemoteDetectResult(null);
                      setDeliveryRate("");
                      return;
                    }
                    addressDebounceRef.current = setTimeout(async () => {
                      setAddressDetecting(true);
                      try {
                        const result = await detectMutation.mutateAsync({ address: addr });
                        setRemoteDetectResult(result);
                        // 自動設定偏遠費率
                        setDeliveryRate(String(result.fee || 0));
                      } catch {
                        setRemoteDetectResult(null);
                      } finally {
                        setAddressDetecting(false);
                      }
                    }, 600);
                  }}
                  placeholder="輸入地址，例如：花蓮縣壽豐鄉... 或 974..."
                  className="h-11 border-primary/20 bg-background pr-10 shadow-sm focus-visible:ring-primary/30"
                />
                {addressDetecting ? (
                  <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                ) : (
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                )}
              </div>
              {remoteDetectResult && remoteDetectResult.matchMethod !== "none" && (
                <div className="mt-2">
                  <RemoteAreaBadge
                    isRemote={remoteDetectResult.isRemote}
                    level={remoteDetectResult.level}
                    label={remoteDetectResult.label}
                    fee={remoteDetectResult.fee}
                    matchedCity={remoteDetectResult.matchedCity}
                    matchedDistrict={remoteDetectResult.matchedDistrict}
                    confidence={remoteDetectResult.confidence}
                  />
                </div>
              )}
              {!remoteDetectResult && deliveryAddress.length >= 2 && !addressDetecting && (
                <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1">
                  <Info className="h-3 w-3" />
                  請輸入更完整的地址以自動判別偏遠地區
                </p>
              )}
              {/* 手動選擇 fallback */}
              <details className="mt-3 rounded-xl border border-dashed border-border bg-background/70 px-3 py-2.5">
                <summary className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors">
                  或手動選擇偏遠地區費率
                </summary>
                <div className="mt-2 space-y-2">
                  <Select value={deliveryRate} onValueChange={setDeliveryRate}>
                    <SelectTrigger className="text-sm"><SelectValue placeholder="選擇偏遠地區" /></SelectTrigger>
                    <SelectContent>
                      {deliveryOptions.map((opt, i) => (
                        <SelectItem key={`${opt.value}-${i}`} value={`${opt.value}`}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
                    <Info className="h-3 w-3 flex-shrink-0" />
                    偏遠地區派送費僅供參考，實際費用依客服提供為準
                  </p>
                </div>
              </details>
            </div>
            {/* Calculate Button & Result Preview */}
            <div className="rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/[0.08] to-primary/[0.025] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm">
                  <span className="block text-[11px] font-semibold text-muted-foreground">預估總運費</span>
                  <span className="text-2xl font-black tracking-tight text-primary">
                    ${calcResult?.calculationResult?.finalTotal?.toLocaleString() || "0"}
                  </span>
                </div>
                {(() => {
                  const isPending = calcMode === "sea_express" ? calculateSeaExpressMutation.isPending : calculateMutation.isPending;
                  return (
                    <Button onClick={handleCalculate} disabled={isPending} className="gap-2 rounded-xl px-5 py-5 font-bold shadow-lg shadow-primary/20">
                      {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />}
                      {isPending ? "計算中..." : "開始計算"}
                    </Button>
                  );
                })()}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Results */}
        {calcResult?.calculationResult && (
          <div id="results-section">
            {calcResult.calculationResult.mode === "sea_express" ? (
              <SeaExpressResultsDisplay result={calcResult.calculationResult} quoteId={calcResult.quoteId} />
            ) : (
              <ResultsDisplay result={calcResult.calculationResult} rules={calcResult.rulesApplied} quoteId={calcResult.quoteId} />
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <footer className="border-t py-6">
        <div className="container max-w-2xl flex flex-col items-center gap-3">
          <div className="flex flex-col items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">下載小跑豬 App</span>
            <AppDownloadLinks compact />
          </div>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <a href="https://lin.ee/ZHj6bL7" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">LINE 客服</a>
            <a href="mailto:2runtigers@gmail.com" className="hover:text-foreground transition-colors">{t("Email")}</a>
            <button onClick={() => setLocation("/about")} className="hover:text-foreground transition-colors">{t("關於我們")}</button>
          </div>
          <p className="text-[11px] text-muted-foreground/60">&copy; {new Date().getFullYear()} 兩隻老虎國際貿易有限公司</p>
        </div>
      </footer>
    </div>
  );
}
