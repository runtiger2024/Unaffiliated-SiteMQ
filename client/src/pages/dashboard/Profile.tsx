import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
import { useState, useEffect } from "react";
import { toast } from "sonner";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import { BRAND_ASSETS, BRAND_PALETTE } from "@shared/brandVisuals";
import { notificationDateLabel } from "@/lib/notificationDisplay";

export default function Profile() {
  return <UserDashboardLayout><ProfileContent /></UserDashboardLayout>;
}

function ProfileContent() {
  const { t } = useLanguage();
  return (
    <div className="space-y-6 [&_button]:min-h-12 [&_button]:text-base sm:[&_button]:min-h-9 sm:[&_button]:text-sm [&_input]:text-base [&_p]:text-base sm:[&_p]:text-sm [&_span]:text-base sm:[&_span]:text-sm">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">個人設定</h1>
        <p className="text-muted-foreground">管理您的帳號資訊和偏好設定</p>
      </div>

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList className="grid w-full grid-cols-3 max-w-md">
          <TabsTrigger value="profile" className="gap-1.5">
            <User className="h-3.5 w-3.5" />
            <span>基本資料</span>
          </TabsTrigger>
          <TabsTrigger value="notifications" className="gap-1.5">
            <Bell className="h-3.5 w-3.5" />
            <span>通知設定</span>
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-1.5">
            <Shield className="h-3.5 w-3.5" />
            <span>安全設定</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile"><BasicProfileTab /></TabsContent>
        <TabsContent value="notifications"><NotificationsTab /></TabsContent>
        <TabsContent value="security"><SecurityTab /></TabsContent>
      </Tabs>
    </div>
  );
}

// ─── Basic Profile Tab ───
function BasicProfileTab() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const [copying, setCopying] = useState(false);
  const copyText = async (value: string | null | undefined, success: string) => {
    if (!value || copying) return;
    setCopying(true);
    try { await navigator.clipboard.writeText(value); toast.success(success); }
    catch { toast.error("無法複製，請長按或選取內容複製。"); }
    finally { setCopying(false); }
  };
  // Email 直接更新（兩次確認）
  const [showEmailEdit, setShowEmailEdit] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const updateEmailDirectMut = trpc.auth.updateEmailDirect.useMutation({
    onSuccess: (data) => {
      toast.success(`Email 已更新為 ${data.email}`);
      utils.auth.me.invalidate();
      setShowEmailEdit(false);
      setNewEmail(""); setConfirmEmail("");
    },
    onError: (e: any) => toast.error(e.message),
  });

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
        name: (user).name ?? "",
        phone: (user).phone ?? "",
        defaultAddress: (user).defaultAddress ?? "",
        defaultTaxId: (user).defaultTaxId ?? "",
        defaultInvoiceTitle: (user).defaultInvoiceTitle ?? "",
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
          <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
            <div>
              <Label>{t("Email")}</Label>
              {!showEmailEdit ? (
                <div className="flex items-center gap-2 mt-1.5">
                  <Input value={user?.email ?? "尚未設定"} disabled className="bg-muted flex-1" />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 text-xs h-9 bg-background"
                    onClick={() => { setNewEmail(user?.email ?? ""); setConfirmEmail(""); setShowEmailEdit(true); }}
                  >
                    修改
                  </Button>
                </div>
              ) : (
                <div className="mt-1.5 space-y-2">
                  <Input
                    type="email"
                    placeholder="輸入新 Email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    autoFocus
                  />
                  <Input
                    type="email"
                    placeholder="再次輸入新 Email 以確認"
                    value={confirmEmail}
                    onChange={(e) => setConfirmEmail(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="flex-1"
                      disabled={updateEmailDirectMut.isPending}
                      onClick={() => updateEmailDirectMut.mutate({ email: newEmail, confirmEmail })}
                    >
                      {updateEmailDirectMut.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                      確認更新
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => { setShowEmailEdit(false); setNewEmail(""); setConfirmEmail(""); }}
                    >
                      {t("取消")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <div>
              <Label>{t("姓名")} <span className="text-destructive">*</span></Label>
              <Input
                value={form.name}
                onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                placeholder="請輸入真實姓名（用於收件）"
              />
            </div>
            <div>
              <Label>{t("電話")}</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm(f => ({ ...f, phone: e.target.value }))}
                placeholder="例：0912-345-678"
              />
            </div>
            <div>
              <Label>預設收件地址</Label>
              <Input
                value={form.defaultAddress}
                onChange={(e) => setForm(f => ({ ...f, defaultAddress: e.target.value }))}
                placeholder="建立集運單時自動帶入此地址"
              />
            </div>

            <Separator />

            <div>
              <Label className="flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" />
                發票資訊
              </Label>
              <p className="text-xs text-muted-foreground mb-3">僅企業客戶需要填寫；自然人請保留空白。建立集運單時可再個別確認或修改。</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>公司統一編號</Label>
                <Input
                  value={form.defaultTaxId}
                  onChange={(e) => setForm(f => ({ ...f, defaultTaxId: e.target.value }))}
                  placeholder="8 碼（企業選填）"
                  inputMode="numeric"
                  maxLength={8}
                />
              </div>
              <div>
                <Label>公司發票抬頭</Label>
                <Input
                  value={form.defaultInvoiceTitle}
                  onChange={(e) => setForm(f => ({ ...f, defaultInvoiceTitle: e.target.value }))}
                  placeholder="企業選填"
                />
              </div>
            </div>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              <Save className="h-4 w-4 mr-1" />儲存變更
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Account Info */}
      <Card style={{ borderColor: BRAND_PALETTE.border, backgroundColor: BRAND_PALETTE.creamSoft }}>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-3"><img src={BRAND_ASSETS.logo} alt="小跑豬" className="h-12 w-12 object-contain" onError={(event) => { event.currentTarget.hidden = true; }} />我的會員卡</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 text-base sm:text-sm max-w-lg">
            <div className="flex justify-between py-2 border-b">
              <span className="text-muted-foreground">{t("會員編號")}</span>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-primary text-base">{user?.memberNo || "待更新"}</span>
                {(user)?.memberNo && (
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
                <span className="font-mono">{(user)?.memberNo || (user)?.referralCode || "-"}</span>
                <span className="text-xs text-muted-foreground">(即會員編號)</span>
                {((user)?.memberNo || (user)?.referralCode) && (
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
                      title="複製邀請連結" disabled={copying}
                      onClick={() => {
                        const code = (user).memberNo || (user).referralCode;
                        if (code) void copyText(`${window.location.origin}/?ref=${encodeURIComponent(code)}`, "邀請連結已複製，可分享給好友");
                      }}
                    >
                      複製邀請連結
                    </Button>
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
                <p className="text-xs text-muted-foreground">建立集運單時可快速選用的完整收件人資料（姓名、電話、地址、身分證、統編）</p>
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
      <LineBindingCard />
    </div>
  );
}

// ─── Notifications Tab ───
const DEFAULT_PREFS = {
  emailPackageArrival: true,
  emailShipmentUpdate: true,
  emailPaymentReminder: true,
  emailPromotion: false,
  linePackageArrival: true,
  lineShipmentUpdate: true,
  linePaymentReminder: true,
  linePromotion: false,
};

function NotificationsTab() {
  const { user } = useAuth();
  const utils = trpc.useUtils();
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Load prefs from user data on mount
  useEffect(() => {
    if (user?.notificationPrefs) {
      const savedPrefs = user.notificationPrefs as unknown as Record<string, boolean>;
      setPrefs({ ...DEFAULT_PREFS, ...savedPrefs });
    }
  }, [user?.id]);

  const updateProfileMutation = trpc.auth.updateProfile.useMutation({
    onSuccess: () => {
      utils.auth.me.invalidate();
      toast.success("通知偏好已儲存");
      setIsDirty(false);
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => setSaving(false),
  });

  const toggle = (key: keyof typeof prefs) => {
    setPrefs(p => ({ ...p, [key]: !p[key] }));
    setIsDirty(true);
  };

  const handleSave = () => {
    setSaving(true);
    updateProfileMutation.mutate({ notificationPrefs: prefs });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Email 通知
          </CardTitle>
          <CardDescription>選擇您想透過 Email 接收的通知類型</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <NotifRow
            label="包裹到貨通知"
            desc="當您的包裹到達倉庫時通知"
            checked={prefs.emailPackageArrival}
            onChange={() => toggle("emailPackageArrival")}
          />
          <NotifRow
            label="集運單狀態更新"
            desc="集運單出貨、到港、配送中等狀態變更"
            checked={prefs.emailShipmentUpdate}
            onChange={() => toggle("emailShipmentUpdate")}
          />
          <NotifRow
            label="付款提醒"
            desc="集運單待付款、轉帳確認等提醒"
            checked={prefs.emailPaymentReminder}
            onChange={() => toggle("emailPaymentReminder")}
          />
          <NotifRow
            label="優惠活動"
            desc="最新優惠、折扣碼和活動通知"
            checked={prefs.emailPromotion}
            onChange={() => toggle("emailPromotion")}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-[#06C755]" />
            LINE 推播通知
          </CardTitle>
          <CardDescription>選擇您想透過 LINE 接收的通知類型（需先綁定 LINE 帳號）</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <NotifRow
            label="包裹到貨通知"
            desc="當您的包裹到達倉庫時透過 LINE 通知"
            checked={prefs.linePackageArrival}
            onChange={() => toggle("linePackageArrival")}
          />
          <NotifRow
            label="集運單狀態更新"
            desc="集運單出貨、到港、配送中等狀態變更"
            checked={prefs.lineShipmentUpdate}
            onChange={() => toggle("lineShipmentUpdate")}
          />
          <NotifRow
            label="付款提醒"
            desc="集運單待付款、轉帳確認等提醒"
            checked={prefs.linePaymentReminder}
            onChange={() => toggle("linePaymentReminder")}
          />
          <NotifRow
            label="優惠活動"
            desc="最新優惠、折扣碼和活動通知"
            checked={prefs.linePromotion}
            onChange={() => toggle("linePromotion")}
          />
        </CardContent>
      </Card>

      {isDirty && (
        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />儲存中...</> : <><Save className="h-4 w-4 mr-2" />儲存通知設定</>}
          </Button>
        </div>
      )}
    </div>
  );
}

function NotifRow({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: () => void }) {
  return (
    <div className="flex items-center justify-between py-2">
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{desc}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

// ─── Security Tab ───
function SecurityTab() {
  const { t } = useLanguage();
  const { user, logout } = useAuth();
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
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
    onError: (e) => setPwError(e.message),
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
          <CardDescription>若您記得目前密碼，可在此直接修改</CardDescription>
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
                    onChange={(e) => setPwForm(f => ({ ...f, currentPassword: e.target.value }))}
                    required
                    autoFocus
                    className="pr-10"
                  />
                  <button type="button" onClick={() => setShowOld(!showOld)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showOld ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label>新密碼</Label>
                <div className="relative">
                  <Input
                    type={showNew ? "text" : "password"}
                    placeholder="請輸入新密碼（至少6個字元）"
                    value={pwForm.newPassword}
                    onChange={(e) => setPwForm(f => ({ ...f, newPassword: e.target.value }))}
                    required
                    className="pr-10"
                  />
                  <button type="button" onClick={() => setShowNew(!showNew)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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
                    onChange={(e) => setPwForm(f => ({ ...f, confirmPassword: e.target.value }))}
                    required
                    className="pr-10"
                  />
                  <button type="button" onClick={() => setShowConfirm(!showConfirm)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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
                  onClick={() => { setShowChangePassword(false); setPwForm({ currentPassword: "", newPassword: "", confirmPassword: "" }); setPwError(""); }}
                >
                  {t("取消")}
                </Button>
                <Button
                  type="submit"
                  disabled={changePasswordMutation.isPending || !pwForm.currentPassword || !pwForm.newPassword || !pwForm.confirmPassword}
                >
                  {changePasswordMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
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
  const lineLoginUrl = trpc.line.getLoginUrl.useQuery({ origin: window.location.origin });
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
        invalid_state: "綁定誊息無效，請重新進行綁定",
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
        <CardDescription>管理 LINE 通知；重要進度請以通知中心與訂單紀錄為準</CardDescription>
      </CardHeader>
      <CardContent>
        {(lineStatus.isLoading || autoLinking) ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {autoLinking ? "LINE 綁定中，請稍候..." : "載入中..."}
          </div>
        ) : lineStatus.isError ? (
          <div className="space-y-3"><p role="status" className="text-muted-foreground">暫時無法確認 LINE 綁定狀態，請重新確認。</p><Button variant="outline" onClick={() => lineStatus.refetch()}>重新確認 LINE 綁定</Button></div>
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
                {unlinkMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4 mr-1" />}
                解除綁定
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              已綁定 LINE。訊息接收仍受 LINE 與通知設定影響，請在通知中心查看完整進度。
            </p>
          </div>
        ) : (
          <div className="space-y-4 max-w-md">
            <p className="text-sm text-muted-foreground">
              尚未綁定 LINE。綁定後可接收物流提醒；包裹、集運與付款資訊仍可在通知中心查看。
            </p>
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
              <div className="p-3 rounded-lg bg-muted text-sm text-muted-foreground">
                LINE 綁定暫時無法使用，請聯絡小跑豬客服。
              </div>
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
  const { data: summary, isLoading, isError } = trpc.memberSummary.current.useQuery(undefined, { enabled: !!user });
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
