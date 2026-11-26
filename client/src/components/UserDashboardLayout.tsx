import { useAuth } from "@/_core/hooks/useAuth";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { getLoginUrl } from "@/const";
import { useIsMobile } from "@/hooks/useMobile";
import {
  Package,
  PackageSearch,
  Truck,
  Wallet,
  PiggyBank,
  Users,
  Bell,
  User,
  Sofa,
  StickyNote,
  LayoutDashboard,
  LogOut,
  PanelLeft,
  Shield,
  Calculator,
  ExternalLink,
  MessageCircle,
  Gift,
  ShoppingBag,
  ShoppingCart,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from "./DashboardLayoutSkeleton";
import { Button } from "./ui/button";

// ─── Language Menu Items ───
function LanguageMenuItems() {
  const { language, setLanguage } = useLanguage();
  return (
    <>
      <DropdownMenuItem
        onClick={() => setLanguage('zh-TW')}
        className={`cursor-pointer ${language === 'zh-TW' ? 'font-semibold text-primary' : ''}`}
      >
        <span className="mr-2 text-sm">繁</span>
        <span>繁體中文</span>
        {language === 'zh-TW' && <span className="ml-auto text-primary">✓</span>}
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() => setLanguage('zh-CN')}
        className={`cursor-pointer ${language === 'zh-CN' ? 'font-semibold text-primary' : ''}`}
      >
        <span className="mr-2 text-sm">简</span>
        <span>简体中文</span>
        {language === 'zh-CN' && <span className="ml-auto text-primary">✓</span>}
      </DropdownMenuItem>
    </>
  );
}

// ─── Login Screen ───
function LoginScreen() {
  const pendingRefCode = typeof window !== "undefined" ? localStorage.getItem("pendingRefCode") || undefined : undefined;
  const { data: lineLoginData } = trpc.public.lineLoginUrl.useQuery({ origin: window.location.origin, refCode: pendingRefCode });

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F6F8FC] px-4 py-8">
      <div className="pointer-events-none absolute -left-24 top-0 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-20 h-80 w-80 rounded-full bg-primary/10 blur-3xl" />
      <div className="relative flex w-full max-w-md flex-col items-center gap-7 rounded-[28px] border border-primary/10 bg-background/95 p-7 shadow-[0_20px_54px_rgba(32,62,170,0.12)] backdrop-blur sm:p-9">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/15 bg-primary/[0.06]"><img src="https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png" alt="小跑豬" className="h-11 w-auto object-contain" /></div>
          <p className="text-[11px] font-bold tracking-[0.16em] text-primary">RUN PIGGY · MEMBER</p>
          <h1 className="text-center text-2xl font-black tracking-tight">
            登入小跑豬
          </h1>
          <p className="text-sm text-muted-foreground text-center max-w-sm">
            請先登入以使用集運服務
          </p>
        </div>
        <div className="flex flex-col gap-3 w-full">
          <Button
            onClick={() => { window.location.href = "/?showLogin=1"; }}
            size="lg"
            className="w-full rounded-xl py-6 font-bold shadow-lg shadow-primary/20"
          >
            登入 / 註冊
          </Button>
          {lineLoginData?.configured && lineLoginData?.url && (
            <>
              <div className="flex items-center gap-3">
                <div className="flex-1 border-t" />
                <span className="text-xs text-muted-foreground">or</span>
                <div className="flex-1 border-t" />
              </div>
              <Button
                variant="outline"
                size="lg"
                className="w-full bg-[#06C755] hover:bg-[#05B04C] text-white border-[#06C755] hover:border-[#05B04C]"
                onClick={() => { window.location.href = lineLoginData.url!; }}
              >
                <MessageCircle className="h-5 w-5 mr-2" />
                使用 LINE 登入
              </Button>
            </>
          )}
        </div>
          <p className="text-center text-xs leading-5 text-muted-foreground">
          登入即表示同意我們的服務條款與隱私政策
        </p>
      </div>
    </div>
  );
}

// ─── Badge Dot Component ───
function BadgeDot({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground leading-none">
      {count > 99 ? "99+" : count}
    </span>
  );
}

const ALL_MENU_ITEMS = [
  { icon: LayoutDashboard, label: "總覽", path: "/dashboard", requiresWallet: false, badgeKey: null },
  { icon: Package, label: "我的包裹", path: "/dashboard/packages", requiresWallet: false, badgeKey: null },
  { icon: PackageSearch, label: "包裹認領", path: "/dashboard/claim-package", requiresWallet: false, badgeKey: null },
  { icon: Truck, label: "集運單", path: "/dashboard/shipments", requiresWallet: false, badgeKey: "shipments" },
  { icon: ShoppingBag, label: "採購商城", path: "/mall", requiresWallet: false, badgeKey: null },
  { icon: ShoppingCart, label: "購物車", path: "/mall/cart", requiresWallet: false, badgeKey: null },
  { icon: Package, label: "商城訂單", path: "/mall/orders", requiresWallet: false, badgeKey: null },
  { icon: Wallet, label: "錢包", path: "/dashboard/wallet", requiresWallet: true, badgeKey: null },
  { icon: PiggyBank, label: "代理訂閱與積分", path: "/dashboard/agent-subscription", requiresWallet: false, badgeKey: null },
  { icon: PiggyBank, label: "代理積分與直推成績", path: "/dashboard/agent-rewards", requiresWallet: false, badgeKey: null },
  { icon: Shield, label: "私有身分與本人銀行", path: "/dashboard/private-verification", requiresWallet: false, badgeKey: null },
  { icon: Gift, label: "邀請有禮", path: "/dashboard/invite-campaign", requiresWallet: false, badgeKey: null },
  { icon: Truck, label: "海快實測報價確認", path: "/dashboard/sea-express-quote", requiresWallet: false, badgeKey: null },
  { icon: Shield, label: "保障服務文件與對帳（未開放）", path: "/dashboard/transport-protection-operations", requiresWallet: false, badgeKey: null },
  { icon: Shield, label: "運輸保障候選（未開放）", path: "/dashboard/transport-protection-candidate", requiresWallet: false, badgeKey: null },
  { icon: Shield, label: "運輸保障草案（未承保）", path: "/dashboard/transport-protection", requiresWallet: false, badgeKey: null },
  { icon: Users, label: "收件人", path: "/dashboard/recipients", requiresWallet: false, badgeKey: null },
  { icon: Sofa, label: "傢俱代購", path: "/dashboard/furniture", requiresWallet: false, badgeKey: null },
  { icon: Bell, label: "通知", path: "/dashboard/notifications", requiresWallet: false, badgeKey: "notifications" },
  { icon: Gift, label: "推薦好友", path: "/dashboard/referral", requiresWallet: false, badgeKey: "referralRewards" },
  { icon: User, label: "個人資料", path: "/dashboard/profile", requiresWallet: false, badgeKey: null },
];

const SIDEBAR_WIDTH_KEY = "piggy-sidebar-width";
const DEFAULT_WIDTH = 260;
const MIN_WIDTH = 200;
const MAX_WIDTH = 400;

export default function UserDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
  });
  const { loading, user } = useAuth();

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, sidebarWidth.toString());
  }, [sidebarWidth]);

  if (loading) {
    return <DashboardLayoutSkeleton />;
  }

  if (!user) {
    return <LoginScreen />;
  }

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": `${sidebarWidth}px`,
        } as CSSProperties
      }
    >
      <UserDashboardContent setSidebarWidth={setSidebarWidth}>
        {children}
      </UserDashboardContent>
    </SidebarProvider>
  );
}

function UserDashboardContent({
  children,
  setSidebarWidth,
}: {
  children: React.ReactNode;
  setSidebarWidth: (w: number) => void;
}) {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const [location, setLocation] = useLocation();
  const { state, toggleSidebar } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();

  // 與 iOS／Android 共用同一份最小化功能旗標，避免各端自行解析完整營運設定。
  const { data: clientFeatures } = trpc.public.clientFeatures.useQuery();
  const walletEnabled = clientFeatures?.walletEnabled === true;
  const furnitureEnabled = clientFeatures?.furnitureEnabled !== false;

  // 紅點提醒計數（每 60 秒刷新一次）
  const { data: badgeCounts } = trpc.notifications.badgeCounts.useQuery(undefined, {
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  // 計算集運單紅點：待付款 + 待審核（憑證已上傳）
  const shipmentBadge = (badgeCounts?.pendingPayment ?? 0) + (badgeCounts?.pendingReview ?? 0);

  const getBadgeCount = (badgeKey: string | null): number => {
    if (!badgeKey || !badgeCounts) return 0;
    switch (badgeKey) {
      case "notifications": return badgeCounts.notifications ?? 0;
      case "shipments": return shipmentBadge;
      case "referralRewards": return badgeCounts.referralRewards ?? 0;
      default: return 0;
    }
  };

  const menuItems = ALL_MENU_ITEMS.filter(item => {
    if (item.requiresWallet && !walletEnabled) return false;
    if (item.path === "/dashboard/furniture" && !furnitureEnabled) return false;
    return true;
  });
  const activeMenuItem = menuItems.find((item) => item.path === location);

  useEffect(() => {
    const disabledRoute = (!walletEnabled && location.startsWith("/dashboard/wallet")) || (!furnitureEnabled && location.startsWith("/dashboard/furniture"));
    if (disabledRoute) setLocation("/dashboard");
  }, [furnitureEnabled, location, setLocation, walletEnabled]);

  useEffect(() => {
    if (isCollapsed) setIsResizing(false);
  }, [isCollapsed]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const sidebarLeft =
        sidebarRef.current?.getBoundingClientRect().left ?? 0;
      const newWidth = e.clientX - sidebarLeft;
      if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) {
        setSidebarWidth(newWidth);
      }
    };
    const handleMouseUp = () => setIsResizing(false);
    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, setSidebarWidth]);

  // 總紅點數（用於行動版 header）
  const totalBadge = (badgeCounts?.notifications ?? 0) + shipmentBadge + (badgeCounts?.referralRewards ?? 0);

  return (
    <>
      <div className="relative" ref={sidebarRef}>
        <Sidebar
          collapsible="icon"
          className="border-r border-primary/10 bg-[#F8FAFF]"
          disableTransition={isResizing}
        >
          <SidebarHeader className="h-16 justify-center border-b border-primary/10">
            <div className="flex items-center gap-3 px-2 transition-all w-full">
              <button
                onClick={toggleSidebar}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-primary/10 focus:outline-none"
                aria-label="Toggle navigation"
              >
                <PanelLeft className="h-4 w-4 text-muted-foreground" />
              </button>
              {!isCollapsed && (
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/[0.08]"><img src="https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png" alt="小跑豬" className="h-6 w-auto object-contain" /></div>
                  <span className="truncate font-black tracking-tight text-primary-dark">
                    小跑豬
                  </span>
                </div>
              )}
            </div>
          </SidebarHeader>

          <SidebarContent className="gap-0">
            <SidebarMenu className="px-2 py-1">
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={() => setLocation("/")}
                  tooltip="運費試算器"
                  className="h-10 rounded-xl bg-primary/[0.08] font-bold text-primary transition-all hover:bg-primary/[0.14]"
                >
                  <Calculator className="h-4 w-4" />
                  <span className="flex items-center gap-1.5">運費試算器 <ExternalLink className="h-3 w-3 opacity-60" /></span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <div className="my-1 mx-2 border-b" />
              {menuItems.map((item) => {
                const isActive = location === item.path;
                const badgeCount = getBadgeCount(item.badgeKey);
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton
                      isActive={isActive}
                      onClick={() => setLocation(item.path)}
                      tooltip={t(item.label)}
                      className={`h-10 rounded-xl font-medium transition-all ${isActive ? "bg-primary text-primary-foreground shadow-md shadow-primary/20 hover:bg-primary" : "hover:bg-primary/[0.08] hover:text-primary"}`}
                    >
                      {/* 圖示 + 收合時的紅點 */}
                      <div className="relative shrink-0">
                        <item.icon
                          className={`h-4 w-4 ${isActive ? "text-primary-foreground" : ""}`}
                        />
                        {isCollapsed && badgeCount > 0 && (
                          <span className="absolute -top-1.5 -right-1.5 h-3.5 min-w-3.5 flex items-center justify-center rounded-full bg-destructive text-[8px] font-bold text-destructive-foreground leading-none px-0.5">
                            {badgeCount > 9 ? "9+" : badgeCount}
                          </span>
                        )}
                      </div>
                      {/* 展開時的文字 + 紅點數字 */}
                      <span className="flex-1">{t(item.label)}</span>
                      {!isCollapsed && <BadgeDot count={badgeCount} />}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarContent>

          <SidebarFooter className="p-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex w-full items-center gap-3 rounded-2xl border border-primary/10 bg-background/80 px-2 py-2 text-left transition-colors hover:bg-primary/[0.06] group-data-[collapsible=icon]:justify-center focus:outline-none">
                  <Avatar className="h-9 w-9 shrink-0 border border-primary/15">
                    <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
                      {user?.name?.charAt(0).toUpperCase() || "U"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0 group-data-[collapsible=icon]:hidden">
                    <p className="text-sm font-medium truncate leading-none">
                      {user?.name || "用戶"}
                    </p>
                    <p className="text-xs text-muted-foreground truncate mt-1.5">
                      {user?.email || ""}
                    </p>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {user?.role === "admin" && (
                  <>
                    <DropdownMenuItem
                      onClick={() => setLocation("/admin")}
                      className="cursor-pointer"
                    >
                      <Shield className="mr-2 h-4 w-4" />
                      <span>管理後台</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem
                  onClick={() => setLocation("/")}
                  className="cursor-pointer"
                >
                  <span>返回首頁</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <LanguageMenuItems />
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={logout}
                  className="cursor-pointer text-destructive focus:text-destructive"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  <span>登出</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarFooter>
        </Sidebar>
        <div
          className={`absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-primary/20 transition-colors ${isCollapsed ? "hidden" : ""}`}
          onMouseDown={() => {
            if (isCollapsed) return;
            setIsResizing(true);
          }}
          style={{ zIndex: 50 }}
        />
      </div>

      <SidebarInset>
        {isMobile && (
          <div className="flex border-b h-14 items-center justify-between bg-background/95 px-2 backdrop-blur sticky top-0 z-40">
            <div className="flex items-center gap-2">
              <div className="relative">
                <SidebarTrigger className="h-9 w-9 rounded-lg bg-background" />
                {totalBadge > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 flex items-center justify-center rounded-full bg-destructive text-[9px] font-bold text-destructive-foreground leading-none px-0.5 pointer-events-none">
                    {totalBadge > 99 ? "99+" : totalBadge}
                  </span>
                )}
              </div>
              <span className="tracking-tight text-foreground">
                {t(activeMenuItem?.label ?? "選單")}
              </span>
            </div>
            <LanguageSwitcher variant="compact" />
          </div>
        )}
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </SidebarInset>
    </>
  );
}
