import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MallProduct,
  MallSku,
  MallSkuCost,
  Warehouse,
  User,
  InsertMallSkuCost,
} from "../drizzle/schema";
import type {
  MallProductAdminRuntime,
  MallProductAdminStore,
  MallProductAdminActor,
  MallProductAdminAudit,
} from "./services/mallProductAdmin";
import type { MallBulkInput } from "../shared/mallV397Bulk";
import type { MallCostInputs } from "../shared/mallV397Costs";
import type { TrpcContext } from "./_core/context";
import { SQL, getTableName } from "drizzle-orm";
import { PgDialect, type PgTable } from "drizzle-orm/pg-core";
const io = vi.hoisted(() => ({
  runtime: null as MallProductAdminRuntime | null,
  getDb: vi.fn<() => Promise<never>>(() =>
    Promise.reject(new Error("UNCONFIGURED_DB_MOCK"))
  ),
  withTransaction: vi.fn<() => Promise<never>>(() =>
    Promise.reject(new Error("UNCONFIGURED_TX_MOCK"))
  ),
  getUserById: vi.fn<(id: number) => Promise<User | undefined>>(() =>
    Promise.reject(new Error("UNCONFIGURED_USER_MOCK"))
  ),
  getUserPermissions: vi.fn<(id: number) => Promise<string[]>>(() =>
    Promise.reject(new Error("UNCONFIGURED_PERMISSION_MOCK"))
  ),
}));
vi.mock("./db", () => ({
  getDb: io.getDb,
  withTransaction: io.withTransaction,
  getUserById: io.getUserById,
  getUserPermissions: io.getUserPermissions,
}));
vi.mock("./_core/env", () => ({ ENV: { adminEmail: "owner@example.test" } }));
vi.mock("./_core/rateLimiter", () => ({
  checkRateLimit: () => {
    throw new Error("UNCONFIGURED_RATE_MOCK");
  },
  getClientIp: () => {
    throw new Error("UNCONFIGURED_IP_MOCK");
  },
}));
vi.mock("./services/mallProductAdminStore", async importOriginal => {
  const original =
    await importOriginal<typeof import("./services/mallProductAdminStore")>();
  const configured = () => {
    if (!io.runtime) throw new Error("UNCONFIGURED_RUNTIME_MOCK");
    return io.runtime;
  };
  const runtime: MallProductAdminRuntime = {
    actor: id => configured().actor(id),
    transaction: run => configured().transaction(run),
    now: () => configured().now(),
  };
  return { ...original, mallProductAdminRuntime: runtime };
});
import {
  createMallProductAdminService,
  cost as defaultCost,
} from "./services/mallProductAdmin";
import { mallProductAdminStore } from "./services/mallProductAdminStore";
import { mallProductAdminRouter } from "./routers/mallProductAdmin";
import { router } from "./_core/trpc";
import type { Tx } from "./services/mallCore";
import { skuCombinationKey } from "../shared/mall";
import { mallBulkReceiptSchema } from "./services/mallProductAdminRules";
const at = new Date("2026-11-16T14:44:00Z");
const product = (id = 2, warehouseId = 6): MallProduct => ({
  id,
  name: `商品${id}`,
  description: "商品規格說明",
  youtubeUrl: null,
  imageUrls: ["https://res.cloudinary.com/unit/image/upload/product.jpg"],
  warehouseId,
  isActive: true,
  sortOrder: 1,
  revision: 5,
  createdAt: at,
  updatedAt: at,
});
const sku = (id = 3, productId = 2): MallSku => ({
  id,
  productId,
  skuCode: `SKU-${id}`,
  combinationKey: skuCombinationKey({ color: String(id), size: "", style: "" }),
  color: String(id),
  size: "",
  style: "",
  imageUrl: null,
  warehousePrice: "100.00",
  directPrice: "120.00",
  saleMode: "IN_STOCK",
  stockOnHand: 10,
  stockReserved: 7,
  preorderLimit: 20,
  preorderReserved: 8,
  leadTimeDays: null,
  batchKey: "",
  isActive: true,
  revision: 4,
  createdAt: at,
  updatedAt: at,
});
const warehouse = (id = 6): Warehouse => ({
  id,
  code: `WH-${id}`,
  name: "測試倉",
  recipient: "物流倉",
  phone: "00000000",
  postalCode: "",
  address: "隔離測試地址",
  isDefault: false,
  isActive: true,
  revision: 1,
  createdAt: at,
  updatedAt: at,
});
const actor: MallProductAdminActor = {
  id: 9,
  isActive: true,
  role: "user",
  permissions: ["mall_products", "mall_costs"],
};
const user: User = {
  id: 9,
  openId: "unit-member",
  piggyId: null,
  email: "staff@example.test",
  passwordHash: null,
  name: "測試會員",
  avatar: null,
  phone: null,
  defaultAddress: null,
  defaultTaxId: null,
  defaultInvoiceTitle: null,
  permissions: null,
  isActive: true,
  loginMethod: null,
  role: "user",
  level: "NORMAL",
  memberNo: "RP009",
  referralCode: null,
  referrerId: null,
  lineUserId: null,
  lineDisplayName: null,
  linePictureUrl: null,
  lineLinkedAt: null,
  emailVerified: false,
  emailVerifyToken: null,
  emailVerifyExpiry: null,
  passwordResetToken: null,
  passwordResetExpiry: null,
  notificationPrefs: null,
  createdAt: at,
  updatedAt: at,
  lastSignedIn: at,
};
const ctx = (u: User | null): TrpcContext => ({
  user: u,
  req: { headers: {} } as TrpcContext["req"],
  res: {} as TrpcContext["res"],
});
const harness = router({ mallAdmin: mallProductAdminRouter });
const bulk = (): MallBulkInput => ({
  requestKey: "bulk-request-001",
  reason: "更新售價庫存",
  products: [{ productId: 2, expectedRevision: 5, sortOrder: 8 }],
  skus: [
    {
      skuId: 3,
      productId: 2,
      expectedRevision: 4,
      expectedProductRevision: 5,
      stockDelta: -3,
      warehousePrice: "90",
      directPrice: "110",
    },
  ],
});
const costInput = (): MallCostInputs["saveCost"] => ({
  skuId: 3,
  expectedRevision: 0,
  expectedSkuRevision: 4,
  productCostCny: "1.2345",
  chinaFreightCny: "0",
  reinforcementCny: "0.1234",
  taiwanFreightTwd: "0.0001",
  exchangeRate: "4.12345678",
  rateSource: "人工估算",
  rateAsOf: "2026-11-16T22:44:00+08:00",
  reason: "私有成本原因",
});
interface State {
  products: MallProduct[];
  skus: MallSku[];
  warehouses: Warehouse[];
  costs: MallSkuCost[];
  audits: MallProductAdminAudit[];
}
function memory() {
  let state: State = {
    products: [product()],
    skus: [sku()],
    warehouses: [warehouse()],
    costs: [],
    audits: [],
  };
  let currentActor: MallProductAdminActor | null = {
    ...actor,
    permissions: [...actor.permissions],
  };
  const trace: string[] = [],
    failures = {
      skuCas: false,
      productCas: false,
      costCas: false,
      audit: false,
      drift: false,
    };
  let tail: Promise<void> = Promise.resolve();
  const runtime: MallProductAdminRuntime = {
    actor: vi.fn(async () => currentActor),
    now: () => at,
    async transaction(run) {
      // Typed serial transaction mock with copy-on-write rollback, no DB fallback.
      const prior = tail;
      let release: () => void = () => {
        throw new Error("UNCONFIGURED_RELEASE");
      };
      tail = new Promise<void>(resolve => {
        release = resolve;
      });
      await prior;
      const pending = structuredClone(state);
      const store: MallProductAdminStore = {
        async lockBulkRequest(id, key) {
          trace.push(`request:${id}:${key}`);
        },
        async bulkReceipt(id, key) {
          trace.push("receipt");
          return (
            pending.audits.find(
              a =>
                a.actor === id &&
                a.action === "MALL_PRODUCT_BULK" &&
                a.targetId === `bulk:${id}:${key}`
            )?.details ?? null
          );
        },
        async lockBulkRows(ids) {
          trace.push(`lock:${ids.join(",")}`);
          return {
            products: pending.products.filter(p => ids.includes(p.id)),
            skus: pending.skus.filter(s => ids.includes(s.productId)),
            warehouses: pending.warehouses,
            warehouseDriftProductIds: failures.drift ? ids : [],
          };
        },
        async assertPromotionPrices(skus) {
          for (const sku of skus) { if (!pending.skus.some(s => s.id === sku.id)) throw new Error("UNKNOWN_PROMOTION_SKU"); }
        },
        async lockCostSku(id) {
          trace.push(`cost-sku:${id}`);
          return pending.skus.find(s => s.id === id) ?? null;
        },
        async readCost(id, lock) {
          trace.push(`cost:${id}:${lock}`);
          return pending.costs.find(c => c.skuId === id) ?? null;
        },
        async saveCost(row, expected) {
          trace.push("cost-write");
          if (failures.costCas) return null;
          const before = pending.costs.find(c => c.skuId === row.skuId);
          if ((before?.revision ?? 0) !== expected) return null;
          if (
            row.revision === undefined ||
            row.createdAt === undefined ||
            row.updatedAt === undefined
          )
            throw new Error("COST_REQUIRED_METADATA");
          const saved: MallSkuCost = {
            skuId: row.skuId,
            productCostCny: row.productCostCny ?? null,
            chinaFreightCny: row.chinaFreightCny ?? null,
            reinforcementCny: row.reinforcementCny ?? null,
            taiwanFreightTwd: row.taiwanFreightTwd ?? null,
            exchangeRate: row.exchangeRate ?? null,
            rateSource: row.rateSource ?? null,
            rateAsOf: row.rateAsOf ?? null,
            revision: row.revision,
            createdBy: row.createdBy,
            updatedBy: row.updatedBy,
            reason: row.reason,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
          };
          pending.costs = [
            ...pending.costs.filter(c => c.skuId !== saved.skuId),
            saved,
          ];
          return saved;
        },
        async updateProduct(before, after) {
          trace.push(`product-write:${before.id}`);
          if (failures.productCas) return null;
          const index = pending.products.findIndex(
            p => p.id === before.id && p.revision === before.revision
          );
          if (index < 0) return null;
          pending.products[index] = after;
          return after;
        },
        async updateSku(before, after) {
          trace.push(`sku-write:${before.id}`);
          if (failures.skuCas) return null;
          const index = pending.skus.findIndex(
            s => s.id === before.id && s.revision === before.revision
          );
          if (index < 0) return null;
          pending.skus[index] = after;
          return after;
        },
        async audit(input) {
          trace.push("audit");
          if (failures.audit) throw new Error("AUDIT_FAILURE");
          pending.audits.push(input);
        },
      };
      try {
        const result = await run(store);
        state = pending;
        return result;
      } finally {
        release();
      }
    },
  };
  return {
    runtime,
    service: createMallProductAdminService(runtime),
    trace,
    failures,
    state: () => state,
    setActor: (a: MallProductAdminActor | null) => {
      currentActor = a;
    },
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  io.runtime = null;
  io.getUserPermissions
    .mockReset()
    .mockRejectedValue(new Error("UNCONFIGURED_PERMISSION_MOCK"));
});

describe("V397 private cost actual service", () => {
  it("missing runtime/DB mocks fail closed without a real connection", async () => {
    await expect(defaultCost(9, { skuId: 3 })).rejects.toThrow(
      "UNCONFIGURED_RUNTIME_MOCK"
    );
    expect(io.getDb).not.toHaveBeenCalled();
    expect(io.withTransaction).not.toHaveBeenCalled();
  });
  it.each([
    null,
    { ...actor, isActive: false },
    { ...actor, role: "admin", permissions: ["mall_products"] },
    { ...actor, permissions: ["mall_orders"] },
  ])("denies absent/inactive/generic admin or non-cost grant", async value => {
    const m = memory();
    m.setActor(value);
    await expect(m.service.cost(9, { skuId: 3 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(m.trace).toEqual([]);
  });
  it.each(["mall_costs", "super_admin"])(
    "allows independent %s and returns every missing field NULL",
    async grant => {
      const m = memory();
      m.setActor({ ...actor, permissions: [grant] });
      const result = await m.service.cost(9, { skuId: 3 });
      expect(result).toMatchObject({
        revision: 0,
        productCostCny: null,
        chinaFreightCny: null,
        reinforcementCny: null,
        taiwanFreightTwd: null,
        exchangeRate: null,
        estimate: {
          complete: false,
          perUnitTotal: null,
          total: null,
          missingFields: [
            "productCostCny",
            "chinaFreightCny",
            "reinforcementCny",
            "taiwanFreightTwd",
            "exchangeRate",
          ],
        },
      });
      expect(m.state().costs).toEqual([]);
    }
  );
  it("saves four-place/eight-place exact values and private metadata without touching prices", async () => {
    const m = memory();
    const before = structuredClone(m.state().skus);
    const saved = await m.service.saveCost(9, costInput());
    expect(saved).toMatchObject({
      productCostCny: "1.2345",
      chinaFreightCny: "0.0000",
      reinforcementCny: "0.1234",
      taiwanFreightTwd: "0.0001",
      exchangeRate: "4.12345678",
      revision: 1,
      rateAsOf: at.toISOString(),
      estimate: { complete: true, total: "5.60" },
    });
    expect(m.state().skus).toEqual(before);
    expect(m.state().audits[0].details).not.toContain("1.2345");
    expect(m.state().audits[0].details).not.toContain("私有成本原因");
    expect(m.state().costs[0].reason).toBe("私有成本原因");
  });
  it("partial save preserves independent NULL and explicit zeros", async () => {
    const m = memory();
    const result = await m.service.saveCost(9, {
      ...costInput(),
      productCostCny: null,
      reinforcementCny: null,
      exchangeRate: null,
    });
    expect(result).toMatchObject({
      productCostCny: null,
      chinaFreightCny: "0.0000",
      reinforcementCny: null,
      taiwanFreightTwd: "0.0001",
      exchangeRate: null,
      estimate: {
        complete: false,
        total: null,
        missingFields: ["productCostCny", "reinforcementCny", "exchangeRate"],
      },
    });
  });
  it("initial expectedRevision=0 cannot overwrite; updates preserve creator/time", async () => {
    const m = memory();
    await m.service.saveCost(9, costInput());
    await expect(m.service.saveCost(9, costInput())).rejects.toMatchObject({
      code: "CONFLICT",
    });
    m.setActor({ ...actor, id: 10 });
    const updated = await m.service.saveCost(10, {
      ...costInput(),
      expectedRevision: 1,
      productCostCny: "0",
    });
    expect(updated.revision).toBe(2);
    expect(m.state().costs[0]).toMatchObject({
      createdBy: 9,
      updatedBy: 10,
      createdAt: at,
    });
  });
  it("SKU version conflict / missing SKU fails before writes", async () => {
    const m = memory();
    await expect(
      m.service.saveCost(9, { ...costInput(), expectedSkuRevision: 3 })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(m.service.cost(9, { skuId: 404 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(m.state().costs).toEqual([]);
  });
  it.each([
    { exchangeRate: "0" },
    { productCostCny: "1.00001" },
    { exchangeRate: "1.000000001" },
    { productCostCny: "1e2" },
    { productCostCny: "-1" },
  ])("invalid precision/rate/amount fails without writes", async patch => {
    const m = memory();
    await expect(
      m.service.saveCost(9, { ...costInput(), ...patch })
    ).rejects.toThrow();
    expect(m.trace).toEqual([]);
  });
  it("cost CAS/audit failure rolls back the whole transaction", async () => {
    const m = memory();
    m.failures.costCas = true;
    await expect(m.service.saveCost(9, costInput())).rejects.toMatchObject({
      code: "CONFLICT",
    });
    m.failures.costCas = false;
    m.failures.audit = true;
    await expect(m.service.saveCost(9, costInput())).rejects.toThrow(
      "AUDIT_FAILURE"
    );
    expect(m.state().costs).toEqual([]);
    expect(m.state().audits).toEqual([]);
  });
  it("concurrent first insert permits one revision and one audit", async () => {
    const m = memory();
    const results = await Promise.allSettled([
      m.service.saveCost(9, costInput()),
      m.service.saveCost(9, costInput()),
    ]);
    expect(results.map(r => r.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(m.state().costs).toHaveLength(1);
    expect(m.state().audits).toHaveLength(1);
  });
});

describe("V397 all-batch atomic actual service", () => {
  it("preview exposes before→after, reservations and parent impact without any write", async () => {
    const m = memory();
    const before = structuredClone(m.state());
    const result = await m.service.previewBulk(9, bulk());
    expect(result).toMatchObject({
      canApply: true,
      atomic: true,
      skus: [
        {
          before: {
            stockOnHand: 10,
            stockReserved: 7,
            warehousePrice: "100.00",
          },
          after: {
            stockOnHand: 7,
            stockReserved: 7,
            warehousePrice: "90.00",
            directPrice: "110.00",
            revision: 5,
          },
        },
      ],
      products: [
        {
          before: { sortOrder: 1, revision: 5 },
          after: { sortOrder: 8, revision: 6 },
        },
      ],
    });
    expect(m.state()).toEqual(before);
    expect(m.trace).toEqual(["lock:2"]);
  });
  it("valid whole batch CAS updates once, audit contains explicit diff, costs never leak", async () => {
    const m = memory();
    await m.service.saveCost(9, costInput());
    const result = await m.service.bulkUpdate(9, bulk());
    expect(result.success).toBe(true);
    expect(m.state().products[0]).toMatchObject({
      revision: 6,
      sortOrder: 8,
      warehouseId: 6,
    });
    expect(m.state().skus[0]).toMatchObject({
      revision: 5,
      stockOnHand: 7,
      stockReserved: 7,
      warehousePrice: "90.00",
      directPrice: "110.00",
      skuCode: "SKU-3",
    });
    const text = JSON.stringify(result);
    for (const key of ["productCostCny", "exchangeRate", "私有成本原因"])
      expect(text).not.toContain(key);
    const audit = m.state().audits.find(a => a.action === "MALL_PRODUCT_BULK")!;
    expect(
      mallBulkReceiptSchema.parse(JSON.parse(audit.details)).diff
    ).toMatchObject({
      skus: [{ before: { stockOnHand: 10 }, after: { stockOnHand: 7 } }],
    });
  });
  it("SKU-only edit bumps parent revision once and preserves all immutable fields", async () => {
    const m = memory();
    const b = bulk();
    b.products = [];
    const old = structuredClone(m.state().skus[0]);
    await m.service.bulkUpdate(9, b);
    expect(m.state().products[0].revision).toBe(6);
    for (const key of [
      "productId",
      "skuCode",
      "combinationKey",
      "saleMode",
      "batchKey",
      "leadTimeDays",
      "imageUrl",
    ] as const)
      expect(m.state().skus[0][key]).toEqual(old[key]);
  });
  it("same request replays original result before rechecking stale revisions", async () => {
    const m = memory();
    const result = await m.service.bulkUpdate(9, bulk());
    const writes = m.trace.filter(t => t.includes("write")).length;
    expect(await m.service.bulkUpdate(9, bulk())).toEqual(result);
    expect(m.trace.filter(t => t.includes("write"))).toHaveLength(writes);
    expect(m.state().audits).toHaveLength(1);
  });
  it("same key changed payload fails closed with no second stockDelta", async () => {
    const m = memory();
    await m.service.bulkUpdate(9, bulk());
    await expect(
      m.service.bulkUpdate(9, { ...bulk(), reason: "不同內容" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(m.state().skus[0].stockOnHand).toBe(7);
  });
  it("concurrent repeated batch applies exactly one delta/audit", async () => {
    const m = memory();
    const [a, b] = await Promise.all([
      m.service.bulkUpdate(9, bulk()),
      m.service.bulkUpdate(9, bulk()),
    ]);
    expect(a).toEqual(b);
    expect(m.state().skus[0].stockOnHand).toBe(7);
    expect(m.state().audits).toHaveLength(1);
  });
  it.each(["SKU", "PRODUCT"] as const)(
    "one %s revision conflict rejects every row",
    async entity => {
      const m = memory();
      m.state().products.push(product(7));
      m.state().skus.push(sku(8, 7));
      const data = bulk();
      data.skus.push({
        skuId: 8,
        productId: 7,
        expectedRevision: entity === "SKU" ? 3 : 4,
        expectedProductRevision: entity === "PRODUCT" ? 4 : 5,
        stockDelta: 2,
      });
      const before = structuredClone(m.state());
      const result = await m.service.bulkUpdate(9, data);
      expect(result).toMatchObject({
        success: false,
        atomic: true,
        errors: expect.arrayContaining([
          expect.objectContaining({ code: "REVISION_CONFLICT" }),
        ]),
      });
      expect(m.state()).toEqual(before);
      expect(m.trace.some(t => t.includes("write"))).toBe(false);
    }
  );
  it.each([
    { stockDelta: -4 },
    { preorderLimit: 7 },
    { preorderLimit: null },
    { stockDelta: 2147483647 },
  ])("reserved stock/preorder/overflow rejects full batch", async patch => {
    const m = memory();
    const b = bulk();
    b.skus[0] = { ...b.skus[0], ...patch };
    const result = await m.service.bulkUpdate(9, b);
    expect(result).toMatchObject({
      success: false,
      atomic: true,
      errors: expect.arrayContaining([
        expect.objectContaining({ code: "RESERVED_FLOOR" }),
      ]),
    });
    expect(m.state().products[0].revision).toBe(5);
  });
  it("PREORDER cannot clear limit even zero reserved", async () => {
    const m = memory();
    Object.assign(m.state().skus[0], {
      saleMode: "PREORDER",
      leadTimeDays: 7,
      preorderReserved: 0,
    });
    const b = bulk();
    b.skus[0].preorderLimit = null;
    expect(await m.service.bulkUpdate(9, b)).toMatchObject({ success: false });
  });
  it.each(["inactive", "drift", "missing"])(
    "warehouse %s fails all writes",
    async mode => {
      const m = memory();
      if (mode === "inactive") m.state().warehouses[0].isActive = false;
      if (mode === "drift") m.failures.drift = true;
      if (mode === "missing") m.state().warehouses = [];
      expect(await m.service.bulkUpdate(9, bulk())).toMatchObject({
        success: false,
        errors: expect.arrayContaining([
          expect.objectContaining({ code: "WAREHOUSE_UNAVAILABLE" }),
        ]),
      });
      expect(m.state().skus[0].revision).toBe(4);
    }
  );
  it("cannot activate without images/usable SKU or turn last SKU off under active product", async () => {
    const m = memory();
    m.state().products[0].imageUrls = [];
    expect(await m.service.bulkUpdate(9, bulk())).toMatchObject({
      success: false,
    });
    m.state().products[0].imageUrls = product().imageUrls;
    const b = bulk();
    b.skus[0].isActive = false;
    expect(await m.service.bulkUpdate(9, b)).toMatchObject({ success: false });
    b.products[0].isActive = false;
    expect(await m.service.bulkUpdate(9, b)).toMatchObject({ success: true });
  });
  it.each([
    "skuCode",
    "productId",
    "warehouseId",
    "saleMode",
    "exchangeRate",
    "cost",
    "promotionId",
    "delete",
    "imageUrl",
  ])(
    "bulk forbids field %s, no delete/cost/activity/warehouse writes",
    async field => {
      const m = memory();
      const b = bulk();
      const illegal: unknown = {
        ...b,
        skus: [
          { ...b.skus[0], [field]: field === "productId" ? 404 : "forbidden" },
        ],
      };
      if (field === "productId")
        expect(
          await m.service.bulkUpdate(9, illegal as MallBulkInput)
        ).toMatchObject({ success: false });
      else
        await expect(
          m.service.bulkUpdate(9, illegal as MallBulkInput)
        ).rejects.toThrow();
      expect(m.state().audits).toEqual([]);
    }
  );
  it.each(["0", "-1", "1.0001", "1e3", "1000000000000"])(
    "invalid sale price %s rejected before tx",
    async value => {
      const m = memory();
      const b = bulk();
      b.skus[0].warehousePrice = value;
      await expect(m.service.bulkUpdate(9, b)).rejects.toThrow();
      expect(m.trace).toEqual([]);
    }
  );
  it("duplicates and inconsistent parent versions are rejected", async () => {
    const m = memory();
    const b = bulk();
    await expect(
      m.service.bulkUpdate(9, { ...b, skus: [...b.skus, ...b.skus] })
    ).rejects.toThrow();
    b.skus[0].expectedProductRevision = 4;
    await expect(m.service.bulkUpdate(9, b)).rejects.toThrow();
    expect(m.trace).toEqual([]);
  });
  it.each(["skuCas", "productCas", "audit"] as const)(
    "late %s failure rolls back parent and every SKU/audit",
    async mode => {
      const m = memory();
      const before = structuredClone(m.state());
      m.failures[mode] = true;
      if (mode === "audit")
        await expect(m.service.bulkUpdate(9, bulk())).rejects.toThrow(
          "AUDIT_FAILURE"
        );
      else
        expect(await m.service.bulkUpdate(9, bulk())).toMatchObject({
          success: false,
          atomic: true,
        });
      expect(m.state()).toEqual(before);
    }
  );
  it("deterministically locks unsorted cross-product input; reordered retry hashes same", async () => {
    const m = memory();
    m.state().products.push(product(7));
    m.state().skus.push(sku(8, 7));
    const b = bulk();
    b.skus.unshift({
      skuId: 8,
      productId: 7,
      expectedRevision: 4,
      expectedProductRevision: 5,
      stockDelta: 0,
    });
    const result = await m.service.bulkUpdate(9, b);
    expect(m.trace).toContain("lock:2,7");
    expect(m.trace.filter(t => t.includes("write"))).toEqual([
      "product-write:2",
      "product-write:7",
      "sku-write:3",
      "sku-write:8",
    ]);
    expect(
      await m.service.bulkUpdate(9, { ...b, skus: [...b.skus].reverse() })
    ).toEqual(result);
  });
  it("non-product permissions deny mutation despite a cost grant", async () => {
    const m = memory();
    m.setActor({ ...actor, permissions: ["mall_costs"] });
    await expect(m.service.bulkUpdate(9, bulk())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(m.trace).toEqual([]);
  });
});

describe("V397 prepared router uses real middleware and service", () => {
  it("anonymous denied and generic admin/owner cannot bypass costs grant", async () => {
    const m = memory();
    io.runtime = m.runtime;
    await expect(
      harness.createCaller(ctx(null)).mallAdmin.cost({ skuId: 3 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    io.getUserPermissions.mockResolvedValue(["mall_products"]);
    await expect(
      harness
        .createCaller(
          ctx({ ...user, role: "admin", email: "owner@example.test" })
        )
        .mallAdmin.cost({ skuId: 3 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(m.trace).toEqual([]);
  });
  it("granted cost save executes actual private service, bulk mapped mall_products", async () => {
    const m = memory();
    io.runtime = m.runtime;
    io.getUserPermissions.mockResolvedValue(["mall_costs", "mall_products"]);
    const caller = harness.createCaller(ctx(user));
    expect(await caller.mallAdmin.saveCost(costInput())).toMatchObject({
      revision: 1,
      estimate: { complete: true },
    });
    expect(await caller.mallAdmin.previewBulk(bulk())).toMatchObject({
      canApply: true,
    });
    expect(await caller.mallAdmin.bulkUpdate(bulk())).toMatchObject({
      success: true,
    });
  });
  it("middleware missing permission mock fails closed, never uses DB", async () => {
    const m = memory();
    io.runtime = m.runtime;
    await expect(
      harness.createCaller(ctx(user)).mallAdmin.cost({ skuId: 3 })
    ).rejects.toThrow("UNCONFIGURED_PERMISSION_MOCK");
    expect(m.trace).toEqual([]);
    expect(io.getDb).not.toHaveBeenCalled();
  });
  it("service repeats private grant even after middleware succeeds", async () => {
    const m = memory();
    m.setActor({ ...actor, permissions: ["mall_products"] });
    io.runtime = m.runtime;
    io.getUserPermissions.mockResolvedValue(["mall_costs"]);
    await expect(
      harness.createCaller(ctx(user)).mallAdmin.cost({ skuId: 3 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(m.trace).toEqual([]);
  });
});

// Narrow typed Drizzle chain mock; unexpected operations fail immediately.
interface QueryStep {
  table: string;
  rows: unknown[];
  lock?: boolean;
}
function queryTx(steps: QueryStep[]) {
  const trace: string[] = [],
    sqlText: string[] = [];
  const dialect = new PgDialect();
  let remaining = [...steps];
  const select = vi.fn(() => ({
    from(table: PgTable) {
      const name = getTableName(table),
        step = remaining.shift();
      if (!step || step.table !== name)
        throw new Error(`UNCONFIGURED_SELECT:${name}`);
      trace.push(`select:${name}`);
      let locked = false;
      const query = {
        where(condition: SQL) {
          sqlText.push(dialect.sqlToQuery(condition).sql);
          return query;
        },
        orderBy(...ordering: SQL[]) {
          sqlText.push(ordering.map(o => dialect.sqlToQuery(o).sql).join(","));
          return query;
        },
        limit() {
          return query;
        },
        for(mode: string) {
          if (mode !== "update") throw new Error("UNCONFIGURED_LOCK");
          locked = true;
          trace.push(`lock:${name}`);
          return query;
        },
        then(
          resolve: (rows: unknown[]) => unknown,
          reject: (reason: unknown) => unknown
        ) {
          if (step.lock !== undefined && locked !== step.lock)
            return Promise.reject(new Error("LOCK_MISMATCH")).then(
              resolve,
              reject
            );
          return Promise.resolve(step.rows).then(resolve, reject);
        },
      };
      return query;
    },
  }));
  const execute = vi.fn(async (statement: SQL) => {
    trace.push("execute");
    sqlText.push(dialect.sqlToQuery(statement).sql);
  });
  const tx = {
    select,
    execute,
    insert: () => {
      throw new Error("UNCONFIGURED_INSERT");
    },
    update: () => {
      throw new Error("UNCONFIGURED_UPDATE");
    },
    delete: () => {
      throw new Error("DELETE_FORBIDDEN");
    },
  } as unknown as Tx;
  return { tx, trace, sqlText, remaining: () => remaining };
}
describe("V397 actual Drizzle lock adapter", () => {
  it("matches checkout warehouse→sorted products→all sorted SKU lock order", async () => {
    const q = queryTx([
      { table: "mall_products", rows: [product(7, 9), product()], lock: false },
      { table: "warehouses", rows: [warehouse(), warehouse(9)], lock: true },
      { table: "mall_products", rows: [product(), product(7, 9)], lock: true },
      { table: "mall_skus", rows: [sku(), sku(8, 7)], lock: true },
    ]);
    const rows = await mallProductAdminStore(q.tx).lockBulkRows([7, 2]);
    expect(rows.skus).toHaveLength(2);
    expect(q.trace.filter(t => t.startsWith("lock"))).toEqual([
      "lock:warehouses",
      "lock:mall_products",
      "lock:mall_skus",
    ]);
    expect(q.sqlText).toContain('"warehouses"."id" asc');
    expect(q.sqlText).toContain('"mall_products"."id" asc');
    expect(q.sqlText).toContain('"mall_skus"."id" asc');
    expect(q.sqlText.some(t => t.includes('"mall_skus"."productId"'))).toBe(
      true
    );
    expect(q.remaining()).toEqual([]);
  });
  it("warehouse drift never asks for late warehouse lock", async () => {
    const q = queryTx([
      { table: "mall_products", rows: [product()], lock: false },
      { table: "warehouses", rows: [warehouse()], lock: true },
      { table: "mall_products", rows: [product(2, 9)], lock: true },
      { table: "mall_skus", rows: [sku()], lock: true },
    ]);
    const rows = await mallProductAdminStore(q.tx).lockBulkRows([2]);
    expect(rows.warehouseDriftProductIds).toEqual([2]);
    expect(q.trace.filter(t => t === "lock:warehouses")).toHaveLength(1);
  });
  it("cost locks only SKU then cost, no product/warehouse/price IO", async () => {
    const q = queryTx([
      { table: "mall_skus", rows: [sku()], lock: true },
      { table: "mall_sku_costs", rows: [], lock: true },
    ]);
    const store = mallProductAdminStore(q.tx);
    await store.lockCostSku(3);
    await store.readCost(3, true);
    expect(q.trace).toEqual([
      "select:mall_skus",
      "lock:mall_skus",
      "select:mall_sku_costs",
      "lock:mall_sku_costs",
    ]);
  });
  it("request uses same transaction advisory lock, missing query mock fails closed", async () => {
    const q = queryTx([]);
    const store = mallProductAdminStore(q.tx);
    await store.lockBulkRequest(9, "bulk-request-001");
    expect(q.sqlText[0]).toContain("pg_advisory_xact_lock");
    await expect(store.lockBulkRows([2])).rejects.toThrow(
      "UNCONFIGURED_SELECT:mall_products"
    );
    expect(io.getDb).not.toHaveBeenCalled();
  });
});

interface WriteCapture {
  table: string;
  kind: "insert" | "update";
  fields: Record<string, unknown>;
  whereSql?: string;
  conflictGuard?: boolean;
}
function writeTx(returnRows: unknown[]) {
  const captures: WriteCapture[] = [],
    dialect = new PgDialect();
  const make = (kind: WriteCapture["kind"], table: PgTable) => {
    const capture: WriteCapture = {
      table: getTableName(table),
      kind,
      fields: {},
    };
    captures.push(capture);
    const query = {
      set(fields: Record<string, unknown>) {
        capture.fields = fields;
        return query;
      },
      values(fields: Record<string, unknown>) {
        capture.fields = fields;
        return query;
      },
      where(condition: SQL) {
        capture.whereSql = dialect.sqlToQuery(condition).sql;
        return query;
      },
      onConflictDoNothing() {
        capture.conflictGuard = true;
        return query;
      },
      returning: async () => returnRows,
      then(
        resolve: (rows: unknown[]) => unknown,
        reject: (reason: unknown) => unknown
      ) {
        return Promise.resolve(returnRows).then(resolve, reject);
      },
    };
    return query;
  };
  const tx = {
    update: (table: PgTable) => make("update", table),
    insert: (table: PgTable) => make("insert", table),
    select: () => {
      throw new Error("UNCONFIGURED_SELECT");
    },
    delete: () => {
      throw new Error("DELETE_FORBIDDEN");
    },
    execute: () => {
      throw new Error("UNCONFIGURED_EXECUTE");
    },
  } as unknown as Tx;
  return { tx, captures };
}
describe("V397 actual adapter write whitelist/CAS", () => {
  it("product writes only sort/active/revision/time with parent+warehouse CAS", async () => {
    const before = product(),
      after = { ...before, sortOrder: 8, revision: 6 };
    const q = writeTx([after]);
    expect(
      await mallProductAdminStore(q.tx).updateProduct(before, after)
    ).toEqual(after);
    expect(Object.keys(q.captures[0].fields).sort()).toEqual([
      "isActive",
      "revision",
      "sortOrder",
      "updatedAt",
    ]);
    for (const column of ["id", "revision", "warehouseId"])
      expect(q.captures[0].whereSql).toContain(`"mall_products"."${column}"`);
  });
  it("SKU writes only dual prices/stock delta result/preorder/active/revision/time with CAS", async () => {
    const before = sku(),
      after = { ...before, stockOnHand: 7, revision: 5 };
    const q = writeTx([after]);
    await mallProductAdminStore(q.tx).updateSku(before, after);
    expect(Object.keys(q.captures[0].fields).sort()).toEqual([
      "directPrice",
      "isActive",
      "preorderLimit",
      "revision",
      "stockOnHand",
      "updatedAt",
      "warehousePrice",
    ]);
    for (const column of ["id", "revision", "productId"])
      expect(q.captures[0].whereSql).toContain(`"mall_skus"."${column}"`);
    expect(q.captures[0].fields).not.toHaveProperty("stockReserved");
    expect(q.captures[0].fields).not.toHaveProperty("preorderReserved");
  });
  it("cost first insert has conflict guard; update preserves creator/time and CAS", async () => {
    const row: InsertMallSkuCost = {
      skuId: 3,
      productCostCny: null,
      chinaFreightCny: "0.0000",
      reinforcementCny: null,
      taiwanFreightTwd: null,
      exchangeRate: null,
      rateSource: null,
      rateAsOf: null,
      revision: 1,
      createdBy: 9,
      updatedBy: 9,
      reason: "內部",
      createdAt: at,
      updatedAt: at,
    };
    const q = writeTx([]);
    const store = mallProductAdminStore(q.tx);
    expect(await store.saveCost(row, 0)).toBeNull();
    expect(q.captures[0]).toMatchObject({
      table: "mall_sku_costs",
      kind: "insert",
      conflictGuard: true,
      fields: { productCostCny: null, chinaFreightCny: "0.0000" },
    });
    expect(await store.saveCost({ ...row, revision: 2 }, 1)).toBeNull();
    expect(q.captures[1].fields).not.toHaveProperty("createdBy");
    expect(q.captures[1].fields).not.toHaveProperty("createdAt");
    expect(q.captures[1].whereSql).toContain('"mall_sku_costs"."revision"');
  });
  it("CAS absent returning stays null, general audit has no hidden provider/notification writes", async () => {
    const q = writeTx([]),
      store = mallProductAdminStore(q.tx);
    expect(await store.updateProduct(product(), product())).toBeNull();
    expect(await store.updateSku(sku(), sku())).toBeNull();
    await store.audit({
      actor: 9,
      action: "MALL_PRODUCT_BULK",
      targetId: "bulk:9:unit-request",
      details: "receipt",
    });
    expect(q.captures.map(c => c.table)).toEqual([
      "mall_products",
      "mall_skus",
      "activity_logs",
    ]);
    expect(q.captures[2].fields).toMatchObject({
      userId: 9,
      action: "MALL_PRODUCT_BULK",
    });
  });
});
describe("V397 additional locked validation", () => {
  it("product/SKU max revision is rejected before any write", async () => {
    for (const entity of ["product", "sku"] as const) {
      const m = memory();
      if (entity === "product") m.state().products[0].revision = 2147483647;
      else m.state().skus[0].revision = 2147483647;
      const b = bulk();
      if (entity === "product") {
        b.products[0].expectedRevision = 2147483647;
        b.skus[0].expectedProductRevision = 2147483647;
      } else b.skus[0].expectedRevision = 2147483647;
      expect(await m.service.bulkUpdate(9, b)).toMatchObject({
        success: false,
      });
      expect(m.trace.some(t => t.includes("write"))).toBe(false);
    }
  });
  it("sort/boolean illegal input is rejected without coercion", async () => {
    const m = memory();
    for (const patch of [
      { sortOrder: 1.5 },
      { sortOrder: 2147483648 },
      { isActive: "true" },
    ]) {
      const illegal: unknown = {
        ...bulk(),
        products: [{ ...bulk().products[0], ...patch }],
      };
      await expect(
        m.service.bulkUpdate(9, illegal as MallBulkInput)
      ).rejects.toThrow();
    }
    expect(m.trace).toEqual([]);
  });
  it("missing product and malformed stored receipt fail closed", async () => {
    const m = memory();
    m.state().products = [];
    expect(await m.service.bulkUpdate(9, bulk())).toMatchObject({
      success: false,
      errors: expect.arrayContaining([
        expect.objectContaining({ code: "NOT_FOUND" }),
      ]),
    });
    const n = memory();
    n.state().audits.push({
      actor: 9,
      action: "MALL_PRODUCT_BULK",
      targetId: "bulk:9:bulk-request-001",
      details: "{}",
    });
    await expect(n.service.bulkUpdate(9, bulk())).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(n.state().skus[0].stockOnHand).toBe(10);
  });
});

describe("V397 cost exact rounding through actual service", () => {
  it("explicit all-zero amounts represent free; half-cent rounds once at final TWD scale", async () => {
    const m = memory();
    const zero = await m.service.saveCost(9, {
      ...costInput(),
      productCostCny: "0",
      chinaFreightCny: "0",
      reinforcementCny: "0",
      taiwanFreightTwd: "0",
      exchangeRate: "4.5",
    });
    expect(zero.estimate).toMatchObject({
      complete: true,
      total: "0.00",
      missingFields: [],
    });
    const half = await m.service.saveCost(9, {
      ...costInput(),
      expectedRevision: 1,
      productCostCny: "0.0001",
      chinaFreightCny: "0",
      reinforcementCny: "0",
      taiwanFreightTwd: "0",
      exchangeRate: "50.00000000",
    });
    expect(half.estimate).toMatchObject({
      complete: true,
      perUnitTotal: "0.01",
      total: "0.01",
    });
    expect(m.state().skus[0].warehousePrice).toBe("100.00");
  });
});
