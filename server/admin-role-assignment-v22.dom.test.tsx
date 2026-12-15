import React, { act } from "react";
import { createRequire } from "node:module";
import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const { JSDOM } = createRequire(import.meta.url)("/home/ubuntu/reports/admin-login-fix-20261128-2206/tools/warehouse-auth/node_modules/jsdom");
const h = vi.hoisted(() => ({ scope: { accountId: 11 as number | null, epoch: 1 }, queries: [] as any[], assign: vi.fn(), remove: vi.fn() }));
vi.mock("../client/src/lib/v402W0/session", () => ({
  getWebSession: () => h.scope,
  subscribeWebSession: () => () => {},
  registerWebSessionCleaner: () => () => {},
  isCurrentWebSession: (scope: any) => scope.accountId === h.scope.accountId && scope.epoch === h.scope.epoch,
}));
vi.mock("../client/src/lib/trpc", () => ({ trpc: { adminRoles: {
  list: { useQuery: () => h.queries[0] },
  getUserRoles: { useQuery: () => h.queries[1] },
  getUserPermissions: { useQuery: () => h.queries[2] },
  assign: { useMutation: () => ({ mutateAsync: h.assign, isPending: false }) },
  remove: { useMutation: () => ({ mutateAsync: h.remove, isPending: false }) },
} } }));
import { RoleAssignmentPanel } from "../client/src/pages/admin/RoleAssignmentPanel";
let dom: any, host: HTMLDivElement, root: any, createRoot: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
const role = { id: 7, name: "合成倉庫員工", isActive: true, permissions: ["warehouse_scan"], description: "單倉作業" };
const draw = async (userId = 42) => { await act(async () => root.render(<RoleAssignmentPanel userId={userId} />)); };
const checkbox = () => host.querySelector<HTMLButtonElement>('[role="checkbox"]');
const click = async (element: HTMLElement | null) => { expect(element).not.toBeNull(); await act(async () => { element!.click(); for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:4345/", pretendToBeVisual: true });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event", "MutationObserver", "getComputedStyle", "IS_REACT_ACT_ENVIRONMENT"]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === "IS_REACT_ACT_ENVIRONMENT" ? true : dom.window[key] });
  }
  ({ createRoot } = await import("react-dom/client"));
});
beforeEach(() => {
  h.scope = { accountId: 11, epoch: 1 }; h.assign.mockReset().mockResolvedValue({ success: true }); h.remove.mockReset().mockResolvedValue({ success: true });
  h.queries = [[role], [], ["warehouse_scan"]].map(data => ({ data, isError: false, isLoading: false, isFetching: false, refetch: vi.fn() }));
  h.queries.forEach(q => q.refetch.mockImplementation(async () => ({ data: q.data, isError: q.isError })));
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
afterAll(() => { dom.window.close(); for (const [key, value] of saved) { if (value) Object.defineProperty(globalThis, key, value); else delete (globalThis as any)[key]; } });

describe("single assignment host: actual React DOM and original session guards", () => {
  it.each([0, 1, 2])("query %i errors even with cached data: no checkbox and zero writes", async i => {
    h.queries[i].isError = true; await draw(); expect(checkbox()).toBeNull(); expect(host.textContent).toContain("暫停所有指派"); expect(h.assign).not.toHaveBeenCalled(); expect(h.remove).not.toHaveBeenCalled();
  });
  it.each([0, 1, 2])("query %i missing/fetching never becomes an empty assignment", async i => {
    h.queries[i].data = undefined; h.queries[i].isFetching = true; await draw(); expect(checkbox()).toBeNull(); expect(h.assign).not.toHaveBeenCalled();
  });
  it("assign uses the exact target and reads all three states afterward", async () => {
    await draw(); await click(checkbox()); expect(h.assign).toHaveBeenCalledTimes(1); expect(h.assign).toHaveBeenCalledWith({ userId: 42, roleId: 7 }); expect(h.remove).not.toHaveBeenCalled(); for (const q of h.queries) expect(q.refetch).toHaveBeenCalledOnce();
  });
  it("existing role removes rather than assigns; inactive existing roles remain removable", async () => {
    h.queries[0].data = [{ ...role, isActive: false }]; h.queries[1].data = [{ ...role, isActive: false }]; await draw(); expect(host.textContent).toContain("只可移除"); await click(checkbox()); expect(h.remove).toHaveBeenCalledTimes(1); expect(h.remove).toHaveBeenCalledWith({ userId: 42, roleId: 7 }); expect(h.assign).not.toHaveBeenCalled();
  });
  it("inactive unassigned role cannot be newly granted", async () => {
    h.queries[0].data = [{ ...role, isActive: false }]; await draw(); expect(checkbox()).toBeNull(); expect(h.assign).not.toHaveBeenCalled();
  });
  it("lost session blocks a still visible old callback before any mutation", async () => {
    await draw(); h.scope = { accountId: 12, epoch: 2 }; await click(checkbox()); expect(h.assign).not.toHaveBeenCalled(); expect(h.remove).not.toHaveBeenCalled();
  });
  it("single flight rejects double clicks and an old target response cannot update the new panel", async () => {
    let resolve!: (v: any) => void; h.assign.mockImplementation(() => new Promise(r => { resolve = r; }));
    await draw(); const old = checkbox()!; await act(async () => { old.click(); old.click(); }); expect(h.assign).toHaveBeenCalledTimes(1);
    await draw(43); await act(async () => resolve({ success: true })); expect(host.textContent).not.toContain("角色已指派。"); for (const q of h.queries) expect(q.refetch).not.toHaveBeenCalled();
  });
  it("unknown result locks writes until explicit read-only state confirmation", async () => {
    h.assign.mockRejectedValue(new Error("synthetic network timeout")); await draw(); await click(checkbox()); expect(checkbox()?.disabled).toBe(true); expect(host.textContent).toContain("不自動重送"); await click(checkbox()); expect(h.assign).toHaveBeenCalledTimes(1);
    const read = Array.from(host.querySelectorAll("button")).find(b => b.textContent === "只讀目前角色與指派")!;
    await click(read); expect(checkbox()?.disabled).toBe(false); expect(h.assign).toHaveBeenCalledTimes(1);
  });
  it("successful mutation with failed fresh read keeps assignment stopped", async () => {
    h.queries[1].refetch.mockResolvedValue({ isError: true, data: [] }); await draw(); await click(checkbox()); expect(checkbox()?.disabled).toBe(true); expect(host.textContent).toContain("先停止下一筆指派");
  });
  it("anonymous session has no assignment UI or writes", async () => {
    h.scope = { accountId: null, epoch: 3 }; await draw(); expect(host.textContent).toBe(""); expect(h.assign).not.toHaveBeenCalled();
  });
});
