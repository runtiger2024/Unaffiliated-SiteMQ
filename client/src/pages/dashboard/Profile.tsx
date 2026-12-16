import { UiText } from "@/components/UiText";
import { starBossFeatureLabel } from "@/lib/starBossPresentation";
import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription ,} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import {
  User, Loader2, Save, Link2, Unlink, MessageCircle,
  Bell, Shield, MapPin, FileText, Copy, CheckCircle2,
  Crown, TrendingUp, Mail, ShieldCheck, AlertCircle, Send, Lock, Eye, EyeOff,
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import { BRAND_ASSETS, BRAND_PALETTE } from "@shared/brandVisuals";
import { MemberWarehouseShareCard } from "@/components/MemberWarehouseShareCard";
import { MemberOnboardingEntry } from "@/components/MemberOnboarding";
import { NotificationChannels } from "@/components/v402WH/NotificationChannels";
import { useWHSession } from "@/lib/v402WH/useWHRead";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { notificationDateLabel } from "@/lib/notificationDisplay";
import { CustomerFilterSelect } from "@/components/CustomerFilterSelect";
import { Link } from "wouter";
import { AGENT_PROFILE_ENTRIES, readNewClientFeatures } from "@shared/newClientFeatures";
import { MemberSummary } from "@/components/agentSubscription/MemberSummary";
import { FeatureDecoration } from "@/components/brand/FeatureArtwork";
import { useInvitationCopy } from "@/lib/useInvitationCopy";

export default function Profile() {
  return (<UserDashboardLayout><ProfileContent /></UserDashboardLayout>);
}

function ProfileContent() {
  const { t } = useLanguage();
  const [section, setSection] = useState("profile");
  return (
    <div className="space-y-6 [&_button]:min-h-12 [&_button]:text-base sm:[&_button]:min-h-9 sm:[&_button]:text-sm [&_input]:text-base [&_p]:text-base sm:[&_p]:text-sm [&_span]:text-base sm:[&_span]:text-sm">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">個人資料</h1>
        <p className="text-muted-foreground"><UiText id="copy.adb61296bef1051af848" fallback={"管理您的帳號資訊和偏好設定"} /></p>
      </div>

      <Tabs value={section} onValueChange={setSection} className="space-y-6">
        <CustomerFilterSelect label="設定分類" value={section} onChange={setSection} options={[{ value: "profile", label: "基本資料" }, { value: "notifications", label: "通知設定" }, { value: "security", label: "安全設定" }]} />

        <TabsContent value="profile"><MemberSummary /><AgentProfileEntries /><BasicProfileTab /></TabsContent>
        <TabsContent value="notifications"><NotificationsTab /></TabsContent>
        <TabsContent value="security"><SecurityTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function AgentProfileEntries() {
  const query = trpc.public.clientFeatures.useQuery(undefined, { retry: false });
  const flags = readNewClientFeatures(query.isError ? null : query.data);
  return <Card className="mb-5 rounded-[20px] border border-[#D6E6F5] bg-[#EBF4FC]"><CardContent className="flex flex-wrap items-center gap-5 p-5"><FeatureDecoration name="invite" /><div className="min-w-0 flex-1 space-y-3"><h2 className="text-xl font-black text-[#205080]">邀請好友・賺積分</h2><p><UiText id="copy.4a9650268ce00c38a880" fallback={"分享會員編號或邀請連結，好友註冊並使用集運服務後，依規則回饋積分折運費。"} /></p><p className="text-sm text-muted-foreground"><UiText id="copy.a78e32ded5aa2ce23343" fallback={"提現須有星星老闆資格，且限有效期間的新推薦回饋；資格、年費與排行榜都在邀請中心查看。"} /></p><Link href="/dashboard/referral" className="inline-flex min-h-12 items-center rounded-xl bg-[#3D77A5] px-5 py-3 font-bold text-white">查看邀請好友與積分</Link></div></CardContent></Card>;
}

// ─── Basic Profile Tab ───
function BasicProfileTab() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const shareScope = useWHSession();
  const utils = trpc.useUtils();
  const invitation = useInvitationCopy(user);
  const { copying, copyText } = invitation;
  const [form, setForm] = useState({
    name: "",
    phone: "",
    defaultAddress: "",
    defaultTaxId: "",
    defaultInvoiceTitle: "",
  });

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name ?? "",
        phone: user.phone ?? "",
        defaultAddress: user.defaultAddress ?? "",
        defaultTaxId: user.defaultTaxId ?? "",
        defaultInvoiceTitle: user.defaultInvoiceTitle ?? "",
      });
    }
  }, [user]);

  const updateMutation = trpc.auth.updateProfile.useMutation({
    onSuccess: () => { toast.success("個人資料已更新"); utils.auth.me.invalidate(); },
    onError: (e: any) => toast.error(e.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      name: form.name || undefined,
      phone: form.phone || undefined,
      defaultAddress: form.defaultAddress || undefined,
      defaultTaxId: form.defaultTaxId || undefined,
      defaultInvoiceTitle: form.defaultInvoiceTitle || undefined,
    });
  };

  return (
    <div className="space-y-6">
      {/* Profile Form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            基本資料
          </CardTitle>
          <CardDescription>更新您的個人資訊</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-w-md mb-4">
            <InvoiceEmailEditor key={`${shareScope.epoch}:${shareScope.accountId ?? "guest"}`} user={user} />
          </div>
          <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
            <div>
              <Label>{t("姓名")} <span className="text-destructive">*</span></Label>
              <Input
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="請輸入真實姓名（用於收件）"
              />
            </div>
            <div>
              <Label>{t("電話")}</Label>
              <Input
                value={form.phone}
                onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                placeholder="例：0912-345-678"
              />
            </div>
            <div>
              <Label>預設收件地址</Label>
              <Input
                value={form.defaultAddress}
                onChange={e => setForm(f => ({ ...f, defaultAddress: e.target.value }))}
                placeholder="建立集運單時自動帶入此地址"
              />
            </div>

            <Separator />

            <div>
              <Label className="flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" />
                發票資訊
              </Label>
              <p className="text-xs text-muted-foreground mb-3"><UiText id="copy.c5438b2162c0c85b858a" fallback={"僅企業客戶需要填寫；自然人請保留空白。"} /></p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>公司統一編號</Label>
                <Input
                  value={form.defaultTaxId}
                  onChange={e => setForm(f => ({ ...f, defaultTaxId: e.target.value }))}
                  placeholder="8 碼（企業選填）"
                  inputMode="numeric"
                  maxLength={8}
                />
              </div>
              <div>
                <Label>公司發票抬頭</Label>
                <Input
                  value={form.defaultInvoiceTitle}
                  onChange={e => setForm(f => ({ ...f, defaultInvoiceTitle: e.target.value ,}))}
                  placeholder="企業選填"
                />
              </div>
            </div>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending && (<Loader2 className="h-4 w-4 animate-spin mr-1" />)}
              <Save className="h-4 w-4 mr-1" />儲存變更
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Account Info */}
      <Card style={{ borderColor: BRAND_PALETTE.border, backgroundColor: BRAND_PALETTE.creamSoft ,}}>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-3"><img src={BRAND_ASSETS.logo} alt="小跑豬" className="h-12 w-12 object-contain" onError={event => { event.currentTarget.hidden = true; }} />我的會員卡</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 text-base sm:text-sm max-w-lg">
            <div className="flex justify-between py-2 border-b">
              <span className="text-muted-foreground">{t("會員編號")}</span>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-primary text-base">{user?.memberNo || "待更新"}</span>
                {user?.memberNo && (
                  <Button
                    variant="ghost" size="icon" className="min-w-12 sm:min-w-9" aria-label="複製會員編號" disabled={copying}
                    onClick={() => copyText(user.memberNo, "會員編號已複製")}
                  >
                    <Copy className="h-3 w-3" />
                  </Button>
                )}
              </div>
            </div>
            <div className="flex justify-between py-2 border-b">
              <span className="text-muted-foreground">{t("會員等級")}</span>
              <MemberLevelBadge />
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-2 border-b">
              <span className="text-muted-foreground">{t("推薦碼")}</span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono">{user?.memberNo || user?.referralCode || "-"}</span>
                <span className="text-xs text-muted-foreground">(即會員編號)</span>
                {(user?.memberNo || user?.referralCode) && (
                  <>
                    <Button
                      variant="ghost" size="icon" className="min-w-12 sm:min-w-9"
                      title="複製推薦碼" aria-label="複製推薦碼" disabled={copying}
                      onClick={() => copyText(user.memberNo || user.referralCode, "推薦碼已複製")}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                    <Button
                      variant="outline" size="sm" className="px-3"
                      title="分享邀請連結" disabled={copying || !invitation.link}
                      onClick={invitation.copyInvitation}
                    >
                      分享邀請連結
                    </Button>
                    {!invitation.link && <Button variant="outline" size="sm" className="px-3" disabled={copying} onClick={() => void invitation.reload()}>重新讀取邀請連結</Button>}
                  </>
                )}
              </div>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-muted-foreground">註冊時間</span>
              <span>{notificationDateLabel(user?.createdAt)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Recipients Redirect */}
      <Card className="border-primary/20 bg-primary/5">
        <CardContent className="pt-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <MapPin className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="font-medium text-sm">收件人管理</p>
                <p className="text-xs text-muted-foreground"><UiText id="copy.95f3f6bb13a3b9d39d8c" fallback={"建立集運單時可快速選用的完整收件人資料（姓名、電話、地址、身分證、統編）"} /></p>
              </div>
            </div>
            <a href="/dashboard/recipients">
              <Button variant="outline" size="sm" className="shrink-0 bg-background">
                前往管理
              </Button>
            </a>
          </div>
        </CardContent>
      </Card>

      {/* LINE Binding */}
      <MemberWarehouseShareCard memberNo={user?.memberNo} memberReady={user?.id === shareScope.accountId} />
      <MemberOnboardingEntry />
      <LineBindingCard />
    </div>
  );
}

// 寄送 Email 專用 draft；外層依 actor/epoch key 重掛，與基本資料表單隔離。
export function InvoiceEmailEditor({ user }: { user: ReturnType<typeof useAuth>["user"] }) {
  const scope = useWHSession();
  const utils = trpc.useUtils();
  const mutation = trpc.auth.updateEmailDirect.useMutation({ retry: false });
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const alive = useRef(false);
  const lifecycle = useRef(0);
  const draftRevision = useRef(0);
  const attempt = useRef<{ email: string; revision: number } | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  useEffect(() => {
    alive.current = true;
    lifecycle.current += 1;
    return () => { alive.current = false; lifecycle.current += 1; };
  }, []);
  const ready = !!user && user.id === scope.accountId && isCurrentWebSession(scope);
  const validEmail = (value: string) => z.string().max(320).email().safeParse(value).success;
  const current = (generation: number) => alive.current && lifecycle.current === generation
    && isCurrentWebSession(scope) && user?.id === scope.accountId;

  const readback = async (generation: number, dispatched: { email: string; revision: number }) => {
    if (!current(generation)) return;
    // Protected, uncached GET with zero write. Never fill another actor's cache.
    const fresh = await utils.client.auth.invoiceEmailProfile.query();
    if (!current(generation)) return;
    if (!fresh || fresh.id !== scope.accountId || fresh.invoiceEmail !== dispatched.email
        || fresh.effectiveInvoiceEmail !== dispatched.email) throw new Error("UNCONFIRMED");
    if (draftRevision.current !== dispatched.revision || attempt.current !== dispatched) return;
    utils.auth.me.setData(undefined, previous => previous?.id === scope.accountId
      ? { ...previous, invoiceEmail: fresh.invoiceEmail, effectiveInvoiceEmail: fresh.effectiveInvoiceEmail }
      : previous);
    attempt.current = null;
    setUnconfirmed(false); setNotice(""); setOpen(false); setEmail(""); setConfirmation("");
    toast.success("發票寄送 Email 已更新");
  };

  const save = async () => {
    if (lock.current || attempt.current || !ready || !alive.current) return;
    const normalized = email.trim().toLowerCase();
    const matching = confirmation.trim().toLowerCase();
    if (!validEmail(normalized) || !validEmail(matching)) {
      setNotice("請輸入有效的發票寄送 Email（最多 320 字元）"); return;
    }
    if (normalized !== matching) { setNotice("兩次輸入的 Email 不一致"); return; }
    lock.current = true; // 同步取得，第一個 await 前阻擋同 tick 雙按。
    const generation = lifecycle.current;
    const dispatched = { email: normalized, revision: draftRevision.current };
    attempt.current = dispatched; // Dispatched ambiguity never permits another POST.
    setUnconfirmed(true);
    setSaving(true); setNotice("");
    try {
      if (!current(generation)) return;
      const result = await mutation.mutateAsync({ email: normalized, confirmEmail: matching });
      if (!current(generation)) return;
      if (!result.success || result.invoiceEmail !== normalized
          || result.effectiveInvoiceEmail !== normalized) throw new Error("UNCONFIRMED");
      await readback(generation, dispatched);
    } catch {
      if (current(generation) && draftRevision.current === dispatched.revision) {
        setNotice("暫時無法確認更新結果，已保留輸入；請重新讀取確認，勿重複送出。");
      }
    } finally {
      lock.current = false;
      if (current(generation)) setSaving(false);
    }
  };
  const recover = async () => {
    if (lock.current || !attempt.current || !ready || !alive.current) return;
    lock.current = true;
    const generation = lifecycle.current;
    const dispatched = attempt.current;
    setSaving(true);
    try { await readback(generation, dispatched); }
    catch { if (current(generation)) setNotice("尚未確認更新結果，已保留輸入；請稍後重新讀取確認，勿重複送出。"); }
    finally { lock.current = false; if (current(generation)) setSaving(false); }
  };
  // GET / late user updates do not replace an open or dirty draft.
  return <div className="space-y-2">
    <Label htmlFor="invoice-email-display">發票寄送 Email</Label>
    <p className="text-xs text-muted-foreground"><UiText id="copy.bcae625aab23efb111c5" fallback={"請填寫常用 Email，電子發票會寄到這裡。"} /></p>
    {!open ? <div className="flex items-center gap-2">
      <Input id="invoice-email-display" value={user?.effectiveInvoiceEmail ?? "尚未設定"} disabled className="bg-muted flex-1" />
      <Button type="button" variant="outline" size="sm" disabled={!ready} onClick={() => {
        if (!ready || lock.current) return;
        draftRevision.current += 1;
        setEmail(user?.effectiveInvoiceEmail ?? ""); setConfirmation(""); setNotice(""); setOpen(true);
      }}>修改</Button>
    </div> : <div className="space-y-2">
      <Label htmlFor="invoice-email-new">新發票寄送 Email</Label>
      <Input id="invoice-email-new" type="email" value={email} autoFocus autoComplete="email" disabled={saving || unconfirmed}
        onChange={event => { if (lock.current || attempt.current) return; draftRevision.current += 1; setEmail(event.target.value); }} />
      <Label htmlFor="invoice-email-confirm">再次輸入以確認</Label>
      <Input id="invoice-email-confirm" type="email" value={confirmation} autoComplete="off" disabled={saving || unconfirmed}
        onChange={event => { if (lock.current || attempt.current) return; draftRevision.current += 1; setConfirmation(event.target.value); }} />
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={!ready || saving || unconfirmed} onClick={() => void save()}>
          {saving && <Loader2 className="h-3 w-3 animate-spin mr-1" />}確認更新
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={saving || unconfirmed} onClick={() => {
          if (lock.current || attempt.current) return;
          draftRevision.current += 1; setOpen(false); setEmail(""); setConfirmation(""); setNotice("");
        }}>取消</Button>
        {unconfirmed && <Button type="button" variant="outline" size="sm" disabled={!ready || saving}
          onClick={() => void recover()}>重新讀取確認</Button>}
      </div>
    </div>}
    {notice && <p role="status" className="text-sm text-destructive">{notice}</p>}
  </div>;
}

// ─── Notifications Tab ───
function NotificationsTab() { return <NotificationChannels />; }

// ─── Security Tab ───
function SecurityTab() {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" ,});
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwError, setPwError] = useState("");

  const changePasswordMutation = trpc.auth.changePassword.useMutation({
    onSuccess: () => {
      toast.success("密碼已成功更新");
      setShowChangePassword(false);
      setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setPwError("");
    },
    onError: e => setPwError(e.message),
  });

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    setPwError("");
    if (pwForm.newPassword.length < 8) {
      setPwError("新密碼長度至少需要 8 個字元");
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwError("兩次輸入的新密碼不一致");
      return;
    }
    changePasswordMutation.mutate({
      currentPassword: pwForm.currentPassword,
      newPassword: pwForm.newPassword,
      confirmPassword: pwForm.confirmPassword,
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            登入安全
          </CardTitle>
          <CardDescription>管理您的帳號安全設定</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 max-w-md">
          <div className="flex items-center justify-between py-3 border-b">
            <div>
              <p className="text-sm font-medium">{t("Email")}</p>
              <p className="text-xs text-muted-foreground">{user?.email ?? "-"}</p>
            </div>
            <CheckCircle2 className="h-4 w-4 text-green-500" />
          </div>
          <div className="flex items-center justify-between py-3 border-b">
            <div>
              <p className="text-sm font-medium">最後登入</p>
              <p className="text-xs text-muted-foreground">
                {notificationDateLabel(user?.lastSignedIn)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Change Password Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5" />
            {t("修改密碼")}
          </CardTitle>
          <CardDescription><UiText id="copy.fe2c6e7fc09a7d235ae0" fallback={"若您記得目前密碼，可在此直接修改"} /></CardDescription>
        </CardHeader>
        <CardContent className="max-w-md">
          {!showChangePassword ? (
            <Button
              variant="outline"
              onClick={() => setShowChangePassword(true)}
              className="gap-2"
            >
              <Lock className="h-4 w-4" />
              {t("修改密碼")}
            </Button>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div className="space-y-2">
                <Label>目前密碼</Label>
                <div className="relative">
                  <Input
                    type={showOld ? "text" : "password"}
                    placeholder="請輸入目前密碼"
                    value={pwForm.currentPassword}
                    onChange={e => setPwForm(f => ({ ...f, currentPassword: e.target.value ,}))}
                    required
                    autoFocus
                    className="pr-10"
                  />
                  <button type="button" onClick={() => setShowOld(!showOld)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showOld ? (<EyeOff className="h-4 w-4" /> ): (<Eye className="h-4 w-4" />)}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label>新密碼</Label>
                <div className="relative">
                  <Input
                    type={showNew ? "text" : "password"}
                    placeholder="請輸入新密碼（至少 8 個字元）"
                    value={pwForm.newPassword}
                    onChange={e => setPwForm(f => ({ ...f, newPassword: e.target.value }))}
                    required
                    className="pr-10"
                  />
                  <button type="button" onClick={() => setShowNew(!showNew)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showNew ? (<EyeOff className="h-4 w-4" /> ): (<Eye className="h-4 w-4" />)}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label>確認新密碼</Label>
                <div className="relative">
                  <Input
                    type={showConfirm ? "text" : "password"}
                    placeholder="請再次輸入新密碼"
                    value={pwForm.confirmPassword}
                    onChange={e => setPwForm(f => ({ ...f, confirmPassword: e.target.value ,}))}
                    required
                    className="pr-10"
                  />
                  <button type="button" onClick={() => setShowConfirm(!showConfirm)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showConfirm ? (<EyeOff className="h-4 w-4" /> ): (<Eye className="h-4 w-4" />)}
                  </button>
                </div>
                {pwForm.confirmPassword && pwForm.newPassword !== pwForm.confirmPassword && (
                  <p className="text-destructive text-xs">密碼不一致</p>
                )}
              </div>

              {pwError && <p className="text-destructive text-sm">{pwError}</p>}

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => { setShowChangePassword(false); setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" ,}); setPwError(""); }}
                >
                  {t("取消")}
                </Button>
                <Button
                  type="submit"
                  disabled={changePasswordMutation.isPending || !pwForm.currentPassword || !pwForm.newPassword || !pwForm.confirmPassword}
                >
                  {changePasswordMutation.isPending && (<Loader2 className="h-4 w-4 animate-spin mr-1" />)}
                  確認更新
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-destructive text-lg">危險區域</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 max-w-md">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">登出帳號</p>
              <p className="text-xs text-muted-foreground">登出目前的登入狀態</p>
            </div>
            <Button variant="outline" size="sm" className="text-destructive border-destructive/30" onClick={() => logout()}>
              {t("登出")}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── LINE Binding Card ───
function LineBindingCard() {
  const lineStatus = trpc.line.getStatus.useQuery();
  const lineLoginUrl = trpc.line.getLoginUrl.useQuery({ origin: window.location.origin ,});
  const [autoLinking, setAutoLinking] = useState(false);
  const utils = trpc.useUtils();

  const unlinkMutation = trpc.line.unlinkAccount.useMutation({
    onSuccess: () => {
      toast.success("已解除 LINE 綁定");
      lineStatus.refetch();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const linkMutation = trpc.line.linkAccount.useMutation({
    onSuccess: (data: any) => {
      toast.success(`LINE 帳號綁定成功！歡迎 ${data.displayName}`);
      lineStatus.refetch();
      utils.auth.me.invalidate();
      setAutoLinking(false);
    },
    onError: (e: any) => {
      toast.error(`LINE 綁定失敗：${e.message}`);
      setAutoLinking(false);
    },
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Handle redirect back from LINE callback
    const lineSuccess = params.get("line_success");
    const lineError = params.get("line_error");
    const lineCode = params.get("line_code"); // legacy fallback
    const lineOrigin = params.get("line_origin");

    if (lineSuccess === "1") {
      // Server-side binding completed successfully
      window.history.replaceState({}, "", window.location.pathname);
      toast.success("LINE 帳號綁定成功，通知可於通知中心查看");
      lineStatus.refetch();
      utils.auth.me.invalidate();
    } else if (lineError) {
      window.history.replaceState({}, "", window.location.pathname);
      const errorMessages: Record<string, string> = {
        already_linked: "此 LINE 帳號已綁定到其他帳號，請先解除綁定再重試",
        invalid_state: "綁定資訊無效，請重新綁定",
        token_failed: "LINE 授權失敗，請重試",
        profile_failed: "無法取得 LINE 個人資料，請重試",
        not_configured: "LINE 綁定暫時無法使用，請聯絡小跑豬客服",
      };
      toast.error(errorMessages[lineError] || "LINE 綁定未完成，請重試或聯絡小跑豬客服");
    } else if (lineCode) {
      // Legacy fallback: server passed code back to frontend
      window.history.replaceState({}, "", window.location.pathname);
      setAutoLinking(true);
      linkMutation.mutate({
        code: lineCode,
        origin: lineOrigin || window.location.origin,
      });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const linked = lineStatus.data?.linked;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-[#06C755]" />
          LINE 帳號綁定
        </CardTitle>
        <CardDescription><UiText id="copy.03a754046586892e3cd4" fallback={"管理 LINE 通知；重要進度請以通知中心與訂單紀錄為準"} /></CardDescription>
      </CardHeader>
      <CardContent>
        {lineStatus.isLoading || autoLinking ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {autoLinking ? "LINE 綁定中，請稍候..." : "載入中..."}
          </div>
        ) : lineStatus.isError ? (
          <div className="space-y-3"><p role="status" className="text-muted-foreground"><UiText id="copy.f0154d64063c7ad4a463" fallback={"暫時無法確認 LINE 綁定狀態，請重新確認。"} /></p><Button variant="outline" onClick={() => lineStatus.refetch()}><UiText id="copy.021cb18877bf2228fee6" fallback={"重新確認 LINE 綁定"} /></Button></div>
        ) : linked ? (
          <div className="space-y-4 max-w-md">
            <div className="flex items-center gap-3 p-3 rounded-lg bg-[#06C755]/10 border border-[#06C755]/20">
              {lineStatus.data?.pictureUrl && (
                <img src={lineStatus.data.pictureUrl} alt="" className="h-10 w-10 rounded-full" />
              )}
              <div className="flex-1">
                <p className="font-medium text-sm">{lineStatus.data?.displayName}</p>
                <p className="text-xs text-muted-foreground">
                  已綁定 · {notificationDateLabel(lineStatus.data?.linkedAt)}
                </p>
              </div>
              <Button
                variant="outline" size="sm"
                onClick={() => {
                  if (confirm("確定要解除 LINE 綁定嗎？解除後將無法收到 LINE 推播通知。")) {
                    unlinkMutation.mutate();
                  }
                }}
                disabled={unlinkMutation.isPending}
                className="text-destructive hover:text-destructive"
              >
                {unlinkMutation.isPending ? (<Loader2 className="h-4 w-4 animate-spin" /> ): (<Unlink className="h-4 w-4 mr-1" />)}
                解除綁定
              </Button>
            </div>
            <p className="text-xs text-muted-foreground"><UiText id="copy.c59c20a855488b9b3645" fallback={"已綁定 LINE。訊息接收仍受 LINE 與通知設定影響，請在通知中心查看完整進度。"} /></p>
          </div>
        ) : (
          <div className="space-y-4 max-w-md">
            <p className="text-sm text-muted-foreground"><UiText id="copy.18e7ec91fa27851c09fa" fallback={"尚未綁定 LINE。綁定後可接收物流提醒；包裹、集運與付款資訊仍可在通知中心查看。"} /></p>
            {lineLoginUrl.data?.configured ? (
              <Button
                onClick={() => {
                  if (lineLoginUrl.data?.url) window.location.href = lineLoginUrl.data.url;
                }}
                className="bg-[#06C755] hover:bg-[#05B04C] text-white"
              >
                <Link2 className="h-4 w-4 mr-1" />
                綁定 LINE 帳號
              </Button>
            ) : (
              <div className="p-3 rounded-lg bg-muted text-sm text-muted-foreground"><UiText id="copy.197a1a07c51baa4000b3" fallback={"LINE 綁定暫時無法使用，請聯絡小跑豬客服。"} /></div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Member Level Badge ───
function MemberLevelBadge() {
  const { user } = useAuth();
  const { data: summary, isLoading, isError ,} = trpc.memberSummary.current.useQuery(undefined, { enabled: !!user });
  const label = isLoading || isError || !summary || summary.levelState === "unknown"
    ? "會員等級待更新"
    : summary.levelState === "default" ? "一般會員" : summary.levelName?.trim() || "會員等級待更新";
  const color = summary?.color && /^#[0-9a-f]{6}$/i.test(summary.color) ? summary.color : BRAND_PALETTE.blue;

  return (
    <span
      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-base sm:text-sm font-medium"
      style={{ backgroundColor: BRAND_PALETTE.blueTint, color }}
    >
      <Crown className="h-4 w-4" aria-hidden="true" />
      {label}
    </span>
  );
}
