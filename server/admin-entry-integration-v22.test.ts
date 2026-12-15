import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { lineSettingsTabFromHash } from "../client/src/lib/adminLineSettingsTab";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const page = (name: string) => read(`client/src/pages/admin/${name}.tsx`);
function ast(source: string) {
  return ts.createSourceFile("component.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function calls(source: string, suffix: string) {
  const found: string[] = [];
  const walk = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText().endsWith(suffix)) found.push(node.getText());
    ts.forEachChild(node, walk);
  };
  walk(ast(source));
  return found;
}
function links(source: string) {
  const hrefs: string[] = [];
  const walk = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && node.name.getText() === "href" && node.initializer && ts.isStringLiteral(node.initializer)) hrefs.push(node.initializer.text);
    ts.forEachChild(node, walk);
  };
  walk(ast(source));
  return hrefs;
}

describe("V22 entry integration: mall reconciliation", () => {
  const source = page("AdminMallOrders");
  it("links to the existing reconciliation route exactly once, without another embedded host", () => {
    expect(links(source).filter(href => href === "/admin/reconciliation")).toHaveLength(1);
    expect(source).not.toMatch(/ReconciliationContent|setReconciliation/);
    expect(read("client/src/App.tsx")).toContain('path="/admin/reconciliation"');
  });
  it("keeps the original mall queries, REVIEWING filter and detail host", () => {
    expect(calls(source, "mallAdmin.orders.useQuery")).toHaveLength(1);
    expect(calls(source, "mallAdmin.pendingPaymentCount.useQuery")).toHaveLength(1);
    expect(calls(source, "mallAdmin.order.useQuery")).toHaveLength(1);
    expect(source).toContain('setPaymentStatus("REVIEWING")');
    expect(source).toContain("<OrderDetail");
    expect(source).toContain("<OrderItemTrackingDetails");
    expect(calls(source, ".useMutation")).toHaveLength(0);
  });
  it("retains original invoice context and query-only reconciliation with independent cost permission", () => {
    const detail = page("v394/OrderDetail");
    expect(detail).toContain("invoiceSnapshot");
    expect(detail).toContain("MallInvoiceFinance");
    expect(detail).toContain("WMInvoiceReview");
    const reconciliation = page("v394/WMReconciliation");
    expect(calls(reconciliation, ".mutate")).toHaveLength(0);
    expect(calls(reconciliation, ".useMutation")).toHaveLength(0);
    expect(reconciliation).toContain('grants.includes("mall_costs")');
    expect(reconciliation).toContain('isCurrentWebSession(scope)');
    expect(reconciliation).toContain('costs.query({orderId:selected!.entityId})');
  });
});

describe("V22 entry integration: feature_config single UI owner", () => {
  const source = page("AdminEcpaySettings");
  it("has a static owner link, not another payment-toggle state or writer", () => {
    expect(links(source)).toContain("/admin/settings");
    expect(source).not.toMatch(/PAYMENT_TOGGLES|handleSaveToggles|setFeatureConfig|savingToggles/);
    const writes = calls(source, "upsertSetting.mutateAsync");
    expect(writes).toHaveLength(2);
    expect(writes.every(call => !call.includes("feature_config"))).toBe(true);
    expect(source).not.toContain('s.key === "feature_config"');
  });
  it.each(["ecpay", "newebpay"])("preserves %s merchant/API keys and password input", gateway => {
    for (const suffix of ["merchant_id", "hash_key", "hash_iv", "mode"]) {
      expect(source).toContain(`key: "${gateway}_${suffix}"`);
    }
    expect(source).toContain('type={key.includes("hash") ? "password" : "text"}');
    expect(source).toContain(`group: "${gateway}"`);
  });
  it("retains the original per-gateway bounded saves and invalidation", () => {
    expect(source).toContain("for (const { key } of ECPAY_KEYS)");
    expect(source).toContain("for (const { key } of NEWEBPAY_KEYS)");
    expect(source.match(/if \(value !== undefined\)/g)).toHaveLength(2);
    expect(calls(source, "utils.admin.settings.list.invalidate")).toHaveLength(2);
    expect(calls(source, "admin.settings.upsert.useMutation")).toHaveLength(1);
  });
  it("keeps the central settings owner's original feature_config and controlled master save", () => {
    const owner = page("AdminSettings");
    expect(owner).toContain('saveSection("feature_config",');
    expect(owner).toContain("saveStarBossFeatures");
  });
});

describe("V22 entry integration: LINE broadcast compatibility", () => {
  const source = page("AdminLineSettings");
  it("keeps the broadcast tab as a static link without a second CRUD/send flow", () => {
    expect(links(source).filter(href => href === "/admin/line-broadcast")).toHaveLength(1);
    expect(source).toContain('<TabsContent value="broadcast"');
    expect(source).not.toMatch(/BroadcastTabContent|BroadcastCreateDialog|BroadcastDetailDialog/);
    for (const endpoint of ["list", "linkedUsers", "create", "delete", "send", "getById"]) {
      expect(calls(source, `admin.lineBroadcast.${endpoint}.useMutation`)).toHaveLength(0);
      expect(calls(source, `admin.lineBroadcast.${endpoint}.useQuery`)).toHaveLength(0);
    }
  });
  it("retains the original API settings, event toggles, scheduler, test and diagnostics", () => {
    for (const key of ["line_channel_id", "line_channel_secret", "line_channel_access_token", "line_push_settings", "overdue_reminder_auto", "overdue_reminder_days"]) expect(source).toContain(`"${key}"`);
    expect(calls(source, "admin.lineBroadcast.sendTest.useMutation")).toHaveLength(1);
    expect(source).toContain("<LineDiagnosticsPanel enabled={activeTab === 'logs'}");
    expect(source).toContain('window.addEventListener("hashchange", onHashChange)');
    expect(source).toContain('window.removeEventListener("hashchange", onHashChange)');
  });
  it("keeps the existing standalone guarded create/send host", () => {
    const owner = page("AdminLineBroadcast");
    expect(calls(owner, "admin.lineBroadcast.create.useMutation")).toHaveLength(1);
    expect(calls(owner, "admin.lineBroadcast.send.useMutation")).toHaveLength(1);
    expect(owner).toContain("確認發送");
  });
  it.each(["settings", "push", "scheduler", "logs", "broadcast"])("accepts the existing #%s deep link", tab => {
    expect(lineSettingsTabFromHash(`#${tab}`)).toBe(tab);
  });
  it.each(["", "#unknown", "#%62roadcast", "#https://example.invalid", "#broadcast?send=1"])("unknown fragments fall back without interpreting a route: %s", hash => {
    expect(lineSettingsTabFromHash(hash)).toBe("settings");
  });
});

describe("V22 entry integration: no domain/permission/archival merge", () => {
  it("preserves roles, mall, transfer, invoice and LINE permission mappings", () => {
    const source = read("server/_core/trpc.ts");
    for (const boundary of ['"roles"', '"users"', '"mall_orders"', '"mall_costs"', '"transfers"', '"invoices"', '"line_broadcast"']) expect(source).toContain(boundary);
    expect(source).toContain('[/^adminRoles\\./, "roles"]');
    expect(source).toContain('[/^admin\\.lineBroadcast\\./, "line_broadcast"]');
  });
  it("does not revive archived private verification/social routes or remove live domains", () => {
    const layout = read("client/src/components/AdminDashboardLayout.tsx");
    expect(layout).toContain("!archivedAdminPaths.has(item.path)");
    const archived = layout.match(/const archivedAdminPaths[^;]+;/)?.[0] ?? "";
    for (const route of ["notes", "private-verification", "agent-rewards", "invite-campaigns"]) expect(archived).toContain(`/admin/${route}`);
    for (const route of ["payments", "transfers", "shipments", "mall/orders", "warehouse-scan", "warehouse-find"]) expect(layout).toContain(`/admin/${route}`);
  });
});

describe("V22 safe completion of role and refund entry integration", () => {
  it("keeps one assignment component in users and only a static link in role definitions", () => {
    const users = page("AdminUsers"), roles = page("AdminRoles"), panel = page("RoleAssignmentPanel");
    expect(users).toContain("<RoleAssignmentPanel userId={editItem.id}");
    expect(users).not.toContain("function UserRoleAssignment");
    expect(links(roles)).toContain("/admin/users");
    for (const source of [users, roles]) {
      expect(calls(source, "adminRoles.assign.useMutation")).toHaveLength(0);
      expect(calls(source, "adminRoles.remove.useMutation")).toHaveLength(0);
    }
    expect(calls(panel, "adminRoles.assign.useMutation")).toHaveLength(1);
    expect(calls(panel, "adminRoles.remove.useMutation")).toHaveLength(1);
    expect(panel).toContain("refetchOnMount: \"always\"");
  });
  it("refund hub links to original domains, whose existing shared components retain complete context", () => {
    const hub = page("AdminPaymentRefundCompletion");
    for (const href of ["/admin/shipments", "/admin/mall/orders", "/admin/payments"]) {
      expect(links(hub)).toContain(href);
      expect(read("client/src/App.tsx")).toContain(`path=\"${href}\"`);
    }
    const shipment = read("client/src/components/shipmentActions/ShipmentCancellationPanel.tsx");
    expect(shipment).toContain("<AdminShipmentRefundPanel");
    const mall = page("v394/OrderDetail");
    expect(mall).toContain("<MallOriginalRefundStatus");
    expect(mall).toContain("returns={order.returns}");
    expect(mall).toContain("paymentId={p.id}");
  });
});
