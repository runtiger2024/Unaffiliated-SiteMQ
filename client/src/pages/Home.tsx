import { UiText } from "@/components/UiText";
import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import SEOHead from "@/components/SEOHead";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue ,} from "@/components/ui/select";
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
import { exportWHQuotePdf, quoteDocumentLines ,} from "@/lib/v402WH/quoteDocument";
import type { CustomerFeeDocumentMeta } from "@shared/customerFeeDocument";
import type { CustomerFeeSummary } from "@shared/customerFeeSummary";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { quoteExportIsCurrent, type QuoteExportBinding, type QuotePresentation } from "@/lib/quoteTemplate";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter ,} from "@/components/ui/dialog";
import { REMOTE_DELIVERY_DISCLAIMER } from "@shared/remoteDeliveryConfig";
import { RemoteDeliveryControls, RemoteDeliveryNotice ,} from "@/components/RemoteDeliveryControls";
import { readPublicRemoteConfig, publicRemoteOptions, remoteConfigKey, resolveDeliveryDecision, remoteSelectionForQuote ,} from "@/lib/remoteDeliveryUi";
import { useRemoteDeliveryDetection } from "@/hooks/useRemoteDeliveryDetection";
import { useQuoteSnapshot } from "@/hooks/useQuoteSnapshot";
import { isSeaExpressCategory, resolveSeaExpressRules ,} from "@shared/seaExpress";
import { seaExpressServiceEntry, SEA_EXPRESS_ENTRY_CONFLICT ,} from "@shared/seaExpressServiceEntry";
import type { SeaExpressPackedUnit } from "@shared/seaExpress";
import { SeaExpressPackingFields } from "@/components/SeaExpressPackingFields";
import { SeaExpressQuoteResults } from "@/components/SeaExpressQuoteResults";
import { buildEstimatedPackedUnits, emptyPackedUnit, formatQuoteTotal, isFinalPackedSeaExpressResult, seaExpressRuleLines, type PackedUnitDraft, type CalculatorOutputs, type QuoteCategory ,} from "@/lib/seaExpressQuoteUi";

import { BRAND_ASSETS, BRAND_PALETTE } from "@shared/brandVisuals";
import { MemberWarehouseShareCard } from "@/components/MemberWarehouseShareCard";
import { MemberOnboardingEntry } from "@/components/MemberOnboarding";
import { HomeEntryPreferences } from "@/components/v402WH/HomeEntryPreferences";
import { useWHSession } from "@/lib/v402WH/useWHRead";
import { HomeServiceHub, HomeMemberPanel } from "@/components/v399HomeHub";
import { HomeAnnouncement } from "@/components/HomeAnnouncement";
import { MeasurementGuide } from "@/components/MeasurementGuide";
import { calculatorCategoryFields, furnitureCostBasis, furnitureVolumeLine, seaRateDisplay } from "@/lib/seaRateDisplay";
import { billingCategoryTone } from "@shared/billingCategoryDisplay";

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

function AppDownloadDialog({ open, onOpenChange ,}: { open: boolean; onOpenChange: (open: boolean) => void ;}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Download className="h-5 w-5 text-primary" />下載小跑豬 App</DialogTitle>
          <DialogDescription><UiText id="copy.f9fb84043a0cf626028d" fallback={"選擇您的手機系統前往正式下載頁面；下載後可使用帳號管理包裹、集運與通知。"} /></DialogDescription>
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

type CategoryRate = QuoteCategory;

function createEmptyItem(id: number): ItemData {
  return { id, name: "", type: "general", calcMethod: "dimensions", length: 0, width: 0, height: 0, cbm: 0, weight: 0, quantity: 1 ,};
}

// ─── LINE Login Icon ───
const LINE_ICON = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
    <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
  </svg>
);

// ─── Login Dialog Component ───
function LoginDialog({ open, onClose ,}: { open: boolean; onClose: () => void ;}) {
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
  const { refetch: refetchMe } = trpc.auth.me.useQuery(undefined, { enabled: false ,});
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
      await registerMut.mutateAsync({ email, password, name: name || undefined, refCode ,});
      toast.success("註冊成功，歡迎加入小跑豬！");
      await redirectAfterAuth();
    } catch (e: any) {
      toast.error(e?.message || "註冊失敗，請稍後再試");
    } finally { setLoading(false); }
  };

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); }}>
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
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-center text-xs leading-5 text-blue-900"><UiText id="copy.198109f3209723b7cf24" fallback={"這裡只適用於已設定登入 Email 與密碼的會員。原本使用 LINE、Apple 或 Google 且未設定密碼，請沿用原登入方式；發票寄送 Email 不會自動成為登入帳號。"} /></p>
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
              onChange={e => setEmail(e.target.value)}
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
                onChange={e => setName(e.target.value)}
              />
            </div>
          )}

          {/* Password */}
          <div className="space-y-1.5">
            <Label htmlFor="login-password">密碼{mode === "register" && (<span className="text-muted-foreground text-xs ml-1">(至少 8 個字元)</span>)}</Label>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                placeholder={mode === "register" ? "設定登入密碼" : "請輸入密碼"}
                value={password}
                onChange={e => setPassword(e.target.value)}
                onKeyDown={e => e.key === "Enter" && mode === "login" && handleLogin()}
                className="pr-10"
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
              >
                {showPassword ? (<span className="text-xs">隱藏</span> ): (<span className="text-xs">顯示</span>)}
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
                onChange={e => setConfirmPassword(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleRegister()}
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
              ? (<><Loader2 className="h-4 w-4 animate-spin mr-2" />{mode === "login" ? "登入中..." : "註冊中..."}</>
              ): mode === "login" ? ("登入" ): ("建立帳號"
            )}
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
              <LINE_ICON /><UiText id="copy.5673e18e10e9fde7d0d7" fallback={"LINE 帳號登入（設定中）"} /></Button>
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
  const { data: mallConfig } = trpc.mall.config.useQuery();
  const openMall = () => mallConfig?.enabled === true ? setLocation("/mall") : toast.info("商城暫未開放，您仍可於會員中心查看既有採購訂單。");
  const { data: featureConfigSetting } = trpc.public.setting.useQuery({ key: "feature_config" ,});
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
        <a href="/" className="flex items-center gap-2" onClick={e => { e.preventDefault(); setLocation("/"); }}>
          <img src={PIGGY_LOGO} alt="小跑豬" className="h-8 w-auto object-contain" />
          <span className="font-bold text-base leading-tight">
            小跑豬<br /><span className="text-xs font-normal text-muted-foreground">傢俱海運專線</span>
          </span>
        </a>
        <div className="hidden md:flex items-center gap-5 text-sm">
          <button onClick={() => setLocation("/")} className="text-muted-foreground hover:text-foreground transition-colors">{t("運費試算")}</button>
          <button onClick={openMall} className="text-muted-foreground hover:text-foreground transition-colors">採購商城</button>
          <button onClick={() => isAuthenticated ? setLocation("/dashboard") : setShowLoginDialog(true)} className="text-muted-foreground hover:text-foreground transition-colors">{t("會員中心")}</button>
          {furnitureEnabled && (<button onClick={() => isAuthenticated ? setLocation("/dashboard/furniture") : setShowLoginDialog(true)} className="text-muted-foreground hover:text-foreground transition-colors">{t("傢俱代採")}</button>)}
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher variant="compact" />
          <Button variant="outline" size="sm" className="hidden sm:inline-flex gap-1.5" onClick={() => setShowDownloadDialog(true)} data-testid="navbar-download-app">
            <Download className="h-3.5 w-3.5" /> 下載 App
          </Button>
          {isAuthenticated ? (
            <Button size="sm" onClick={() => setLocation("/dashboard")}>進入會員中心 <ArrowRight className="ml-1 h-3.5 w-3.5" /></Button>
          ) : (
            <Button size="sm" onClick={() => setShowLoginDialog(true)}>{t("會員登入")}</Button>
          )}
          <Button variant="ghost" size="icon" className="md:hidden h-9 w-9" aria-label={mobileOpen ? "關閉導覽選單" : "開啟導覽選單"} aria-expanded={mobileOpen} onClick={() => setMobileOpen(!mobileOpen)}>
            {mobileOpen ? (<X className="h-5 w-5" /> ): (<Menu className="h-5 w-5" />)}
          </Button>
        </div>
      </div>
      <LoginDialog open={showLoginDialog} onClose={() => setShowLoginDialog(false)} />
      <AppDownloadDialog open={showDownloadDialog} onOpenChange={setShowDownloadDialog} />
      {mobileOpen && (
        <div className="md:hidden border-t bg-background px-4 py-3 space-y-2">
          <button onClick={() => { setLocation("/"); setMobileOpen(false); }} className="block w-full text-left py-2 text-sm">{t("運費試算")}</button>
          <button onClick={() => { openMall(); setMobileOpen(false); }} className="block w-full text-left py-2 text-sm">採購商城</button>
          <button onClick={() => { if (isAuthenticated) setLocation("/dashboard"); else setShowLoginDialog(true); setMobileOpen(false); }} className="block w-full text-left py-2 text-sm">{t("會員中心")}</button>
          {furnitureEnabled && (<button onClick={() => { if (isAuthenticated) setLocation("/dashboard/furniture"); else setShowLoginDialog(true); setMobileOpen(false); }} className="block w-full text-left py-2 text-sm">{t("傢俱代採")}</button>)}
          <button onClick={() => { setMobileOpen(false); setShowDownloadDialog(true); }} className="block w-full text-left py-2 text-sm font-medium text-primary">下載 App</button>
          {!isAuthenticated && (
            <button onClick={() => { setMobileOpen(false); setShowLoginDialog(true); }} className="block w-full text-left py-2 text-sm font-medium text-primary">{t("會員登入")}</button>
          )}
        </div>
      )}
    </nav>
  );
}


// ─── Rate Table ───
// Category tone is presentation-only and shared with App; no dependency on rate or admin color presets.
export function BillingCategoryContent({ categoryKey, category, compact = false }: { categoryKey: string; category?: CategoryRate; compact?: boolean }) {
  const tone = billingCategoryTone(categoryKey), fields = calculatorCategoryFields(category);
  return <div className="w-full min-w-0 space-y-2 text-left" style={{ color: tone.text }}>
    <div className="flex items-center gap-2"><span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: tone.dot }} /><span className="break-words font-bold">{fields.name}</span></div>
    {!compact && <><div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm leading-6"><div><div className="text-xs">公斤單價</div><div className="font-semibold tabular-nums">{fields.weightPrice}</div></div><div><div className="text-xs">{fields.volumeLabel}</div><div className="font-semibold tabular-nums">{fields.volumePrice}</div></div></div><p className="whitespace-normal break-words text-sm leading-6">可運內容：{fields.description}</p><p className="text-xs leading-5">{fields.notice}</p></>}
  </div>;
}

export function RateTable({ categories, categoryOrder, seaRules, minimumCharge, constants ,}: { categories: Record<string, CategoryRate>; categoryOrder: string[]; seaRules: Partial<import("@shared/seaExpress").SeaExpressRules> & { enabled?: boolean ;}; minimumCharge?: number; constants?: Record<string, unknown> ;}) {
  const [expanded, setExpanded] = useState(false);
  const orderedKeys = Array.from(new Set([...categoryOrder, ...Object.keys(categories)])).filter(k => k in categories);
  const display = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value.toLocaleString("zh-TW") : "待確認";
  return (<section className="overflow-hidden rounded-2xl border bg-white shadow-sm" aria-label="收費標準">
    <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="flex min-h-14 w-full items-center justify-between gap-3 p-4 text-left"><span className="flex items-center gap-2 font-bold"><Tags className="h-5 w-5 text-primary" />收費標準</span><span className="text-sm text-muted-foreground">{expanded ? "收起" : "查看分類費率"}</span></button>
    {expanded && (<div className="space-y-3 border-t p-4"><div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{orderedKeys.map(key => {
      const cat = categories[key]; const tone = billingCategoryTone(key); const express = isSeaExpressCategory(cat);
      let rules: import("@shared/seaExpress").SeaExpressRules | null = null;
      try { if (express && seaRules.enabled === true) rules = resolveSeaExpressRules(seaRules, cat); } catch { /* Invalid settings are not replaced by invented values. */ }
      return (<article key={key} className="rounded-xl border p-4" style={{ background: tone.background, borderColor: tone.border, color: tone.text }}>
        <BillingCategoryContent categoryKey={key} category={cat} />
        {express ? (rules ? (<>
          <div className="mt-3 space-y-2 text-sm leading-6"><p className="font-bold">公斤單價 NT$ {display(cat.weightRate)}<UiText id="copy.39e6a0d22628d42ace43" fallback={"/kg，材積重與實重取較高者。"} /></p><p><UiText id="copy.c912b1967e1b0b39dc25" fallback={"最後外箱體積 cm³ ÷ "} />{display(rules.volumeDivisor)}<UiText id="copy.241b432e886114cbaf7a" fallback={"換算材積重 kg；每個打包外箱的實重上限"} />{" "}
                            {display(rules.maxPackedWeight)} kg。</p><p>實重低於 {display(rules.minWeightForFreeDelivery)}{" "} kg 加 NT$ {display(rules.underweightDeliveryFee)}；海快整筆低消 NT$ {display(minimumCharge)}。</p></div>
          <details className="mt-3"><summary className="flex min-h-12 cursor-pointer items-center font-bold text-primary">查看完整規則</summary><div className="space-y-2 text-sm leading-6">{seaExpressRuleLines(rules, cat.weightRate).map(line => (<p key={line}>{line}</p>))}<p>{seaRateDisplay({ pricingMode: "sea_express", category: cat, rules: rules, minimumCharge ,}).summary}</p><p><UiText id="copy.0610819b4b456d812247" fallback={"海快整筆最低運費：NT$ "} />{display(minimumCharge)}，不套家具低消。</p></div></details>
        </> ): (<p className="mt-3 text-sm text-muted-foreground">{seaRules.enabled !== true ? "海快方案暫未開放，請聯絡客服確認。" : "費率規則待確認，請聯絡客服。"}</p> )
                  ): null}
      </article>);
    })}</div><details><summary className="flex min-h-12 cursor-pointer items-center text-sm font-bold">查看家具海運計費說明</summary><div className="space-y-2 text-sm leading-6 text-muted-foreground"><p><UiText id="copy.31bf461f34696e976a7b" fallback={"家具按各分箱比較重量費與材積費，取較高者計費。"} /></p><p><UiText id="copy.4b4d5f5e3d1476b8b002" fallback={"材積（材）＝長 × 寬 × 高（cm）÷ "} />{" "}
                {display(constants?.VOLUME_DIVISOR)}；1 CBM ＝ {" "}{display(constants?.CBM_TO_CAI_FACTOR)} 材。</p><p><UiText id="copy.ed795d9c7b53e9604f85" fallback={"家具整筆最低運費 NT$ "} />{display(constants?.MINIMUM_CHARGE)}<UiText id="copy.e904393066198f9b68e8" fallback={"；超長費及超重費各僅收取一次，詳細級距以試算明細為準。"} /></p></div></details></div>)}
  </section>);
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
            <Input placeholder="例如：三人座沙發" value={item.name} onChange={e => onUpdate(item.id, { name: e.target.value })} className="h-9 mt-1" />
          </div>

          <div>
            <Label className="text-xs">商品種類 <span className="text-destructive">*</span></Label>
            <Select value={item.type} onValueChange={v => onUpdate(item.id, { type: v })}>
              <SelectTrigger aria-label="商品種類" className="min-h-11 h-auto mt-1 py-3" style={{ background: billingCategoryTone(item.type).background, borderColor: billingCategoryTone(item.type).border, color: billingCategoryTone(item.type).text }}><SelectValue placeholder="請選擇商品分類"><BillingCategoryContent categoryKey={item.type} category={categories[item.type]} compact /></SelectValue></SelectTrigger>
              <SelectContent className="max-w-[min(34rem,90vw)]">
                {Array.from(new Set([...categoryOrder, ...Object.keys(categories)])).map(key => {
                  const cat = categories[key];
                  if (!cat) return null;
                  const tone = billingCategoryTone(key);
                  return (<SelectItem key={key} value={key} textValue={calculatorCategoryFields(cat).name} className="customer-category-item my-1 max-w-[min(34rem,85vw)] rounded-lg border py-3 [&_span]:whitespace-normal" style={{ "--customer-category-background": tone.background, "--customer-category-border": tone.border, "--customer-category-text": tone.text } as React.CSSProperties}><BillingCategoryContent categoryKey={key} category={cat} /></SelectItem>);
                })}
              </SelectContent>
            </Select>
            <div className="mt-2 rounded-lg border p-3" role="status" aria-label="所選分類說明" style={{ background: billingCategoryTone(item.type).background, borderColor: billingCategoryTone(item.type).border }}><BillingCategoryContent categoryKey={item.type} category={categories[item.type]} /></div>
          </div>

          <div>
            <Label className="text-xs mb-1.5 block">計算方式</Label>
            <Select value={item.calcMethod} onValueChange={value => { if (value === "dimensions" || value === "cbm") onUpdate(item.id, { calcMethod: value }); }}><SelectTrigger aria-label="計算方式" className="min-h-11"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="dimensions">輸入尺寸 (cm)</SelectItem><SelectItem value="cbm">輸入體積 (CBM)</SelectItem></SelectContent></Select>
          </div>

          {item.calcMethod === "dimensions" ? (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label className="text-xs">{t("長")}</Label>
                <div className="relative mt-1">
                  <Input type="number" placeholder="0" value={item.length || ""} onChange={e => onUpdate(item.id, { length: parseFloat(e.target.value) || 0 ,})} className="h-9 pr-8" />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">cm</span>
                </div>
              </div>
              <div>
                <Label className="text-xs">{t("寬")}</Label>
                <div className="relative mt-1">
                  <Input type="number" placeholder="0" value={item.width || ""} onChange={e => onUpdate(item.id, { width: parseFloat(e.target.value) || 0 ,})} className="h-9 pr-8" />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">cm</span>
                </div>
              </div>
              <div>
                <Label className="text-xs">{t("高")}</Label>
                <div className="relative mt-1">
                  <Input type="number" placeholder="0" value={item.height || ""} onChange={e => onUpdate(item.id, { height: parseFloat(e.target.value) || 0 ,})} className="h-9 pr-8" />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">cm</span>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <Label className="text-xs">立方米 (CBM)</Label>
              <div className="relative mt-1">
                <Input type="number" placeholder="0.000" step="0.001" value={item.cbm || ""} onChange={e => onUpdate(item.id, { cbm: parseFloat(e.target.value) || 0 })} className="h-9 pr-8" />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">m³</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">單件重量 <span className="text-destructive">*</span></Label>
              <div className="relative mt-1">
                <Input type="number" placeholder="kg" value={item.weight || ""} onChange={e => onUpdate(item.id, { weight: parseFloat(e.target.value) || 0 ,})} className="h-9 pr-8" />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">kg</span>
              </div>
            </div>
            <div>
              <Label className="text-xs">{t("數量")}</Label>
              <Input type="number" min={1} value={item.quantity} onChange={e => onUpdate(item.id, { quantity: parseInt(e.target.value) || 1 })} className="h-9 mt-1" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Results Display ───
export function ResultsDisplay({ result, rules, quoteId, feeDocument, customerFeeSummary, onForecast, isQuoteCurrent = () => true, presentation, presentationBinding }: { result: any; rules: any; quoteId?: number; feeDocument?: CustomerFeeDocumentMeta | null; customerFeeSummary?: CustomerFeeSummary | null; onForecast?: (items: any[]) => void; isQuoteCurrent?: () => boolean; presentation?: QuotePresentation; presentationBinding?: QuoteExportBinding }) {
  const { t } = useLanguage();
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const quoteSession = useWHSession();
  const currentQuote = () => isQuoteCurrent() && isCurrentWebSession(quoteSession) && quoteExportIsCurrent(presentationBinding);
  const [isExporting, setIsExporting] = useState(false);
  const [showShareDialog, setShowShareDialog] = useState(false);

  const handleExportPdf = async () => {
    if (!currentQuote()) { toast.info("報價已變更或逾時，請重新試算。"); return; }
    setIsExporting(true);
    try {
      const saved = await exportWHQuotePdf({ result, rules, meta: feeDocument, summary: customerFeeSummary, isCurrent: currentQuote, presentation, presentationBinding });
      if (saved && currentQuote()) toast.success("PDF 預估費用單已下載！");
    } catch (err) {
      console.error(err);
      if (isQuoteCurrent()) toast.error("PDF 產生失敗，請稍後再試");
    } finally {
      if (isQuoteCurrent()) setIsExporting(false);
    }
  };

  const handleForecast = () => {
    if (!isQuoteCurrent()) return;
    if (!isAuthenticated) {
      window.location.href = getLoginUrl("/", localStorage.getItem("pendingRefCode") || undefined);
      return;
    }
    // Photos and warehouse selection are completed in the existing prealert dialog.
    setLocation("/dashboard/packages?prealert=1");
  };

  const generateShareText = () => quoteDocumentLines(result, feeDocument, customerFeeSummary, new Date(), presentation, rules).join("\n");
  const handleCopyShareText = async () => {
    if (!currentQuote()) return;
    try { await navigator.clipboard.writeText(generateShareText()); if (currentQuote()) { toast.success("試算結果已複製到剪貼簿！"); setShowShareDialog(false); } }
    catch { if (currentQuote()) toast.error("暫時無法複製，請選取預覽文字後自行複製。"); }
  };

  const handleShareLine = () => {
    if (!currentQuote()) return;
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
            {isExporting ? (<Loader2 className="h-3.5 w-3.5 animate-spin" /> ): (<Download className="h-3.5 w-3.5" />)}
            PDF
          </Button>
        </div>
      </div>
      <RemoteDeliveryNotice />

      {/* Share Dialog */}
      <Dialog open={showShareDialog} onOpenChange={setShowShareDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>分享試算結果</DialogTitle>
            <DialogDescription><UiText id="copy.651ca3b9e64e6e3a67f7" fallback={"選擇分享方式，將試算結果傳送給朋友或客戶"} /></DialogDescription>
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
        const volRate = item.rateInfo?.volumeRate ?? "待確認";
        const wgtRate = item.rateInfo?.weightRate ?? "待確認";
        const tone = billingCategoryTone(typeof item.type === "string" ? item.type : "");
        return (
          <Card key={i} className="overflow-hidden">
            <div className="border-b px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm" style={{ background: tone.background, borderColor: tone.border, color: tone.text }}>
              <span className="font-semibold flex items-center gap-1.5">
                <Package className="h-4 w-4 text-primary" />
                {item.name || `商品 #${i + 1}`}
              </span>
              <span className="inline-flex items-center gap-1.5 text-sm">
                <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: tone.dot }} />{item.rateInfo?.name?.trim() || "分類名稱待確認"}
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
                <div className="text-sm space-y-1 leading-6">
                  <p className="break-words rounded bg-background px-2 py-1">{furnitureVolumeLine(item, rules)}</p>
                  {item.quantity > 1 && (<p className="break-words rounded bg-background px-2 py-1">總材積：{item.singleVolume} 材 × {item.quantity} 件＝{item.totalVolume} 材</p>)}
                </div>

                {/* Weight total */}
                {item.quantity > 1 && (
                  <div className="text-xs space-y-0.5">
                    <div className="text-muted-foreground">總重量：</div>
                    <div className="font-mono bg-background rounded px-2 py-1">
                      {item.singleWeight} kg x {item.quantity} 件 = {" "}<span className="font-semibold text-primary">{item.totalWeight} kg</span>
                    </div>
                  </div>
                )}

                {/* Two pricing methods comparison */}
                <div className="text-sm space-y-1 pt-1 border-t leading-6">
                  <div className="text-muted-foreground"><UiText id="copy.cedd8c53092e3a7419f9" fallback={"兩種計費方式比較（取較高者）："} /></div>
                  <div className={`rounded px-2 py-1 flex flex-wrap justify-between gap-x-3 ${isVolWin ? "bg-primary/10 font-semibold" : "bg-background"}`}>
                    <span>材積費：{item.totalVolume} 材 x ${volRate}/材</span>
                    <span>= ${item.itemVolumeCost?.toLocaleString()} {" "}
                      {isVolWin && <span className="text-primary">✓ 採用</span>}</span>
                  </div>
                  <div className={`rounded px-2 py-1 flex flex-wrap justify-between gap-x-3 ${!isVolWin ? "bg-primary/10 font-semibold" : "bg-background"}`}>
                    <span>重量費：{item.totalWeight} kg x ${wgtRate}/kg</span>
                    <span>= ${item.itemWeightCost?.toLocaleString()} {" "}
                      {!isVolWin && (<span className="text-primary">✓ 採用</span>)}</span>
                  </div>
                  <p>採用：{furnitureCostBasis(item.itemWeightCost, item.itemVolumeCost)}；兩項不是相加。</p>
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
                  <AlertTriangle className="h-3.5 w-3.5" /> {" "}<UiText id="copy.7a505589ba3d3deb0a69" fallback={"此商品尺寸達超長門檻，整單將依全單最長邊採最高級距加收一次"} /></div>
              )}
              {item.isOverweight && (
                <div className="bg-destructive/10 text-destructive text-xs rounded p-2 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" /> 此商品單件超重（≥ {" "}{result.overweightLimit}<UiText id="copy.ca9a0a735ed46d5562f5" fallback={"kg），整單將加收超重費"} /></div>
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
                <span>偏遠地區派送費 (${result.remoteAreaRate}/CBM x {" "}
                  {result.totalCbm?.toFixed(2)} CBM)</span>
                <span className="font-semibold">+${result.remoteFee?.toLocaleString()}</span>
              </div>
            )}
            {result.remoteFee === 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>偏遠地區派送費</span>
                <span>$0（本次參考費用）</span>
              </div>
            )}
            {result.remoteFee == null && (<div className="flex justify-between"><span>偏遠地區派送費</span><span>待確認（不是零元）</span></div>)}
            {result.totalOverweightFee === 0 && (<div className="flex justify-between text-muted-foreground"><span>超重費</span><span>$0（未觸發）</span></div>)}
            {result.totalOversizedFee === 0 && (<div className="flex justify-between text-muted-foreground"><span>超長／超材尺寸費</span><span>$0（未觸發）</span></div>)}
            {result.totalOverweightFee > 0 && (
              <div className="flex justify-between text-orange-600 bg-orange-50 dark:bg-orange-950/30 rounded px-2 py-1">
                <span>超重費（單件 ≥ {result.overweightLimit}kg，整單收一次）</span>
                <span className="font-semibold">+${result.totalOverweightFee?.toLocaleString()}</span>
              </div>
            )}
            {result.totalOversizedFee > 0 && (
              <div className="flex justify-between text-red-600 bg-red-50 dark:bg-red-950/30 rounded px-2 py-1">
                <span><UiText id="copy.ffe2b6c49725a432dc29" fallback={"超長／超材尺寸費（最長邊 ≥ "} />{" "}{result.oversizedTier?.threshold ?? result.oversizedLimit}cm，整單收一次）</span>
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
          <p className="text-sm leading-6 text-muted-foreground">{customerFeeSummary?.notice || "僅供預估，正式費用依實際核對結果。"}</p>
          {result.hasAnyOverweightItem && (
            <div className="bg-destructive/10 border border-destructive/30 text-destructive text-xs rounded-md p-3 text-center font-semibold"><UiText id="copy.1dfb74b6e832fdbf86c8" fallback={"⚠️ 該貨物超重（單件 ≥ "} />{result.overweightLimit}<UiText id="copy.e1f6c6421cbc8c1a1a03" fallback={"kg），請客戶於台灣端自行安排堆高機。"} /></div>
          )}

          {/* Forecast + Share Action Buttons */}
          <div className="border-t pt-4 mt-2 flex flex-col sm:flex-row gap-2">
            <Button
              onClick={handleForecast}
              className="flex-1 gap-2"
            >
              <Send className="h-4 w-4" />
              前往包裹預報
            </Button>
            <Button
              variant="outline"
              onClick={() => setShowShareDialog(true)}
              className="flex-1 gap-2"
            >
              <Share2 className="h-4 w-4" /> 分享試算結果
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground text-center"><UiText id="copy.0d5ec23bf7dcff5fdd5a" fallback={"點擊「前往包裹預報」，選擇倉庫並補上商品照片後再送出"} />{!isAuthenticated && "（需先登入會員）"}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Main Home Page ───
export default function Home() {
  const { t } = useLanguage();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const homeScope = useWHSession();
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
        server_error: "LINE 登入暫時無法完成，請稍後再試。",
      };
      const msg = errorMessages[lineError] || "LINE 登入暫時未完成，請重新嘗試。";
      toast.error(msg);
      // Clean up URL
      const newUrl = window.location.pathname;
      window.history.replaceState({}, "", newUrl);
    }
  }, []);

  const { data: config, isLoading: configLoading } = trpc.calculator.config.useQuery();
  const { data: mallConfig } = trpc.mall.config.useQuery();
  const [showHomeLogin, setShowHomeLogin] = useState(false);
  const memberAction = (route: string) => { if (!isAuthenticated) { setShowHomeLogin(true); return; } setLocation(route); };
  const openHomeMall = () => { if (mallConfig?.enabled === true) setLocation("/mall"); else toast.info("商城暫未開放，您仍可於會員中心查看既有採購訂單。"); };
  const calculateMutation = trpc.calculator.calculateSea.useMutation();
  const calculateSeaExpressMutation = trpc.calculator.calculateSeaExpress.useMutation();
  // 計費模式： sea = 傢俱海運, sea_express = 海快包裹
  const [calcMode, setCalcMode] = useState<"sea" | "sea_express">("sea");

  const [items, setItems] = useState<ItemData[]>([createEmptyItem(1)]);
  const [nextId, setNextId] = useState(2);
  const [packedUnits, setPackedUnits] = useState<PackedUnitDraft[]>([emptyPackedUnit(1),]);
  const [manualSelectionId, setManualSelectionId] = useState<string | null>(null);
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const remoteConfig = useMemo(() => readPublicRemoteConfig(config), [config]);
  const deliveryOptions = useMemo(() => publicRemoteOptions(remoteConfig), [remoteConfig]);
  const detection = useRemoteDeliveryDetection(deliveryAddress, remoteConfigKey(remoteConfig));
  const { result: remoteDetectResult, detecting: addressDetecting } = detection;
  const deliveryDecision = resolveDeliveryDecision(deliveryOptions, manualSelectionId, remoteDetectResult);
  type QuoteSnapshot = (|CalculatorOutputs["calculateSea"] | CalculatorOutputs["calculateSeaExpress"]) & { deliverySnapshot: { label: string; source: string; fee: number; address: string }; documentPresentation: QuotePresentation; documentStamp: Omit<QuoteExportBinding, "current"> };
  const quoteInputSignature = JSON.stringify([items, packedUnits, calcMode, deliveryAddress, manualSelectionId, deliveryDecision, config, homeScope.accountId, homeScope.epoch]);
  const latestQuoteInput = useRef(quoteInputSignature); latestQuoteInput.current = quoteInputSignature;
  const quote = useQuoteSnapshot<QuoteSnapshot>(quoteInputSignature);
  const calcResult = quote.result;
  const presentationBinding: QuoteExportBinding | undefined = calcResult?.documentStamp ? { ...calcResult.documentStamp, current: () => ({ inputSignature: latestQuoteInput.current, ...getWebSession() }) } : undefined;

  const categories = useMemo(() => {
    if (!config?.rates?.categories) return {};
    return config.rates.categories as Record<string, CategoryRate>;
  }, [config]);

  const categoryExpress = items.some(item => isSeaExpressCategory(categories[item.type]));
  const usesFinalPacking = calcMode === "sea_express" || categoryExpress;
  const serviceEntry = seaExpressServiceEntry(categories, config?.rates.seaExpress);
  // An already-selected legacy global quote keeps its route and price; never silently remap it.
  const showGlobalSeaEntry = !serviceEntry.aliasKey || calcMode === "sea_express";

  const categoryOrder = useMemo(() => {
    const rates = config?.rates;
    if (rates?.categoryOrder && Array.isArray(rates.categoryOrder)) {
      return Array.from(new Set([...(rates.categoryOrder as string[]), ...Object.keys(categories)])).filter((k: string) => k in categories);
    }
    return Object.keys(categories);
  }, [config, categories]);



  const updateItem = useCallback((id: number, data: Partial<ItemData>) => {
    quote.invalidate();
    setItems(prev => prev.map(it => (it.id === id ? { ...it, ...data } : it)));
  }, [quote.invalidate]);

  const removeItem = useCallback((id: number) => {
    quote.invalidate();
    setItems(prev => prev.filter(it => it.id !== id));
  }, [quote.invalidate]);

  const addItem = useCallback(() => {
    quote.invalidate();
    setItems(prev => [...prev, createEmptyItem(nextId)]);
    setNextId(n => n + 1);
  }, [nextId, quote.invalidate]);

  const handleCalculate = async () => {
    if (configLoading || deliveryDecision.status !== "ready") {
      toast.error("派送費尚未確認，請補充地址或手動選擇地區！");
      return;
    }
    const finalRate = deliveryDecision.fee;
    const remoteSelection = remoteSelectionForQuote(remoteConfig, deliveryDecision, deliveryAddress);
    const hasInvalidWeight = items.some(it => !it.weight || it.weight <= 0);
    if (hasInvalidWeight) {
      toast.error("請填寫每件商品的重量（必須大於 0）");
      return;
    }
    if (calcMode === "sea" && categoryExpress && !items.every(item => isSeaExpressCategory(categories[item.type]))) {
      toast.error("海快與其他海運類別請分開試算，避免混用低消與附加費。");
      return;
    }
    let finalPackedUnits: SeaExpressPackedUnit[] | undefined;
    // The member UI supplies source information, never a trusted final measurement.
    const token = quote.begin();
    const deliverySnapshot = { ...deliveryDecision, address: deliveryAddress };
    const documentPresentation: QuotePresentation = { address: deliverySnapshot.address, sourceItems: items.map(item => ({ ...item })), names: items.map(item => item.name || `商品 ${item.id}`) };
    const documentStamp = () => ({ acceptedAt: Date.now(), inputSignature: quoteInputSignature, accountId: homeScope.accountId, epoch: homeScope.epoch });
    try {
      if (calcMode === "sea_express") {
        const res = await calculateSeaExpressMutation.mutateAsync({
          packedUnits: finalPackedUnits,
          items: items.map(it => ({
            name: it.name || `包裹 ${it.id}`,
            length: it.length,
            width: it.width,
            height: it.height,
            weight: it.weight,
            quantity: it.quantity,
          })),
          deliveryLocationRate: finalRate,
          remoteSelection,
        });
        if (res.success && quote.accept(token, { ...res, deliverySnapshot, documentPresentation, documentStamp: documentStamp() })) {
          toast.success("海快運費計算完成！");
          setTimeout(() => { if (quote.isCurrent(token)) document.getElementById("results-section")?.scrollIntoView({ behavior: "smooth" }); }, 100);
        }
      } else {
        const res = await calculateMutation.mutateAsync({
          ...(usesFinalPacking ? { packedUnits: finalPackedUnits } : {}),
          items: items.map(it => ({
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
          deliveryLocationRate: finalRate,
          remoteSelection,
        });
        if (res.success && quote.accept(token, { ...res, deliverySnapshot, documentPresentation, documentStamp: documentStamp() })) {
          toast.success("運費計算完成！");
          setTimeout(() => { if (quote.isCurrent(token)) document.getElementById("results-section")?.scrollIntoView({ behavior: "smooth" }); }, 100);
        }
      }
    } catch (err: any) {
      if (quote.isCurrent(token)) toast.error("計算暫時未完成，請核對輸入後重試。");
    } finally {
      quote.finish(token);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="小跑豬海運 - Piggy Express | 台灣最便利的集運代購服務"
        description="小跑豬海運提供專業的海運集運、傢俱代購服務。即時運費試算、透明報價、安全包裝、快速送達。"
        keywords="集運,海運,代購,傢俱代購,中國集運,台灣集運,運費試算,小跑豬"
      />
      <Navbar />

      <HomeAnnouncement value={config?.announcement} />
      <LoginDialog open={showHomeLogin} onClose={() => setShowHomeLogin(false)} />
      <div className="container max-w-5xl py-5 space-y-4 pb-24">
        <section className="flex items-center justify-between gap-4 overflow-hidden rounded-2xl border p-4 sm:px-6" style={{ background: BRAND_PALETTE.creamSoft, borderColor: BRAND_PALETTE.border ,}}>
          <div className="min-w-0"><p className="text-xs font-bold tracking-widest" style={{ color: BRAND_PALETTE.blue }}>RUN PIGGY</p><h1 className="mt-1 text-xl font-black sm:text-2xl" style={{ color: BRAND_PALETTE.ink }}>從包裹到集運，輕鬆安排</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">{isAuthenticated && user?.name ? `${user.name}，您好。` : "歡迎來到小跑豬。"}<UiText id="copy.6ec5458a0784c485cdca" fallback={"預報、查件與運費試算，一站掌握。"} /></p></div>
          <img src={BRAND_ASSETS.homeHero} alt="" className="h-24 w-28 shrink-0 rounded-xl object-cover sm:h-28 sm:w-44" onError={event => { event.currentTarget.style.display = "none"; }} />
        </section>
        <HomeEntryPreferences>{preferredEntry => (<HomeServiceHub preferredEntry={preferredEntry} mallEnabled={mallConfig?.enabled === true} onMemberAction={memberAction} onCalculate={() => document.getElementById("home-calculator")?.scrollIntoView({ behavior: "smooth", block: "start" })} onMall={openHomeMall} />)}</HomeEntryPreferences>
        <HomeMemberPanel accountId={isAuthenticated && typeof user?.id === "number" ? user.id : null} onNavigate={memberAction} />
        {!authLoading && !isAuthenticated && (<section aria-label="訪客建議下一步" className="rounded-xl border p-4"><p><UiText id="copy.d321438f9ee04e8b996e" fallback={"先了解收費與服務，再登入管理包裹。"} /></p><Button onClick={() => document.getElementById("home-calculator")?.scrollIntoView({ behavior: "smooth" })}>查看運費試算</Button></section>)}
        {isAuthenticated && user?.id === homeScope.accountId && (<MemberOnboardingEntry />)}
        {/* Calculator Section */}
        <Card id="home-calculator" className="scroll-mt-20 overflow-hidden border-primary/20 shadow-[0_12px_32px_rgba(32,62,170,0.08)]">
          <CardHeader className="border-b border-primary/10 bg-gradient-to-r from-primary/[0.07] to-transparent pb-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calculator className="h-5 w-5 text-primary" />
                <CardTitle className="text-base">{t("運費試算")}</CardTitle>
              </div>
            </div>
            {/* 計費模式切換 */}
            <div className="mt-4 space-y-2"><Label>運送方式</Label><Select value={calcMode} onValueChange={value => { if (value === "sea" || value === "sea_express" && showGlobalSeaEntry && config?.rates.seaExpress?.enabled === true) { quote.invalidate(); setCalcMode(value); } }}><SelectTrigger aria-label="運送方式" className="min-h-11 bg-background"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="sea">{t(serviceEntry.aliasKey ? "海運／海快（依商品類別）" : "傢俱海運")}</SelectItem>{showGlobalSeaEntry && <SelectItem value="sea_express" disabled={config?.rates.seaExpress?.enabled !== true}>{t("海快包裹")}</SelectItem>}</SelectContent></Select></div>
            {serviceEntry.hasConflict && (<p role="status" className="mt-3 text-sm text-amber-800">{SEA_EXPRESS_ENTRY_CONFLICT}</p>)}
            {calcMode === "sea_express" && (<details className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm leading-6 text-blue-800"><summary className="flex min-h-12 cursor-pointer items-center font-bold">查看海快完整規則</summary><div className="space-y-2">{seaExpressRuleLines(resolveSeaExpressRules(config?.rates.seaExpress ?? {}), config?.rates.seaExpress?.ratePerKg ?? null).map(line => (<p key={line}>{line}</p>))}<p>海快最低運費 NT$ {" "}{config?.rates.seaExpress?.minimumCharge ?? "待確認"}。</p></div></details>)}
          </CardHeader>
          <CardContent className="space-y-4">
            <details className="rounded-xl border p-3"><summary className="flex min-h-12 cursor-pointer items-center text-sm font-bold">尺寸測量教學
              </summary><MeasurementGuide kind={usesFinalPacking ? "sea" : "furniture"} /></details>
            {/* Item List */}
            {usesFinalPacking && (<p className="rounded-xl bg-muted/40 p-3 text-sm leading-6"><UiText id="copy.678501de0af020568447" fallback={"海快只填來源商品與重量，不需填最後外箱。運費待倉庫打包實測報價；本人接受最新版本後才產生待付款，待量測不是零元。"} /></p>)}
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
              <Label htmlFor="home-delivery-address" className="text-base flex items-center gap-1.5 mb-2">
                <MapPin className="h-4 w-4 text-primary" />
                台灣派送地址 <span className="text-destructive">*</span>
                <span className="text-xs text-muted-foreground font-normal ml-1"><UiText id="copy.cca1698ee74e0a2fa021" fallback={"（系統自動判別偏遠地區）"} /></span>
              </Label>
              <div className="relative">
                <Input
                  id="home-delivery-address" aria-describedby="home-address-status" autoComplete="street-address"
                  value={deliveryAddress}
                  onChange={e => {
                    quote.invalidate();
                    detection.invalidate();
                    setDeliveryAddress(e.target.value);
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
              <div id="home-address-status" role="status" aria-live="polite" className="mt-2 text-sm leading-6">
                {addressDetecting ? "正在判別地址；自動判別不會覆蓋手動選擇。" : detection.error ? "地址判別失敗，請重新輸入地址或手動選擇地區；尚未確認派送費。" : !remoteDetectResult ? "請輸入可辨識的地址，或手動確認派送地區。" : null}
              </div>
              {remoteDetectResult && (
                <div className="mt-2" aria-label="地址自動判別結果">
                  <RemoteAreaBadge
                    {...remoteDetectResult}
                  />
                </div>
              )}
              <div className="mt-4 rounded-xl border border-border bg-background/70 p-3">
                <RemoteDeliveryControls id="home-delivery-region" options={deliveryOptions} manualId={manualSelectionId} decision={deliveryDecision} loading={configLoading}
                  onManualChange={id => { quote.invalidate(); setManualSelectionId(id); }}
                  onRestoreAuto={() => { quote.invalidate(); setManualSelectionId(null); }} />
              </div>
            </div>
            {/* Calculate Button & Result Preview */}
            <div className="rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/[0.08] to-primary/[0.025] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm">
                  <span className="block text-[11px] font-semibold text-muted-foreground">預估總運費</span>
                  <span className="text-2xl font-black tracking-tight text-primary">
                    {formatQuoteTotal(calcResult?.calculationResult.finalTotal, !!calcResult)}
                  </span>
                </div>
                {(() => {
                  const isPending = quote.pending;
                  return (
                    <Button onClick={handleCalculate} disabled={isPending || configLoading || deliveryDecision.status !== "ready" || (usesFinalPacking && config?.rates.seaExpress?.enabled !== true)} className="gap-2 rounded-xl px-5 py-5 font-bold shadow-lg shadow-primary/20">
                      {isPending ? (<Loader2 className="h-4 w-4 animate-spin" /> ): (<Calculator className="h-4 w-4" />)}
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
          <div id="results-section" className="mt-8">
            <p className="mb-3 text-base leading-6">本次派送地區：{calcResult.deliverySnapshot.label}（{calcResult.deliverySnapshot.source === "manual" ? "手動確認" : "自動判別"}），參考費率 NT${calcResult.deliverySnapshot.fee.toLocaleString()}/CBM</p>
            {isFinalPackedSeaExpressResult(calcResult.calculationResult) ? (
              <SeaExpressQuoteResults categories={categories} feeDocument={calcResult.feeDocument} customerFeeSummary={calcResult.customerFeeSummary} result={calcResult.calculationResult} rules={calcResult.rulesApplied} quoteId={calcResult.quoteId} isQuoteCurrent={quote.isResultCurrent} presentation={calcResult.documentPresentation} presentationBinding={presentationBinding} />
            ) : (
              <ResultsDisplay feeDocument={calcResult.feeDocument} customerFeeSummary={calcResult.customerFeeSummary} result={calcResult.calculationResult} rules={calcResult.rulesApplied} quoteId={calcResult.quoteId} isQuoteCurrent={quote.isResultCurrent} presentation={calcResult.documentPresentation} presentationBinding={presentationBinding} />
            )}
            </div>
          )}
        {/* Warehouse Card */}
        {configLoading ? (
          <Card className="overflow-hidden border-primary/15 shadow-sm"><CardContent className="space-y-4 p-5"><div className="flex items-center gap-3"><div className="h-10 w-10 animate-pulse rounded-xl bg-primary/10" /><div className="flex-1 space-y-2"><div className="h-3 w-28 animate-pulse rounded bg-primary/10" /><div className="h-2.5 w-44 animate-pulse rounded bg-muted" /></div></div><div className="grid grid-cols-2 gap-2"><div className="h-12 animate-pulse rounded-xl bg-muted/70" /><div className="h-12 animate-pulse rounded-xl bg-muted/70" /></div><p className="text-center text-xs font-medium text-muted-foreground"><UiText id="copy.1783540449d53614fdd1" fallback={"正在同步倉庫與費率資訊…"} /></p></CardContent></Card>
        ) : (
          <details className="rounded-2xl border bg-white p-4"><summary className="flex min-h-12 cursor-pointer items-center gap-2 font-bold"><Warehouse className="h-5 w-5 text-primary" />倉庫收件資訊</summary><MemberWarehouseShareCard memberNo={user?.memberNo} memberReady={isAuthenticated && user?.id === homeScope.accountId} /></details>
        )}

        {/* Rate Table */}
        {Object.keys(categories).length > 0 && (<RateTable categories={categories} categoryOrder={categoryOrder} seaRules={config?.rates.seaExpress ?? {}} minimumCharge={config?.rates.seaExpress?.minimumCharge} constants={config?.rates.constants} />)}

        <details className="rounded-2xl border bg-white p-4"><summary className="flex min-h-12 cursor-pointer items-center font-bold"><UiText id="copy.638ebea425de38671534" fallback={"下載 App 與服務說明"} /></summary><section aria-labelledby="app-download-title" className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-[#203EAA] via-primary to-[#5075E5] p-5 text-white shadow-[0_14px_36px_rgba(32,62,170,0.2)] sm:p-6">
          <div className="pointer-events-none absolute -right-8 top-1/2 h-36 w-36 -translate-y-1/2 rounded-full border border-white/15" />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-lg">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold tracking-[0.16em] text-blue-100"><Download className="h-4 w-4" />RUN PIGGY APP</div>
              <h2 id="app-download-title" className="text-xl font-black tracking-tight"><UiText id="copy.12d725698f1b478b6104" fallback={"下載小跑豬 App，隨時掌握包裹進度"} /></h2>
              <p className="mt-2 text-sm leading-6 text-blue-100"><UiText id="copy.b84154e22cc4419959ad" fallback={"使用 App 可管理預報包裹、集運單與物流通知；網頁與 App 使用同一個帳號管理包裹。"} /></p>
            </div>
            <AppDownloadLinks />
          </div>
        </section></details>

        <details className="rounded-2xl border bg-white p-4"><summary className="flex min-h-12 cursor-pointer items-center font-bold">服務說明與條文</summary><p className="mt-2 text-sm leading-6 text-muted-foreground"><UiText id="copy.f29b6506f7285838c865" fallback={"運費試算為預估，實際費用以倉庫量測與打包後核對為準。特殊派送、上樓與組裝請先聯絡客服確認。"} /></p><button type="button" className="min-h-12 text-sm font-bold text-primary" onClick={() => setLocation("/about")}>查看關於我們與服務資訊</button></details>
      </div>

      {/* Footer */}
      <footer className="border-t py-6">
        <div className="container max-w-2xl flex flex-col items-center gap-3">
          <div className="flex flex-col items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">下載小跑豬 App</span>
            <AppDownloadLinks compact />
          </div>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <a href="https://lin.ee/Z7Tv87f" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">LINE 客服</a>
            <a href="mailto:2runtigers@gmail.com" className="hover:text-foreground transition-colors">{t("Email")}</a>
            <button onClick={() => setLocation("/about")} className="hover:text-foreground transition-colors">{t("關於我們")}</button>
          </div>
          <p className="text-[11px] text-muted-foreground/60">&copy; {new Date().getFullYear()}<UiText id="copy.42f06fc58c0cbdfcf0f4" fallback={"兩隻老虎國際貿易有限公司"} /></p>
        </div>
      </footer>
    </div>
  );
}
