import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Exercise the actual TSX callbacks with a deterministic hook fixture, not a browser/DOM substitute.
// No router, database, credentials, user images or network is loaded.
const h = vi.hoisted(() => ({
  values: [] as any[], cursor: 0, effects: [] as Array<() => unknown>,
  writes: vi.fn(), invalidates: vi.fn(), inputs: [] as unknown[],
  settings: [] as Array<{ key: string; value: string }>,
  hash: "", listeners: new Map<string, () => void>(), lineMutations: [] as string[],
}));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const i = h.cursor++;
    if (!(i in h.values)) h.values[i] = typeof initial === "function" ? initial() : initial;
    return [h.values[i], (value: any) => { h.values[i] = typeof value === "function" ? value(h.values[i]) : value; }];
  },
  useEffect: (effect: () => unknown) => { h.effects.push(effect); },
  useMemo: (fn: () => unknown) => fn(),
}));
vi.mock("../client/src/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ admin: { settings: { list: { invalidate: h.invalidates } } } }),
  admin: {
    settings: {
      list: { useQuery: () => ({ data: h.settings }) },
      get: { useQuery: () => ({ data: null, isLoading: false }) },
      upsert: { useMutation: () => ({ mutateAsync: h.writes }) },
    },
    lineBroadcast: { sendTest: { useMutation: () => { h.lineMutations.push("sendTest"); return { mutate: vi.fn() }; } } },
  },
  mallAdmin: {
    orders: { useQuery: (input: unknown) => { h.inputs.push(input); return { data: { items: [], total: 0 }, isLoading: false }; } },
    pendingPaymentCount: { useQuery: () => ({ data: { count: 2 } }) },
    order: { useQuery: () => ({ data: null }) },
  },
} }));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("../client/src/pages/admin/v402WA/core", () => ({ useWACurrent: () => () => true }));
vi.mock("../client/src/pages/admin/v402WA/PageScope", () => ({ WAPageScope: ({ children }: any) => children }));
vi.mock("../client/src/pages/admin/v402WA/LineDiagnosticsPanel", () => ({ LineDiagnosticsPanel: () => null }));
vi.mock("../client/src/pages/admin/v394/OrderDetail", () => ({ OrderDetail: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import AdminEcpaySettings from "../client/src/pages/admin/AdminEcpaySettings";
import AdminLineSettings from "../client/src/pages/admin/AdminLineSettings";
import { AdminMallOrdersContent } from "../client/src/pages/admin/AdminMallOrders";

type Node = React.ReactElement<Record<string, any>>;
function nodes(tree: any): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!React.isValidElement<Record<string, any>>(tree)) return [];
  return [tree, ...nodes(tree.props.children)];
}
function text(tree: any): string {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  return React.isValidElement<Record<string, any>>(tree) ? text(tree.props.children) : "";
}
function draw(fn: () => any) { h.cursor = 0; h.effects = []; return fn(); }
function button(tree: any, label: string) {
  const node = nodes(tree).find(node => typeof node.props.onClick === "function" && text(node.props.children) === label);
  if (!node) throw Error(`Missing actual button callback: ${label}`);
  return node;
}
// Inspect wrappers without executing layout, session or diagnostics components.
const lineContent = () => {
  const layout = AdminLineSettings() as Node;
  const scope = layout.props.children as Node;
  const content = scope.props.children as Node;
  return (content.type as () => any)();
};
beforeEach(() => {
  h.values = []; h.cursor = 0; h.effects = []; h.inputs = []; h.settings = [];
  h.writes.mockReset().mockResolvedValue({ success: true }); h.invalidates.mockClear();
  h.lineMutations = []; h.listeners.clear(); h.hash = "";
  vi.stubGlobal("window", { location: { get hash() { return h.hash; } },
    addEventListener: (event: string, callback: () => void) => h.listeners.set(event, callback),
    removeEventListener: (event: string, callback: () => void) => { if (h.listeners.get(event) === callback) h.listeners.delete(event); },
  });
});

describe("entry integration: actual TSX callbacks with synthetic settings", () => {
  it.each(["ecpay", "newebpay"])("%s save keeps only its original API keys and cannot overwrite feature_config", async gateway => {
    h.settings = ["ecpay", "newebpay"].flatMap(prefix => ["merchant_id", "hash_key", "hash_iv", "mode"].map(suffix => ({ key: `${prefix}_${suffix}`, value: suffix === "mode" ? "test" : `synthetic-${prefix}-${suffix}` })));
    h.settings.push({ key: "feature_config", value: '{"transferEnabled":false,"unrelatedFlag":true}' });
    draw(AdminEcpaySettings);
    h.effects.forEach(effect => effect());
    const tree = draw(AdminEcpaySettings);
    await button(tree, gateway === "ecpay" ? "儲存綠界設定" : "儲存藍新設定").props.onClick();
    expect(h.writes).toHaveBeenCalledTimes(4);
    expect(h.writes.mock.calls.map(([input]) => input.key)).toEqual(["merchant_id", "hash_key", "hash_iv", "mode"].map(suffix => `${gateway}_${suffix}`));
    expect(h.writes.mock.calls.every(([input]) => input.category === "payment" && input.group === gateway)).toBe(true);
    expect(h.invalidates).toHaveBeenCalledOnce();
    const link = nodes(tree).find(node => node.type === "a" && node.props.href === "/admin/settings");
    expect(link).toBeDefined();
    expect(link?.props.onClick).toBeUndefined();
  });
  it("mall reconciliation is a normal navigation link, while REVIEWING remains the original mall query", () => {
    let tree = draw(AdminMallOrdersContent);
    const link = nodes(tree).find(node => node.type === "a" && node.props.href === "/admin/reconciliation");
    expect(link).toBeDefined(); expect(link?.props.onClick).toBeUndefined();
    button(tree, "待核款2").props.onClick();
    tree = draw(AdminMallOrdersContent);
    expect(h.inputs.at(-1)).toMatchObject({ paymentStatus: "REVIEWING", page: 1, sort: "waiting_oldest" });
    expect(text(tree)).toContain("紅色數字為待核款筆數");
    expect(h.writes).not.toHaveBeenCalled();
  });
  it("#broadcast opens the compatibility tab with a static target and no broadcast writer", () => {
    h.hash = "#broadcast";
    const tree = draw(lineContent);
    const tabs = nodes(tree).find(node => node.props.value === "broadcast" && typeof node.props.onValueChange === "function");
    expect(tabs).toBeDefined();
    const link = nodes(tree).find(node => node.type === "a" && node.props.href === "/admin/line-broadcast");
    expect(link).toBeDefined(); expect(link?.props.onClick).toBeUndefined();
    expect(h.lineMutations).toEqual(["sendTest"]); // Original explicit connection test, not mass sending.
    expect(h.writes).not.toHaveBeenCalled();
  });
  it("hash changes and cleanup preserve compatibility without a mutation or redirect", () => {
    draw(lineContent);
    const cleanup = h.effects[0]();
    h.hash = "#broadcast"; h.listeners.get("hashchange")?.();
    let tree = draw(lineContent);
    expect(nodes(tree).find(node => typeof node.props.onValueChange === "function")?.props.value).toBe("broadcast");
    h.hash = "#not-a-tab"; h.listeners.get("hashchange")?.();
    tree = draw(lineContent);
    expect(nodes(tree).find(node => typeof node.props.onValueChange === "function")?.props.value).toBe("settings");
    expect(h.writes).not.toHaveBeenCalled();
    expect(typeof cleanup).toBe("function");
    (cleanup as () => void)();
    expect(h.listeners.has("hashchange")).toBe(false);
  });
});
