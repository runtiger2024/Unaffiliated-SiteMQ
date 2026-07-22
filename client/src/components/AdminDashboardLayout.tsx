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
import { trpc } from "@/lib/trpc";
import { hasPermission, type PermissionModule } from "../../../shared/permissions";
import { useMemo } from "react";
import {
  Package,
  Truck,
  Wallet,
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
} from "lucide-react";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from "./DashboardLayoutSkeleton";
import { Button } from "./ui/button";

const menuItems = [
  { icon: LayoutDashboard, label: "管理總覽", path: "/admin", perm: "dashboard" },
  { icon: Package, label: "包裹管理", path: "/admin/packages", perm: "packages" },
  { icon: Truck, label: "集運單管理", path: "/admin/shipments", perm: "shipments" },
  { icon: Puzzle, label: "附加服務項目", path: "/admin/service-items", perm: "shipments" },
  { icon: Users, label: "用戶管理", path: "/admin/users", perm: "users" },
  { icon: Wallet, label: "錢包管理", path: "/admin/wallet", perm: "wallet" },
  { icon: Sofa, label: "傢俱訂單", path: "/admin/furniture", perm: "furniture" },
  { icon: FileText, label: "靜態頁面", path: "/admin/static-content", perm: "settings" },
  { icon: DollarSign, label: "費率管理", path: "/admin/rates", perm: "rates" },
  { icon: PackageSearch, label: "無人認領", path: "/admin/unclaimed", perm: "unclaimed" },
  { icon: ClipboardList, label: "活動日誌", path: "/admin/logs", perm: "logs" },
  { icon: MessageCircle, label: "LINE 管理", path: "/admin/line-settings", perm: "line_settings" },
  { icon: Receipt, label: "發票管理", path: "/admin/invoices", perm: "invoices" },
  { icon: CreditCard, label: "付款管理", path: "/admin/payments", perm: "payments" },
  { icon: ArrowLeftRight, label: "轉帳對帳", path: "/admin/transfers", perm: "transfers" },
  { icon: Gift, label: "推薦獎勵", path: "/admin/referrals", perm: "referrals" },
  { icon: FileText, label: "發票設定", path: "/admin/invoice-settings", perm: "invoice_settings" },
  { icon: Crown, label: "會員等級", path: "/admin/member-levels", perm: "member_levels" },
  { icon: ShieldCheck, label: "角色權限", path: "/admin/roles", perm: "roles" },
  { icon: Settings, label: "系統設定", path: "/admin/settings", perm: "settings" },
  { icon: ScanLine, label: "掃碼入庫", path: "/admin/warehouse-scan", perm: "warehouse_scan" },
  { icon: Search, label: "包裹查找", path: "/admin/warehouse-find", perm: "warehouse_find" },
  { icon: Link2, label: "商品連結一覽", path: "/admin/product-links", perm: "packages" },
];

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
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="flex flex-col items-center gap-8 p-8 max-w-md w-full">
          <h1 className="text-2xl font-semibold">請先登入</h1>
          <Button
            onClick={() => {
              window.location.href = "/?showLogin=1";
            }}
            size="lg"
            className="w-full"
          >
            登入
          </Button>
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
      <AdminDashboardContent setSidebarWidth={setSidebarWidth}>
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
  const { state, toggleSidebar } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [isResizing, setIsResizing] = useState(false);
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
        (item.path !== '/admin/furniture' || furnitureEnabled)
      );
    }
    // No permissions assigned: show empty sidebar (no access)
    if (!permissions || permissions.length === 0) return [];
    // Role-based: show only permitted items
    return menuItems.filter(item =>
      hasPermission(permissions, item.perm as PermissionModule) &&
      (item.path !== '/admin/furniture' || furnitureEnabled)
    );
  }, [permissions, permLoading, furnitureEnabled]);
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
  const activeMenuItem = filteredMenuItems.find((item) => item.path === location) || menuItems.find((item) => item.path === location);

  // Show access denied only if API returned successfully but with empty permissions
  // and user is not admin role and not owner.
  const hasNoAccess = !permLoading && !permError && permissions && permissions.length === 0 && user?.role !== 'admin';
  if (hasNoAccess) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <div className="flex flex-col items-center gap-4 p-8">
          <h1 className="text-2xl font-semibold text-destructive">權限不足</h1>
          <p className="text-muted-foreground">您沒有管理員權限</p>
          <Button onClick={() => (window.location.href = "/dashboard")}>返回用戶面板</Button>
        </div>
      </div>
    );
  }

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

  return (
    <>
      <div className="relative" ref={sidebarRef}>
        <Sidebar
          collapsible="icon"
          className="border-r-0"
          disableTransition={isResizing}
        >
          <SidebarHeader className="h-16 justify-center">
            <div className="flex items-center gap-3 px-2 transition-all w-full">
              <button
                onClick={toggleSidebar}
                className="h-8 w-8 flex items-center justify-center hover:bg-accent rounded-lg transition-colors focus:outline-none shrink-0"
              >
                <PanelLeft className="h-4 w-4 text-muted-foreground" />
              </button>
              {!isCollapsed && (
                <div className="flex items-center gap-2 min-w-0">
                  <img src="https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png" alt="小跑豬" className="h-6 w-auto object-contain" />
                  <span className="font-semibold tracking-tight truncate text-primary">
                    管理後台
                  </span>
                </div>
              )}
            </div>
          </SidebarHeader>

          <SidebarContent className="gap-0">
            <SidebarMenu className="px-2 py-1">
              {filteredMenuItems.map((item) => {
                const isActive = location === item.path;
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton
                      isActive={isActive}
                      onClick={() => setLocation(item.path)}
                      tooltip={t(item.label)}
                      className="h-10 transition-all font-normal"
                    >
                      <div className="relative">
                        <item.icon
                          className={`h-4 w-4 ${isActive ? "text-primary" : ""}`}
                        />
                        {(badgeMap[item.path] ?? 0) > 0 && isCollapsed && (
                          <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                            {badgeMap[item.path] > 99 ? "99+" : badgeMap[item.path]}
                          </span>
                        )}
                      </div>
                      <span className="flex-1">{t(item.label)}</span>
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
          </SidebarContent>

          <SidebarFooter className="p-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-3 rounded-lg px-1 py-1 hover:bg-accent/50 transition-colors w-full text-left group-data-[collapsible=icon]:justify-center focus:outline-none">
                  <Avatar className="h-9 w-9 border shrink-0">
                    <AvatarFallback className="text-xs font-medium bg-destructive/10 text-destructive">
                      {user?.name?.charAt(0).toUpperCase() || "A"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0 group-data-[collapsible=icon]:hidden">
                    <p className="text-sm font-medium truncate leading-none">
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

      <SidebarInset>
        {isMobile && (
          <div className="flex border-b h-14 items-center justify-between bg-background/95 px-2 backdrop-blur sticky top-0 z-40">
            <div className="flex items-center gap-2">
              <SidebarTrigger className="h-9 w-9 rounded-lg bg-background" />
              <span className="tracking-tight text-foreground">
                {activeMenuItem?.label ?? "管理"}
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
