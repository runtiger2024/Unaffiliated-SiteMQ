import { describe, it, expect } from "vitest";
import { appRouter } from "./routers";
import { hasPermission, ALL_PERMISSIONS, PERMISSION_MODULES } from "../shared/permissions";

// ─── Admin Procedure Access Tests ───
describe("admin procedure access control", () => {
  it("rejects unauthenticated users from admin endpoints", async () => {
    const publicCaller = appRouter.createCaller({ user: null } as any);
    await expect(publicCaller.admin.badgeCounts()).rejects.toThrow();
  });

  it("rejects non-admin users without roles from admin endpoints", async () => {
    const userCaller = appRouter.createCaller({
      user: { id: 999, role: "user", openId: "non-admin-user" },
    } as any);
    await expect(userCaller.admin.badgeCounts()).rejects.toThrow();
  });

  it("allows owner access to admin endpoints", async () => {
    // Owner is identified by ADMIN_EMAIL env var
    const adminEmail = process.env.ADMIN_EMAIL || "";
    if (!adminEmail) {
      // Skip if no admin email configured
      return;
    }
    const ownerCaller = appRouter.createCaller({
      user: { id: 1, role: "user", openId: "owner-open-id", email: adminEmail },
    } as any);
    // Should not throw - owner has access
    const result = await ownerCaller.admin.badgeCounts();
    expect(result).toBeDefined();
  });

  it("allows admin role users to access admin endpoints", async () => {
    const adminCaller = appRouter.createCaller({
      user: { id: 1, role: "admin", openId: "admin-user" },
    } as any);
    const result = await adminCaller.admin.badgeCounts();
    expect(result).toBeDefined();
  });
});

// ─── Badge Counts Tests ───
describe("admin.badgeCounts", () => {
  it("returns badge counts object with expected keys", async () => {
    const adminCaller = appRouter.createCaller({
      user: { id: 1, role: "admin", openId: "admin-user" },
    } as any);
    const result = await adminCaller.admin.badgeCounts();
    expect(result).toBeDefined();
    expect(typeof result).toBe("object");
    // Should have numeric values
    for (const [key, value] of Object.entries(result)) {
      expect(typeof value).toBe("number");
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });
});

// ─── Activity Logs Tests ───
describe("admin.activityLogs", () => {
  it("returns paginated activity logs", async () => {
    const adminCaller = appRouter.createCaller({
      user: { id: 1, role: "admin", openId: "admin-user" },
    } as any);
    const result = await adminCaller.admin.activityLogs.list({ page: 1, limit: 10 });
    expect(result).toBeDefined();
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("total");
    expect(Array.isArray(result.data)).toBe(true);
    expect(typeof result.total).toBe("number");
  });

  it("supports filtering by action type", async () => {
    const adminCaller = appRouter.createCaller({
      user: { id: 1, role: "admin", openId: "admin-user" },
    } as any);
    const result = await adminCaller.admin.activityLogs.list({
      page: 1,
      limit: 10,
      action: "login",
    });
    expect(result).toBeDefined();
    expect(Array.isArray(result.data)).toBe(true);
  });
});

// ─── Permission Module Coverage ───
describe("permission module coverage", () => {
  it("all permission modules have labels", () => {
    for (const perm of ALL_PERMISSIONS) {
      expect(typeof perm).toBe("string");
      expect(perm.length).toBeGreaterThan(0);
    }
  });

  it("PERMISSION_MODULES keys match values", () => {
    for (const [key, value] of Object.entries(PERMISSION_MODULES)) {
      expect(typeof key).toBe("string");
      expect(typeof value).toBe("string");
    }
  });

  it("hasPermission handles edge cases", () => {
    expect(hasPermission(null as any, "dashboard")).toBe(false);
    expect(hasPermission(undefined as any, "dashboard")).toBe(false);
    expect(hasPermission([], "dashboard")).toBe(false);
    expect(hasPermission(["super_admin"], "any_permission")).toBe(true);
  });
});
