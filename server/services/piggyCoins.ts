import { isRegistrationVoucherCohort, newcomerVoucherPolicyTx } from "./piggyCoinsNewcomer";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { dailyPolicyTx, requireDailyActivityReservationTx, reserveDailyActivityTx } from "./piggyCoinsDailyBudget";
import { getDb } from "../db";
import { persistentActor, requireFullActor } from "./adminPermissionMatrix";
import {
  coinFail,
  coinHash,
  coinId,
  coinInt,
  coinReceiptTx,
  lockPiggyCoins,
  postPiggyCoinLedgerTx,
  readPiggyCoinBalanceTx,
  type PiggyCoinTx,
} from "./piggyCoinsFunding";
import {
  readPiggyCoinRulesTx,
  requireActivePiggyRulesTx,
  requireActiveAmbassadorRulesTx,
  ambassadorApplicationActive,
  normalizePiggyPostUrl,
  coinSubmissionDto,
  coinIso,
  saveCoinRulesSchema,
  validateCoinPolicyActivation,
} from "./piggyCoinsRules";
import { ENV } from "../_core/env";
import { readCoinReferralSourcesTx } from "./piggyCoinsAdminRead";
import { readAutomaticCoinRankingTx } from "./piggyCoins/ranking";
import { readCoinAdminAccountsTx, readCoinAdminAccountTx, adminAdjustPiggyCoinsTx } from "./piggyCoinsAdminAdjust";
import { isPlaceholderCoinActivity } from "../../shared/coinPromotionActivities";
import { readCoinActivityEligibilityTx } from "./piggyCoinsActivityEligibility";
export type PiggyCoinDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
async function dbRequired() {
  const db = await getDb();
  if (!db) return coinFail("COIN_DB_UNAVAILABLE");
  return db;
}
export async function piggyCoinsTransaction<T>(
  actorId: number,
  admin: boolean,
  fn: (tx: any, actor: any) => Promise<T>,
  database?: PiggyCoinDb
): Promise<T> {
  const db = database ?? (await dbRequired());
  return db.transaction(async tx => {
    await lockPiggyCoins(tx);
    const actor = admin
      ? await requireFullActor(tx, actorId)
      : await persistentActor(tx, actorId);
    return fn(tx, actor);
  });
}
export async function piggyCoinsQueryTx(
  tx: PiggyCoinTx,
  actorId: number,
  name: string,
  input: any = {}
): Promise<any> {
  if (name === "adminAccounts") return readCoinAdminAccountsTx(tx, actorId, input);
  if (name === "adminAccount") return readCoinAdminAccountTx(tx, actorId, input);
  if (name === "adminReferralSources") return readCoinReferralSourcesTx(tx, actorId, input);
  if(name === "activityAllocations") return {items:(await tx.execute(sql`SELECT id,result->'snapshot' AS allocation FROM piggy_coin_receipts r WHERE actor_id=${actorId} AND operation='daily.reserve' AND result->>'purpose'='SOCIAL_ACTIVITY' AND NOT EXISTS(SELECT 1 FROM piggy_coin_submissions s WHERE s.details->>'dailyReservationId'=r.id::text) ORDER BY created_at DESC LIMIT 100`)).rows};
  if(name === "adminDailySources") {
    await requireFullActor(tx as any,actorId);
    return {items:(await tx.execute(sql`SELECT r.id AS "basisReceiptId",r.result FROM piggy_coin_receipts r WHERE r.operation='daily.basis' AND actor_id=${input.userId} AND EXISTS(SELECT 1 FROM piggy_coin_receipts p WHERE p.operation='daily.self.release' AND p.actor_id=r.actor_id AND p.request_id='daily:self:release:'||split_part(r.result->>'sourceKey',':',2)) ORDER BY r.created_at DESC LIMIT 100`)).rows};
  }
  if (name === "rules") return readPiggyCoinRulesTx(tx);
  if (name === "activities")
    return {
      items: await readCoinActivityEligibilityTx(tx, actorId),
    };
  if (name === "summary") {
    const balance = await readPiggyCoinBalanceTx(tx, actorId),
      p = (
        await tx.execute(
          sql`SELECT count(*)::integer AS n FROM piggy_coin_submissions WHERE user_id=${actorId} AND status='PENDING'`
        )
      ).rows[0];
    const has = (await tx.execute(sql`SELECT to_regclass('wallets') AS w`))
      .rows[0]?.w;
    const legacy = has
      ? ((
          await tx.execute(
            sql`SELECT points::text AS points FROM wallets WHERE "userId"=${actorId}`
          )
        ).rows[0]?.points ?? "0")
      : "0";
    // Preserve decimal legacy POINTS text exactly; projection only, never part of funding balance.
    const m = String(legacy).match(/^(\d+)(?:\.(\d+))?$/);
    let equivalentCoins: string | null = null;
    if (m) {
      const fraction = m[2] ?? "";
      const digits = BigInt(m[1] + fraction) * BigInt(10);
      const scale = BigInt("1" + "0".repeat(fraction.length));
      const whole = digits / scale,
        rest = digits % scale;
      equivalentCoins = rest
        ? `${whole}.${rest.toString().padStart(fraction.length, "0").replace(/0+$/, "")}`
        : whole.toString();
    }
    return {
      ...balance,
      pendingCount: Number(p.n),
      legacy: {
        unit: "POINTS",
        points: String(legacy),
        equivalentCoins,
        excludedFromCoinBalance: true,
      },
      cashWithdrawalEnabled: false,
    };
  }
  if (name === "task" && input.requestId) {
    const r = (
      await tx.execute(
        sql`SELECT result FROM piggy_coin_receipts WHERE actor_id=${actorId} AND request_id=${input.requestId}`
      )
    ).rows[0];
    return r ? { state: "CONFIRMED", receipt: r.result } : { state: "UNKNOWN" };
  }
  if (name === "task" || name === "rewards" || input.type === "pending") {
    // Defense in depth: direct service callers cannot turn an owner read into an admin queue.
    if (input.admin !== undefined && typeof input.admin !== "boolean") return coinFail("COIN_ADMIN_QUERY_SCOPE_REQUIRED", "BAD_REQUEST");
    if (input.admin === true) await requireFullActor(tx as any, actorId);
    if (input.admin === true) {
      const id = input.id ? sql`AND s.id=${input.id}::uuid` : sql``;
      const group = input.group === "activities" ? sql`AND s.activity_id<>'ambassador_launch'` :
        input.group === "ambassador" || input.activityId === "ambassador_launch" ? sql`AND s.activity_id='ambassador_launch'` : sql``;
      const status = input.status ? sql`AND s.status=${input.status}` : sql``;
      const page = input.page ?? 1, pageSize = input.pageSize ?? 100;
      const total = Number((await tx.execute(sql`SELECT count(*)::integer AS total FROM piggy_coin_submissions s WHERE TRUE ${id} ${group} ${status}`)).rows[0].total);
      return { items: (await tx.execute(sql`SELECT s.*,u."memberNo" AS member_no,u.name AS member_name FROM piggy_coin_submissions s LEFT JOIN users u ON u.id=s.user_id WHERE TRUE ${id} ${group} ${status} ORDER BY s.created_at DESC,s.id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`)).rows.map(r => ({
        ...coinSubmissionDto(r), memberNo: r.member_no ?? null, memberName: r.member_name ?? null,
      })), total, page, pageSize, hasMore: page * pageSize < total };
    }
    const owner = sql`user_id=${actorId}`;
    const month = input.month
      ? sql`AND to_char(created_at AT TIME ZONE 'Asia/Taipei','YYYY-MM')=${input.month}`
      : sql``;
    const id = input.id ? sql`AND id=${input.id}::uuid` : sql``;
    const activity = input.activityId ? sql`AND activity_id=${input.activityId}` : sql``;
    return {
      items: (
        await tx.execute(
          sql`SELECT * FROM piggy_coin_submissions WHERE ${owner} ${month} ${id} ${activity} ORDER BY created_at DESC LIMIT 100`
        )
      ).rows.map(coinSubmissionDto),
    };
  }
  if (name === "ledger") {
    const month = input.month
      ? sql`AND to_char(created_at AT TIME ZONE 'Asia/Taipei','YYYY-MM')=${input.month}`
      : sql``;
    const sign =
      input.type === "income"
        ? sql`AND delta_coins>0`
        : input.type === "expense"
          ? sql`AND delta_coins<0`
          : sql``;
    return {
      items: (
        await tx.execute(
          sql`SELECT * FROM piggy_coin_ledger WHERE user_id=${actorId} ${month} ${sign} ORDER BY created_at DESC,id LIMIT ${input.limit ?? 50}`
        )
      ).rows.map(r => ({
        id: r.id,
        deltaCoins: Number(r.delta_coins),
        balanceCoins: Number(r.balance_coins),
        kind: r.kind === "ADMIN_ADJUST" ? "ADJUSTMENT" : r.kind,
        businessKey: r.business_key,
        createdAt: coinIso(r.created_at),
        metadata: r.kind === "ADMIN_ADJUST"
          ? { note: r.metadata?.note, balanceBeforeCoins: r.metadata?.balanceBeforeCoins }
          : r.metadata,
      })),
    };
  }
  if (name === "ranking") return readAutomaticCoinRankingTx(tx, actorId, input);
  if (name === "shop")
    return {
      items: (
        await tx.execute(
          sql`SELECT * FROM piggy_coin_catalog ORDER BY id LIMIT 100`
        )
      ).rows.map(r => ({
        id: r.id,
        title: r.title,
        costCoins: Number(r.cost_coins),
        stock: Number(r.stock),
        kind: r.kind,
        enabled: r.enabled,
        fulfillment: r.fulfillment,
        benefit: r.benefit,
      })),
    };
  if (name === "inventory")
    return {
      items: (
        await tx.execute(
          sql`SELECT i.*,u.id AS use_id,u.state AS use_state FROM piggy_coin_inventory i LEFT JOIN LATERAL (SELECT id,state FROM piggy_coin_item_uses WHERE inventory_id=i.id AND user_id=i.user_id ORDER BY CASE WHEN state='CONSUMED' THEN 0 ELSE 1 END,created_at DESC LIMIT 1) u ON TRUE WHERE i.user_id=${actorId} ORDER BY i.created_at DESC,i.id LIMIT 100`
        )
      ).rows.map(r => ({
        id: r.id,
        title: r.title,
        kind: r.kind,
        status: r.status,
        useId: r.use_id ?? null,
        useState: r.use_state ?? null,
        benefit: r.benefit,
        createdAt: coinIso(r.created_at),
        usedAt: coinIso(r.used_at),
      })),
    };
  if (name === "referralProfile") {
    const u = (
      await tx.execute(
        sql`SELECT "memberNo","referralCode","referrerId","createdAt" FROM users WHERE id=${actorId}`
      )
    ).rows[0];
    const p = (
      await tx.execute(
        sql`SELECT * FROM piggy_coin_profiles WHERE user_id=${actorId}`
      )
    ).rows[0];
    const b = (
      await tx.execute(
        sql`SELECT mode,referred_at FROM piggy_coin_bindings WHERE customer_id=${actorId}`
      )
    ).rows[0];
    const rules = await readPiggyCoinRulesTx(tx),
      code = u.memberNo ?? u.referralCode ?? null;
    let shareUrl: string | null = null;
    try {
      const base = new URL(ENV.appUrl);
      if (
        base.protocol === "https:" &&
        !base.username &&
        !base.password &&
        code
      ) {
        base.pathname = "/";
        base.search = "";
        base.hash = "";
        base.searchParams.set("ref", code);
        shareUrl = base.toString();
      }
    } catch {}
    const age = Date.now() - new Date(u.createdAt).getTime();
    return {
      code,
      shareUrl,
      ambassadorStatus: p?.ambassador_status ?? "NONE",
      ambassadorApplication: { enabled: ambassadorApplicationActive(rules), disabledReason: ambassadorApplicationActive(rules) ? null : "推廣大使申請尚未開放，可先填寫並保留申請資料。" },
      phrase: p?.phrase ?? null,
      binding: b ? { mode: b.mode, referredAt: coinIso(b.referred_at) } : null,
      newcomerEligibility: {
        within24Hours: age >= 0 && age <= 86400000,
        unbound: !u.referrerId,
        policyActive:
          rules.enabled &&
          !!rules.effectiveAt &&
          Date.parse(rules.effectiveAt) <= Date.now(),
        eligible:
          age >= 0 &&
          age <= 86400000 &&
          !u.referrerId &&
          rules.enabled &&
          !!rules.effectiveAt &&
          new Date(u.createdAt) >= new Date(rules.effectiveAt),
      },
    };
  }
  return coinFail("COIN_QUERY_NOT_FOUND", "NOT_FOUND");
}
async function insertInventory(
  tx: PiggyCoinTx,
  userId: number,
  title: string,
  kind: string,
  benefit: any,
  key: string,
  catalogId: string | null = null
) {
  const id = randomUUID();
  await tx.execute(
    sql`INSERT INTO piggy_coin_inventory(id,user_id,catalog_id,title,kind,benefit,business_key) VALUES(${id}::uuid,${userId},${catalogId},${title},${kind},${JSON.stringify(benefit)}::jsonb,${key})`
  );
  return id;
}
async function paySubmission(
  tx: PiggyCoinTx,
  r: any,
  actorId: number,
  evidence: string,
  receiptId: string
) {
  const next = Number(r.periods_paid) + 1,
    key = `activity:${r.id}:period:${next}`;
  if (r.details?.dailyReservationId) {
    const reservation = (await tx.execute(sql`SELECT result FROM piggy_coin_receipts WHERE id=${r.details.dailyReservationId}::uuid AND operation='daily.reserve' FOR SHARE`)).rows[0]?.result;
    const s = reservation?.snapshot;
    if (!s || s.userId !== Number(r.user_id) || s.activityId !== r.activity_id || s.coins !== Number(r.coins) || s.periods !== Number(r.periods) || reservation.costCents !== Number(r.coins) * Number(r.periods) * 10) return coinFail("COIN_DAILY_ACTIVITY_RESERVATION_REQUIRED");
  }
  const posted = await postPiggyCoinLedgerTx(tx, {
    userId: Number(r.user_id),
    deltaCoins: coinInt(r.coins, 1),
    kind:
      r.activity_id === "ambassador_launch" ? "AMBASSADOR_LAUNCH" : "ACTIVITY",
    businessKey: key,
    receiptId,
    metadata: {
      submissionId: r.id,
      activityId: r.activity_id,
      period: next,
      verifiedBy: actorId,
      evidence,
    },
  });
  const done = next >= Number(r.periods);
  // Anchor future periods to previous due date, not arbitrarily early client time. At most one period per check.
  await tx.execute(
    sql`UPDATE piggy_coin_submissions SET periods_paid=${next},status=${done ? "COMPLETED" : "ACTIVE"},last_paid_at=now(),next_due_at=${done ? sql`NULL` : sql`COALESCE(next_due_at,now())+interval '1 month'`},reviewed_by=${actorId},verification_evidence=${evidence},updated_at=now() WHERE id=${r.id}::uuid`
  );
  return posted;
}
export async function piggyCoinsMutationTx(
  tx: any,
  actorId: number,
  name: string,
  input: any
): Promise<any> {
  if (name === "adminAdjust") return adminAdjustPiggyCoinsTx(tx, actorId, input);
  if (name === "useItem" && typeof input.inventoryId === "string")
    input = { ...input, inventoryId: input.inventoryId.toLowerCase() };
  const { requestId, ...payload } = input;
  return coinReceiptTx(
    tx,
    actorId,
    requestId,
    name,
    payload,
    async receiptId => {
      if (name === "submit" && typeof input.rankingOptIn === "boolean") {
        return coinFail(
          "COIN_RANKING_AUTOMATIC_NO_PROFILE_EDIT",
          "BAD_REQUEST"
        );
      }
      if(name === "adminAllocateActivity") {
        await requireFullActor(tx,actorId);
        if(!await dailyPolicyTx(tx)) return coinFail("COIN_DAILY_POLICY_REQUIRED");
        const policy=await readPiggyCoinRulesTx(tx);
        const activity=policy.activities.find((a:any)=>a.id===input.activityId);
        if(isPlaceholderCoinActivity(input.activityId)) return coinFail("COIN_ACTIVITY_NOT_IMPLEMENTED");
        if(!activity?.enabled || !activity.verifiedEvent || activity.id==='ambassador_launch') return coinFail("COIN_TASK_VERIFIED_EVENT_NOT_CONFIGURED");
        await persistentActor(tx,input.userId);
        const allocation=await reserveDailyActivityTx(tx,{userId:input.userId,activityId:activity.id,commitmentKey:input.commitmentKey,basisReceiptId:input.basisReceiptId,coins:activity.coins,periods:activity.periods,activitySnapshot:activity});
        return {...allocation,allocatedBy:actorId,evidence:input.evidence,ruleRevision:policy.revision};
      }
      if (name === "adminSaveRules") {
        await requireFullActor(tx,actorId);
        const p = saveCoinRulesSchema.parse(input),
          old = await readPiggyCoinRulesTx(tx);
        if (old.revision !== p.expectedRevision)
          return coinFail("COIN_RULE_REVISION_CONFLICT", "CONFLICT");
        if (p.enabled && !p.effectiveAt)
          return coinFail("COIN_EFFECTIVE_AT_REQUIRED");
        if (old.effectiveAt && p.effectiveAt !== old.effectiveAt)
          return coinFail("COIN_EFFECTIVE_AT_IMMUTABLE");
        if (
          !old.effectiveAt &&
          p.effectiveAt &&
          Date.parse(p.effectiveAt) < Date.now()
        )
          return coinFail("COIN_POLICY_NO_RETROACTIVE_EFFECT");
        const configPatch: Record<string, unknown> = {};
        if (p.ambassador) configPatch.ambassador = { version: 1, ...validateCoinPolicyActivation(p.ambassador,old.ambassador,"COIN_AMBASSADOR") };
        if (p.dailyRewards) configPatch.dailyRewards = { version: 2, ...validateCoinPolicyActivation(p.dailyRewards,old.dailyRewards,"COIN_DAILY") };
        if (p.newcomerVouchers) configPatch.newcomerVouchers = { version: 1, voucherCount: 5, moneyCents: 10000, ...validateCoinPolicyActivation(p.newcomerVouchers,old.newcomer.registrationVouchers,"COIN_NEWCOMER") };
        const activities = p.activities ?? old.activities;
        if (
          new Set(activities.map((a: any) => a.id)).size !== activities.length
        )
          return coinFail("COIN_ACTIVITY_IDS_UNIQUE");
        for (const a of activities) {
          if (a.id === "ambassador_launch") return coinFail("COIN_AMBASSADOR_SEPARATE_POLICY_REQUIRED");
          if (isPlaceholderCoinActivity(a.id) && a.enabled) return coinFail("COIN_ACTIVITY_NOT_IMPLEMENTED");
          if (a.enabled && !a.verifiedEvent)
            return coinFail("COIN_VERIFIED_EVENT_REQUIRED");
          const fixed: any = {
            threads_post: [1000, 3],
            xiaohongshu_post: [1000, 6],
          };
          if (
            fixed[a.id] &&
            (a.coins !== fixed[a.id][0] || a.periods !== fixed[a.id][1])
          )
            return coinFail("COIN_VERIFIED_VIDEO_RULE_IMMUTABLE");
          if (a.id === "answer" && a.coins > 50)
            return coinFail("COIN_ANSWER_CAP_50");
        }
        await tx.execute(
          sql`UPDATE piggy_coin_policy SET revision=revision+1,enabled=${p.enabled},effective_at=${p.effectiveAt}::timestamptz,config=config || ${JSON.stringify({ ...configPatch, activities })}::jsonb,updated_by=${actorId},updated_at=now() WHERE id=1`
        );
        for (const c of p.shop ?? []) {
          if (c.kind === "MANUAL_ITEM" && c.fulfillment !== "MANUAL")
            return coinFail("COIN_MANUAL_FULFILLMENT_REQUIRED");
          if (c.kind !== "MANUAL_ITEM" && c.fulfillment !== "CHECKOUT")
            return coinFail("COIN_CHECKOUT_FULFILLMENT_REQUIRED");
          if (
            (c.kind === "VOUCHER" && !c.benefit.moneyCents) ||
            (c.kind === "SHIPPING_DISCOUNT" &&
              (!c.benefit.discountPercent || c.benefit.scope !== "shipment"))
          )
            return coinFail("COIN_CATALOG_BENEFIT_REQUIRED");
          await tx.execute(
            sql`INSERT INTO piggy_coin_catalog(id,title,kind,cost_coins,stock,enabled,fulfillment,benefit) VALUES(${c.id},${c.title},${c.kind},${c.costCoins},${c.stock},${c.enabled},${c.fulfillment},${JSON.stringify(c.benefit)}::jsonb) ON CONFLICT(id) DO UPDATE SET title=excluded.title,kind=excluded.kind,cost_coins=excluded.cost_coins,stock=excluded.stock,enabled=excluded.enabled,fulfillment=excluded.fulfillment,benefit=excluded.benefit,revision=piggy_coin_catalog.revision+1`
          );
        }
        return { revision: old.revision + 1 };
      }
      if (name === "bind") {
        const p = await requireActivePiggyRulesTx(tx),
          u = (
            await tx.execute(
              sql`SELECT id,"referrerId","createdAt" FROM users WHERE id=${actorId} FOR UPDATE`
            )
          ).rows[0];
        if (u.referrerId)
          return coinFail("COIN_EXISTING_REFERRER_CANNOT_REBIND", "CONFLICT");
        if (new Date(u.createdAt) < new Date(p.effectiveAt!))
          return coinFail("COIN_HISTORICAL_ACCOUNT_INELIGIBLE");
        const prior = (
          await tx.execute(
            sql`SELECT EXISTS(SELECT 1 FROM shipments WHERE "userId"=${actorId}) OR EXISTS(SELECT 1 FROM payments WHERE "userId"=${actorId}) AS activity`
          )
        ).rows[0];
        if (prior.activity) return coinFail("COIN_NEW_RELATION_ONLY");
        let owner: any;
        const mode = input.phrase ? "AMBASSADOR" : "ORDINARY";
        if (input.phrase) {
          if (
            Date.now() - new Date(u.createdAt).getTime() > 86400000 ||
            new Date(u.createdAt) > new Date()
          )
            return coinFail("COIN_NEWCOMER_24H_REQUIRED");
          owner = (
            await tx.execute(
              sql`SELECT p.user_id AS id FROM piggy_coin_profiles p JOIN users u ON u.id=p.user_id WHERE p.phrase=${input.phrase.toUpperCase()} AND p.ambassador_status='APPROVED' AND u."isActive"=true FOR SHARE OF p,u`
            )
          ).rows[0];
        } else
          owner = (
            await tx.execute(
              sql`SELECT id FROM users WHERE (upper("memberNo")=${input.code.toUpperCase()} OR upper("referralCode")=${input.code.toUpperCase()}) AND "isActive"=true LIMIT 2 FOR SHARE`
            )
          ).rows;
        if (Array.isArray(owner)) {
          if (owner.length !== 1)
            return coinFail("COIN_CODE_NOT_FOUND", "NOT_FOUND");
          owner = owner[0];
        }
        if (!owner || Number(owner.id) === actorId)
          return coinFail("COIN_REFERRER_INVALID", "BAD_REQUEST");
        // No circular/multi-level relation; rewards only the direct owner, never traverses ancestors.
        const cycle = (
          await tx.execute(
            sql`WITH RECURSIVE chain AS (SELECT id,"referrerId",ARRAY[id] AS path FROM users WHERE id=${Number(owner.id)} UNION ALL SELECT u.id,u."referrerId",c.path||u.id FROM users u JOIN chain c ON u.id=c."referrerId" WHERE NOT u.id=ANY(c.path)) SELECT EXISTS(SELECT 1 FROM chain WHERE id=${actorId}) AS cycle`
          )
        ).rows[0];
        if (cycle.cycle) return coinFail("COIN_REFERRAL_CYCLE_REJECTED");
        await tx.execute(
          sql`INSERT INTO piggy_coin_bindings(customer_id,owner_id,mode,rule_revision,effective_at) VALUES(${actorId},${Number(owner.id)},${mode},${p.revision},${p.effectiveAt}::timestamptz)`
        );
        await tx.execute(
          sql`UPDATE users SET "referrerId"=${Number(owner.id)},"updatedAt"=now() WHERE id=${actorId} AND "referrerId" IS NULL`
        );
        if (mode === "AMBASSADOR") {
          await postPiggyCoinLedgerTx(tx, {
            userId: actorId,
            deltaCoins: 500,
            kind: "NEWCOMER",
            businessKey: `newcomer:${actorId}:coins`,
            receiptId,
            metadata: { ownerId: Number(owner.id), ruleRevision: p.revision },
          });
          const voucherPolicy = await newcomerVoucherPolicyTx(tx);
          if (voucherPolicy?.enabled !== false && !isRegistrationVoucherCohort(u.createdAt,voucherPolicy)) {
            // Preserve old-policy promises; new registration no longer grants an uncapped card.
            await insertInventory(
              tx,
              actorId,
              "新人運費9折卡",
              "SHIPPING_DISCOUNT",
              { discountPercent: 90, scope: "shipment", version: 1 },
              `newcomer:${actorId}:card`
            );
            for (let i = 1; i <= 5; i++)
              await insertInventory(
                tx,
                actorId,
                "新人100元運費券",
                "VOUCHER",
                { moneyCents: 10000, scope: "shipment", version: 1 },
                `newcomer:${actorId}:voucher:${i}`
              );
          }
        }
        return { mode, coins: mode === "AMBASSADOR" ? 500 : 0 };
      }
      if (name === "submit" || name === "applyAmbassador") {
        const amb = name === "applyAmbassador";
        if (!amb && isPlaceholderCoinActivity(input.activityId)) return coinFail("COIN_ACTIVITY_NOT_IMPLEMENTED");
        const allocated = !amb ? (await tx.execute(sql`SELECT result FROM piggy_coin_receipts WHERE actor_id=${actorId} AND request_id=${`daily:reserve:activity:${requestId}`} AND operation='daily.reserve' FOR SHARE`)).rows[0]?.result : null;
        const frozenActivity = allocated?.snapshot?.activitySnapshot;
        const rules = await readPiggyCoinRulesTx(tx);
        const daily = !amb ? await dailyPolicyTx(tx) : null;
        if (!amb && !allocated && rules.dailyRewards && !daily) return coinFail("COIN_DAILY_POLICY_REQUIRED");
        const p = amb ? await requireActiveAmbassadorRulesTx(tx) : frozenActivity || daily ? rules : await requireActivePiggyRulesTx(tx);
        const priorAmbassador = amb ? (await tx.execute(sql`SELECT * FROM piggy_coin_submissions WHERE user_id=${actorId} AND activity_id='ambassador_launch' FOR UPDATE`)).rows[0] : null;
        if (priorAmbassador && (priorAmbassador.status !== "REJECTED" || Number(priorAmbassador.periods_paid) !== 0)) return coinFail("COIN_AMBASSADOR_ALREADY_APPLIED", "CONFLICT");
        const activity = amb
          ? {
              id: "ambassador_launch",
              coins: 10000,
              periods: 1,
              platform: "manual",
              enabled: true,
              verifiedEvent: "ADMIN_AMBASSADOR_VERIFIED",
            }
          : frozenActivity?.id === input.activityId ? frozenActivity : p.activities.find((a: any) => a.id === input.activityId);
        if (!activity?.enabled || !activity.verifiedEvent)
          return coinFail("COIN_TASK_VERIFIED_EVENT_NOT_CONFIGURED");
        const dailyReservationId = !amb && (allocated || daily)
          ? await requireDailyActivityReservationTx(tx, actorId, requestId, activity.id, activity.coins, activity.periods)
          : null;
        let canonical = input.url
          ? normalizePiggyPostUrl(input.url, activity.platform)
          : null;
        if (
          (amb || ["threads_post", "xiaohongshu_post"].includes(activity.id)) &&
          !canonical
        )
          return coinFail("COIN_POST_URL_REQUIRED", "BAD_REQUEST");
        if (amb) {
          if (
            !(
              (input.wordCount ?? 0) >= 500 ||
              (input.durationSeconds ?? 0) >= 180
            )
          )
            return coinFail("COIN_AMBASSADOR_CONTENT_MINIMUM_REQUIRED");
          const host = canonical ? new URL(canonical).hostname.toLowerCase().replace(/^www\./, "") : "";
          if (
            canonical &&
            !(["youtube.com", "tiktok.com", "xiaohongshu.com"].includes(host) || /^[a-z0-9-]+\.pixnet\.net$/.test(host))
          )
            return coinFail("COIN_AMBASSADOR_PLATFORM_NOT_ALLOWED");
        }
        if (
          canonical &&
          (
            await tx.execute(
              sql`SELECT id FROM piggy_coin_submissions WHERE canonical_url=${canonical} ${priorAmbassador ? sql`AND id<>${priorAmbassador.id}::uuid` : sql``} FOR UPDATE`
            )
          ).rows[0]
        )
          return coinFail("COIN_POST_ALREADY_SUBMITTED", "CONFLICT");
        const id = priorAmbassador?.id ?? randomUUID();
        if (amb) {
          const phrase = input.phrase.toUpperCase();
          await tx.execute(
            sql`INSERT INTO piggy_coin_profiles(user_id,ambassador_status,phrase) VALUES(${actorId},'PENDING',${phrase}) ON CONFLICT(user_id) DO UPDATE SET ambassador_status='PENDING',phrase=excluded.phrase WHERE piggy_coin_profiles.ambassador_status IN ('NONE','REJECTED') RETURNING user_id`
          );
          const check = (
            await tx.execute(
              sql`SELECT * FROM piggy_coin_profiles WHERE user_id=${actorId} FOR UPDATE`
            )
          ).rows[0];
          if (check.ambassador_status !== "PENDING" || check.phrase !== phrase)
            return coinFail("COIN_AMBASSADOR_ALREADY_APPLIED", "CONFLICT");
        }
        if (priorAmbassador) {
          await tx.execute(sql`UPDATE piggy_coin_submissions SET canonical_url=${canonical},evidence=${input.evidence ?? ""},status='PENDING',rule_revision=${p.revision},details=${JSON.stringify({wordCount:input.wordCount??null,durationSeconds:input.durationSeconds??null,verifiedEvent:activity.verifiedEvent,phrase:input.phrase.toUpperCase(),previousApplications:[...(priorAmbassador.details?.previousApplications??[]),{url:priorAmbassador.canonical_url,evidence:priorAmbassador.evidence,ruleRevision:Number(priorAmbassador.rule_revision),details:{...priorAmbassador.details,previousApplications:undefined},reviewedBy:priorAmbassador.reviewed_by,verificationEvidence:priorAmbassador.verification_evidence,updatedAt:coinIso(priorAmbassador.updated_at)}]})}::jsonb,reviewed_by=NULL,verification_evidence=NULL,updated_at=now() WHERE id=${id}::uuid AND status='REJECTED' AND periods_paid=0`);
        } else await tx.execute(
          sql`INSERT INTO piggy_coin_submissions(id,user_id,activity_id,canonical_url,evidence,coins,periods,rule_revision,details) VALUES(${id}::uuid,${actorId},${activity.id},${canonical},${input.evidence ?? ""},${activity.coins},${activity.periods},${p.revision},${JSON.stringify({ wordCount: input.wordCount ?? null, durationSeconds: input.durationSeconds ?? null, verifiedEvent: activity.verifiedEvent, phrase: amb ? input.phrase.toUpperCase() : null, ...(dailyReservationId ? { dailyReservationId } : {}) })}::jsonb)`
        );
        return { submissionId: id, status: "PENDING" };
      }
      if (name === "adminReview" || name === "adminVerifyDue") {
        await requireFullActor(tx, actorId);
        const r = (
          await tx.execute(
            sql`SELECT * FROM piggy_coin_submissions WHERE id=${input.submissionId}::uuid FOR UPDATE`
          )
        ).rows[0];
        if (!r) return coinFail("COIN_SUBMISSION_NOT_FOUND", "NOT_FOUND");
        const stop = input.decision === "DELETED" || input.valid === false;
        if (stop) {
          if (!["PENDING", "ACTIVE"].includes(r.status))
            return coinFail("COIN_SUBMISSION_NOT_ACTIVE", "CONFLICT");
          await tx.execute(
            sql`UPDATE piggy_coin_submissions SET status='STOPPED',next_due_at=NULL,reviewed_by=${actorId},verification_evidence=${input.evidence},updated_at=now() WHERE id=${r.id}::uuid`
          );
          return { submissionId: r.id, status: "STOPPED", clawbackCoins: 0 };
        }
        if (name === "adminReview") {
          if (r.status !== "PENDING")
            return coinFail("COIN_ALREADY_REVIEWED", "CONFLICT");
          if (input.decision === "REJECT") {
            await tx.execute(
              sql`UPDATE piggy_coin_submissions SET status='REJECTED',reviewed_by=${actorId},verification_evidence=${input.evidence},updated_at=now() WHERE id=${r.id}::uuid`
            );
            if (r.activity_id === "ambassador_launch")
              await tx.execute(
                sql`UPDATE piggy_coin_profiles SET ambassador_status='REJECTED' WHERE user_id=${Number(r.user_id)}`
              );
            return { submissionId: r.id, status: "REJECTED" };
          }
          if (r.activity_id === "ambassador_launch") {
            if (
              !(
                (r.details?.wordCount ?? 0) >= 500 ||
                (r.details?.durationSeconds ?? 0) >= 180
              )
            )
              return coinFail("COIN_AMBASSADOR_CONTENT_MINIMUM_REQUIRED");
            await tx.execute(
              sql`UPDATE piggy_coin_profiles SET ambassador_status='APPROVED',updated_at=now() WHERE user_id=${Number(r.user_id)} AND ambassador_status='PENDING'`
            );
          }
        } else if (
          r.status !== "ACTIVE" ||
          !r.next_due_at ||
          new Date(r.next_due_at) > new Date() ||
          (r.last_paid_at &&
            new Date(new Date(r.last_paid_at).getTime() + 8 * 3600000)
              .toISOString()
              .slice(0, 7) ===
              new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 7))
        )
          return coinFail("COIN_PERIOD_NOT_DUE");
        const posted = await paySubmission(
          tx,
          r,
          actorId,
          input.evidence,
          receiptId
        );
        return {
          submissionId: r.id,
          ...posted,
          period: Number(r.periods_paid) + 1,
        };
      }
      if (name === "redeem") {
        await requireActivePiggyRulesTx(tx);
        const c = (
          await tx.execute(
            sql`SELECT * FROM piggy_coin_catalog WHERE id=${input.itemId} AND enabled=true FOR UPDATE`
          )
        ).rows[0];
        if (!c || Number(c.stock) < 1) return coinFail("COIN_OUT_OF_STOCK");
        if (c.kind === "MANUAL_ITEM")
          return coinFail("COIN_MANUAL_FULFILLMENT_NOT_CONNECTED");
        const inventoryId = randomUUID();
        const posted = await postPiggyCoinLedgerTx(tx, {
          userId: actorId,
          deltaCoins: -coinInt(c.cost_coins, 1),
          kind: "REDEEM",
          businessKey: `redeem:${receiptId}`,
          receiptId,
          metadata: {
            catalogId: c.id,
            revision: Number(c.revision),
            inventoryId,
          },
        });
        await tx.execute(
          sql`UPDATE piggy_coin_catalog SET stock=stock-1 WHERE id=${c.id} AND stock>0`
        );
        await tx.execute(
          sql`INSERT INTO piggy_coin_inventory(id,user_id,catalog_id,title,kind,benefit,business_key) VALUES(${inventoryId}::uuid,${actorId},${c.id},${c.title},${c.kind},${JSON.stringify(c.benefit)}::jsonb,${`redeem:${receiptId}`})`
        );
        return { inventoryId, fulfillment: c.fulfillment, ...posted };
      }
      if (name === "useItem") {
        const r = (
          await tx.execute(
            sql`SELECT * FROM piggy_coin_inventory WHERE id=${input.inventoryId}::uuid AND user_id=${actorId} FOR UPDATE`
          )
        ).rows[0];
        if (!r) return coinFail("COIN_ITEM_NOT_FOUND", "NOT_FOUND");
        if (r.status !== "AVAILABLE")
          return coinFail("COIN_ITEM_ALREADY_USED", "CONFLICT");
        if (!["shipment", "mall"].includes(input.orderKind))
          return coinFail("COIN_ITEM_ORDER_KIND_REQUIRED");
        if (!["VOUCHER", "SHIPPING_DISCOUNT"].includes(r.kind))
          return coinFail("COIN_ITEM_NOT_CHECKOUT_FULFILLABLE");
        if (r.benefit?.scope && r.benefit.scope !== input.orderKind)
          return coinFail("COIN_ITEM_SCOPE_MISMATCH");
        // REQUESTED is non-financial; never take an order lock AFTER the global coin lock.
        // Canonical checkout locks the order first and revalidates owner on actual consumption.
        const table =
          input.orderKind === "shipment" ? sql`shipments` : sql`mall_orders`;
        const o = (
          await tx.execute(
            sql`SELECT id,"userId" FROM ${table} WHERE id=${input.orderId}`
          )
        ).rows[0];
        if (!o || Number(o.userId) !== actorId)
          return coinFail("COIN_ITEM_OWNED_ORDER_REQUIRED", "NOT_FOUND");
        const other = (await tx.execute(sql`SELECT inventory_id FROM piggy_coin_item_uses WHERE user_id=${actorId} AND order_kind=${input.orderKind} AND order_id=${input.orderId} AND inventory_id<>${r.id}::uuid AND state IN ('REQUESTED','CONSUMED')`)).rows;
        if (other.length) return coinFail("COIN_ITEM_ONE_PER_ORDER", "CONFLICT");
        const key = `item-request:${r.id}:${input.orderKind}:${input.orderId}`,
          uses = (
            await tx.execute(
              sql`SELECT * FROM piggy_coin_item_uses WHERE inventory_id=${r.id}::uuid FOR UPDATE`
            )
          ).rows;
        if (
          uses.length > 1 ||
          uses.some(
            (u: any) =>
              Number(u.user_id) !== actorId ||
              u.order_kind !== input.orderKind ||
              Number(u.order_id) !== input.orderId ||
              u.state !== "REQUESTED" ||
              u.business_key !== key ||
              u.benefit_money_cents !== null
          )
        )
          return coinFail("COIN_ITEM_REQUEST_ORDER_MISMATCH", "CONFLICT");
        const old = uses[0];
        const id = old?.id ?? randomUUID();
        if (!old)
          await tx.execute(
            sql`INSERT INTO piggy_coin_item_uses(id,inventory_id,user_id,order_kind,order_id,state,business_key) VALUES(${id}::uuid,${r.id}::uuid,${actorId},${input.orderKind},${input.orderId},'REQUESTED',${key})`
          );
        return { useId: id, itemState: "REQUESTED", fulfilled: false };
      }
      return coinFail("COIN_MUTATION_NOT_FOUND", "NOT_FOUND");
    }
  );
}
