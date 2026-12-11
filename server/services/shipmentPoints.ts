import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, sql, count } from "drizzle-orm";
import { packages, payments, paymentProofEvents, shipmentStatusEvents, shipments, systemSettings, transactions, wallets, type Shipment } from "../../drizzle/schema";
import { pointsPreviewSchema, pointsSaveSchema, pointsReadbackSchema, type PointsSaveInput } from "../../shared/shipmentPoints";
import { withTransaction } from "../db";
import { database, type Reader } from "./mallCore";
import { lockShipmentRow, validateShipmentStatusSources, type ShipmentTx } from "./shipmentCompletion";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { readProofFinancialRows, shipmentProofEligibility, exactShipmentAmount } from "./v414ProofEligibility";
import { assertSeaSettlementReady, isV398SeaExpressSnapshot } from "./seaExpressSettlement";
import { lockSeaExpressFinancialContext } from "./seaExpressFinancialGuard";
import { calculatePointsRedemption, assertPointsRealSafe, exactPoints, exactPointsBalance, integerPoints, pointsBalanceAfterDebit, pointsHash, pointsObject, savedPointsSnapshot, validatePointsConfig, type PointsSavedResult, type PointsSnapshot } from "./shipmentPointsMath";
import { z } from "zod";
import { unitsDecimal } from "../../shared/mallV397Pricing";
import { previewShipmentAgentRewardSpend, consumeShipmentAgentRewardSpend, readAgentRewardSpendSnapshot, type RewardBusinessTx, type AgentRewardSpendSnapshot } from "./agentRewardBusinessBridge";
const reject = (message: string, code: "CONFLICT" | "PRECONDITION_FAILED" | "NOT_FOUND" = "CONFLICT"): never => { throw new TRPCError({ code, message }); };
function owner(row: Shipment, userId: number) { if (!Number.isSafeInteger(userId) || userId < 1 || row.userId !== userId) reject("集運單不存在", "NOT_FOUND"); }
/** A missing independent points gate is disabled; never enable cash wallet or infer
 * points availability from walletEnabled. Configuration changes also invalidate confirmation. */
export async function readPointsSettings(db: Reader | ShipmentTx, locked = false) {
  const q = db.select().from(systemSettings).where(inArray(systemSettings.key, ["reward_config", "feature_config"])).orderBy(asc(systemSettings.id));
  const rows = await (locked ? q.for("share") : q);
  const reward = rows.find(r => r.key === "reward_config"), feature = rows.find(r => r.key === "feature_config");
  let f = feature?.value;
  if (typeof f === "string") { try { f = JSON.parse(f); } catch { reject("POINTS_DISABLED", "PRECONDITION_FAILED"); } }
  if (pointsObject(f).pointsEnabled !== true || pointsObject(f).transferEnabled !== true) reject("POINTS_DISABLED", "PRECONDITION_FAILED");
  return { config: validatePointsConfig(reward?.value), fingerprint: pointsHash(rows.map(r => ({ id: r.id, key: r.key, value: r.value, updatedAt: r.updatedAt?.toISOString() }))) };
}
async function eligible(tx: ShipmentTx, row: Shipment) {
  const snapshot = savedPointsSnapshot(row);
  if (snapshot || readAgentRewardSpendSnapshot(row) || exactPoints(row.pointsUsed ?? "0") !== "0.00" || exactPoints(row.pointsDiscount ?? "0") !== "0.00") reject("POINTS_ALREADY_SAVED");
  assertSeaSettlementReady(row);
  const sea = isV398SeaExpressSnapshot(row.breakdownJson) ? await lockSeaExpressFinancialContext(tx, row.id, { role: "MEMBER", id: row.userId }) : null;
  const rows = await readProofFinancialRows(tx, row, true);
  const history = await tx.select().from(paymentProofEvents).where(eq(paymentProofEvents.shipmentId, row.id)).orderBy(asc(paymentProofEvents.id)).for("update");
  const { readShipmentCashFundingTx } = await import("./cashWalletFunding");
  if ((await readShipmentCashFundingTx(tx,row,rows.payments)).kind !== "NONE") reject("已使用現金抵用，不能再變更本單積分折抵", "PRECONDITION_FAILED");
  // Selection is deliberately before ANY proof/transfer or external intent. Nothing is repaired.
  if (!shipmentProofEligibility(row, rows, history, "SUBMITTED", Boolean(sea)).allowed || row.paymentProof || row.paymentProofUploadedAt || history.length || rows.transfers.length || rows.intents.length || rows.payments.length !== 1 || exactPoints(row.paymentSurcharge ?? "0") !== "0.00") reject("POINTS_FINANCIAL_GUARD", "PRECONDITION_FAILED");
  if (!sea) {
    await validateShipmentStatusSources(tx,row);
    const parcels=await tx.select().from(packages).where(eq(packages.shipmentId,row.id)).orderBy(asc(packages.id)).for("update");
    if (!parcels.length || parcels.length !== row.packageCount || parcels.some(p=>p.userId!==row.userId || p.warehouseId!==row.warehouseId || !["SHIPPED","IN_SHIPMENT"].includes(p.status))) reject("POINTS_SOURCE_IDENTITY_MISMATCH");
  }
  const p = rows.payments[0];
  if (p.merchantTradeNo !== `TRANSFER-${row.shipmentNo}`) reject("POINTS_PAYMENT_IDENTITY_MISMATCH");
  return p;
}
async function fresh(tx: ShipmentTx, row: Shipment, usePoints: string) {
  const payment = await eligible(tx, row);
  const settings = await readPointsSettings(tx, true);
  const [wallet] = await tx.select().from(wallets).where(eq(wallets.userId, row.userId)).for("update");
  if (!wallet) reject("POINTS_BALANCE_UNAVAILABLE", "PRECONDITION_FAILED");
  const walletPointsExact = exactPointsBalance(wallet.points), availablePoints = integerPoints(walletPointsExact);
  const amounts = calculatePointsRedemption(row.totalCost, usePoints, walletPointsExact, settings.config);
  const confirmationToken = pointsHash({ version: 2, shipmentId: row.id, userId: row.userId, revision: row.revision, breakdownJson: row.breakdownJson, paymentId: payment.id, paymentAmount: payment.amount, usePoints, availablePoints, walletPointsExact, walletId: wallet.id, walletUpdatedAt: wallet.updatedAt.toISOString(), settings: settings.fingerprint, ...amounts });
  return { payment, wallet, amounts, preview: { shipmentId: row.id, revision: row.revision, usePoints, availablePoints, ...settings.config, ...amounts, confirmationToken, dataReadAt: new Date().toISOString() } };
}
export async function previewShipmentPoints(input: unknown, userId: number) {
  const data = pointsPreviewSchema.parse(input);
  return withTransaction(async (tx: ShipmentTx) => { const row = await lockShipmentRow(tx, data.shipmentId); owner(row, userId); return (await fresh(tx, row, data.usePoints)).preview; });
}
const requestHash = (input: PointsSaveInput) => pointsHash(input);
export async function saveShipmentPoints(input: unknown, userId: number) {
  const data = pointsSaveSchema.parse(input);
  return withTransaction(async (tx: ShipmentTx) => {
    const row = await lockShipmentRow(tx, data.shipmentId); owner(row, userId);
    const hash = requestHash(data), prior = savedPointsSnapshot(row);
    if (prior) {
      if (prior.operationKey !== data.operationKey) reject("POINTS_ALREADY_SAVED");
      if (prior.requestHash !== hash) reject("POINTS_OPERATION_KEY_REUSED");
      // Immutable saved result can be read/replayed even after later lifecycle changes.
      const events = await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, row.id), eq(shipmentStatusEvents.dedupeKey, `points_revision_${prior.result.revision}`)));
      if (events.length !== 1 || events[0].action !== "POINTS_REDEEMED" || events[0].userId !== userId || pointsObject(events[0].metadata).requestHash !== hash || pointsHash(pointsObject(events[0].metadata).result) !== pointsHash(prior.result)) reject("POINTS_RESULT_EVIDENCE_INVALID");
      return { ...prior.result, replayed: true };
    }
    if (row.revision !== data.expectedRevision) reject("POINTS_RECONFIRM_REQUIRED");
    const { preview, payment, wallet, amounts } = await fresh(tx, row, data.usePoints);
    if (preview.confirmationToken !== data.confirmationToken) reject("POINTS_RECONFIRM_REQUIRED");
    if (amounts.pointsUsed === "0.00") reject("POINTS_NO_REDEMPTION", "PRECONDITION_FAILED");
    const result: PointsSavedResult = { ...amounts, shipmentId: row.id, revision: row.revision + 1, operationKey: data.operationKey, paymentId: payment.id, replayed: false };
    const snapshot: PointsSnapshot = { ...amounts, version: 2, shipmentId: row.id, userId, operationKey: data.operationKey, requestHash: hash, result, pointsToCashRate: preview.pointsToCashRate, maxRedeemPercent: preview.maxRedeemPercent };
    const [deducted] = await tx.update(wallets).set({ points: sql`${wallets.points} - ${amounts.pointsUsed}`, updatedAt: new Date() }).where(and(eq(wallets.id, wallet.id), eq(wallets.userId, userId), eq(wallets.points, wallet.points), gte(wallets.points, amounts.pointsUsed))).returning();
    if (!deducted) reject("POINTS_RECONFIRM_REQUIRED");
    if (deducted.userId !== userId || exactPointsBalance(deducted.points) !== pointsBalanceAfterDebit(wallet.points, amounts.pointsUsed) || deducted.balance !== wallet.balance) reject("POINTS_BALANCE_READBACK_INVALID");
    const write = await updateShipmentLocked(tx, row.id, { totalCost: Number(amounts.netAmount), pointsUsed: amounts.pointsUsed, pointsDiscount: amounts.pointsDiscount, breakdownJson: { ...pointsObject(row.breakdownJson), pointsRedemption: snapshot } }, { expectedRevision: row.revision, expectedStatus: row.status, actorUserId: userId, source: "shipment_points_save" });
    if (write.after.revision !== result.revision || !savedPointsSnapshot(write.after)) reject("POINTS_SAVE_READBACK_INVALID");
    const synchronized = await tx.update(payments).set({ amount: amounts.netAmount, updatedAt: new Date() }).where(and(eq(payments.id, payment.id), eq(payments.userId, userId), eq(payments.relatedType, "shipment"), eq(payments.relatedId, row.id), eq(payments.status, "pending"), eq(payments.amount, payment.amount))).returning();
    if (synchronized.length !== 1 || exactShipmentAmount(synchronized[0].amount) !== amounts.netAmount) reject("POINTS_PAYMENT_SYNC_FAILED");
    const ledgers = await tx.insert(transactions).values({ walletId: wallet.id, type: "POINTS_REDEEM", amount: 0, pointsChange: -Number(amounts.pointsUsed), relatedType: "shipment", relatedId: row.id, status: "COMPLETED", description: `集運單 ${row.shipmentNo} 積分折抵` }).returning();
    if (ledgers.length !== 1 || ledgers[0].pointsChange !== -Number(amounts.pointsUsed) || ledgers[0].amount !== 0) reject("POINTS_LEDGER_WRITE_FAILED");
    const events = await tx.insert(shipmentStatusEvents).values({ shipmentId: row.id, userId, previousStatus: row.status, status: row.status, source: "shipment_points_save", actorUserId: userId, action: "POINTS_REDEEMED", shipmentRevision: result.revision, dedupeKey: `points_revision_${result.revision}`, metadata: { requestHash: hash, operationKey: data.operationKey, result, ledgerId: ledgers[0].id } }).returning();
    if (events.length !== 1 || events[0].action !== "POINTS_REDEEMED" || pointsHash(pointsObject(events[0].metadata).result) !== pointsHash(result)) reject("POINTS_EVENT_WRITE_FAILED");
    return result;
  });
}
/** Pure SELECT projection, never getOrCreateWallet, never provider IO or repair. */
export async function readShipmentPoints(input: unknown, userId: number) {
  const data = pointsReadbackSchema.parse(input), db = await database();
  const [row] = await db.select().from(shipments).where(and(eq(shipments.id, data.shipmentId), eq(shipments.userId, userId)));
  if (!row) reject("集運單不存在", "NOT_FOUND");
  const snapshot = savedPointsSnapshot(row);
  let result: PointsSavedResult | null = null;
  if (snapshot?.operationKey === data.key) {
    const events = await db.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, row.id), eq(shipmentStatusEvents.dedupeKey, `points_revision_${snapshot.result.revision}`)));
    if (events.length !== 1 || events[0].action !== "POINTS_REDEEMED" || events[0].userId !== userId || pointsObject(events[0].metadata).requestHash !== snapshot.requestHash || pointsHash(pointsObject(events[0].metadata).result) !== pointsHash(snapshot.result)) reject("POINTS_RESULT_EVIDENCE_INVALID");
    result = snapshot.result;
  }
  return { outcome: result ? "SAVED" as const : "NOT_FOUND" as const, result, authoritative: { shipmentId: row.id, revision: row.revision, status: row.status, pointsUsed: exactPoints(row.pointsUsed ?? "0"), pointsDiscount: exactPoints(row.pointsDiscount ?? "0"), netAmount: row.totalCost === null ? null : exactShipmentAmount(row.totalCost) } };
}
export async function readAvailablePoints(userId: number) {
  const db = await database(), [wallet] = await db.select({ points: wallets.points }).from(wallets).where(eq(wallets.userId, userId));
  return { availablePoints: wallet ? integerPoints(wallet.points) : null, walletExists: Boolean(wallet), dataReadAt: new Date().toISOString(), unit: "POINTS" as const };
}
export async function readPointsLedger(userId: number, input: { page: number; limit: number }) {
  const db = await database(), [wallet] = await db.select({ id: wallets.id }).from(wallets).where(eq(wallets.userId, userId));
  if (!wallet) return { data: [], total: 0, ...input };
  const filter = and(eq(transactions.walletId, wallet.id), inArray(transactions.type, ["POINTS_EARN", "POINTS_REDEEM"]));
  const rows = await db.select().from(transactions).where(filter).orderBy(desc(transactions.id)).limit(input.limit).offset((input.page - 1) * input.limit);
  const [total] = await db.select({ count: count() }).from(transactions).where(filter);
  return { data: rows.map(row => {
    const legacyAmount = row.type === "POINTS_EARN" && row.pointsChange === 0 && row.amount > 0;
    const points = legacyAmount ? row.amount : row.pointsChange;
    let pointsChange: string | null = null;
    try { const magnitude = integerPoints(Math.abs(points)); pointsChange = `${points < 0 && magnitude !== "0.00" ? "-" : ""}${magnitude}`; } catch { /* Invalid historic values stay unknown; never mutate historical rows. */ }
    return { id: row.id, type: row.type, status: row.status, pointsChange, unit: "POINTS", legacyAmount, description: row.description, relatedType: row.relatedType, relatedId: row.relatedId, createdAt: row.createdAt };
  }), total: total.count, ...input };
}

/** Separate explicit asset route; uses the original parent lock, proof/source guard, pending
 * payment CAS and financial result event. Never debits wallets or starts an independent ledger TX. */
export const agentRewardPointsPreviewSchema = z.object({shipmentId:z.number().int().positive(),asset:z.literal("AGENT_REWARD"),pointQty:z.number().int().positive().max(Number.MAX_SAFE_INTEGER)}).strict();
export const agentRewardPointsSaveSchema = agentRewardPointsPreviewSchema.extend({expectedRevision:z.number().int().positive(),operationKey:z.string().regex(/^[A-Za-z0-9_-]{8,128}$/),confirmationToken:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
export const agentRewardPointsReadbackSchema = z.object({shipmentId:z.number().int().positive(),asset:z.literal("AGENT_REWARD"),operationKey:z.string().regex(/^[A-Za-z0-9_-]{8,128}$/)}).strict();
async function rewardSpendFresh(tx:ShipmentTx,row:Shipment,pointQty:number){
  if(pointsObject(row.breakdownJson).mode==="sea_express")reject("REWARD_SEA_EXACT_SPLIT_NOT_CONFIGURED","PRECONDITION_FAILED");
  const payment=await eligible(tx,row);
  const preview=await previewShipmentAgentRewardSpend(tx as RewardBusinessTx,row,pointQty);
  assertPointsRealSafe(preview.netAmount);assertPointsRealSafe(String(pointQty));
  return {payment,preview:{...preview,shipmentId:row.id,revision:row.revision,paymentId:payment.id,dataReadAt:new Date().toISOString()}};
}
export async function previewShipmentAgentRewardPoints(input:unknown,userId:number){
  const data=agentRewardPointsPreviewSchema.parse(input);
  return withTransaction(async(tx:ShipmentTx)=>{const row=await lockShipmentRow(tx,data.shipmentId);owner(row,userId);return(await rewardSpendFresh(tx,row,data.pointQty)).preview;});
}
async function rewardSpendEvidence(tx:Pick<ShipmentTx,"select">,row:Shipment,s:AgentRewardSpendSnapshot){
  const events=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,row.id),eq(shipmentStatusEvents.dedupeKey,`reward_points_revision_${s.revision}`)));
  if(events.length!==1||events[0].userId!==row.userId||events[0].action!=="AGENT_REWARD_REDEEMED"||pointsHash(pointsObject(events[0].metadata).snapshot)!==pointsHash(s))reject("REWARD_FINANCIAL_RECEIPT_INVALID");
  return {...s,replayed:false};
}
export async function saveShipmentAgentRewardPoints(input:unknown,userId:number){
  const data=agentRewardPointsSaveSchema.parse(input),hash=pointsHash(data);
  return withTransaction(async(tx:ShipmentTx)=>{
    const row=await lockShipmentRow(tx,data.shipmentId);owner(row,userId);
    const prior=readAgentRewardSpendSnapshot(row);
    if(prior){if(prior.operationKey!==data.operationKey||prior.requestHash!==hash)reject("REWARD_ORDER_ALREADY_SPENT_OR_KEY_REUSED");return {...await rewardSpendEvidence(tx,row,prior),replayed:true};}
    if(row.revision!==data.expectedRevision)reject("REWARD_RECONFIRM_REQUIRED");
    const {payment,preview}=await rewardSpendFresh(tx,row,data.pointQty);
    if(preview.confirmationToken!==data.confirmationToken)reject("REWARD_RECONFIRM_REQUIRED");
    const s=await consumeShipmentAgentRewardSpend(tx as RewardBusinessTx,row,{...data,requestHash:hash,paymentId:payment.id});
    const write=await updateShipmentLocked(tx,row.id,{totalCost:Number(s.netAmount),pointsUsed:unitsDecimal(BigInt(s.pointQty)*BigInt(100),2),pointsDiscount:unitsDecimal(BigInt(s.moneyCents),2),breakdownJson:{...pointsObject(row.breakdownJson),agentRewardSpend:s}},{expectedRevision:row.revision,expectedStatus:row.status,actorUserId:userId,source:"shipment_agent_reward_save"});
    if(write.after.revision!==s.revision||!readAgentRewardSpendSnapshot(write.after))reject("REWARD_FINANCIAL_READBACK_INVALID");
    const synchronized=await tx.update(payments).set({amount:s.netAmount,updatedAt:new Date()}).where(and(eq(payments.id,payment.id),eq(payments.userId,userId),eq(payments.relatedType,"shipment"),eq(payments.relatedId,row.id),eq(payments.status,"pending"),eq(payments.amount,payment.amount))).returning();
    if(synchronized.length!==1||exactShipmentAmount(synchronized[0].amount)!==s.netAmount)reject("REWARD_PAYMENT_SYNC_FAILED");
    const events=await tx.insert(shipmentStatusEvents).values({shipmentId:row.id,userId,previousStatus:row.status,status:row.status,source:"shipment_agent_reward_save",actorUserId:userId,action:"AGENT_REWARD_REDEEMED",shipmentRevision:s.revision,dedupeKey:`reward_points_revision_${s.revision}`,metadata:{asset:"AGENT_REWARD",allocationReference:s.allocationReference,requestHash:hash,snapshot:s}}).returning();
    if(events.length!==1||pointsHash(pointsObject(events[0].metadata).snapshot)!==pointsHash(s))reject("REWARD_FINANCIAL_EVENT_WRITE_FAILED");
    return {...s,replayed:false};
  });
}
export async function readShipmentAgentRewardPoints(input:unknown,userId:number){
  const data=agentRewardPointsReadbackSchema.parse(input),db=await database();
  const [row]=await db.select().from(shipments).where(and(eq(shipments.id,data.shipmentId),eq(shipments.userId,userId)));
  if(!row)reject("集運單不存在","NOT_FOUND");
  const s=readAgentRewardSpendSnapshot(row);
  const result=s?.operationKey===data.operationKey?await rewardSpendEvidence(db,row,s):null;
  return {state:result?"CONFIRMED" as const:"UNKNOWN" as const,retryAllowed:false,asset:"AGENT_REWARD" as const,result};
}
