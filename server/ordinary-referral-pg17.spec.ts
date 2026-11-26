import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { bindRewardReferralProfile } from "./services/rewardReferralBinding";
import { captureShipmentReferralRewardPayment, releaseShipmentOrdinaryReferralReward, expireShipmentOrdinaryReferralReward } from "./services/ordinaryReferralRewardBusinessBridge";
import { defaultRewardConfig } from "../shared/agentRewards";
import { proofPayloadHash } from "./services/paymentProofHistory";
import { users } from "../drizzle/schema";
const run = process.env.ORDINARY_PG17_LOCAL_QA === "1";
const root = "/home/ubuntu/reports/piggy-invite-unified-20261126-2226";
// Literal Unix socket only; no formalDB, DATABASE_URL, PGHOST or provider credentials are read.
const pool = run ? new Pool({ host: `${root}/tests/ordinary-pg17/socket`, port: 55439, database: "ordinary_referral_qa", user: "ubuntu", max: 5 }) : null;
const ddl = `
CREATE TABLE users(id serial PRIMARY KEY,"openId" varchar(64),"piggyId" varchar(64),email varchar(320),"invoiceEmail" varchar(320),"passwordHash" text,name text,avatar text,phone varchar(32),"defaultAddress" text,"defaultTaxId" varchar(32),"defaultInvoiceTitle" varchar(128),permissions json,"isActive" boolean DEFAULT true,"loginMethod" varchar(64),role text DEFAULT 'user',level text DEFAULT 'NORMAL',"memberNo" varchar(16),"referralCode" varchar(32),"referrerId" integer,"lineUserId" varchar(128),"lineDisplayName" varchar(128),"linePictureUrl" text,"lineLinkedAt" timestamp,"emailVerified" boolean DEFAULT false,"emailVerifyToken" varchar(128),"emailVerifyExpiry" timestamp,"passwordResetToken" varchar(128),"passwordResetExpiry" timestamp,"notificationPrefs" json,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"lastSignedIn" timestamp DEFAULT now());
CREATE TABLE system_settings(id serial PRIMARY KEY,"settingKey" text,value json);
CREATE TABLE shipments(id integer PRIMARY KEY,"userId" integer);
CREATE TABLE payments(id integer PRIMARY KEY,"userId" integer,"relatedId" integer,"relatedType" text,status text,amount numeric(12,2),"paymentDate" timestamp,"refundAmount" numeric(12,2),"paymentGateway" text,"ecpayTradeNo" text,"newebpayTradeNo" text,"sinopacPayToken" text);
CREATE TABLE payment_proof_events(id integer PRIMARY KEY,"shipmentId" integer,"eventType" text,"actorUserId" integer,"operationKey" text,"requestHash" text,"createdAt" timestamp);
CREATE TABLE referral_rewards(id serial PRIMARY KEY,"referrerId" integer,"referredId" integer,"rewardType" text,points numeric(12,2) DEFAULT 0,"relatedShipmentId" integer,status text DEFAULT 'pending',"createdAt" timestamp DEFAULT now(),"creditedAt" timestamp);
CREATE TABLE wallets(id serial PRIMARY KEY,"userId" integer UNIQUE,balance numeric(12,2) DEFAULT 0,points numeric(12,2) DEFAULT 0,"updatedAt" timestamp);
CREATE TABLE transactions(id serial PRIMARY KEY,"walletId" integer,type text,amount real,"pointsChange" real,"relatedType" text,"relatedId" integer,status text,description text,"createdAt" timestamp,"updatedAt" timestamp);
CREATE TABLE shipment_status_events(id serial PRIMARY KEY,"shipmentId" integer,"userId" integer,"previousStatus" text,status text,source text,"actorUserId" integer,action text,"dedupeKey" text,"shipmentRevision" integer,"createdAt" timestamp,metadata json,UNIQUE("shipmentId","dedupeKey"));
CREATE TABLE agent_rewards_schema(id integer PRIMARY KEY,version integer); INSERT INTO agent_rewards_schema VALUES(1,1);
`;
const row = (id: number, customerId: number): any => ({ id, userId: customerId, revision: 1, totalCost: 1000, pointsUsed: 0, pointsDiscount: 0, paymentSurcharge: 0, status: "PENDING", completedAt: null, deliveredAt: null, breakdownJson: { agentRewardFinancialSplit: { version: 1, origin: "ORIGINAL_SERVER_PRICING", mainShippingMoneyCents: 100000, excludedMoneyCents: 0, totalMoneyCents: 100000 } } });
describe.skipIf(!run)("real isolated PostgreSQL17 ordinary referral acceptance", () => {
  it("single nullable column metadata, missing-column sharing, immutable snapshot, actual concurrent cap/rollback/release/OFF expiry", async () => {
    const admin = new Pool({ host: `${root}/tests/ordinary-pg17/socket`, port: 55439, database: "postgres", user: "ubuntu", max: 1 });
    try {
      await admin.query("CREATE DATABASE ordinary_referral_qa");
      const version = await pool!.query("SHOW server_version"); expect(version.rows[0].server_version).toMatch(/^17\./);
      await pool!.query(ddl);
      const db = drizzle(pool!);
      const start = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const flags = { pointsEnabled: true, agentRewardFinancialStageApproved: true, agentRewardBusinessBridgeApproved: true, agentRewardsSchemaVersion: 1, agentSubscriptionEnabled: false };
      for (const [key, value] of [["feature_config", flags], ["member_config", { enableReferral: true, pointsPerShipment: 10, maxMonthlyReferralPoints: 15 }], ["agent_rewards_draft", { ...defaultRewardConfig(), policyStartsAt: start }]]) await pool!.query('INSERT INTO system_settings("settingKey",value) VALUES($1,$2)', [key, JSON.stringify(value)]);
      await pool!.query('INSERT INTO users(id,"openId") SELECT n,\'synthetic_\'||n FROM generate_series(1,10) n');
      await bindRewardReferralProfile(db, 2, { referrerId: 1 });
      // Actual Drizzle users full projection works before column and remains unchanged after it.
      expect((await db.select().from(users)).length).toBe(10);
      await pool!.query(readFileSync(`${root}/release/ordinary-referral-binding-additive.sql`, "utf8"));
      const metadata = await pool!.query("SELECT data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='ordinaryReferralBindingSnapshot'");
      expect(metadata.rows).toEqual([{ data_type: "jsonb", is_nullable: "YES", column_default: null }]);
      await bindRewardReferralProfile(db, 2, { referrerId: 1 });
      expect((await pool!.query('SELECT "ordinaryReferralBindingSnapshot" AS s FROM users WHERE id=2')).rows[0].s).toBeNull();
      for (const id of [3, 4, 5]) await bindRewardReferralProfile(db, id, { referrerId: 1 });
      const snapshot = (await pool!.query('SELECT "ordinaryReferralBindingSnapshot" AS s FROM users WHERE id=3')).rows[0].s;
      expect(snapshot).toMatchObject({ ownerId: 1, customerId: 3, newCustomer: true, originalOrdinaryEarningApproved: true });
      expect(snapshot.referredAt).not.toBe((await pool!.query('SELECT "createdAt" FROM users WHERE id=3')).rows[0].createdAt.toISOString());
      await bindRewardReferralProfile(db, 3, { referrerId: 1 }); expect((await pool!.query('SELECT "ordinaryReferralBindingSnapshot" AS s FROM users WHERE id=3')).rows[0].s).toEqual(snapshot);
      await pool!.query('INSERT INTO wallets("userId",points,balance) VALUES(1,8.99,88)');
      const at = new Date(); const a = row(11, 3), b = row(12, 4), c = row(13, 5);
      for (const s of [a, b, c]) {
        await pool!.query('INSERT INTO shipments VALUES($1,$2)', [s.id, s.userId]);
        await pool!.query('INSERT INTO payments(id,"userId","relatedId","relatedType",status,amount,"paymentDate") VALUES($1,$2,$3,\'shipment\',\'paid\',1000,$4)', [s.id + 200, s.userId, s.id, at]);
        await pool!.query('INSERT INTO payment_proof_events VALUES($1,$2,\'APPROVED\',99,\'original_manual\',$3,$4)', [s.id + 300, s.id, proofPayloadHash({ s: s.id }), at]);
      }
      const capture = (s: any) => db.transaction(async tx => { await tx.execute(sql`SELECT id FROM shipments WHERE id=${s.id} FOR UPDATE`); return captureShipmentReferralRewardPayment(tx, s, { paymentId: s.id + 200, proofEventId: s.id + 300, occurredAt: at, actorId: 99, originalReceipt: "CONFIRMED" }); });
      await Promise.all([capture(a), capture(b)]);
      expect((await pool!.query("SELECT SUM(points)::text AS used FROM referral_rewards WHERE status='pending'")).rows[0].used).toBe("15.00");
      expect((await pool!.query("SELECT count(*)::integer AS n FROM transactions")).rows[0].n).toBe(0);
      const after = { ...a, revision: 2, status: "DELIVERED", completedAt: at, deliveredAt: at };
      await pool!.query('INSERT INTO shipment_status_events("shipmentId","userId",source,action,"actorUserId","shipmentRevision","createdAt") VALUES(11,3,\'shipment_completion\',\'CONFIRM_COMPLETE\',99,2,$1) RETURNING id', [at]).then(async r => {
        const completionEventId = r.rows[0].id;
        const before = (await pool!.query("SELECT points,balance FROM wallets")).rows;
        await expect(db.transaction(async tx => { await releaseShipmentOrdinaryReferralReward(tx, after, { completionEventId, actorId: 99, at }); throw Error("ROLLBACK_SENTINEL"); })).rejects.toThrow("ROLLBACK_SENTINEL");
        expect((await pool!.query("SELECT points,balance FROM wallets")).rows).toEqual(before);
        await pool!.query('UPDATE system_settings SET value=$1 WHERE "settingKey"=\'feature_config\'', [JSON.stringify({ ...flags, pointsEnabled: false })]);
        await db.transaction(tx => releaseShipmentOrdinaryReferralReward(tx, after, { completionEventId, actorId: 99, at }));
        await db.transaction(tx => releaseShipmentOrdinaryReferralReward(tx, after, { completionEventId, actorId: 99, at }));
        expect((await pool!.query("SELECT balance FROM wallets")).rows[0].balance).toBe("88.00");
        expect((await pool!.query("SELECT count(*)::integer AS n FROM transactions")).rows[0].n).toBe(1);
      });
      await db.transaction(tx => expireShipmentOrdinaryReferralReward(tx, b, { evidenceReference: "CONFIRMED:payment_refund:partial", actorId: null, at }));
      await pool!.query('UPDATE system_settings SET value=$1 WHERE "settingKey"=\'feature_config\'', [JSON.stringify(flags)]);
      await capture(c); expect((await pool!.query("SELECT SUM(points)::text AS used FROM referral_rewards WHERE status IN ('pending','credited')")).rows[0].used).toBe("15.00");
      expect(await capture(a)).toMatchObject({ state: "REPLAYED" });
      const m = await pool!.query('SELECT "referrerId",status,points FROM referral_rewards ORDER BY id');
      console.log("PG17_ACCEPTANCE", JSON.stringify({ version: version.rows[0], metadata: metadata.rows, rewards: m.rows, wallets: (await pool!.query("SELECT points,balance FROM wallets")).rows }));
    } finally { await pool!.end(); await admin.end(); }
  }, 30000);
});
