import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ permissions: ["super_admin"] as string[], loading: false, failed: false, furnitureEnabled: false, collapsed: false, location: "/admin/mall/products", navigate: vi.fn() }));
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => ({ loading: false, user: { role: "admin", name: "測試管理員" }, logout: vi.fn() }) }));
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (v: string) => v }) }));
vi.mock("@/components/LanguageSwitcher", () => ({ LanguageSwitcher: () => null }));
vi.mock("@/hooks/useMobile", () => ({ useIsMobile: () => false }));
vi.mock("wouter", () => ({ useLocation: () => [state.location, state.navigate] }));
vi.mock("@/const", () => ({ getLoginUrl: () => "/login" }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  adminRoles: { myPermissions: { useQuery: () => ({ data: state.permissions, isLoading: state.loading, isError: state.failed }) } },
  public: { setting: { useQuery: () => ({ data: { value: JSON.stringify({ furnitureEnabled: state.furnitureEnabled, mallEnabled: false }) } }) } },
  admin: { badgeCounts: { useQuery: () => ({ data: {} }) } },
  useUtils: () => ({ client: { agentSubscriptions: { adminPendingCount: { query: async () => ({ applications: 0, proofs: 0, total: 0 }) } } } }),
} }));
// Render the actual layout and its map/filter/navigation props, while removing DOM-only context plumbing.
// The original two-group order was superseded by the user's eight coloured, collapsible work categories.
vi.mock("@/components/ui/sidebar", () => {
  const section = ({ children, className, id, hidden }: { children?: React.ReactNode; className?: string; id?: string; hidden?: boolean }) => <div className={className} id={id} hidden={hidden}>{children}</div>;
  return { Sidebar: section, SidebarContent: section, SidebarFooter: section, SidebarGroup: section, SidebarGroupContent: section, SidebarGroupLabel: section, SidebarHeader: section, SidebarInset: section, SidebarMenu: section, SidebarMenuItem: section, SidebarProvider: section, SidebarTrigger: () => null,
    SidebarMenuButton: ({ children, isActive, tooltip, ...props }: React.ComponentProps<"button"> & { isActive?: boolean; tooltip?: string }) => <button {...props} title={tooltip} data-active={isActive}>{children}</button>,
    useSidebar: () => ({ state: state.collapsed ? "collapsed" : "expanded", toggleSidebar: vi.fn() }),
  };
});
import AdminDashboardLayout from "../client/src/components/AdminDashboardLayout";
const markup = () => renderToStaticMarkup(<AdminDashboardLayout><p>管理內容</p></AdminDashboardLayout>);
beforeEach(() => { state.permissions = ["super_admin"]; state.loading = false; state.failed = false; state.furnitureEnabled = false; state.collapsed = false; state.location = "/admin/mall/products"; state.navigate.mockClear(); });
describe("V395 actual mall sidebar rendering", () => {
  it("places the labelled mall group within the eight coloured collapsible work categories", () => {
    const html = markup();
    expect(html).toContain("採購商城管理"); expect(html).toContain("商城商品與開關"); expect(html).toContain("商城訂單與核款");
    const groups = [['workbench', '營運工作台'], ['daily', '包裹與集運'], ['warehouse', '倉庫作業'], ['mall', '採購商城管理'], ['members', '會員與推廣'], ['finance', '付款與發票'], ['content', '公告與內容'], ['system', '系統與權限']];
    for (let i = 0; i < groups.length; i++) {
      expect(html).toContain(groups[i][1]);
      expect(html).toContain(`aria-expanded="true" aria-controls="admin-menu-${groups[i][0]}"`);
      expect(html).toContain(`id="admin-menu-${groups[i][0]}"`);
      if (i > 0) expect(html.indexOf(groups[i - 1][1])).toBeLessThan(html.indexOf(groups[i][1]));
    }
    expect(html).toContain('aria-label="商城商品與開關"');
  });
  it("keeps all eight menu groups from flex-shrinking over their buttons", () => { const html = markup(); expect(html.match(/class="shrink-0 py-2"/g)).toHaveLength(8); });
  it("does not hide mall management when customer mall or furniture is closed", () => { const html = markup(); expect(html).toContain("商城商品與開關"); expect(html).toContain("商城訂單與核款"); expect(html).not.toContain('aria-label="傢俱訂單"'); });
  it("only renders the granted product management entry", () => { state.permissions = ["mall_products"]; const html = markup(); expect(html).toContain("商城商品與開關"); expect(html).not.toContain("商城訂單與核款"); expect(html).not.toContain("包裹與集運"); });
  it("only renders the granted order management entry", () => { state.permissions = ["mall_orders"]; const html = markup(); expect(html).toContain("商城訂單與核款"); expect(html).not.toContain("商城商品與開關"); });
  it("does not grant mall privileges to warehouse-only staff", () => { state.permissions = ["warehouse_scan", "warehouses"]; const html = markup(); expect(html).not.toContain("採購商城管理"); expect(html).not.toContain("商城商品與開關"); expect(html).toContain("倉庫資料"); });
  it("retains accessible entry names while the sidebar is collapsed", () => { state.collapsed = true; const html = markup(); expect(html).toContain('aria-label="商城商品與開關"'); expect(html).toContain('title="商城訂單與核款"'); });
  it("does not show unauthorized links during permission loading", () => { state.loading = true; const html = markup(); expect(html).toContain("正在載入管理選單"); expect(html).not.toContain('aria-label="商城商品與開關"'); });
  it("reports permission load failure rather than pretending the mall is absent", () => { state.failed = true; state.permissions = []; const html = markup(); expect(html).toContain("暫時無法確認管理權限"); expect(html).not.toContain('aria-label="商城商品與開關"'); });
});
