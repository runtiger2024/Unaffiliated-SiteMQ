import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { hasPermission, ALL_PERMISSIONS, PERMISSION_LABELS, PERMISSION_GROUPS, PERMISSION_MODULES } from "../shared/permissions";

// ─── Permission System Unit Tests ───
describe("permissions", () => {
  describe("hasPermission", () => {
    it("returns false for null/undefined permissions", () => {
      expect(hasPermission(null, "dashboard")).toBe(false);
      expect(hasPermission(undefined, "dashboard")).toBe(false);
    });

    it("returns false for empty permissions array", () => {
      expect(hasPermission([], "dashboard")).toBe(false);
    });

    it("returns true when permission is in the list", () => {
      expect(hasPermission(["dashboard", "packages"], "dashboard")).toBe(true);
      expect(hasPermission(["dashboard", "packages"], "packages")).toBe(true);
    });

    it("returns false when permission is not in the list", () => {
      expect(hasPermission(["dashboard"], "packages")).toBe(false);
    });

    it("super_admin has all permissions", () => {
      const superPerms = ["super_admin"];
      expect(hasPermission(superPerms, "dashboard")).toBe(true);
      expect(hasPermission(superPerms, "packages")).toBe(true);
      expect(hasPermission(superPerms, "settings")).toBe(true);
      expect(hasPermission(superPerms, "roles")).toBe(true);
    });
  });

  describe("ALL_PERMISSIONS", () => {
    it("contains all defined permission modules", () => {
      expect(ALL_PERMISSIONS.length).toBeGreaterThan(0);
      expect(ALL_PERMISSIONS).toContain("dashboard");
      expect(ALL_PERMISSIONS).toContain("packages");
      expect(ALL_PERMISSIONS).toContain("shipments");
      expect(ALL_PERMISSIONS).toContain("users");
      expect(ALL_PERMISSIONS).toContain("settings");
      expect(ALL_PERMISSIONS).toContain("member_levels");
      expect(ALL_PERMISSIONS).toContain("roles");
    });

    it("matches PERMISSION_MODULES values", () => {
      const moduleValues = Object.values(PERMISSION_MODULES);
      expect(ALL_PERMISSIONS).toEqual(moduleValues);
    });
  });

  describe("PERMISSION_LABELS", () => {
    it("has a label for every permission", () => {
      for (const perm of ALL_PERMISSIONS) {
        expect(PERMISSION_LABELS[perm]).toBeDefined();
        expect(typeof PERMISSION_LABELS[perm]).toBe("string");
        expect(PERMISSION_LABELS[perm].length).toBeGreaterThan(0);
      }
    });
  });

  describe("PERMISSION_GROUPS", () => {
    it("covers all permissions", () => {
      const groupedPerms = PERMISSION_GROUPS.flatMap(g => g.modules);
      for (const perm of ALL_PERMISSIONS) {
        expect(groupedPerms).toContain(perm);
      }
    });

    it("has no duplicate permissions across groups", () => {
      const groupedPerms = PERMISSION_GROUPS.flatMap(g => g.modules);
      const uniquePerms = new Set(groupedPerms);
      expect(groupedPerms.length).toBe(uniquePerms.size);
    });

    it("each group has a label and at least one module", () => {
      for (const group of PERMISSION_GROUPS) {
        expect(group.label).toBeDefined();
        expect(group.label.length).toBeGreaterThan(0);
        expect(group.modules.length).toBeGreaterThan(0);
      }
    });
  });
});

// ─── Member Level Logic Tests ───
describe("member level logic", () => {
  it("level codes should be unique", () => {
    const defaultLevels = [
      { code: "NORMAL", name: "一般會員" },
      { code: "SILVER", name: "銀卡會員" },
      { code: "GOLD", name: "金卡會員" },
      { code: "PLATINUM", name: "白金會員" },
      { code: "DIAMOND", name: "鑽石會員" },
    ];
    const codes = defaultLevels.map(l => l.code);
    const uniqueCodes = new Set(codes);
    expect(codes.length).toBe(uniqueCodes.size);
  });

  it("evaluateLevel should return highest qualifying level", () => {
    // Simulate level evaluation logic
    const levels = [
      { code: "NORMAL", sortOrder: 0, minShipments: 0, minSpending: "0" },
      { code: "SILVER", sortOrder: 1, minShipments: 3, minSpending: "5000" },
      { code: "GOLD", sortOrder: 2, minShipments: 10, minSpending: "20000" },
      { code: "PLATINUM", sortOrder: 3, minShipments: 25, minSpending: "50000" },
    ];

    function evaluateLevel(shipments: number, spending: number) {
      const sorted = [...levels].sort((a, b) => b.sortOrder - a.sortOrder);
      for (const level of sorted) {
        if (shipments >= level.minShipments && spending >= parseFloat(level.minSpending)) {
          return level.code;
        }
      }
      return "NORMAL";
    }

    expect(evaluateLevel(0, 0)).toBe("NORMAL");
    expect(evaluateLevel(3, 5000)).toBe("SILVER");
    expect(evaluateLevel(10, 20000)).toBe("GOLD");
    expect(evaluateLevel(25, 50000)).toBe("PLATINUM");
    expect(evaluateLevel(100, 100000)).toBe("PLATINUM");
    // Not enough spending even with many shipments
    expect(evaluateLevel(30, 1000)).toBe("NORMAL");
  });
});

// ─── Admin Role Logic Tests ───
describe("admin role logic", () => {
  it("merging permissions from multiple roles should produce unique set", () => {
    const role1Perms = ["dashboard", "packages", "shipments"];
    const role2Perms = ["dashboard", "users", "wallet"];

    const merged = [...new Set([...role1Perms, ...role2Perms])];
    expect(merged).toEqual(["dashboard", "packages", "shipments", "users", "wallet"]);
    expect(merged.length).toBe(5);
  });

  it("super_admin role should override all other permissions", () => {
    const perms = ["super_admin", "dashboard"];
    for (const p of ALL_PERMISSIONS) {
      expect(hasPermission(perms, p)).toBe(true);
    }
  });

  it("permission check should be case-sensitive", () => {
    expect(hasPermission(["Dashboard"], "dashboard")).toBe(false);
    expect(hasPermission(["DASHBOARD"], "dashboard")).toBe(false);
    expect(hasPermission(["dashboard"], "dashboard")).toBe(true);
  });
});
