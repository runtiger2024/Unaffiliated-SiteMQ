import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { and, count, eq, inArray, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolClient } from "pg";
import * as s from "../drizzle/schema";
import type {
  MallAdminProductDTO,
  MallAdminInputs,
  MallInputs,
} from "../shared/mall";
import type { TrpcContext } from "./_core/context";
// Only dependency injection seams: no query or query-result mocks, no production db import.
const seams = vi.hoisted(() => ({ getDb: vi.fn(), withTransaction: vi.fn() }));
const external = vi.hoisted(() => ({
  issue: vi.fn(),
  lookup: vi.fn(),
  notify: vi.fn(),
  push: vi.fn(),
}));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => seams);
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego.ts", () => ({
  issueInvoice: external.issue,
  queryInvoice: external.lookup,
  voidInvoice: () => { throw new Error("QA_EXTERNAL_VOID_FORBIDDEN"); },
  issueAllowance: () => { throw new Error("QA_EXTERNAL_ALLOWANCE_FORBIDDEN"); },
  isAmegoAllowanceSuccess: () => false,
  getAllowanceNumber: () => null,
  isAmegoSuccess: (r: { code?: number; invoice_number?: string }) =>
    r?.code === 0 && !!r.invoice_number,
}));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/notification.ts", () => ({ notifyOwner: external.notify }));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: external.push }));
import { router } from "./_core/trpc";
import { mallRouter } from "./routers/mall";
import { mallAdminRouter } from "./routers/mallAdmin";
import { expireMallOrders, reviewReturn, recordRefund } from "./services/mallReturns";
import { lockShipmentWarehousePackages } from "./services/warehouses";
const rpc = router({ mall: mallRouter, mallAdmin: mallAdminRouter });
function authorized(value: string | undefined): string {
  if (!value) throw new Error("Dedicated isolated URL required; no fallback");
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new Error("Refused malformed isolated connection");
  }
  if (
    !["postgres:", "postgresql:"].includes(u.protocol) ||
    u.hostname !== "127.0.0.1" ||
    u.port !== "5432" ||
    u.pathname !== "/v394_qa" ||
    u.search ||
    u.hash
  )
    throw new Error("Refused unauthorized isolated connection");
  return value;
}
describe("V394 mall connection safety", () => {
  it.each([
    undefined,
    "",
    "malformed",
    "mysql://127.0.0.1:5432/v394_qa",
    "postgres://localhost:5432/v394_qa",
    "postgres://192.0.2.1:5432/v394_qa",
    "postgres://127.0.0.1/v394_qa",
    "postgres://127.0.0.1:5433/v394_qa",
    "postgres://127.0.0.1:5432/other",
    "postgres://127.0.0.1:5432/v394_qa?host=192.0.2.1",
    "postgres://127.0.0.1:5432/v394_qa#x",
    "postgres://127.0.0.1:5432/v394_qa/",
  ])("rejects candidate %# before pool creation", v =>
    expect(() => authorized(v)).toThrow()
  );
  it.each(["postgres", "postgresql"])(
    "accepts explicit isolated %s syntax",
    p => {
      const v = `${p}://127.0.0.1:5432/v394_qa`;
      expect(authorized(v)).toBe(v);
    }
  );
});
describe.skipIf(process.env.V394_MALL_POSTGRES_QA !== "1")(
  "V394 actual mall PostgreSQL",
  () => {
    it("real-pool purchase lifecycle with independent concurrent commits and finally cleanup", async () => {
      const pool = new Pool({
        connectionString: authorized(process.env.V394_TEST_DATABASE_URL),
        ssl: false,
        max: 6,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 10000,
        options: "-c statement_timeout=15000 -c lock_timeout=5000",
      });
      const db = drizzle(pool, { schema: s });
      type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
      const {
        users,
        warehouses,
        mallProducts: products,
        mallSkus: skus,
        mallCartItems: carts,
        mallOrders: orders,
        mallOrderItems: items,
        mallFulfillmentGroups: groups,
        mallPayments: payments,
        mallExtraChargeQuotes: quotes,
        mallReturns: returns,
        mallOrderEvents: events,
        mallSettings,
        systemSettings,
        notifications,
        notificationOutbox,
        packages,
        invoices,
        activityLogs,
      } = s;
      const ns = `V394_MQA_${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`;
      const recipient = {
        name: "V394 synthetic QA recipient",
        phone: "QA_NOT_PHONE",
        address: "V394 synthetic fixture; not a delivery address",
      };
      const proof =
        "https://res.cloudinary.com/v394-qa-only/image/upload/synthetic-proof.jpg";
      let lock: PoolClient | undefined,
        locked = false,
        touched = false;
      let uids: number[] = [],
        wids: number[] = [];
      let settingsBefore: typeof mallSettings.$inferSelect | undefined;
      let systemBefore: (typeof systemSettings.$inferSelect)[] = [];
      let commits = 0,
        rollbacks = 0,
        sequence = 0;
      const passed: string[] = [],
        failed: string[] = [];
      const checkpoint = async (name: string, fn: () => Promise<void>) => {
        try {
          await fn();
          passed.push(name);
          console.log(`V394_MALL_QA PASS ${name}`);
        } catch (e) {
          const message = e instanceof Error ? e.message : "Unknown failure";
          failed.push(`${name}: ${message}`);
          console.error(`V394_MALL_QA FAIL ${name}: ${message}`);
        }
      };
      try {
        lock = await pool.connect();
        await lock.query("SET statement_timeout='45000'");
        await lock.query(
          "SELECT pg_advisory_lock(hashtext('v394:test-global'))"
        );
        locked = true;
        expect(
          (
            await lock.query(
              "SELECT current_database() AS db,host(inet_server_addr()) AS host,inet_server_port() AS port"
            )
          ).rows
        ).toEqual([{ db: "v394_qa", host: "127.0.0.1", port: 5432 }]);
        const fkCatalog = await lock.query(
          "SELECT c.relname AS table_name, count(k.oid)::int AS foreign_keys FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_constraint k ON k.conrelid=c.oid AND k.contype='f' WHERE n.nspname='public' AND c.relname IN ('mall_products','mall_skus','mall_cart_items','mall_orders','mall_order_items','mall_fulfillment_groups','mall_payments','mall_extra_charge_quotes','mall_returns','mall_order_events','packages') GROUP BY c.relname ORDER BY c.relname"
        );
        console.log(
          `V394_MALL_QA APPLIED_FK_CATALOG ${JSON.stringify(fkCatalog.rows)}`
        );
        vi.stubGlobal(
          "fetch",
          vi.fn(() => {
            throw new Error("V394_QA_EXTERNAL_NETWORK_FORBIDDEN");
          })
        );
        external.issue.mockImplementation(() => {
          throw new Error("V394_QA_EXTERNAL_INVOICE_FORBIDDEN");
        });
        external.lookup.mockImplementation(() => {
          throw new Error("V394_QA_EXTERNAL_INVOICE_FORBIDDEN");
        });
        external.notify.mockResolvedValue(false);
        external.push.mockResolvedValue(false);
        seams.getDb.mockResolvedValue(db);
        seams.withTransaction.mockImplementation(
          async (fn: (tx: Tx) => Promise<unknown>) => {
            try {
              const value = await db.transaction(fn);
              commits++;
              return value;
            } catch (e) {
              rollbacks++;
              throw e;
            }
          }
        );
        [settingsBefore] = await db
          .select()
          .from(mallSettings)
          .where(eq(mallSettings.id, 1));
        systemBefore = await db
          .select()
          .from(systemSettings)
          .where(
            inArray(systemSettings.key, ["cloudinary_cloud_name", "bank_info"])
          );
        touched = true;
        await db
          .insert(systemSettings)
          .values([
            { key: "cloudinary_cloud_name", value: "v394-qa-only" },
            {
              key: "bank_info",
              value: {
                bankName: "QA_NOT_BANK",
                branch: "QA_BRANCH",
                account: "QA_NOT_ACCOUNT",
                holder: "QA_SYNTHETIC",
              },
            },
          ])
          .onConflictDoUpdate({
            target: systemSettings.key,
            set: { value: sql`excluded."value"` },
          });
        const identities = await db
          .insert(users)
          .values(
            ["ADMIN", "A", "B"].map((suffix, i) => ({
              openId: `${ns}_${suffix}`,
              email: `v394-${suffix.toLowerCase()}@example.invalid`,
              name: "V394 synthetic QA identity",
              role: i === 0 ? ("admin" as const) : ("user" as const),
              lineUserId: `QA_NOT_LINE_${ns}_${suffix}`,
            }))
          )
          .returning();
        uids = identities.map(u => u.id);
        const ctx = (user: typeof users.$inferSelect | null) =>
          ({
            user,
            req: { headers: {}, protocol: "http" },
            res: {},
          }) as unknown as TrpcContext;
        const admin = rpc.createCaller(ctx(identities[0])),
          a = rpc.createCaller(ctx(identities[1])),
          b = rpc.createCaller(ctx(identities[2]));
        await expect(a.mall.requestReturn({ orderId: 1, reason: "root policy probe" })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(admin.mallAdmin.reviewReturn({ returnId: 1, approved: true, reason: "root policy probe" })).rejects.toMatchObject({ code: "FORBIDDEN" });
        await expect(admin.mallAdmin.recordRefund({ returnId: 1, amount: "0.01", bankReference: "ROOT", refundedAt: new Date(Date.now() - 1000).toISOString() })).rejects.toMatchObject({ code: "FORBIDDEN" });
        const ws = await db
          .insert(warehouses)
          .values(
            ["A", "B"].map(suffix => ({
              code: `${ns}_${suffix}`,
              name: `QA warehouse ${suffix}`,
              recipient: recipient.name,
              phone: recipient.phone,
              address: recipient.address,
              isActive: true,
              isDefault: false,
            }))
          )
          .returning();
        wids = ws.map(w => w.id);
        const configure = async (hours: number | null) =>
          admin.mallAdmin.saveSettings({
            enabled: true,
            paymentWindowHours: hours,
            notices: ["V394 local synthetic QA only"],
            expectedRevision: (await admin.mallAdmin.settings()).revision,
          });
        await configure(null);
        const newProduct = async (
          stock = 10,
          mode: "IN_STOCK" | "PREORDER" = "IN_STOCK"
        ) =>
          admin.mallAdmin.saveProduct({
            name: `${ns}_PRODUCT_${++sequence}`,
            description: "Synthetic isolated QA only; never published",
            imageUrls: [proof],
            warehouseId: ws[0].id,
            isActive: true,
            sortOrder: 0,
            skus: [
              {
                skuCode: `${ns}_SKU_${sequence}`,
                color: "QA_BLUE",
                size: "QA_SIZE",
                style: "QA_STYLE",
                imageUrl: proof,
                warehousePrice: "100.25",
                directPrice: "200.50",
                saleMode: mode,
                stockOnHand: stock,
                preorderLimit: mode === "PREORDER" ? 2 : null,
                leadTimeDays: mode === "PREORDER" ? 30 : null,
                batchKey: mode === "PREORDER" ? "QA_BATCH" : "",
                isActive: true,
              },
            ],
          });
        const edit = (
          p: MallAdminProductDTO,
          overrides: Partial<MallAdminInputs["saveProduct"]> = {}
        ) =>
          admin.mallAdmin.saveProduct({
            id: p.id,
            expectedRevision: p.revision,
            name: p.name,
            description: p.description,
            imageUrls: p.imageUrls,
            warehouseId: p.warehouseId,
            isActive: p.isActive,
            sortOrder: p.sortOrder,
            skus: p.skus.map(sku => ({
              id: sku.id,
              expectedRevision: sku.revision,
              skuCode: sku.skuCode,
              color: sku.color,
              size: sku.size,
              style: sku.style,
              imageUrl: sku.imageUrl,
              warehousePrice: sku.warehousePrice,
              directPrice: sku.directPrice,
              saleMode: sku.saleMode,
              stockOnHand: sku.stockOnHand,
              preorderLimit: sku.preorderLimit,
              leadTimeDays: sku.leadTimeDays,
              batchKey: sku.batchKey,
              isActive: sku.isActive,
            })),
            ...overrides,
          });
        const input = (
          cartItemIds: number[],
          suffix: string
        ): MallInputs["checkout"] => ({
          cartItemIds,
          idempotencyKey: `${ns}_${suffix}`,
          recipient,
          invoice: { email: "v394-qa@example.invalid" },
          customerNote: "Synthetic local QA only",
        });
        const purchase = async (
          p: MallAdminProductDTO,
          suffix: string,
          mode: "WAREHOUSE" | "DIRECT_TW" = "WAREHOUSE",
          quantity = 1
        ) => {
          const cart = await a.mall.addCart({
            skuId: p.skus[0].id,
            quantity,
            deliveryMode: mode,
          });
          const result = await a.mall.checkout(
            input(
              [
                cart.items.find(
                  i => i.skuId === p.skus[0].id && i.deliveryMode === mode
                )!.id,
              ],
              suffix
            )
          );
          return a.mall.order({ id: result.orderId });
        };
        const approve = async (orderId: number) => {
          const pay = await a.mall.submitPaymentProof({
            orderId,
            proofUrl: proof,
            bankLastFive: "00000",
            note: "QA manual proof only",
          });
          return admin.mallAdmin.reviewPayment({
            paymentId: pay.id,
            approved: true,
            reason: "QA manual approval; no bank call",
          });
        };
        const stock = async (id: number) =>
          (await db.select().from(skus).where(eq(skus.id, id)))[0];
        const ownCount = async () =>
          (
            await db
              .select({ n: count() })
              .from(orders)
              .where(inArray(orders.userId, uids))
          )[0].n;
        const ownPackages = () =>
          db.select().from(packages).where(inArray(packages.userId, uids));
        const state = async (id: number) => ({
          orders: await db.select().from(orders).where(eq(orders.id, id)),
          items: await db.select().from(items).where(eq(items.orderId, id)),
          groups: await db.select().from(groups).where(eq(groups.orderId, id)),
          payments: await db
            .select()
            .from(payments)
            .where(eq(payments.orderId, id)),
          events: await db.select().from(events).where(eq(events.orderId, id)),
        });

        await checkpoint("actual RPC auth and cart ownership", async () => {
          await expect(
            rpc.createCaller(ctx(null)).mall.cart()
          ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
          await expect(
            rpc.createCaller(ctx(null)).mallAdmin.settings()
          ).rejects.toMatchObject({ code: "FORBIDDEN" });
          const p = await newProduct();
          const publicP = await a.mall.product({ id: p.id });
          expect(publicP.skus[0]).toMatchObject({
            warehousePrice: "100.25",
            directPrice: "200.50",
          });
          expect(publicP.skus[0]).not.toHaveProperty("stockReserved");
          const cart = await a.mall.addCart({
            skuId: p.skus[0].id,
            quantity: 2,
            deliveryMode: "WAREHOUSE",
          });
          const id = cart.items.find(i => i.skuId === p.skus[0].id)!.id;
          expect(cart).toMatchObject({ subtotal: "200.50", currency: "TWD" });
          expect(await b.mall.cart()).toMatchObject({
            items: [],
            subtotal: "0.00",
          });
          await expect(
            b.mall.updateCart({ id, quantity: 1 })
          ).rejects.toMatchObject({ code: "NOT_FOUND" });
          await expect(b.mall.removeCart({ ids: [id] })).rejects.toMatchObject({
            code: "NOT_FOUND",
          });
          await expect(
            b.mall.checkout(input([id], "FOREIGN_CART"))
          ).rejects.toThrow();
          expect(
            (await a.mall.updateCart({ id, selected: false })).subtotal
          ).toBe("0.00");
          expect(
            (
              await a.mall.updateCart({
                id,
                selected: true,
                deliveryMode: "DIRECT_TW",
              })
            ).subtotal
          ).toBe("401.00");
          await a.mall.removeCart({ ids: [id] });
        });
        await checkpoint(
          "current prices, concurrent idempotency, atomic conflict and immutable snapshots",
          async () => {
            let p = await newProduct();
            await a.mall.addCart({
              skuId: p.skus[0].id,
              quantity: 2,
              deliveryMode: "WAREHOUSE",
            });
            const cart = await a.mall.addCart({
              skuId: p.skus[0].id,
              quantity: 1,
              deliveryMode: "DIRECT_TW",
            });
            const ids = cart.items
              .filter(i => i.skuId === p.skus[0].id)
              .map(i => i.id);
            const changed = {
              id: p.skus[0].id,
              expectedRevision: p.skus[0].revision,
              skuCode: p.skus[0].skuCode,
              color: "QA_BLUE",
              size: "QA_SIZE",
              style: "QA_STYLE",
              imageUrl: proof,
              warehousePrice: "123.45",
              directPrice: "234.56",
              saleMode: "IN_STOCK" as const,
              stockOnHand: 10,
              preorderLimit: null,
              leadTimeDays: null,
              batchKey: "",
              isActive: true,
            };
            p = await edit(p, { skus: [changed] });
            const request = input(ids, "REPRICE");
            const [first, replay] = await Promise.all([
              a.mall.checkout(request),
              a.mall.checkout({ ...request, cartItemIds: [...ids].reverse() }),
            ]);
            expect(first).toEqual(replay);
            expect(first).toMatchObject({ amount: "481.46", currency: "TWD" });
            expect((await stock(p.skus[0].id)).stockReserved).toBe(3);
            const detail = await a.mall.order({ id: first.orderId });
            expect(detail.items).toHaveLength(2);
            expect(detail.groups).toHaveLength(2);
            expect(detail.payments).toHaveLength(1);
            expect(detail.expiresAt).toBeNull();
            expect(detail.paymentWindowHours).toBeNull();
            detail.items.forEach(i =>
              expect(i.snapshot).toMatchObject({
                warehousePrice: "123.45",
                directPrice: "234.56",
                recipient,
                invoice: { type: "PERSONAL" },
              })
            );
            const before = await state(first.orderId);
            await expect(
              a.mall.checkout({ ...request, customerNote: "changed payload" })
            ).rejects.toMatchObject({ code: "CONFLICT" });
            expect(await state(first.orderId)).toEqual(before);
            await expect(
              b.mall.order({ id: first.orderId })
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            await expect(
              b.mall.paymentInfo({ orderId: first.orderId })
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            expect(
              (await a.mall.paymentInfo({ orderId: first.orderId })).bankInfo
            ).toEqual({
              bankName: "QA_NOT_BANK",
              branchName: "QA_BRANCH",
              accountNumber: "QA_NOT_ACCOUNT",
              accountName: "QA_SYNTHETIC",
            });
            const current = (
              await admin.mallAdmin.products({ search: p.name })
            ).items.find(v => v.id === p.id)!;
            await edit(current, {
              warehouseId: ws[1].id,
              skus: [
                { ...changed, expectedRevision: current.skus[0].revision, stockOnHand: current.skus[0].stockOnHand, warehousePrice: "500.00", directPrice: "600.00" },
              ],
            });
            await db
              .update(warehouses)
              .set({
                name: "QA live warehouse edit",
                address: "QA live address edit",
                revision: sql`${warehouses.revision}+1`,
              })
              .where(eq(warehouses.id, ws[0].id));
            expect(await state(first.orderId)).toEqual(before);
            expect(
              (await a.mall.cart()).items.some(i => ids.includes(i.id))
            ).toBe(false);
          }
        );
        await checkpoint(
          "concurrent purchases cannot overbook last stock",
          async () => {
            const p = await newProduct(1);
            const ca = await a.mall.addCart({
              skuId: p.skus[0].id,
              quantity: 1,
              deliveryMode: "WAREHOUSE",
            });
            const cb = await b.mall.addCart({
              skuId: p.skus[0].id,
              quantity: 1,
              deliveryMode: "WAREHOUSE",
            });
            const before = await ownCount();
            const result = await Promise.allSettled([
              a.mall.checkout(
                input(
                  [ca.items.find(i => i.skuId === p.skus[0].id)!.id],
                  "LAST_A"
                )
              ),
              b.mall.checkout(
                input(
                  [cb.items.find(i => i.skuId === p.skus[0].id)!.id],
                  "LAST_B"
                )
              ),
            ]);
            expect(result.filter(r => r.status === "fulfilled")).toHaveLength(
              1
            );
            expect(result.filter(r => r.status === "rejected")).toHaveLength(1);
            expect(await ownCount()).toBe(before + 1);
            expect(await stock(p.skus[0].id)).toMatchObject({
              stockOnHand: 1,
              stockReserved: 1,
            });
            expect(
              await db.select().from(carts).where(eq(carts.skuId, p.skus[0].id))
            ).toHaveLength(1);
          }
        );
        await checkpoint(
          "disabled warehouse checkout and missing warehouse save are atomic",
          async () => {
            const p = await newProduct();
            const cart = await a.mall.addCart({
              skuId: p.skus[0].id,
              quantity: 1,
              deliveryMode: "WAREHOUSE",
            });
            const id = cart.items.find(i => i.skuId === p.skus[0].id)!.id;
            const beforeStock = await stock(p.skus[0].id),
              before = await ownCount();
            await db
              .update(warehouses)
              .set({ isActive: false })
              .where(eq(warehouses.id, ws[0].id));
            try {
              await expect(
                a.mall.checkout(input([id], "DISABLED"))
              ).rejects.toThrow("倉庫");
              expect(await stock(p.skus[0].id)).toEqual(beforeStock);
              expect(await ownCount()).toBe(before);
              expect(
                (await a.mall.cart()).items.find(i => i.id === id)?.available
              ).toBe(false);
            } finally {
              await db
                .update(warehouses)
                .set({ isActive: true })
                .where(eq(warehouses.id, ws[0].id));
            }
            await expect(edit(p, { warehouseId: 2147483647 })).rejects.toThrow(
              "倉庫"
            );
            expect((await a.mall.product({ id: p.id })).warehouseId).toBe(
              ws[0].id
            );
            // Missing persisted warehouse cannot be manufactured without violating the actual restrictive FK.
            const probeRollback = new Error(
              "QA_WAREHOUSE_DELETE_ALWAYS_ROLLBACK"
            );
            let deleteSucceeded = false;
            try {
              await db.transaction(async tx => {
                await tx.delete(warehouses).where(eq(warehouses.id, ws[0].id));
                deleteSucceeded = true;
                // Current isolated schema permits an orphan. Use only this rollback
                // scope to exercise the real missing-warehouse checkout rejection.
                seams.getDb.mockResolvedValue(tx);
                seams.withTransaction.mockImplementation(
                  async (fn: (nested: Tx) => Promise<unknown>) => {
                    try {
                      const value = await tx.transaction(fn);
                      commits++;
                      return value;
                    } catch (error) {
                      rollbacks++;
                      throw error;
                    }
                  }
                );
                await expect(
                  a.mall.checkout(input([id], "MISSING_WAREHOUSE"))
                ).rejects.toThrow("倉庫");
                expect(
                  (
                    await tx
                      .select()
                      .from(skus)
                      .where(eq(skus.id, p.skus[0].id))
                  )[0]
                ).toEqual(beforeStock);
                expect(
                  await tx.select().from(carts).where(eq(carts.id, id))
                ).toHaveLength(1);
                console.log(
                  "V394_MALL_QA PASS missing warehouse checkout inside rollback-only scope"
                );
                throw probeRollback;
              });
            } catch (error) {
              const candidate = error as {
                code?: string;
                cause?: { code?: string };
              };
              if (
                error !== probeRollback &&
                candidate.code !== "23503" &&
                candidate.cause?.code !== "23503"
              )
                throw error;
            } finally {
              seams.getDb.mockResolvedValue(db);
              seams.withTransaction.mockImplementation(
                async (fn: (tx: Tx) => Promise<unknown>) => {
                  try {
                    const value = await db.transaction(fn);
                    commits++;
                    return value;
                  } catch (error) {
                    rollbacks++;
                    throw error;
                  }
                }
              );
            }
            expect
              .soft(
                deleteSucceeded,
                "declared restrictive warehouse FK must exist in applied schema"
              )
              .toBe(false);
            expect(
              (
                await db
                  .select()
                  .from(warehouses)
                  .where(eq(warehouses.id, ws[0].id))
              )[0]
            ).toBeDefined();
          }
        );
        await checkpoint(
          "preorder has finite separate cap and cancellation releases once",
          async () => {
            const p = await newProduct(99, "PREORDER");
            const order = await purchase(p, "PREORDER", "WAREHOUSE", 2);
            expect(await stock(p.skus[0].id)).toMatchObject({
              stockOnHand: 99,
              stockReserved: 0,
              preorderLimit: 2,
              preorderReserved: 2,
            });
            expect(order.items[0]).toMatchObject({
              saleMode: "PREORDER",
              leadTimeDays: 30,
            });
            await expect(
              b.mall.addCart({
                skuId: p.skus[0].id,
                quantity: 1,
                deliveryMode: "WAREHOUSE",
              })
            ).rejects.toThrow("數量不足");
            await a.mall.cancel({
              orderId: order.id,
              reason: "QA cancellation",
            });
            await a.mall.cancel({ orderId: order.id, reason: "QA retry" });
            expect(await stock(p.skus[0].id)).toMatchObject({
              stockOnHand: 99,
              stockReserved: 0,
              preorderReserved: 0,
            });
          }
        );
        await checkpoint(
          "expiry protects proof/reviewing/paid and releases unpaid exactly once",
          async () => {
            // Global actual API has no fixture scope. Never invoke if another row could be affected.
            const other = await db
              .select({ id: orders.id })
              .from(orders)
              .where(
                and(
                  eq(orders.status, "OPEN"),
                  eq(orders.invoiceStatus, "NONE"),
                  lte(orders.expiresAt, new Date()),
                  sql`(${orders.userId} IS NULL OR ${orders.userId} NOT IN (${sql.join(
                    uids.map(id => sql`${id}`),
                    sql`, `
                  )}))`
                )
              );
            if (other.length)
              throw new Error(
                "BLOCKER: nonfixture expiration candidates exist; global API not called"
              );
            await configure(1);
            const pp = await newProduct(),
              pr = await newProduct(),
              pa = await newProduct(),
              pu = await newProduct();
            const proofOrder = await purchase(pp, "PROOF"),
              reviewing = await purchase(pr, "REVIEWING"),
              paid = await purchase(pa, "PAID"),
              unpaid = await purchase(pu, "UNPAID");
            const pay = await a.mall.submitPaymentProof({
              orderId: proofOrder.id,
              proofUrl: proof,
            });
            await admin.mallAdmin.reviewPayment({
              paymentId: pay.id,
              approved: false,
              reason: "QA rejected proof",
            });
            await a.mall.submitPaymentProof({
              orderId: reviewing.id,
              proofUrl: proof,
            });
            await approve(paid.id);
            await db
              .update(orders)
              .set({
                createdAt: new Date(Date.now() - 7200000),
                expiresAt: new Date(Date.now() - 3600000),
              })
              .where(
                inArray(orders.id, [
                  proofOrder.id,
                  reviewing.id,
                  paid.id,
                  unpaid.id,
                ])
              );
            expect(await expireMallOrders()).toEqual({ expired: 1 });
            expect(await expireMallOrders()).toEqual({ expired: 0 });
            expect((await a.mall.order({ id: unpaid.id })).status).toBe(
              "EXPIRED"
            );
            expect(await stock(pu.skus[0].id)).toMatchObject({
              stockOnHand: 10,
              stockReserved: 0,
            });
            for (const [o, p] of [
              [proofOrder, pp],
              [reviewing, pr],
              [paid, pa],
            ] as const) {
              expect((await a.mall.order({ id: o.id })).status).toBe("OPEN");
              expect((await stock(p.skus[0].id)).stockReserved).toBe(1);
            }
            expect(
              (await state(unpaid.id)).events.filter(e => e.type === "EXPIRED")
            ).toHaveLength(1);
            expect(
              (await state(unpaid.id)).items[0].reservationReleasedAt
            ).not.toBeNull();
            await expect(
              a.mall.submitPaymentProof({ orderId: unpaid.id, proofUrl: proof })
            ).rejects.toThrow();
            await configure(null);
          }
        );
        await checkpoint(
          "manual proof, approval, per-item fulfillment and real return/refund/restock",
          async () => {
            const p1 = await newProduct(),
              p2 = await newProduct();
            await a.mall.addCart({
              skuId: p1.skus[0].id,
              quantity: 1,
              deliveryMode: "WAREHOUSE",
            });
            const cart = await a.mall.addCart({
              skuId: p2.skus[0].id,
              quantity: 2,
              deliveryMode: "WAREHOUSE",
            });
            const checkout = await a.mall.checkout(
              input(
                cart.items
                  .filter(i => [p1.skus[0].id, p2.skus[0].id].includes(i.skuId))
                  .map(i => i.id),
                "FULFILL"
              )
            );
            const detail = await a.mall.order({ id: checkout.orderId }),
              group = detail.groups[0],
              beforePackages = await ownPackages();
            await expect(
              admin.mallAdmin.fulfill({
                groupId: group.id,
                trackingNumber: `${ns}_UNPAID`,
              })
            ).rejects.toThrow();
            const submitted = await a.mall.submitPaymentProof({
              orderId: detail.id,
              proofUrl: proof,
              bankLastFive: "00000",
              note: "QA",
            });
            expect(
              await a.mall.submitPaymentProof({
                orderId: detail.id,
                proofUrl: proof,
                bankLastFive: "00000",
                note: "QA",
              })
            ).toEqual(submitted);
            const pending = await admin.mallAdmin.pendingPaymentCount();
            expect(pending.count).toBeGreaterThan(0);
            expect(await admin.mallAdmin.pendingPaymentCount()).toEqual(
              pending
            );
            await expect(
              admin.mallAdmin.fulfill({
                groupId: group.id,
                trackingNumber: `${ns}_REVIEWING`,
              })
            ).rejects.toThrow();
            const beforeApproval = await stock(p1.skus[0].id);
            const approved = await Promise.all(
              [0, 1].map(() =>
                admin.mallAdmin.reviewPayment({
                  paymentId: submitted.id,
                  approved: true,
                  reason: "QA approval",
                })
              )
            );
            expect(approved[0]).toEqual(approved[1]);
            expect(await stock(p1.skus[0].id)).toEqual(beforeApproval);
            expect(
              (await state(detail.id)).events.filter(
                e => e.type === "PAYMENT_REVIEW"
              )
            ).toHaveLength(1);
            const before = await state(detail.id),
              st1 = await stock(p1.skus[0].id),
              st2 = await stock(p2.skus[0].id);
            await expect(
              admin.mallAdmin.fulfill({
                groupId: group.id,
                trackingNumber: `${ns}_AMBIGUOUS`,
              })
            ).rejects.toThrow("逐品項");
            expect(await state(detail.id)).toEqual(before);
            expect(await stock(p1.skus[0].id)).toEqual(st1);
            expect(await stock(p2.skus[0].id)).toEqual(st2);
            expect(await ownPackages()).toEqual(beforePackages);
            for (const [index, item] of detail.items.entries()) {
              const args = {
                groupId: group.id,
                itemIds: [item.id],
                trackingNumber: `${ns}_PKG_${index}`,
                carrier: "QA_CARRIER",
              };
              const dispatched = await admin.mallAdmin.fulfill(args);
              expect(dispatched.status).toBe(
                index === 0 ? "PARTIALLY_FULFILLED" : "FULFILLED"
              );
              expect(await admin.mallAdmin.fulfill(args)).toEqual(dispatched);
              const ps = await db
                .select()
                .from(packages)
                .where(eq(packages.sourceOrderItemId, item.id));
              expect(ps).toHaveLength(1);
              expect(ps[0]).toMatchObject({
                warehouseId: ws[0].id,
                sourceOrderId: detail.id,
                sourceOrderItemId: item.id,
                userId: identities[1].id,
                quantity: item.quantity,
              });
              expect(ps[0].status).not.toBe("RECEIVED");
              // Existing package schema and FOUNDATION_API use PENDING for member prealerts.
              // A fulfillment creates a prealert only; an actual warehouse scan receives it.
              expect(ps[0].status, "existing member prealert status").toBe("PENDING");
            }
            await expect(
              admin.mallAdmin.completeGroup({ groupId: group.id })
            ).rejects.toThrow("實際入庫");
            const stockAfterDispatch = await stock(p1.skus[0].id);
            await expect(edit(p1)).rejects.toMatchObject({ code: "CONFLICT" });
            expect(await stock(p1.skus[0].id)).toEqual(stockAfterDispatch);
            expect(detail.returns).toEqual([]);
            await db
              .update(orders)
              .set({ status: "RETURN_REQUESTED" })
              .where(eq(orders.id, detail.id));
            const [r] = await db
              .insert(returns)
              .values({
                orderId: detail.id,
                userId: identities[1].id,
                status: "REQUESTED",
                reason: "QA return",
                reviewReason: null,
                reviewedBy: null,
                requestedAt: new Date(),
                reviewedAt: null,
                receivedAt: null,
                receivedItemIds: [],
                restockedItemIds: [],
                refundedAmount: null,
                bankReference: null,
                refundedAt: null,
              })
              .returning();
            const reviewedWithoutReceive = await reviewReturn(identities[0].id, {
              returnId: r.id,
              approved: true,
              reason: "QA approval without receive",
            });
            expect(reviewedWithoutReceive.status).toBe("APPROVED");
            const refund = {
              returnId: r.id,
              amount: detail.amount,
              bankReference: `${ns}_REFUND`,
              refundedAt: new Date(Date.now() - 1000).toISOString(),
              restockItemIds: detail.items.map(i => i.id),
              note: "QA manual ledger; no bank call",
            };
            const beforeRefund = await state(detail.id);
            await expect(recordRefund(identities[0].id, refund)).rejects.toThrow(
              "實際收到退貨"
            );
            expect(await state(detail.id)).toEqual(beforeRefund);
            const receive = {
              returnId: r.id,
              approved: true,
              reason: "QA synthetic receive evidence",
              receivedItemIds: detail.items.map(i => i.id),
            };
            const firstReceipt = await reviewReturn(identities[0].id, { ...receive, receivedItemIds: [detail.items[0].id] });
            expect(firstReceipt.status).toBe("APPROVED");
            await expect(recordRefund(identities[0].id, refund)).rejects.toThrow();
            const reviewed = await reviewReturn(identities[0].id, { ...receive, receivedItemIds: detail.items.slice(1).map(i => i.id) });
            expect(reviewed.status).toBe("RECEIVED");
            expect(await reviewReturn(identities[0].id, receive)).toEqual(
              reviewed
            );
            await expect(
              recordRefund(identities[0].id, { ...refund, amount: "999999.00" })
            ).rejects.toThrow("不得超過");
            const recorded = await recordRefund(identities[0].id, refund);
            expect(await recordRefund(identities[0].id, refund)).toEqual(
              recorded
            );
            await expect(
              recordRefund(identities[0].id, {
                ...refund,
                bankReference: `${ns}_OTHER_REFUND`,
              })
            ).rejects.toThrow();
            expect((await stock(p1.skus[0].id)).stockOnHand).toBe(10);
            expect(await stock(p2.skus[0].id)).toMatchObject({
              stockOnHand: 10,
              stockReserved: 0,
            });
            expect(
              (await state(detail.id)).events.filter(
                e => e.type === "REFUND_RECORDED"
              )
            ).toHaveLength(1);
            (await state(detail.id)).items.forEach(i =>
              expect(i.restockedAt).not.toBeNull()
            );
          }
        );
        await checkpoint("refund without restocking cancels source and cannot consolidate", async () => {
          const p = await newProduct();
          const o = await purchase(p, "NO_RESTOCK");
          await approve(o.id);
          await admin.mallAdmin.fulfill({ groupId: o.groups[0].id, itemIds: [o.items[0].id], trackingNumber: `${ns}_NO_RESTOCK`, carrier: "QA_CARRIER" });
          await db.update(orders).set({ status: "RETURN_REQUESTED" }).where(eq(orders.id, o.id));
          const [r] = await db.insert(returns).values({
            orderId: o.id,
            userId: identities[1].id,
            status: "REQUESTED",
            reason: "QA no stock disposition",
            reviewReason: null,
            reviewedBy: null,
            requestedAt: new Date(),
            reviewedAt: null,
            receivedAt: null,
            receivedItemIds: [],
            restockedItemIds: [],
            refundedAmount: null,
            bankReference: null,
            refundedAt: null,
          }).returning();
          await reviewReturn(identities[0].id, { returnId: r.id, approved: true, reason: "QA genuine fixture receipt", receivedItemIds: [o.items[0].id] });
          const args = { returnId: r.id, amount: o.amount, bankReference: `${ns}_NO_RESTOCK_REFUND`, refundedAt: new Date(Date.now()-1000).toISOString(), note: "QA no bank call" };
          await recordRefund(identities[0].id, args);
          const [pkg] = await db.select().from(packages).where(eq(packages.sourceOrderItemId, o.items[0].id));
          expect(pkg.status).toBe("CANCELLED");
          expect((await stock(p.skus[0].id)).stockOnHand).toBe(9);
          await expect(db.transaction(tx => lockShipmentWarehousePackages(tx, [pkg.id], o.userId!, pkg.warehouseId, pkg.warehouseId!))).rejects.toThrow();
          // Simulate only an isolated stale package flag; source ledger still independently rejects it.
          await db.update(packages).set({ status: "RECEIVED" }).where(eq(packages.id, pkg.id));
          await expect(db.transaction(tx => lockShipmentWarehousePackages(tx, [pkg.id], o.userId!, pkg.warehouseId, pkg.warehouseId!))).rejects.toThrow();
          await db.update(packages).set({ status: "CANCELLED" }).where(eq(packages.id, pkg.id));
        });
        await checkpoint(
          "DIRECT_TW zero quote requires acceptance and never creates package",
          async () => {
            const order = await purchase(
              await newProduct(),
              "DIRECT_ZERO",
              "DIRECT_TW"
            );
            await approve(order.id);
            const group = order.groups[0],
              before = await ownPackages();
            const args = {
              groupId: group.id,
              trackingNumber: `${ns}_DIRECT_ZERO`,
            };
            await expect(admin.mallAdmin.fulfill(args)).rejects.toThrow("同意");
            const q = await admin.mallAdmin.quoteExtraCharge({
              groupId: group.id,
              amount: "0.00",
              description: "QA confirmed zero",
            });
            await expect(admin.mallAdmin.fulfill(args)).rejects.toThrow("同意");
            await expect(
              b.mall.acceptExtraCharge({
                groupId: group.id,
                quoteRevision: q.revision,
              })
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            const accepted = await a.mall.acceptExtraCharge({
              groupId: group.id,
              quoteRevision: q.revision,
            });
            expect(
              await a.mall.acceptExtraCharge({
                groupId: group.id,
                quoteRevision: q.revision,
              })
            ).toEqual(accepted);
            const fulfilled = await admin.mallAdmin.fulfill(args);
            expect(fulfilled.status).toBe("FULFILLED");
            expect(await admin.mallAdmin.fulfill(args)).toEqual(fulfilled);
            expect(await ownPackages()).toEqual(before);
            expect((await state(order.id)).payments).toHaveLength(1);
            const row = (
              await db.select().from(quotes).where(eq(quotes.id, q.id))
            )[0];
            expect(row).toMatchObject({
              status: "ACCEPTED",
              acceptedBy: identities[1].id,
            });
            expect(row.acceptedAt).not.toBeNull();
          }
        );
        await checkpoint(
          "DIRECT_TW supplement needs current acceptance and approved extra proof",
          async () => {
            const order = await purchase(
              await newProduct(),
              "DIRECT_EXTRA",
              "DIRECT_TW"
            );
            await approve(order.id);
            const group = order.groups[0],
              before = await ownPackages(),
              args = {
                groupId: group.id,
                trackingNumber: `${ns}_DIRECT_EXTRA`,
              };
            const q1 = await admin.mallAdmin.quoteExtraCharge({
              groupId: group.id,
              amount: "10.00",
              description: "QA v1",
            });
            const q2 = await admin.mallAdmin.quoteExtraCharge({
              groupId: group.id,
              amount: "50.25",
              description: "QA v2",
            });
            await expect(
              a.mall.acceptExtraCharge({
                groupId: group.id,
                quoteRevision: q1.revision,
              })
            ).rejects.toMatchObject({ code: "CONFLICT" });
            await expect(admin.mallAdmin.fulfill(args)).rejects.toThrow();
            await a.mall.acceptExtraCharge({
              groupId: group.id,
              quoteRevision: q2.revision,
            });
            await a.mall.acceptExtraCharge({
              groupId: group.id,
              quoteRevision: q2.revision,
            });
            const detail = await a.mall.order({ id: order.id });
            expect(detail.payments).toHaveLength(2);
            const extra = detail.payments.find(p => p.purpose === "EXTRA")!;
            expect(extra.amount).toBe("50.25");
            await expect(admin.mallAdmin.fulfill(args)).rejects.toThrow(
              "補款核准"
            );
            await a.mall.submitPaymentProof({
              orderId: order.id,
              paymentId: extra.id,
              proofUrl: proof,
            });
            await expect(admin.mallAdmin.fulfill(args)).rejects.toThrow(
              "補款核准"
            );
            await expect(
              admin.mallAdmin.quoteExtraCharge({
                groupId: group.id,
                amount: "60.00",
                description: "QA forbidden change",
              })
            ).rejects.toThrow("轉帳記錄");
            await admin.mallAdmin.reviewPayment({
              paymentId: extra.id,
              approved: true,
              reason: "QA supplement approval",
            });
            expect(
              (await admin.mallAdmin.fulfill(args)).extraChargeStatus
            ).toBe("PAID");
            expect(await ownPackages()).toEqual(before);
            expect((await a.mall.order({ id: order.id })).amount).toBe(
              "200.50"
            );
          }
        );
        await checkpoint(
          "mock invoice provider with real rows and replay no external resend",
          async () => {
            let p = await newProduct();
            p = await edit(p, {
              skus: [
                {
                  id: p.skus[0].id,
                  expectedRevision: p.skus[0].revision,
                  skuCode: p.skus[0].skuCode,
                  color: "QA_BLUE",
                  size: "QA_SIZE",
                  style: "QA_STYLE",
                  imageUrl: proof,
                  warehousePrice: "100.00",
                  directPrice: "200.00",
                  saleMode: "IN_STOCK",
                  stockOnHand: 10,
                  preorderLimit: null,
                  leadTimeDays: null,
                  batchKey: "",
                  isActive: true,
                },
              ],
            });
            const order = await purchase(p, "INVOICE");
            await approve(order.id);
            external.issue.mockResolvedValue({
              code: 0,
              invoice_number: `QA${randomUUID().replaceAll("-", "").slice(0, 12)}`,
            });
            const issued = await admin.mallAdmin.issueInvoice({
              orderId: order.id,
            });
            expect(issued.status).toBe("ISSUED");
            expect(
              await admin.mallAdmin.issueInvoice({ orderId: order.id })
            ).toEqual(issued);
            expect(external.issue).toHaveBeenCalledTimes(1);
            expect(external.lookup).not.toHaveBeenCalled();
            const inv = await db
              .select()
              .from(invoices)
              .where(eq(invoices.orderId, `MALL-${order.id}`));
            expect(inv).toHaveLength(1);
            expect(inv[0]).toMatchObject({
              shipmentId: null,
              userId: identities[1].id,
              totalAmount: "100.00",
            });
            expect(
              (await state(order.id)).events.filter(
                e => e.type === "INVOICE_ISSUED"
              )
            ).toHaveLength(1);
          }
        );
        await checkpoint(
          "real events notifications and outbox are exactly linked and unsent",
          async () => {
            const ev = await db
                .select()
                .from(events)
                .where(inArray(events.userId, uids)),
              no = await db
                .select()
                .from(notifications)
                .where(inArray(notifications.userId, uids)),
              out = await db
                .select()
                .from(notificationOutbox)
                .where(inArray(notificationOutbox.userId, uids));
            expect(ev.length).toBeGreaterThan(0);
            expect(no).toHaveLength(ev.length);
            expect(out).toHaveLength(ev.length);
            expect(new Set(out.map(o => o.notificationId)).size).toBe(
              out.length
            );
            out.forEach(o =>
              expect(o).toMatchObject({
                status: "PENDING",
                attempts: 0,
                sentAt: null,
              })
            );
            expect(external.notify).not.toHaveBeenCalled();
            expect(external.push).not.toHaveBeenCalled();
            expect(globalThis.fetch).not.toHaveBeenCalled();
            expect(commits).toBeGreaterThan(0);
            expect(rollbacks).toBeGreaterThan(0);
            console.log(
              `V394_MALL_QA COUNTS commits=${commits} rollbacks=${rollbacks} events=${ev.length} notifications=${no.length} outbox=${out.length}`
            );
          }
        );
      } finally {
        try {
          if (uids.length)
            await db.transaction(async tx => {
              const ids = (
                await tx
                  .select({ id: orders.id })
                  .from(orders)
                  .where(inArray(orders.userId, uids))
              ).map(o => o.id);
              if (ids.length) {
                await tx
                  .update(items)
                  .set({ packageId: null })
                  .where(inArray(items.orderId, ids));
                await tx.delete(packages).where(inArray(packages.userId, uids));
                await tx
                  .update(orders)
                  .set({ invoiceId: null })
                  .where(inArray(orders.id, ids));
                await tx.delete(invoices).where(inArray(invoices.userId, uids));
                await tx.delete(returns).where(inArray(returns.orderId, ids));
                await tx.delete(events).where(inArray(events.orderId, ids));
                await tx.delete(payments).where(inArray(payments.orderId, ids));
                await tx.delete(quotes).where(inArray(quotes.orderId, ids));
                await tx.delete(items).where(inArray(items.orderId, ids));
                await tx.delete(groups).where(inArray(groups.orderId, ids));
                await tx.delete(orders).where(inArray(orders.id, ids));
              }
              await tx.delete(carts).where(inArray(carts.userId, uids));
              await tx
                .delete(notificationOutbox)
                .where(inArray(notificationOutbox.userId, uids));
              await tx
                .delete(notifications)
                .where(inArray(notifications.userId, uids));
              await tx
                .delete(activityLogs)
                .where(inArray(activityLogs.userId, uids));
              if (wids.length) {
                const ps = (
                  await tx
                    .select({ id: products.id })
                    .from(products)
                    .where(inArray(products.warehouseId, wids))
                ).map(p => p.id);
                if (ps.length) {
                  await tx.delete(skus).where(inArray(skus.productId, ps));
                  await tx.delete(products).where(inArray(products.id, ps));
                }
                await tx.delete(warehouses).where(inArray(warehouses.id, wids));
              }
              await tx.delete(users).where(inArray(users.id, uids));
            });
          if (touched)
            await db.transaction(async tx => {
              if (settingsBefore)
                await tx
                  .update(mallSettings)
                  .set(settingsBefore)
                  .where(eq(mallSettings.id, 1));
              else await tx.delete(mallSettings).where(eq(mallSettings.id, 1));
              for (const key of ["cloudinary_cloud_name", "bank_info"]) {
                const row = systemBefore.find(v => v.key === key);
                if (row)
                  await tx
                    .update(systemSettings)
                    .set(row)
                    .where(eq(systemSettings.key, key));
                else
                  await tx
                    .delete(systemSettings)
                    .where(eq(systemSettings.key, key));
              }
            });
          if (uids.length) {
            expect(
              await db
                .select({ n: count() })
                .from(users)
                .where(inArray(users.id, uids))
            ).toEqual([{ n: 0 }]);
            for (const table of [
              orders,
              payments,
              returns,
              events,
              carts,
              notifications,
              notificationOutbox,
              packages,
              invoices,
              activityLogs,
            ])
              expect(
                await db
                  .select({ n: count() })
                  .from(table)
                  .where(inArray(table.userId, uids))
              ).toEqual([{ n: 0 }]);
          }
          if (wids.length)
            expect(
              await db
                .select({ n: count() })
                .from(warehouses)
                .where(inArray(warehouses.id, wids))
            ).toEqual([{ n: 0 }]);
          if (touched) {
            expect(
              await db.select().from(mallSettings).where(eq(mallSettings.id, 1))
            ).toEqual(settingsBefore ? [settingsBefore] : []);
            expect(
              await db
                .select()
                .from(systemSettings)
                .where(
                  inArray(systemSettings.key, [
                    "cloudinary_cloud_name",
                    "bank_info",
                  ])
                )
                .orderBy(systemSettings.id)
            ).toEqual([...systemBefore].sort((a, b) => a.id - b.id));
          }
          console.log(
            `V394_MALL_QA CLEANUP verified; checkpoints=${passed.length}; hardFailures=${failed.length}`
          );
        } finally {
          seams.getDb.mockReset();
          seams.withTransaction.mockReset();
          vi.unstubAllGlobals();
          if (lock) {
            try {
              if (locked)
                await lock.query(
                  "SELECT pg_advisory_unlock(hashtext('v394:test-global'))"
                );
            } finally {
              lock.release();
            }
          }
          await pool.end();
        }
      }
      expect(failed, "real PostgreSQL checkpoint failures").toEqual([]);
      expect(passed).toHaveLength(12);
    }, 120000);
  }
);
