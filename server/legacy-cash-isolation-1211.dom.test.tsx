import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
const { JSDOM } = createRequire(import.meta.url)("/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom");
const h = vi.hoisted(() => ({ oldAdjust: vi.fn(), query: vi.fn(), mutation: vi.fn() }));
vi.mock("../client/src/components/AdminDashboardLayout", () => ({ default: ({ children }: {children: React.ReactNode}) => <main>{children}</main> }));
vi.mock("../client/src/components/WarehouseAccountDialog", () => ({ default: () => <div>synthetic warehouse dialog</div> }));
vi.mock("../client/src/components/StatusBadge", () => ({ PaginationBar: () => <nav aria-label="synthetic pagination" /> }));
vi.mock("sonner", () => ({ toast: {success: vi.fn(), error: vi.fn()} }));
vi.mock("../client/src/lib/trpc", () => {
  const fn = new Proxy(() => {}, { get(_target, key) {
    if (key === "useMutation") return (options: unknown) => { h.mutation(options); return { mutate: vi.fn(), isPending: false }; };
    if (key === "useQuery") return () => ({data: [], isLoading: false});
    return fn;
  }});
  return { trpc: {
    useUtils: () => fn,
    impersonate: fn,
    memberLevels: { adminList: {useQuery: () => ({data: []})}, setUserLevel: fn, evaluateUser: fn },
    admin: { users: {
      list: {useQuery: () => ({data: {data: [{id: 11, openId: "synthetic", memberNo: "RP-SYNTHETIC", name: "SYNTHETIC ONLY", email: "synthetic@example.invalid", role: "user", isActive: true, createdAt: new Date("2026-12-11T00:00:00Z")}], total: 1}, isLoading: false, isError: false, refetch: h.query})},
      update: fn, delete: fn, resetPassword: fn, regenerateMemberNo: fn, mergeAccounts: fn,
      searchByKeyword: {useQuery: () => ({data: []})},
      adjustWallet: {useMutation: h.oldAdjust},
    }},
  }};
});
import AdminUsers from "../client/src/pages/admin/AdminUsers";
describe("legacy cash isolation real AdminUsers DOM", () => {
  it("wallet control is an accessible /admin/wallet source-reconciliation link and never mounts legacy adjust", () => {
    const dom = new JSDOM(renderToStaticMarkup(<AdminUsers />));
    const links = dom.window.document.querySelectorAll('a[href="/admin/wallet"]');
    expect(links.length).toBe(1);
    expect(links[0].getAttribute("aria-label")).toBe("溢繳來源核對");
    expect(links[0].getAttribute("title")).toBe("溢繳來源核對");
    expect(dom.window.document.body.textContent).not.toMatch(/調整錢包餘額|確認調整|增加餘額|扣減餘額/);
    expect(h.oldAdjust).not.toHaveBeenCalled();
    dom.window.close();
  });
  it("no hidden old form, amount parse, mutation or empty modal remains in actual source", () => {
    const source = readFileSync(new URL("../client/src/pages/admin/AdminUsers.tsx", import.meta.url), "utf8");
    expect(source).not.toMatch(/walletItem|walletForm|adjustWalletMutation|handleWalletSubmit|openWalletAdjust|users\.adjustWallet/);
    expect(source).toContain("任一帳號有現金帳本或非零現金餘額時不可自動合併");
  });
});
