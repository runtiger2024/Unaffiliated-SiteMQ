import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql, eq } from "drizzle-orm";
import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { createTRPCProxyClient, httpLink } from "@trpc/client";
import superjson from "superjson";
import { router } from "../_core/trpc";
import { createPiggyCoinsRouter } from "../routers/piggyCoins";
import { piggyCoinsMutationTx } from "./piggyCoins";
import {
  reserveDailyShipmentQuoteTx,
  readDailyQuoteTx,
  dailyPolicyTx,
} from "./piggyCoinsDailyBudget";
import {
  captureDailySelfPaymentTx,
  releaseDailySelfRewardTx,
} from "./piggyCoinsDailySettlement";
import {
  captureShipmentReferralRewardPayment,
  releaseShipmentOrdinaryReferralReward,
} from "./ordinaryReferralRewardBusinessBridge";
import { grantNewcomerVouchersTx } from "./piggyCoinsNewcomer";
import {
  createMallDeductionService,
  mallDeductionBasisTx,
} from "./mallDeductions";
import { installMallDeductionFunding } from "./mallDeductionPolicy";
import * as schema from "../../drizzle/schema";

const candidate =
  "/home/ubuntu/reports/app-major-revision-v22-20261214-1903/integration-0113/feature-completion-20261215-1519";
const fixtureRoot = "/home/ubuntu/reports/app-major-revision-v22-20261214-1903";
const pgdata = process.env.NEW_POLICY_PGDATA;
if (
  !pgdata ||
  !new RegExp(`^${candidate}/pgdata-[a-z0-9_-]+$`).test(pgdata) ||
  process.env.DATABASE_URL
) {
  throw new Error("NEW_POLICY_BOUNDARY_OWNED_PGDATA_REQUIRED");
}
const pool = new Pool({
  host: "127.0.0.1",
  port: 56583,
  user: "ubuntu",
  database: "new_policy_admin_qa",
  ssl: false,
  max: 5,
  options: "-c timezone=UTC -c statement_timeout=15000 -c lock_timeout=8000",
});
const db = drizzle(pool);
const root = router({ piggyCoins: createPiggyCoinsRouter(db) });
type Root = typeof root;
const mall = createMallDeductionService(db as any);
let server: Server | undefined;
let base: string;
let startsAt: Date;
let identityVerified = false;

function client(id = 9) {
  return createTRPCProxyClient<Root>({
    links: [
      httpLink({
        url: base,
        transformer: superjson,
        headers: { authorization: `Bearer boundary-test-${id}` },
      }),
    ],
  });
}
const q = (text: string, params: any[] = []) => pool.query(text, params);

/** Reuse original column types/defaults for the mall checkout tables only; no production migration. */
function mallFixtureDDL() {
  const tables = [
    schema.mallOrders,
    schema.mallPayments,
    schema.mallFulfillmentGroups,
    schema.mallOrderItems,
    schema.systemSettings,
  ];
  const dialect = new PgDialect();
  return tables
    .map(table => {
      const config = getTableConfig(table);
      const columns = config.columns.map(column => {
        let defaultSql = "";
        if (column.default !== undefined) {
          const value = column.default;
          defaultSql =
            " DEFAULT " +
            (value && typeof value === "object" && "queryChunks" in value
              ? dialect.sqlToQuery(value as any).sql
              : typeof value === "string"
                ? `'${value.replaceAll("'", "''")}'`
                : typeof value === "object"
                  ? `'${JSON.stringify(value)}'`
                  : JSON.stringify(value));
        }
        return `"${column.name}" ${column.getSQLType()}${column.primary ? " PRIMARY KEY" : ""}${column.notNull ? " NOT NULL" : ""}${defaultSql}`;
      });
      return `CREATE TABLE "${config.name}" (${columns.join(",")});`;
    })
    .join("\n");
}

async function reset() {
  if (!identityVerified)
    throw new Error("NEW_POLICY_BOUNDARY_IDENTITY_NOT_VERIFIED");
  await q("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await q(readFileSync(fixtureRoot + "/tools/piggy-coins-fixture.sql", "utf8"));
  await q(
    'ALTER TABLE shipments ADD "createdAt" timestamp, ADD "totalCost" numeric(14,2), ADD "pointsDiscount" numeric(14,2), ADD "paymentSurcharge" numeric(14,2), ADD "breakdownJson" jsonb'
  );
  await q("DROP TABLE mall_orders; DROP TABLE system_settings");
  await q(mallFixtureDDL());
  await q(readFileSync(fixtureRoot + "/drafts/piggy-coins.sql", "utf8"));
  await q(readFileSync(fixtureRoot + "/drafts/membership.sql", "utf8"));
  await q(readFileSync(fixtureRoot + "/drafts/mall-deductions.sql", "utf8"));
  startsAt = new Date(Date.now() - 60000);
  await q(`INSERT INTO users(id,"openId","memberNo","referralCode",role,"createdAt")
    SELECT n,'synthetic_boundary_'||n,'RPQA'||n,'RPQA'||n,CASE WHEN n=9 THEN 'admin' ELSE 'user' END,now()
    FROM generate_series(1,30)n`);
  await q(
    `UPDATE piggy_coin_policy SET enabled=true,effective_at=$1,config=$2::jsonb WHERE id=1`,
    [
      startsAt,
      JSON.stringify({
        dailyRewards: {
          version: 2,
          enabled: true,
          effectiveAt: startsAt.toISOString(),
        },
        newcomerVouchers: {
          version: 1,
          enabled: true,
          effectiveAt: startsAt.toISOString(),
          voucherCount: 5,
          moneyCents: 10000,
        },
      }),
    ]
  );
  await db.insert(schema.systemSettings).values({
    key: "mall_deductions_policy",
    value: { version: 1, enabled: true, maxCoinDiscountBps: 10000 },
  });
  installMallDeductionFunding();
}

async function saveSwitch(
  requestId: string,
  enabled: boolean,
  extra: Record<string, unknown> = {}
) {
  const revision = (
    await q("SELECT revision FROM piggy_coin_policy WHERE id=1")
  ).rows[0].revision;
  const result = await client().piggyCoins.adminSaveRules.mutate({
    requestId: `boundary:${requestId}`,
    expectedRevision: revision,
    enabled,
    effectiveAt: startsAt.toISOString(),
    ...extra,
  });
  expect(result.state).toBe("CONFIRMED");
  return result;
}

/** Establish the original relation while enabled, before any order/payment exists. */
async function bind(customerId: number, ownerId = 1) {
  const result = await client(customerId).piggyCoins.bind.mutate({
    requestId: `boundary:bind:${customerId}`,
    code: `RPQA${ownerId}`,
  });
  expect(result.state).toBe("CONFIRMED");
  expect(
    (
      await q(
        "SELECT customer_id,owner_id,mode FROM piggy_coin_bindings WHERE customer_id=$1",
        [customerId]
      )
    ).rows
  ).toEqual([{ customer_id: customerId, owner_id: ownerId, mode: "ORDINARY" }]);
  expect(
    (await q('SELECT "referrerId" FROM users WHERE id=$1', [customerId]))
      .rows[0].referrerId
  ).toBe(ownerId);
}

async function membership(userId: number) {
  const id = randomUUID();
  const dto = {
    id,
    accountId: userId,
    version: 1,
    status: "APPROVED",
    startsAt: startsAt.toISOString(),
    endsAt: new Date(Date.now() + 86400000).toISOString(),
    review: { adminId: 9 },
    snapshot: {
      schemaVersion: 1,
      revision: "synthetic-boundary-membership",
      enabled: true,
      annualFeeCents: 360000,
      spendingThresholdCents: 0,
      discountBps: 100,
      referralMultiplierBps: 20000,
      validityDays: 365,
      termsText: "Synthetic membership terms",
      spendingLookbackDays: 30,
      spendingBasis: "DELIVERED_SHIPMENT_PAID_TOTAL_V1",
    },
  };
  await q(
    `INSERT INTO business_membership_applications(id,owner_id,version,status,dto) VALUES($1,$2,1,'APPROVED',$3::jsonb)`,
    [id, userId, JSON.stringify(dto)]
  );
  await q(
    "INSERT INTO business_membership_bank_claims(bank_reference_hash,application_id,amount_cents,admin_id) VALUES($1,$2,360000,9)",
    [`synthetic_${id}`, id]
  );
}

async function order(id: number, userId = 11) {
  const row = {
    id,
    userId,
    status: "PENDING",
    revision: 1,
    createdAt: new Date(),
    totalCost: 1100,
    pointsDiscount: 0,
    paymentSurcharge: 20,
    breakdownJson: {
      checkoutBenefitBasis: {
        version: 1,
        unit: "TWD_CENTS",
        origin: "ORIGINAL_SERVER_PRICING",
        eligibleMainCents: 100000,
        existingMainDiscountCents: 0,
        totalCents: 110000,
      },
      agentRewardFinancialSplit: {
        version: 1,
        origin: "ORIGINAL_SERVER_PRICING",
        mainShippingMoneyCents: 100000,
        excludedMoneyCents: 10000,
        totalMoneyCents: 110000,
      },
    },
  };
  await q(
    `INSERT INTO shipments(id,"userId",status,revision,"createdAt","totalCost","pointsDiscount","paymentSurcharge","breakdownJson") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
    [
      id,
      userId,
      row.status,
      row.revision,
      row.createdAt,
      row.totalCost,
      row.pointsDiscount,
      row.paymentSurcharge,
      JSON.stringify(row.breakdownJson),
    ]
  );
  return row;
}
type Order = Awaited<ReturnType<typeof order>>;

async function paid(row: Order) {
  const occurredAt = new Date(Date.now() + 1000);
  const input = {
    paymentId: row.id + 10000,
    proofEventId: row.id + 20000,
    occurredAt,
    actorId: 9,
    originalReceipt: "CONFIRMED" as const,
  };
  await q(
    `INSERT INTO payments(id,"userId","relatedId","relatedType",status,amount,"paymentDate","refundAmount") VALUES($1,$2,$3,'shipment','paid',$4,$5,0)`,
    [
      input.paymentId,
      row.userId,
      row.id,
      row.totalCost + row.paymentSurcharge,
      occurredAt,
    ]
  );
  await q(
    `INSERT INTO payment_proof_events(id,"shipmentId","eventType","actorUserId","operationKey","requestHash","createdAt") VALUES($1,$2,'APPROVED',9,$3,$4,$5)`,
    [
      input.proofEventId,
      row.id,
      `synthetic:boundary:proof:${row.id}`,
      "a".repeat(64),
      occurredAt,
    ]
  );
  return input;
}
type PaymentInput = Awaited<ReturnType<typeof paid>>;
async function capture(row: Order, input: PaymentInput) {
  return db.transaction(async tx => {
    await tx.execute(
      sql`SELECT id FROM shipments WHERE id=${row.id} FOR UPDATE`
    );
    // The original bridge captures daily self and referral in this same transaction.
    return captureShipmentReferralRewardPayment(tx as any, row as any, input);
  });
}
async function completion(row: Order, input: PaymentInput) {
  const at = new Date(input.occurredAt.getTime() + 1000);
  await q(
    `UPDATE shipments SET status='DELIVERED',revision=2,"completedAt"=$2,"deliveredAt"=$2 WHERE id=$1`,
    [row.id, at]
  );
  const event = await q(
    `INSERT INTO shipment_status_events("shipmentId","userId",source,action,"actorUserId","shipmentRevision","createdAt") VALUES($1,$2,'shipment_completion','CONFIRM_COMPLETE',9,2,$3) RETURNING id`,
    [row.id, row.userId, at]
  );
  return { at, actorId: 9, completionEventId: event.rows[0].id as number };
}
type CompletionInput = Awaited<ReturnType<typeof completion>>;
async function release(row: Order, input: CompletionInput) {
  return db.transaction(async tx => {
    await tx.execute(
      sql`SELECT id FROM shipments WHERE id=${row.id} FOR UPDATE`
    );
    return {
      self: await releaseDailySelfRewardTx(tx, row, input),
      referral: await releaseShipmentOrdinaryReferralReward(
        tx as any,
        row as any,
        input
      ),
    };
  });
}
async function effects() {
  return {
    receipts: (await q("SELECT * FROM piggy_coin_receipts ORDER BY id")).rows,
    sources: (
      await q("SELECT * FROM piggy_coin_referral_sources ORDER BY shipment_id")
    ).rows,
    events: (await q("SELECT * FROM shipment_status_events ORDER BY id")).rows,
    ledger: (await q("SELECT * FROM piggy_coin_ledger ORDER BY id")).rows,
    balances: (await q("SELECT * FROM piggy_coin_accounts ORDER BY user_id"))
      .rows,
  };
}
async function exactRewards(row: Order) {
  expect(
    (await client(row.userId).piggyCoins.summary.query()).balanceCoins
  ).toBe(50);
  expect((await client(1).piggyCoins.summary.query()).balanceCoins).toBe(100);
  expect(
    (
      await q(
        "SELECT user_id,kind,delta_coins::int AS coins FROM piggy_coin_ledger ORDER BY user_id"
      )
    ).rows
  ).toEqual([
    { user_id: 1, kind: "REFERRAL", coins: 100 },
    { user_id: row.userId, kind: "BUSINESS_SELF", coins: 50 },
  ]);
  expect(
    (
      await q(
        `SELECT shipment_id,owner_id,customer_id,status,ordinal,coins,metadata->>'version' AS version FROM piggy_coin_referral_sources`
      )
    ).rows
  ).toEqual([
    {
      shipment_id: row.id,
      owner_id: 1,
      customer_id: row.userId,
      status: "AWARDED",
      ordinal: 1,
      coins: 100,
      version: "2",
    },
  ]);
  expect(
    (
      await q(
        `SELECT count(*)::int AS n FROM piggy_coin_receipts WHERE operation='daily.self.source'`
      )
    ).rows[0].n
  ).toBe(1);
  expect(
    (
      await q(
        `SELECT count(*)::int AS n FROM piggy_coin_receipts WHERE operation='daily.self.release'`
      )
    ).rows[0].n
  ).toBe(1);
  expect(
    (await q("SELECT count(*)::int AS n FROM transactions")).rows[0].n
  ).toBe(0);
  expect(
    (await q("SELECT count(*)::int AS n FROM referral_rewards")).rows[0].n
  ).toBe(0);
}

beforeAll(async () => {
  const info = (
    await q(`SELECT current_database() AS db,current_user AS usr,host(inet_server_addr()) AS host,inet_server_port() AS port,
    current_setting('data_directory') AS directory,current_setting('server_version_num') AS version,
    current_setting('fsync') AS fsync,current_setting('full_page_writes') AS full_page_writes,current_setting('synchronous_commit') AS synchronous_commit`)
  ).rows[0];
  expect(info).toEqual({
    db: "new_policy_admin_qa",
    usr: "ubuntu",
    host: "127.0.0.1",
    port: 56583,
    directory: pgdata,
    version: "170012",
    fsync: "on",
    full_page_writes: "on",
    synchronous_commit: "on",
  });
  identityVerified = true;
  const app = express();
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: root,
      createContext: ({ req, res }) => {
        const id = /^Bearer boundary-test-(\d+)$/.exec(
          req.headers.authorization ?? ""
        )?.[1];
        // Forged admin-shaped sessions exercise the original persistent actor/full-authority checks.
        return {
          user: id ? { id: Number(id), role: "admin", isActive: true } : null,
          req,
          res,
        } as any;
      },
    })
  );
  server = await new Promise<Server>(resolve => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("NEW_POLICY_BOUNDARY_LOOPBACK_HTTP_REQUIRED");
  base = `http://127.0.0.1:${address.port}/api/trpc`;
});
beforeEach(reset);
afterAll(async () => {
  if (server)
    await new Promise<void>((resolve, reject) =>
      server!.close(error => (error ? reject(error) : resolve()))
    );
  await pool.end();
});

describe.sequential(
  "new policy boundary original services and isolated PostgreSQL",
  () => {
    it("master OFF with daily ON preserves an existing real binding and settles a new quote once through original paid capture and completion", async () => {
      await bind(11);
      await membership(1);
      await membership(11);
      await saveSwitch("master-off", false);
      const policy = await client().piggyCoins.rules.query();
      expect(policy.enabled).toBe(false);
      expect(policy.dailyRewards).toMatchObject({ enabled: true });
      const row = await order(501);
      const quote = await db.transaction(tx =>
        reserveDailyShipmentQuoteTx(tx, row)
      );
      expect(quote?.quote).toMatchObject({
        ownerId: 1,
        mode: "ORDINARY",
        costCents: 1500,
        rewards: {
          selfCoins: 50,
          referralCoins: [100, 100, 100],
          referralBps: 100,
          budgetCapCents: 3000,
        },
      });
      const payment = await paid(row);
      await Promise.all([capture(row, payment), capture(row, payment)]);
      expect(
        (await q("SELECT count(*)::int AS n FROM piggy_coin_ledger")).rows[0].n
      ).toBe(0);
      const event = await completion(row, payment);
      const released = await Promise.all([
        release(row, event),
        release(row, event),
      ]);
      expect(released[0].self.state).toBe("CONFIRMED");
      expect(released[1].self).toEqual(released[0].self);
      await exactRewards(row);
      const before = await effects();
      expect((await capture(row, payment)).state).toBe("REPLAYED");
      await release(row, event);
      expect(await effects()).toEqual(before);
      expect(await db.transaction(tx => readDailyQuoteTx(tx, row))).toEqual(
        quote
      );
    });

    it("master OFF daily ON does not bypass persistent full authority, canonical payment and proof, or committed source and completion validation", async () => {
      await bind(11);
      await membership(1);
      await membership(11);
      await saveSwitch("guards-master-off", false);
      const rules = await client().piggyCoins.rules.query();
      const unauthorized = {
        requestId: "boundary:forged-admin",
        expectedRevision: rules.revision,
        enabled: false,
        effectiveAt: startsAt.toISOString(),
      };
      await expect(
        client(11).piggyCoins.adminSaveRules.mutate(unauthorized)
      ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
      await expect(
        db.transaction(tx =>
          piggyCoinsMutationTx(tx, 11, "adminSaveRules", unauthorized)
        )
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await q('UPDATE users SET "isActive"=false WHERE id=11');
      await expect(client(11).piggyCoins.summary.query()).rejects.toMatchObject(
        { data: { code: "FORBIDDEN" } }
      );
      await q('UPDATE users SET "isActive"=true WHERE id=11');
      await q('UPDATE users SET "isActive"=false WHERE id=9');
      await expect(
        client().piggyCoins.adminSaveRules.mutate({
          ...unauthorized,
          requestId: "boundary:inactive-admin",
        })
      ).rejects.toMatchObject({ data: { code: "FORBIDDEN" } });
      await q('UPDATE users SET "isActive"=true WHERE id=9');
      expect((await client().piggyCoins.rules.query()).revision).toBe(
        rules.revision
      );
      const row = await order(511);
      await db.transaction(tx => reserveDailyShipmentQuoteTx(tx, row));
      const payment = await paid(row);
      const before = await effects();
      await expect(
        db.transaction(tx =>
          captureDailySelfPaymentTx(tx, { ...row, userId: 12 }, payment)
        )
      ).rejects.toThrow("COIN_DAILY_CANONICAL_ORDER_REQUIRED");
      await expect(capture(row, { ...payment, actorId: 10 })).rejects.toThrow(
        "REWARD_ORIGINAL_APPROVED_PROOF_REQUIRED"
      );
      await expect(
        capture(row, { ...payment, originalReceipt: "UNKNOWN" as any })
      ).rejects.toThrow("REWARD_ORIGINAL_CONFIRMED_RECEIPT_REQUIRED");
      await expect(
        db.transaction(async tx => {
          await tx.execute(
            sql`UPDATE payment_proof_events SET "requestHash"='invalid' WHERE id=${payment.proofEventId}`
          );
          return captureShipmentReferralRewardPayment(
            tx as any,
            row as any,
            payment
          );
        })
      ).rejects.toThrow("REWARD_ORIGINAL_APPROVED_PROOF_REQUIRED");
      await expect(
        db.transaction(async tx => {
          await tx.execute(
            sql`UPDATE payments SET amount=1119 WHERE id=${payment.paymentId}`
          );
          return captureShipmentReferralRewardPayment(
            tx as any,
            row as any,
            payment
          );
        })
      ).rejects.toThrow("COIN_DAILY_ORIGINAL_PAYMENT_REQUIRED");
      await expect(
        db.transaction(async tx => {
          await tx.execute(sql`UPDATE users SET "referrerId"=2 WHERE id=11`);
          return captureShipmentReferralRewardPayment(
            tx as any,
            row as any,
            payment
          );
        })
      ).rejects.toThrow("COIN_REFERRAL_BINDING_IDENTITY_REQUIRED");
      expect(await effects()).toEqual(before);
      await capture(row, payment);
      const event = await completion(row, payment);
      const committed = await effects();
      await expect(
        release(row, {
          ...event,
          completionEventId: event.completionEventId + 9999,
        })
      ).rejects.toThrow("COIN_CANONICAL_COMPLETION_REQUIRED");
      await expect(
        db.transaction(async tx => {
          await tx.execute(
            sql`UPDATE payments SET "refundAmount"=1 WHERE id=${payment.paymentId}`
          );
          return releaseDailySelfRewardTx(tx, row, event);
        })
      ).rejects.toThrow("COIN_CANONICAL_UNREFUNDED_PAID_REQUIRED");
      await expect(
        db.transaction(async tx => {
          await tx.execute(
            sql`UPDATE piggy_coin_receipts SET result=jsonb_set(result,'{quoteHash}','"invalid"'::jsonb) WHERE request_id=${`daily:self:source:${row.id}`}`
          );
          return releaseDailySelfRewardTx(tx, row, event);
        })
      ).rejects.toThrow("COIN_DAILY_SOURCE_SNAPSHOT_REQUIRED");
      await expect(
        db.transaction(async tx => {
          await tx.execute(
            sql`UPDATE piggy_coin_referral_sources SET origin_identity_hash=${"b".repeat(64)} WHERE shipment_id=${row.id}`
          );
          return releaseShipmentOrdinaryReferralReward(
            tx as any,
            row as any,
            event
          );
        })
      ).rejects.toThrow("COIN_EXCLUSIVE_REFERRAL_DECISION_REQUIRED");
      expect(await effects()).toEqual(committed);
      await release(row, event);
      await exactRewards(row);
    });

    it("daily OFF honors an unpaid original quote at later capture and settlement while a new cohort never falls back to fixed COIN_V1 rewards", async () => {
      await bind(11);
      await bind(12);
      await membership(1);
      await membership(11);
      await membership(12);
      const original = await order(521);
      const quote = await db.transaction(tx =>
        reserveDailyShipmentQuoteTx(tx, original)
      );
      expect(quote?.quote.rewards).toMatchObject({
        selfCoins: 50,
        referralCoins: [100, 100, 100],
      });
      expect(
        (await q("SELECT count(*)::int AS n FROM payments")).rows[0].n
      ).toBe(0);
      await saveSwitch("daily-off", true, {
        dailyRewards: { enabled: false, effectiveAt: startsAt.toISOString() },
      });
      expect(await db.transaction(tx => dailyPolicyTx(tx))).toBeNull();
      const policy = await client().piggyCoins.rules.query();
      expect(policy.enabled).toBe(true);
      expect(policy.dailyRewards?.enabled).toBe(false);
      expect(
        await db.transaction(tx => readDailyQuoteTx(tx, original))
      ).toEqual(quote);
      const originalPayment = await paid(original);
      await capture(original, originalPayment);
      await release(original, await completion(original, originalPayment));
      await exactRewards(original);
      const subsequent = await order(522, 12);
      expect(
        await db.transaction(tx => reserveDailyShipmentQuoteTx(tx, subsequent))
      ).toBeNull();
      const payment = await paid(subsequent);
      await capture(subsequent, payment);
      expect(
        await db.transaction(tx =>
          captureDailySelfPaymentTx(tx, subsequent, payment)
        )
      ).toEqual({ state: "OFF" });
      const event = await completion(subsequent, payment);
      expect(await release(subsequent, event)).toEqual({
        self: { state: "NO_SOURCE" },
        referral: { state: "NO_SOURCE" },
      });
      await capture(subsequent, payment);
      await release(subsequent, event);
      expect(
        (
          await q(
            "SELECT count(*)::int AS n FROM piggy_coin_referral_sources WHERE shipment_id=522"
          )
        ).rows[0].n
      ).toBe(0);
      expect(
        (
          await q(
            `SELECT count(*)::int AS n FROM piggy_coin_receipts WHERE request_id IN ('daily:quote:shipment:522','daily:self:source:522','daily:self:release:522')`
          )
        ).rows[0].n
      ).toBe(0);
      expect((await client(12).piggyCoins.summary.query()).balanceCoins).toBe(
        0
      );
      await exactRewards(original);
      expect(
        await db.transaction(tx => readDailyQuoteTx(tx, original))
      ).toEqual(quote);
    });

    it("newcomer OFF retains issued vouchers and the original mall checkout consumes one claimed voucher per order exactly once", async () => {
      const granted = await db.transaction(tx =>
        grantNewcomerVouchersTx(tx, 11)
      );
      expect(granted).toMatchObject({
        state: "CONFIRMED",
        voucherCount: 5,
        moneyCents: 10000,
      });
      if (!granted)
        throw new Error("NEW_POLICY_BOUNDARY_REGISTRATION_GRANT_REQUIRED");
      const inventory = (
        await q(
          "SELECT * FROM piggy_coin_inventory WHERE user_id=11 ORDER BY id"
        )
      ).rows;
      expect(inventory).toHaveLength(5);
      for (const item of inventory) {
        expect(item.benefit).toMatchObject({
          moneyCents: 10000,
          maxPerOrder: 1,
          campaign: "newcomer-registration",
        });
        expect(item.benefit.expiresAt).toBeUndefined();
        expect(item.benefit.minimumSpendCents).toBeUndefined();
      }
      await saveSwitch("newcomer-off", true, {
        newcomerVouchers: {
          enabled: false,
          effectiveAt: startsAt.toISOString(),
        },
      });
      expect(
        (
          await q(
            "SELECT * FROM piggy_coin_inventory WHERE user_id=11 ORDER BY id"
          )
        ).rows
      ).toEqual(inventory);
      expect(
        await db.transaction(tx => grantNewcomerVouchersTx(tx, 11))
      ).toEqual(granted);
      expect(
        await db.transaction(tx => grantNewcomerVouchersTx(tx, 12))
      ).toBeNull();
      const makeMallOrder = async (suffix: string) => {
        const [o] = await db
          .insert(schema.mallOrders)
          .values({
            userId: 11,
            orderNo: `SYNTHETIC-BOUNDARY-${suffix}`,
            idempotencyKey: `synthetic_boundary_${suffix}`,
            requestHash: "a".repeat(64),
            amount: "200.00",
            invoiceSnapshot: {
              type: "PERSONAL",
              buyerName: "Synthetic",
            } as any,
          })
          .returning();
        const [p] = await db
          .insert(schema.mallPayments)
          .values({
            orderId: o.id,
            userId: 11,
            purpose: "BASE",
            amount: "200.00",
          })
          .returning();
        const [g] = await db
          .insert(schema.mallFulfillmentGroups)
          .values({
            orderId: o.id,
            warehouseId: 1,
            deliveryMode: "WAREHOUSE",
            saleMode: "IN_STOCK",
            warehouseSnapshot: {} as any,
            extraChargeStatus: "NOT_REQUIRED",
          })
          .returning();
        await db.insert(schema.mallOrderItems).values({
          orderId: o.id,
          groupId: g.id,
          productId: 1,
          skuId: 1,
          quantity: 1,
          warehouseId: 1,
          deliveryMode: "WAREHOUSE",
          saleMode: "IN_STOCK",
          unitPrice: "200.00",
          lineTotal: "200.00",
          snapshot: { productName: "Synthetic", unitPrice: "200.00" } as any,
        });
        return { o, p };
      };
      const first = await makeMallOrder("first");
      const second = await makeMallOrder("second");
      const [firstVoucher, secondVoucher] = granted.inventoryIds;
      const claim = {
        requestId: "boundary:voucher:claim:first",
        inventoryId: firstVoucher,
        orderKind: "mall" as const,
        orderId: first.o.id,
      };
      await expect(
        client(12).piggyCoins.useItem.mutate({
          ...claim,
          requestId: "boundary:voucher:other-owner",
        })
      ).rejects.toThrow("COIN_ITEM_NOT_FOUND");
      const requested = await client(11).piggyCoins.useItem.mutate(claim);
      expect(requested).toMatchObject({
        state: "CONFIRMED",
        itemState: "REQUESTED",
        fulfilled: false,
      });
      expect(await client(11).piggyCoins.useItem.mutate(claim)).toEqual(
        requested
      );
      expect(
        (
          await db
            .select()
            .from(schema.mallPayments)
            .where(eq(schema.mallPayments.id, first.p.id))
        )[0].amount
      ).toBe("200.00");
      expect(
        (
          await q("SELECT status FROM piggy_coin_inventory WHERE id=$1", [
            firstVoucher,
          ])
        ).rows[0].status
      ).toBe("AVAILABLE");
      await expect(
        client(11).piggyCoins.useItem.mutate({
          ...claim,
          requestId: "boundary:voucher:second-same-order",
          inventoryId: secondVoucher,
        })
      ).rejects.toThrow("COIN_ITEM_ONE_PER_ORDER");
      const selection = {
        orderId: first.o.id,
        cashCents: "0",
        coins: "0",
        inventoryId: firstVoucher,
      };
      const quote = await mall.quote(11, selection);
      expect(quote).toMatchObject({
        eligible: true,
        grossCents: "20000",
        couponDiscountCents: "10000",
        bankDueCents: "10000",
        invoiceBasisCents: "10000",
      });
      const input = {
        ...selection,
        expectedRevision: quote.revision,
        confirmationToken: quote.confirmationToken!,
        operationKey: "boundary_mall_voucher_first",
      };
      const results = await Promise.all([
        mall.confirm(11, input),
        mall.confirm(11, input),
      ]);
      expect(results[0]).toEqual(results[1]);
      expect(results[0]).toMatchObject({
        inventoryId: firstVoucher,
        useId: requested.useId,
        couponDiscountCents: "10000",
        bankDueCents: "10000",
        cashCents: "0",
        coins: "0",
      });
      expect(
        await mall.receipt(11, {
          orderId: first.o.id,
          operationKey: input.operationKey,
        })
      ).toEqual({ state: "COMMITTED", result: results[0] });
      const persisted = (
        await db
          .select()
          .from(schema.mallOrders)
          .where(eq(schema.mallOrders.id, first.o.id))
      )[0];
      expect(
        (await db.transaction(tx => mallDeductionBasisTx(tx as any, persisted)))
          ?.result
      ).toEqual(results[0]);
      expect(
        (
          await q(
            "SELECT id,state,benefit_money_cents::int AS cents,business_key FROM piggy_coin_item_uses WHERE inventory_id=$1",
            [firstVoucher]
          )
        ).rows
      ).toEqual([
        {
          id: requested.useId,
          state: "CONSUMED",
          cents: 10000,
          business_key: `mall:item:${first.o.id}`,
        },
      ]);
      expect(
        (
          await q(
            "SELECT status,used_order_kind,used_order_id FROM piggy_coin_inventory WHERE id=$1",
            [firstVoucher]
          )
        ).rows[0]
      ).toEqual({
        status: "USED",
        used_order_kind: "mall",
        used_order_id: first.o.id,
      });
      await expect(
        mall.confirm(11, {
          ...input,
          operationKey: "boundary_mall_voucher_other_key",
        })
      ).rejects.toThrow();
      await expect(
        mall.confirm(11, { ...input, inventoryId: secondVoucher })
      ).rejects.toThrow("MALL_OPERATION_KEY_REUSED");
      await expect(
        client(11).piggyCoins.useItem.mutate({
          ...claim,
          requestId: "boundary:voucher:used-new-claim",
          orderId: second.o.id,
        })
      ).rejects.toThrow("COIN_ITEM_ALREADY_USED");
      expect(
        await mall.quote(11, { ...selection, orderId: second.o.id })
      ).toMatchObject({ eligible: false, reason: "MALL_COUPON_NOT_AVAILABLE" });
      const nextClaim = await client(11).piggyCoins.useItem.mutate({
        requestId: "boundary:voucher:claim:second",
        inventoryId: secondVoucher,
        orderKind: "mall",
        orderId: second.o.id,
      });
      const nextSelection = {
        ...selection,
        orderId: second.o.id,
        inventoryId: secondVoucher,
      };
      const nextQuote = await mall.quote(11, nextSelection);
      expect(nextQuote.eligible).toBe(true);
      const nextInput = {
        ...nextSelection,
        expectedRevision: nextQuote.revision,
        confirmationToken: nextQuote.confirmationToken!,
        operationKey: "boundary_mall_voucher_second",
      };
      const next = await mall.confirm(11, nextInput);
      expect(next.useId).toBe(nextClaim.useId);
      expect(next.bankDueCents).toBe("10000");
      expect(await mall.confirm(11, nextInput)).toEqual(next);
      expect(await client(11).piggyCoins.useItem.mutate(claim)).toEqual(
        requested
      );
      expect(
        (
          await q(
            `SELECT status,count(*)::int AS n FROM piggy_coin_inventory WHERE user_id=11 GROUP BY status ORDER BY status`
          )
        ).rows
      ).toEqual([
        { status: "AVAILABLE", n: 3 },
        { status: "USED", n: 2 },
      ]);
      expect(
        (
          await q(
            `SELECT state,count(*)::int AS n FROM piggy_coin_item_uses GROUP BY state`
          )
        ).rows
      ).toEqual([{ state: "CONSUMED", n: 2 }]);
      expect(
        (
          await q(
            `SELECT count(*)::int AS n FROM piggy_coin_receipts WHERE operation='item.consume'`
          )
        ).rows[0].n
      ).toBe(2);
      expect(
        (await q("SELECT count(*)::int AS n FROM mall_deduction_operations"))
          .rows[0].n
      ).toBe(2);
      expect(
        (await q("SELECT amount,status FROM mall_payments ORDER BY id")).rows
      ).toEqual([
        { amount: "100.00", status: "PENDING" },
        { amount: "100.00", status: "PENDING" },
      ]);
      for (const table of ["piggy_coin_ledger", "transactions", "wallets"])
        expect(
          (await q(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n
        ).toBe(0);
      expect(
        (
          await q(
            "SELECT count(*)::int AS n FROM piggy_coin_inventory WHERE user_id=12"
          )
        ).rows[0].n
      ).toBe(0);
    });
  }
);
