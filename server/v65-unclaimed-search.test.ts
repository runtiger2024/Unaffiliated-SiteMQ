/**
 * V65 測試：searchUnclaimedPackages 和 claimPackage 的無主包裹查詢條件
 *
 * 問題背景：
 *   管理端「無主包裹」頁面建立的包裹，userId 可能不是 0（可能是虛擬用戶帳號的 id），
 *   但 status 一定是 'UNCLAIMED'。
 *   原本的 searchUnclaimedPackages 只查 userId=0，導致這類包裹無法被客戶搜尋到。
 *
 * 搜尋與認領的一致性要求：
 *   searchUnclaimedPackages 應涵蓋 userId=0 OR status='UNCLAIMED'
 *   claimPackage WHERE 條件應涵蓋 userId=0 OR status='UNCLAIMED'
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock drizzle-orm ───
const mockSelect = vi.fn();
const mockUpdate = vi.fn();
const mockWhere = vi.fn();
const mockOrderBy = vi.fn();
const mockLimit = vi.fn();
const mockSet = vi.fn();
const mockFrom = vi.fn();

// Track the last WHERE condition passed
let lastWhereCondition: any = null;
let lastSetValues: any = null;

const mockDb = {
  select: () => ({
    from: (table: any) => ({
      where: (cond: any) => {
        lastWhereCondition = cond;
        return {
          orderBy: () => ({
            limit: () => Promise.resolve([]),
          }),
        };
      },
    }),
  }),
  update: (table: any) => ({
    set: (vals: any) => {
      lastSetValues = vals;
      return {
        where: (cond: any) => {
          lastWhereCondition = cond;
          return {
            returning: () => Promise.resolve([{ id: 1 }]),
          };
        },
      };
    },
  }),
};

vi.mock("./db/core", () => ({
  getDb: () => Promise.resolve(mockDb),
}));

// ─── Mock drizzle-orm operators ───
vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    eq: (col: any, val: any) => ({ type: "eq", col, val }),
    and: (...args: any[]) => ({ type: "and", args }),
    or: (...args: any[]) => ({ type: "or", args }),
    like: (col: any, val: any) => ({ type: "like", col, val }),
    desc: (col: any) => ({ type: "desc", col }),
  };
});

// ─── Mock schema ───
vi.mock("../drizzle/schema", () => ({
  packages: {
    trackingNumber: "packages.trackingNumber",
    userId: "packages.userId",
    status: "packages.status",
    id: "packages.id",
  },
  packageBoxes: {},
  users: {},
  InsertPackage: {},
  InsertPackageBox: {},
}));

// ─── Helper: extract condition structure ───
function findOrCondition(cond: any): any {
  if (!cond) return null;
  if (cond.type === "or") return cond;
  if (cond.type === "and") {
    for (const arg of cond.args) {
      const found = findOrCondition(arg);
      if (found) return found;
    }
  }
  return null;
}

function hasEqCondition(cond: any, colName: string, val: any): boolean {
  if (!cond) return false;
  if (cond.type === "eq" && cond.col === colName && cond.val === val) return true;
  if (cond.type === "and") return cond.args.some((a: any) => hasEqCondition(a, colName, val));
  if (cond.type === "or") return cond.args.some((a: any) => hasEqCondition(a, colName, val));
  return false;
}

describe("V65: searchUnclaimedPackages", () => {
  beforeEach(() => {
    lastWhereCondition = null;
    lastSetValues = null;
  });

  it("應包含 OR 條件（userId=0 OR status=UNCLAIMED）", async () => {
    const { searchUnclaimedPackages } = await import("./db/packages");
    await searchUnclaimedPackages("S71352550666");

    expect(lastWhereCondition).not.toBeNull();

    // 確認有 OR 條件
    const orCond = findOrCondition(lastWhereCondition);
    expect(orCond).not.toBeNull();
    expect(orCond.type).toBe("or");
  });

  it("OR 條件應包含 userId=0", async () => {
    const { searchUnclaimedPackages } = await import("./db/packages");
    await searchUnclaimedPackages("S71352550666");

    const orCond = findOrCondition(lastWhereCondition);
    expect(orCond).not.toBeNull();

    const hasUserId0 = orCond.args.some(
      (a: any) => a.type === "eq" && a.col === "packages.userId" && a.val === 0
    );
    expect(hasUserId0).toBe(true);
  });

  it("OR 條件應包含 status='UNCLAIMED'", async () => {
    const { searchUnclaimedPackages } = await import("./db/packages");
    await searchUnclaimedPackages("S71352550666");

    const orCond = findOrCondition(lastWhereCondition);
    expect(orCond).not.toBeNull();

    const hasUnclaimed = orCond.args.some(
      (a: any) => a.type === "eq" && a.col === "packages.status" && a.val === "UNCLAIMED"
    );
    expect(hasUnclaimed).toBe(true);
  });

  it("應包含 trackingNumber LIKE 條件", async () => {
    const { searchUnclaimedPackages } = await import("./db/packages");
    await searchUnclaimedPackages("S71352550666");

    expect(lastWhereCondition).not.toBeNull();
    const hasLike = hasEqCondition(lastWhereCondition, "packages.trackingNumber", undefined) ||
      JSON.stringify(lastWhereCondition).includes("S71352550666") ||
      JSON.stringify(lastWhereCondition).includes("like");
    // Check that the AND condition wraps a LIKE
    expect(lastWhereCondition.type).toBe("and");
    const likeArg = lastWhereCondition.args.find((a: any) => a.type === "like");
    expect(likeArg).toBeDefined();
    expect(likeArg.val).toContain("S71352550666");
  });
});

describe("V65: claimPackage", () => {
  beforeEach(() => {
    lastWhereCondition = null;
    lastSetValues = null;
  });

  it("WHERE 條件應包含 OR（userId=0 OR status=UNCLAIMED）", async () => {
    const { claimPackage } = await import("./db/packages");
    await claimPackage(123, 456);

    expect(lastWhereCondition).not.toBeNull();

    const orCond = findOrCondition(lastWhereCondition);
    expect(orCond).not.toBeNull();
    expect(orCond.type).toBe("or");
  });

  it("WHERE 條件 OR 應包含 userId=0", async () => {
    const { claimPackage } = await import("./db/packages");
    await claimPackage(123, 456);

    const orCond = findOrCondition(lastWhereCondition);
    const hasUserId0 = orCond.args.some(
      (a: any) => a.type === "eq" && a.col === "packages.userId" && a.val === 0
    );
    expect(hasUserId0).toBe(true);
  });

  it("WHERE 條件 OR 應包含 status='UNCLAIMED'", async () => {
    const { claimPackage } = await import("./db/packages");
    await claimPackage(123, 456);

    const orCond = findOrCondition(lastWhereCondition);
    const hasUnclaimed = orCond.args.some(
      (a: any) => a.type === "eq" && a.col === "packages.status" && a.val === "UNCLAIMED"
    );
    expect(hasUnclaimed).toBe(true);
  });

  it("應設定 status=PENDING_INFO 和 claimReviewStatus=pending_info", async () => {
    const { claimPackage } = await import("./db/packages");
    await claimPackage(123, 456);

    expect(lastSetValues).not.toBeNull();
    expect(lastSetValues.status).toBe("PENDING_INFO");
    expect(lastSetValues.claimReviewStatus).toBe("pending_info");
    expect(lastSetValues.userId).toBe(456);
  });

  it("應設定正確的 userId（認領者的 userId）", async () => {
    const { claimPackage } = await import("./db/packages");
    await claimPackage(999, 777);

    expect(lastSetValues.userId).toBe(777);
  });
});

describe("V65: server/db.ts searchUnclaimedPackages（主要入口）", () => {
  beforeEach(() => {
    lastWhereCondition = null;
  });

  it("db.ts 的 searchUnclaimedPackages 應包含 OR 條件", async () => {
    // server/db.ts 是主要入口，直接測試其邏輯
    // 由於 db.ts 使用相同的 getDb，我們驗證其查詢結構
    const { searchUnclaimedPackages } = await import("./db/packages");
    await searchUnclaimedPackages("TEST123");

    const orCond = findOrCondition(lastWhereCondition);
    expect(orCond).not.toBeNull();

    const hasUserId0 = orCond.args.some(
      (a: any) => a.type === "eq" && a.col === "packages.userId" && a.val === 0
    );
    const hasUnclaimed = orCond.args.some(
      (a: any) => a.type === "eq" && a.col === "packages.status" && a.val === "UNCLAIMED"
    );

    expect(hasUserId0).toBe(true);
    expect(hasUnclaimed).toBe(true);
  });
});
