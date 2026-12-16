import { UiText } from "@/components/UiText";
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
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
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
import { trpc } from "@/lib/trpc";
import { hasPermission, type PermissionModule } from "../../../shared/permissions";
import { useMemo } from "react";
import {
  Package,
  Truck,
  Wallet,
  PiggyBank,
  Users,
  Settings,
  Newspaper,
  Sofa,
  StickyNote,
  LayoutDashboard,
  LogOut,
  PanelLeft,
  ArrowLeft,
  ClipboardList,
  PackageSearch,
  DollarSign,
  MessageCircle,
  Send,
  FileText,
  Wrench,
  CreditCard,
  ArrowLeftRight,
  Gift,
  Receipt,
  Crown,
  ShieldCheck,
  PackagePlus,
  Puzzle,
  ScanLine,
  Search,
  Link2,
  ShoppingBag,
  Warehouse,
} from "lucide-react";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from "./DashboardLayoutSkeleton";
import { Button } from "./ui/button";
import { ChevronDown } from "lucide-react";
import { ADMIN_MENU_GROUPS, adminSidebarKey } from "@/lib/adminSidebarMemory";
import { adminNavigationMatches, groupAdminNavigation } from "@/lib/adminNavigationV22";
import { useAdminSidebarMemory } from "@/hooks/useAdminSidebarMemory";
import { AgentPendingBadge } from "@/components/agentSubscription/PendingBadge";
import ManagementPasswordLogin from "./ManagementPasswordLogin";
import ManagementLineLogin from "./ManagementLineLogin";
import { coinReviewPath, coinReviewGroupFromHash } from "@/lib/coinAdminReview";

export const menuItems = [
  { icon: LayoutDashboard, label: "管理總覽", path: "/admin", perm: "dashboard" },
  { icon: Package, label: "包裹管理", path: "/admin/packages", perm: "packages" },
  { icon: Truck, label: "集運單管理", path: "/admin/shipments", perm: "shipments" },
  { icon: Puzzle, label: "附加服務項目", path: "/admin/service-items", perm: "shipments" },
  { icon: Users, label: "用戶管理", path: "/admin/users", perm: "users" },
  { icon: Wallet, label: "錢包管理", path: "/admin/wallet", perm: "wallet" },
  { icon: PiggyBank, label: "星星老闆訂閱方案與審核", path: "/admin/agent-subscriptions", perm: "settings" },
  { icon: PiggyBank, label: "星星老闆回饋與提領管理", path: "/admin/agent-rewards", perm: "settings" },
  { icon: ShieldCheck, label: "私有身分／銀行／稅務", path: "/admin/private-verification", perm: "settings" },
  { icon: Gift, label: "邀請有禮活動", path: "/admin/invite-campaigns", perm: "settings" },
  { icon: Warehouse, label: "開箱驗貨與海快報價", path: "/admin/warehouse-operations", perm: "shipments" },
  { icon: Sofa, label: "傢俱訂單", path: "/admin/furniture", perm: "furniture" },
  { icon: FileText, label: "網頁內容", path: "/admin/static-content", perm: "settings" },
  { icon: ShoppingBag, label: "商城商品與開關", path: "/admin/mall/products", perm: "mall_products" },
  { icon: ClipboardList, label: "商城訂單與核款", path: "/admin/mall/orders", perm: "mall_orders" },
  { icon: Newspaper, label: "公告與新聞", path: "/admin/news", perm: "news" },
  { icon: FileText, label: "FAQ 常見問題", path: "/admin/faq", perm: "faq" },
  { icon: Send, label: "LINE 推播", path: "/admin/line-broadcast", perm: "line_broadcast" },
  { icon: FileText, label: "商城與物流對帳", path: "/admin/reconciliation", perm: "mall_orders" },
  { icon: CreditCard, label: "金流渠道設定", path: "/admin/ecpay-settings", perm: "ecpay_settings" },
  { icon: Warehouse, label: "倉庫資料", path: "/admin/warehouses", perm: "warehouses" },
  { icon: DollarSign, label: "費率管理", path: "/admin/rates", perm: "rates" },
  { icon: PackageSearch, label: "無人認領", path: "/admin/unclaimed", perm: "unclaimed" },
  { icon: ClipboardList, label: "活動日誌", path: "/admin/logs", perm: "logs" },
  { icon: MessageCircle, label: "LINE 管理", path: "/admin/line-settings", perm: "line_settings" },
  { icon: Receipt, label: "發票管理", path: "/admin/invoices", perm: "invoices" },
  { icon: CreditCard, label: "退款審核與原結果核對", path: "/admin/payment-refund-completion", perm: "payments" },
  { icon: CreditCard, label: "付款管理", path: "/admin/payments", perm: "payments" },
  { icon: ArrowLeftRight, label: "轉帳對帳", path: "/admin/transfers", perm: "transfers" },
  { icon: Gift, label: "推薦獎勵", path: "/admin/referrals", perm: "referrals" },
  { icon: FileText, label: "發票設定", path: "/admin/invoice-settings", perm: "invoice_settings" },
  { icon: PiggyBank, label: "小豬幣活動與推廣", path: "/admin/piggy-coins", perm: "settings" },
  { icon: ClipboardList, label: "推廣活動審核", path: coinReviewPath("activities"), perm: "settings" },
  { icon: ClipboardList, label: "推廣大使申請審核", path: coinReviewPath("ambassador"), perm: "settings" },
  { icon: Crown, label: "會員等級與商業會員", path: "/admin/member-levels", perm: "member_levels" },
  { icon: ShieldCheck, label: "角色權限", path: "/admin/roles", perm: "roles" },
  { icon: Settings, label: "系統設定", path: "/admin/settings", perm: "settings" },
  { icon: ScanLine, label: "到貨入庫", path: "/admin/warehouse-scan", perm: "warehouse_scan" },
  { icon: Search, label: "倉庫查件", path: "/admin/warehouse-find", perm: "warehouse_find" },
  { icon: Link2, label: "商品連結一覽", path: "/admin/product-links", perm: "packages" },
];

// 僅封存導覽入口；歷史路徑與紀錄仍保留。
const archivedAdminPaths = new Set(["/admin/agent-subscriptions", "/admin/agent-rewards", "/admin/private-verification", "/admin/invite-campaigns", "/admin/furniture", "/admin/notes", "/admin/referrals"]);
const strictAdminPaths = new Set(["/admin/payment-refund-completion", "/admin/transport-protection-operations", "/admin/agent-subscriptions", "/admin/agent-rewards", "/admin/private-verification", "/admin/invite-campaigns", "/admin/transport-protection", "/admin/transport-protection-candidate"]);

export default function AdminDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarWidth, setSidebarWidth] = useState(260);
  const { loading, user } = useAuth();

  if (loading) {
    return <DashboardLayoutSkeleton />;
  }

  if (!user) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F6F8FC] px-4 py-8">
        <div className="pointer-events-none absolute -left-24 top-0 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex w-full max-w-md flex-col items-center gap-6 rounded-[28px] border border-primary/10 bg-background/95 p-8 shadow-[0_20px_54px_rgba(32,62,170,0.12)] backdrop-blur">
          <LanguageSwitcher variant="compact" className="absolute right-3 top-3" />
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/15 bg-primary/[0.06]"><ShieldCheck className="h-7 w-7 text-primary" /></div>
          <div className="text-center"><p className="text-[11px] font-bold tracking-[0.16em] text-primary">RUN PIGGY · ADMIN</p><h1 className="mt-2 text-2xl font-black">請先登入管理後台</h1><p className="mt-2 text-sm leading-6 text-muted-foreground"><UiText id="copy.fd41de733074f7f126a4" fallback={"登入後將依帳號職務顯示可操作的管理模組。"} /></p></div>
          <ManagementPasswordLogin />
          <ManagementLineLogin />
        </div>
      </div>
    );
  }

  // Role check moved to AdminDashboardContent where we have permissions data
  // Users with admin role assignments can also access the admin panel

  return (
    <SidebarProvider
      style={{ "--sidebar-width": `${sidebarWidth}px` } as CSSProperties}
    >
      <AdminDashboardContent key={user.id} setSidebarWidth={setSidebarWidth}>
        {children}
      </AdminDashboardContent>
    </SidebarProvider>
  );
}

function AdminDashboardContent({
  children,
  setSidebarWidth,
}: {
  children: React.ReactNode;
  setSidebarWidth: (w: number) => void;
}) {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const [location, setLocation] = useLocation();
  const [reviewHash, setReviewHash] = useState(() => window.location.hash);
  useEffect(() => {
    const sync = () => setReviewHash(window.location.hash);
    const events = ["hashchange", "popstate", "pushState", "replaceState"];
    events.forEach(event => window.addEventListener(event, sync));
    return () => events.forEach(event => window.removeEventListener(event, sync));
  }, []);
  const reviewGroup = coinReviewGroupFromHash(reviewHash);
  const activeLocation = location === "/admin/piggy-coins" && reviewGroup ? coinReviewPath(reviewGroup) : location;
  const { state, toggleSidebar, openMobile } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [isResizing, setIsResizing] = useState(false);
  const [menuSearch, setMenuSearch] = useState("");
  const sidebarRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();

  // Fetch user permissions for sidebar filtering
  const { data: permissions, isLoading: permLoading, isError: permError } = trpc.adminRoles.myPermissions.useQuery(undefined, {
    retry: 2,
  });
  // Fetch ecpayEnabled and furnitureEnabled from feature_config
  const { data: featureConfigSetting } = trpc.public.setting.useQuery({ key: "feature_config" });
  const { ecpayEnabled, furnitureEnabled } = useMemo(() => {
    try {
      const raw = (featureConfigSetting)?.value;
      const cfg = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : {};
      return { ecpayEnabled: cfg?.ecpayEnabled !== false, furnitureEnabled: cfg?.furnitureEnabled !== false };
    } catch { return { ecpayEnabled: true, furnitureEnabled: true }; }
  }, [featureConfigSetting]);
  const filteredMenuItems = useMemo(() => {
    if (permLoading) return []; // Show nothing while loading
    // super_admin sees all items
    if (permissions && permissions.includes('super_admin')) {
      return menuItems.filter(item =>
        !archivedAdminPaths.has(item.path) &&
        (!(strictAdminPaths.has(item.path) || item.path.split("#")[0] === "/admin/piggy-coins") || user?.role === "admin") &&
        (item.path !== '/admin/furniture' || furnitureEnabled)
      );
    }
    // No permissions assigned: show empty sidebar (no access)
    if (!permissions || permissions.length === 0) return [];
    // Role-based: show only permitted items
    return menuItems.filter(item =>
      !archivedAdminPaths.has(item.path) &&
      (item.path.split("#")[0] === "/admin/piggy-coins" ? user?.role === "admin" :
        strictAdminPaths.has(item.path) ? user?.role === "admin" :
        item.path === "/admin/warehouse-operations" ? hasPermission(permissions, "warehouse_scan") || hasPermission(permissions, "shipments") :
        hasPermission(permissions, item.perm as PermissionModule)) &&
      (item.path !== '/admin/furniture' || furnitureEnabled)
    );
  }, [permissions, permLoading, furnitureEnabled, user?.role]);
  // Fetch badge counts for sidebar red dots
  const { data: badgeCounts } = trpc.admin.badgeCounts.useQuery(undefined, {
    refetchInterval: 30000, // Refresh every 30 seconds
    retry: 1,
    enabled: filteredMenuItems.length > 0, // Only fetch when sidebar has items
  });
  const badgeMap = useMemo((): Record<string, number> => {
    if (!badgeCounts) return {} as Record<string, number>;
    const bc: any = badgeCounts;
    return {
      "/admin/packages": Number(bc.packages || 0),
      // Show total AWAITING_REVIEW shipments (new applications + those with proof)
      "/admin/shipments": Number(bc.shipments || 0),
      // Show payment proof pending count on transfers page
      "/admin/transfers": Number(bc.transfers || 0) + Number(bc.shipmentsWithProof || 0),
      "/admin/wallet": Number(bc.transactions || 0),
      "/admin/payments": Number(bc.payments || 0),
      "/admin/furniture": Number(bc.furnitureOrders || 0),
      // PENDING_INFO + PENDING_REVIEW 包裹數量（客戶已認領待處理）
      "/admin/unclaimed": Number(bc.pendingReview || 0),
    };
  }, [badgeCounts]);
  const activeMenuItem = filteredMenuItems.find((item) => item.path === activeLocation);
  const menuGroups = groupAdminNavigation(filteredMenuItems.filter(item => adminNavigationMatches(item, menuSearch)));
  const activeGroup = activeMenuItem ? ADMIN_MENU_GROUPS.find(group => (group.paths as readonly string[]).includes(location)) : undefined;
  const quickPaths = ["/admin/packages", "/admin/shipments", "/admin/warehouse-scan", "/admin/transfers", "/admin/mall/orders", "/admin/member-levels"];
  const quickItems = quickPaths.flatMap(path => filteredMenuItems.filter(item => item.path === path));
  const sidebarMemory = useAdminSidebarMemory(adminSidebarKey(user?.id, user?.role), !permLoading && !permError && filteredMenuItems.length > 0, isCollapsed, openMobile);

  // Show access denied only if API returned successfully but with empty permissions
  // and user is not admin role and not owner.
  const hasNoAccess = !permLoading && !permError && permissions && permissions.length === 0 && user?.role !== 'admin';

  useEffect(() => {
    if (isCollapsed) setIsResizing(false);
  }, [isCollapsed]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const left = sidebarRef.current?.getBoundingClientRect().left ?? 0;
      const w = e.clientX - left;
      if (w >= 200 && w <= 400) setSidebarWidth(w);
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

  if (hasNoAccess) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8FC] px-4 py-8">
        <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-[28px] border border-amber-200 bg-background p-8 text-center shadow-sm">
          <LanguageSwitcher variant="compact" className="self-end" />
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100"><ShieldCheck className="h-7 w-7 text-amber-700" /></div>
          <h1 className="text-2xl font-black text-foreground">尚未取得管理權限</h1>
          <p className="leading-6 text-muted-foreground"><UiText id="copy.19094642e7dd21654577" fallback={"此帳號沒有被指派可使用的管理模組。請聯絡系統管理員協助設定職務。"} /></p>
          <Button className="mt-2 rounded-xl px-6 font-bold" onClick={() => (window.location.href = "/dashboard")}>返回會員控制中心</Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="relative" ref={sidebarRef}>
        <Sidebar
          collapsible="icon"
          className="border-r border-primary/10 bg-[#F8FAFF]"
          disableTransition={isResizing}
        >
          <SidebarHeader className="shrink-0 justify-center gap-4 border-b border-primary/10 px-3 py-4">
            <div className="flex items-center gap-3 px-2 transition-all w-full">
              <button
                onClick={toggleSidebar}
                aria-label="收合管理選單"
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-primary/10 focus-visible:ring-2"
              >
                <PanelLeft className="h-4 w-4 text-muted-foreground" />
              </button>
              {!isCollapsed && (
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/[0.08]"><img src="/assets/major-v22/admin-pig.png" alt="小跑豬" className="h-6 w-auto object-contain" /></div>
                  <div className="min-w-0"><span className="block font-bold tracking-tight text-primary">小跑豬管理</span><span className="block text-xs font-normal text-muted-foreground">營運工作台</span></div>
                </div>
              )}
            </div>
            {!isCollapsed && <label className="relative block">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
              <input type="search" aria-label="搜尋管理功能" placeholder="搜尋功能或關鍵字" value={menuSearch} onChange={event => setMenuSearch(event.target.value)} className="min-h-11 w-full min-w-0 rounded-xl border border-blue-200 bg-white py-2 pl-9 pr-3 text-sm font-normal outline-none focus:ring-2 focus:ring-primary/30" />
            </label>}
          </SidebarHeader>

          <SidebarContent ref={sidebarMemory.contentRef} onScroll={sidebarMemory.persistScroll} className="gap-0">
            {permLoading ? <p className="px-4 py-3 text-sm text-muted-foreground" role="status">正在載入管理選單…</p> : permError ? <div className="px-3 py-3" role="alert"><p className="text-sm leading-6 text-muted-foreground">暫時無法確認管理權限，請重新載入。</p></div> : null}
            {!permLoading && !permError && menuSearch.trim() && !menuGroups.some(group => group.items.length) && <p role="status" className="px-4 py-3 text-sm font-normal text-muted-foreground"><UiText id="copy.f9a9d50c80330e9eb18b" fallback={"沒有符合的已授權管理功能"} /></p>}
            {menuGroups.filter(group => group.items.length > 0).map(group => <SidebarGroup key={group.id} className="shrink-0 py-2">
              {!isCollapsed && <button type="button" aria-expanded={!!menuSearch.trim() || sidebarMemory.collapsed[group.id] !== true} aria-controls={'admin-menu-' + group.id} onClick={() => sidebarMemory.toggle(group.id)} className={'mx-1 flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 text-sm font-bold focus-visible:ring-2 ' + group.color}>{t(group.title)}<ChevronDown aria-hidden="true" className={'h-4 w-4 transition-transform ' + (!menuSearch.trim() && sidebarMemory.collapsed[group.id] === true ? '-rotate-90' : '')} /></button>}
              <SidebarGroupContent id={'admin-menu-' + group.id} hidden={!isCollapsed && !menuSearch.trim() && sidebarMemory.collapsed[group.id] === true}>
              <SidebarMenu className="py-1">
              {group.items.map((item) => {
                const isActive = activeLocation === item.path;
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton
                      isActive={isActive}
                      onClick={() => { sidebarMemory.persistScroll(); setLocation(item.path); }}
                      tooltip={t(item.label)}
                      aria-label={t(item.label)}
                      className={`h-auto min-h-11 items-start rounded-xl py-2.5 font-normal transition-all ${group.mall ? isActive ? "bg-[#F6D76B] text-[#3C321D] shadow-sm hover:bg-[#EFC952]" : "text-[#5D4A16] hover:bg-[#FFF1B8]" : isActive ? "bg-primary text-primary-foreground shadow-md shadow-primary/20 hover:bg-primary" : "hover:bg-primary/[0.08] hover:text-primary"}`}
                    >
                      <div className="relative shrink-0 pt-0.5">
                        <item.icon
                          className={`h-4 w-4 ${isActive && !group.mall ? "text-primary-foreground" : ""}`}
                        />
                        {(badgeMap[item.path] ?? 0) > 0 && isCollapsed && (
                          <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                            {badgeMap[item.path] > 99 ? "99+" : badgeMap[item.path]}
                          </span>
                        )}
                      </div>
                      <span className="min-w-0 flex-1 whitespace-normal break-words leading-6">{t(item.label)}</span>
                      {item.path === "/admin/agent-subscriptions" && <AgentPendingBadge key={`${user?.id}:${user?.role}`} collapsed={isCollapsed} />}
                      {(badgeMap[item.path] ?? 0) > 0 && !isCollapsed && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold flex items-center justify-center">
                          {badgeMap[item.path] > 99 ? "99+" : badgeMap[item.path]}
                        </span>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
              </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>)}
          </SidebarContent>

          <SidebarFooter className="p-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex w-full items-center gap-3 rounded-2xl border border-primary/10 bg-background/80 px-2 py-2 text-left transition-colors hover:bg-primary/[0.06] group-data-[collapsible=icon]:justify-center focus:outline-none">
                  <Avatar className="h-9 w-9 shrink-0 border border-primary/15">
                    <AvatarFallback data-language-skip="" className="bg-primary/10 text-xs font-bold text-primary">
                      {user?.name?.charAt(0).toUpperCase() || "A"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0 group-data-[collapsible=icon]:hidden">
                    <p data-language-skip={user?.name ? "" : undefined} className="text-sm font-medium truncate leading-none">
                      {user?.name || "管理員"}
                    </p>
                    <p className="text-xs text-muted-foreground truncate mt-1.5">
                      Admin
                    </p>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onClick={() => setLocation("/dashboard")}
                  className="cursor-pointer"
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  <span>返回用戶面板</span>
                </DropdownMenuItem>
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

      <SidebarInset className="min-w-0 bg-gradient-to-b from-[#EAF4FF] via-[#F7FAFF] to-white">
        <div className="sticky top-0 z-40 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-primary/10 bg-white/95 px-4 py-3 backdrop-blur-xl">
          <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-3">
            {isMobile && <SidebarTrigger aria-label="開啟管理選單" className="h-11 min-w-11 shrink-0 rounded-xl bg-primary/[0.06] text-primary" />}
            <div className="min-w-0"><p className="text-xs font-normal leading-5 text-muted-foreground">管理後台 / {activeGroup?.title ?? "管理功能"}</p><span className="block break-words font-bold leading-6 tracking-tight text-foreground">{activeMenuItem?.label ?? "管理"}</span></div>
          </div>
          <LanguageSwitcher variant="compact" />
        </div>
        <main data-testid="admin-workspace-v22" className="min-w-0 flex-1 p-4 md:p-6">
          {location === "/admin" && <section aria-label="營運工作台" className="mb-6 rounded-3xl border border-blue-100 bg-white p-5 shadow-sm md:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div><p className="text-xs font-normal tracking-widest text-primary">RUN PIGGY · WORKSPACE</p><h1 className="mt-2 text-2xl font-bold text-[#174C85]">今天的管理工作</h1><p className="mt-2 text-sm font-normal leading-6 text-slate-600"><UiText id="copy.e793694f66c0c4172413" fallback={"依職務進入作業，待辦與原始訂單保持連結。"} /></p></div>
              <span className="rounded-full bg-[#FFF2BB] px-4 py-2 text-sm font-normal text-[#745B11]">小跑豬營運工作台</span>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="常用工作入口">
              {quickItems.map(item => <button type="button" key={item.path} aria-label={"常用入口：" + t(item.label)} onClick={() => { sidebarMemory.persistScroll(); setLocation(item.path); }} className="flex min-h-16 min-w-0 items-center gap-3 rounded-2xl border border-blue-100 bg-[#F5F9FF] p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-primary">
                <item.icon aria-hidden="true" className="h-5 w-5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 break-words text-sm font-normal leading-6">{t(item.label)}</span>
                {(badgeMap[item.path] ?? 0) > 0 && <span className="shrink-0 rounded-full bg-rose-50 px-2 py-1 text-xs font-normal text-rose-700">{badgeMap[item.path]} 待辦</span>}
              </button>)}
            </div>
          </section>}
          {children}
        </main>
      </SidebarInset>
    </>
  );
}
