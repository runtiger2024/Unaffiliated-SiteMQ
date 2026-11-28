import { describe, it, expect, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { handleAuthUnauthorized, resolveAuthApiUrl, verifiedManagementLanding, SESSION_COOKIE_UNAVAILABLE } from "../client/src/lib/managementAuth";
const unauthorized = () => new TRPCClientError("denied", { result: { error: { code: -32001, message: "denied", data: { code: "UNAUTHORIZED", httpStatus: 401 } } } } as any);

describe("warehouse authentication client policy (behavior, no source assertions)", () => {
  it.each([false, true])("remote deployed HTTPS remains same-origin even with build env and native=%s", native => {
    expect(resolveAuthApiUrl({ protocol: "https:", hostname: "run-piggy.com" }, "https://runpiggy-api.onrender.com/", native)).toBe("/api/trpc");
    expect(resolveAuthApiUrl({ protocol: "http:", hostname: "demo.example" }, "https://api.example", native)).toBe("/api/trpc");
  });
  it.each(["capacitor:", "ionic:", "file:"])("retains configured native scheme %s API", protocol => {
    expect(resolveAuthApiUrl({ protocol, hostname: "localhost" }, "https://api.example/", true)).toBe("https://api.example/api/trpc");
  });
  it("preserves Capacitor Android bundled HTTPS localhost without changing browser localhost", () => {
    expect(resolveAuthApiUrl({ protocol: "https:", hostname: "localhost" }, "https://api.example", true)).toBe("https://api.example/api/trpc");
    expect(resolveAuthApiUrl({ protocol: "http:", hostname: "localhost" }, "https://api.example", false)).toBe("/api/trpc");
    expect(resolveAuthApiUrl({ protocol: "capacitor:", hostname: "localhost" }, undefined, true)).toBe("/api/trpc");
  });
  it.each(["managementPasswordLogin", "emailPasswordLogin", "emailDirectLogin", "memberPasswordLogin", "warehousePasswordLogin"])("%s credential rejection neither redirects nor clears a session", async procedure => {
    for (const path of ["/admin/warehouse-find", "/?showLogin=1"]) {
    const client = new QueryClient(); const location = { pathname: "/admin/warehouse-find", href: "/admin/warehouse-find" }; const clear = vi.fn();
    location.pathname = path; location.href = path;
    client.setQueryData([["auth", "me"], { type: "query" }], { id: 12 });
    client.getMutationCache().subscribe(event => { if (event.type === "updated" && event.action.type === "error") handleAuthUnauthorized(event.mutation.state.error, event.mutation.options.mutationKey, client, location, clear); });
    const mutation = client.getMutationCache().build(client, { mutationKey: [["public", procedure]], retry: false, mutationFn: async () => { throw unauthorized(); } });
    await expect(mutation.execute(undefined)).rejects.toBeInstanceOf(TRPCClientError);
    expect(clear).not.toHaveBeenCalled(); expect(location.href).toBe(path); expect(client.getQueryData([["auth", "me"], { type: "query" }])).toEqual({ id: 12 }); client.clear();
    }
  });
  it.each(["/admin", "/admin/warehouse-find"])("protected query expiry on %s clears auth without leaving admin", async path => {
    const client = new QueryClient(); const location = { pathname: path, href: path }; const clear = vi.fn();
    client.setQueryData([["auth", "me"], { type: "query" }], { id: 12 });
    client.getQueryCache().subscribe(event => { if (event.type === "updated" && event.action.type === "error") handleAuthUnauthorized(event.query.state.error, event.query.queryKey, client, location, clear); });
    await expect(client.fetchQuery({ queryKey: [["warehouseOperations", "adminSearch"], { type: "query" }], retry: false, queryFn: async () => { throw unauthorized(); } })).rejects.toBeInstanceOf(TRPCClientError);
    expect(clear).toHaveBeenCalledOnce(); expect(location.href).toBe(path); expect(client.getQueryData([["auth", "me"], { type: "query" }])).toBeNull(); client.clear();
  });
  it("customer authenticated expiry keeps existing customer login behavior; forbidden is not expiry", () => {
    const client = new QueryClient(); const location = { pathname: "/dashboard", href: "/dashboard" }; const clear = vi.fn();
    handleAuthUnauthorized(new Error("denied"), [["packages", "list"]], client, location, clear); expect(location.href).toBe("/dashboard");
    handleAuthUnauthorized(unauthorized(), [["packages", "list"]], client, location, clear); expect(location.href).toBe("/?showLogin=1"); client.clear();
  });
  it("fresh read must succeed and returns only the server-provided local admin route", async () => {
    const result = { success: true, redirectTo: "/admin/warehouse-scan" };
    const fresh = vi.fn(async () => ({ id: 72, isActive: true, memberNo: "RP900072" })); expect(await verifiedManagementLanding(result, fresh, " rp900072 ")).toBe(result.redirectTo); expect(fresh).toHaveBeenCalledOnce();
    await expect(verifiedManagementLanding(result, async () => null, "RP900072")).rejects.toThrow(SESSION_COOKIE_UNAVAILABLE);
    await expect(verifiedManagementLanding(result, async () => ({ id: 72, isActive: false }), "RP900072")).rejects.toThrow(SESSION_COOKIE_UNAVAILABLE);
    await expect(verifiedManagementLanding(result, fresh, "RP900099")).rejects.toThrow(SESSION_COOKIE_UNAVAILABLE);
    await expect(verifiedManagementLanding(result, async () => { throw new Error("network"); }, "RP900072")).rejects.toThrow("暫時無法確認登入狀態");
    await expect(verifiedManagementLanding({ ...result, redirectTo: "https://evil.example/admin" }, fresh, "RP900072")).rejects.toThrow("無效");
    await expect(verifiedManagementLanding({ ...result, redirectTo: "//evil.example/admin" }, fresh, "RP900072")).rejects.toThrow("無效");
  });
  it.each(["email", "piggyId", "openId"])("fresh identity accepts existing server lookup alias %s", async field => {
    const value = field === "openId" ? "warehouse:synthetic-alias" : "synthetic-alias";
    expect(await verifiedManagementLanding({ success: true, redirectTo: "/admin" }, async () => ({ id: 72, isActive: true, [field]: value }), " SYNTHETIC-ALIAS ")).toBe("/admin");
  });
});
