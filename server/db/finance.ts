import { eq, and, desc, sql, like, or, count, gte, lte, isNotNull, ne } from "drizzle-orm";
import {
  wallets,
  transactions,
  payments,
  InsertPayment,
  bankTransfers,
  InsertBankTransfer,
  invoices,
  InsertInvoice,
  invoiceAllowances,
  referralRewards,
  InsertReferralReward,
  users,
  shipments,
  notifications,
} from "../../drizzle/schema";
import { getDb, withTransaction } from "./core";

// ─── Wallet ───
export async function getWalletById(walletId: number) {
  const db = await getDb();
  if (!db) return null;
  const [wallet] = await db.select().from(wallets).where(eq(wallets.id, walletId)).limit(1);
  return wallet;
}

export async function getOrCreateWallet(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const existing = await db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
  if (existing[0]) return existing[0];
  await db.insert(wallets).values({ userId, balance: "0", points: "0" });
  const created = await db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
  return created[0]!;
}

/**
 * @deprecated Use atomicAddBalance or atomicDeductBalance instead for race-condition safety.
 */
export async function updateWalletBalance(walletId: number, amount: string) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(wallets)
    .set({ balance: amount, updatedAt: new Date() })
    .where(eq(wallets.id, walletId));
}

export async function atomicAddBalance(walletId: number, amount: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db
    .update(wallets)
    .set({ balance: sql`${wallets.balance} + ${amount}`, updatedAt: new Date() } as any)
    .where(eq(wallets.id, walletId));
  const [updated] = await db.select().from(wallets).where(eq(wallets.id, walletId)).limit(1);
  return updated;
}

export async function atomicDeductBalance(walletId: number, amount: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db
    .update(wallets)
    .set({ balance: sql`${wallets.balance} - ${amount}`, updatedAt: new Date() } as any)
    .where(and(eq(wallets.id, walletId), gte(wallets.balance, amount)));
  if ((result as any)[0]?.affectedRows === 0) return null;
  const [updated] = await db.select().from(wallets).where(eq(wallets.id, walletId)).limit(1);
  return updated;
}

export async function atomicAddPoints(walletId: number, points: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  await db
    .update(wallets)
    .set({ points: sql`${wallets.points} + ${points}`, updatedAt: new Date() } as any)
    .where(eq(wallets.id, walletId));
}

export async function atomicDeductPoints(walletId: number, points: string) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const result = await db
    .update(wallets)
    .set({ points: sql`${wallets.points} - ${points}`, updatedAt: new Date() } as any)
    .where(and(eq(wallets.id, walletId), gte(wallets.points, points)));
  if ((result as any)[0]?.affectedRows === 0) return null;
  const [updated] = await db.select().from(wallets).where(eq(wallets.id, walletId)).limit(1);
  return updated;
}

// ─── Transactions ───
export async function createTransaction(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(transactions).values(data).returning({ id: transactions.id });
  return row.id;
}

export async function listTransactions(
  walletId: number,
  opts?: { page?: number; limit?: number; type?: string }
) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const page = opts?.page ?? 1,
    limit = opts?.limit ?? 20;
  const conds = [eq(transactions.walletId, walletId)];
  if (opts?.type) conds.push(eq(transactions.type, opts.type));
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(and(...conds))
      .orderBy(desc(transactions.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(transactions).where(and(...conds)),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function listAllTransactions(opts: {
  page: number;
  limit: number;
  status?: string;
  type?: string;
  search?: string;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(transactions.status, opts.status));
  if (opts.type) conds.push(eq(transactions.type, opts.type));
  if (opts.search) {
    const s = `%${opts.search}%`;
    conds.push(
      sql`(${users.name} ILIKE ${s} OR ${users.memberNo} ILIKE ${s} OR CAST(${transactions.id} AS TEXT) LIKE ${s})`
    );
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db
      .select({
        id: transactions.id,
        walletId: transactions.walletId,
        amount: transactions.amount,
        type: transactions.type,
        status: transactions.status,
        description: transactions.description,
        relatedType: transactions.relatedType,
        relatedId: transactions.relatedId,
        proofImage: transactions.proofImage,
        note: transactions.description,
        balanceBefore: sql<string>`${transactions.description}`,
        balanceAfter: sql<string>`${transactions.description}`,
        pointsChange: transactions.pointsChange,
        createdAt: transactions.createdAt,
        updatedAt: transactions.updatedAt,
        userName: users.name,
        userEmail: users.email,
        memberNo: users.memberNo,
        userId: wallets.userId,
      })
      .from(transactions)
      .leftJoin(wallets, eq(transactions.walletId, wallets.id))
      .leftJoin(users, eq(wallets.userId, users.id))
      .where(where)
      .orderBy(desc(transactions.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db
      .select({ count: count() })
      .from(transactions)
      .leftJoin(wallets, eq(transactions.walletId, wallets.id))
      .leftJoin(users, eq(wallets.userId, users.id))
      .where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getTransactionById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const rows = await db.select().from(transactions).where(eq(transactions.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function updateTransaction(id: number, data: any) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(transactions)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(transactions.id, id));
}

/** Atomically claim a pending wallet transaction, adjust its wallet, and approve it. */
export async function approveWalletTransaction(id: number) {
  return withTransaction(async (tx) => {
    const [claimed] = await tx
      .update(transactions)
      .set({ status: "PROCESSING", updatedAt: new Date() })
      .where(and(eq(transactions.id, id), eq(transactions.status, "PENDING")))
      .returning();
    if (!claimed) throw new Error("TRANSACTION_NOT_PENDING");

    const amount = Math.abs(Number(claimed.amount)).toFixed(2);
    let wallet: typeof wallets.$inferSelect | null = null;
    if (claimed.type === "WITHDRAWAL") {
      const [updated] = await tx.update(wallets).set({ balance: sql`${wallets.balance} - ${amount}`, updatedAt: new Date() } as any)
        .where(and(eq(wallets.id, claimed.walletId), gte(wallets.balance, amount))).returning();
      if (!updated) throw new Error("INSUFFICIENT_WALLET_BALANCE");
      wallet = updated;
    } else if (claimed.type === "DEPOSIT") {
      const [updated] = await tx.update(wallets).set({ balance: sql`${wallets.balance} + ${amount}`, updatedAt: new Date() } as any)
        .where(eq(wallets.id, claimed.walletId)).returning();
      if (!updated) throw new Error("WALLET_NOT_FOUND");
      wallet = updated;
    }
    const [transaction] = await tx.update(transactions).set({ status: "APPROVED", updatedAt: new Date() }).where(eq(transactions.id, id)).returning();
    return { transaction, wallet };
  });
}

// ─── Payments ───
export async function createPayment(data: InsertPayment) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(payments).values(data).returning({ id: payments.id });
  return row.id;
}

export async function getPaymentByMerchantTradeNo(merchantTradeNo: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db
    .select()
    .from(payments)
    .where(eq(payments.merchantTradeNo, merchantTradeNo))
    .limit(1);
  return r[0] ?? null;
}

export async function getPaymentByShipmentId(shipmentId: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db
    .select()
    .from(payments)
    .where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipmentId)))
    .orderBy(desc(payments.createdAt))
    .limit(1);
  return r[0] ?? null;
}

export async function getPaymentById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
  return r[0] ?? null;
}

export async function updatePayment(id: number, data: Partial<InsertPayment>) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(payments)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(payments.id, id));
}

export async function listPayments(opts: {
  page: number;
  limit: number;
  status?: string;
  userId?: number;
  relatedType?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(payments.status, opts.status as any));
  if (opts.userId) conds.push(eq(payments.userId, opts.userId));
  if (opts.relatedType) conds.push(eq(payments.relatedType, opts.relatedType as any));
  if (opts.startDate) conds.push(gte(payments.createdAt, new Date(`${opts.startDate}T00:00:00.000`)));
  if (opts.endDate) conds.push(lte(payments.createdAt, new Date(`${opts.endDate}T23:59:59.999`)));
  if (opts.search) {
    const s = opts.search.trim();
    conds.push(
      or(
        like(payments.merchantTradeNo, `%${s}%`),
        sql`UPPER(${users.name}) LIKE UPPER(${`%${s}%`})`,
        sql`UPPER(${users.memberNo}) LIKE UPPER(${`%${s}%`})`,
        sql`UPPER(${users.email}) LIKE UPPER(${`%${s}%`})`,
        like(shipments.shipmentNo, `%${s}%`)
      )
    );
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [rows, tot] = await Promise.all([
    db
      .select({
        id: payments.id,
        merchantTradeNo: payments.merchantTradeNo,
        userId: payments.userId,
        relatedType: payments.relatedType,
        relatedId: payments.relatedId,
        amount: payments.amount,
        paymentMethod: payments.paymentMethod,
        status: payments.status,
        ecpayTradeNo: payments.ecpayTradeNo,
        paymentDate: payments.paymentDate,
        expireDate: payments.expireDate,
        bankCode: payments.bankCode,
        vAccount: payments.vAccount,
        paymentNo: payments.paymentNo,
        refundAmount: payments.refundAmount,
        errorMessage: payments.errorMessage,
        createdAt: payments.createdAt,
        updatedAt: payments.updatedAt,
        userName: users.name,
        userEmail: users.email,
        userMemberNo: users.memberNo,
        userPhone: users.phone,
        shipmentNo: shipments.shipmentNo,
      })
      .from(payments)
      .leftJoin(users, eq(payments.userId, users.id))
      .leftJoin(shipments, and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipments.id)))
      .where(where)
      .orderBy(desc(payments.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db
      .select({ count: count() })
      .from(payments)
      .leftJoin(users, eq(payments.userId, users.id))
      .leftJoin(shipments, and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipments.id)))
      .where(where),
  ]);
  return { data: rows, total: tot[0]?.count ?? 0 };
}

// ─── Bank Transfers ───
export async function createBankTransfer(data: InsertBankTransfer) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(bankTransfers).values(data).returning({ id: bankTransfers.id });
  return row.id;
}

export async function getBankTransferById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(bankTransfers).where(eq(bankTransfers.id, id)).limit(1);
  return r[0] ?? null;
}

export async function updateBankTransfer(id: number, data: Partial<InsertBankTransfer>) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(bankTransfers)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(bankTransfers.id, id));
}

export async function listBankTransfers(opts: {
  page: number;
  limit: number;
  status?: string;
  userId?: number;
  search?: string;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(bankTransfers.status, opts.status as any));
  if (opts.userId) conds.push(eq(bankTransfers.userId, opts.userId));
  if (opts.search) {
    const s = opts.search.trim();
    conds.push(
      or(
        sql`UPPER(${users.name}) LIKE UPPER(${`%${s}%`})`,
        sql`UPPER(${users.memberNo}) LIKE UPPER(${`%${s}%`})`,
        sql`UPPER(${users.email}) LIKE UPPER(${`%${s}%`})`
      )
    );
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [rows, tot] = await Promise.all([
    db
      .select({
        id: bankTransfers.id,
        userId: bankTransfers.userId,
        paymentId: bankTransfers.paymentId,
        amount: bankTransfers.amount,
        bankName: bankTransfers.bankName,
        accountLast5: bankTransfers.accountLast5,
        transferDate: bankTransfers.transferDate,
        receiptImageUrl: bankTransfers.receiptImageUrl,
        status: bankTransfers.status,
        reviewedBy: bankTransfers.reviewedBy,
        reviewedAt: bankTransfers.reviewedAt,
        rejectReason: bankTransfers.rejectReason,
        note: bankTransfers.note,
        createdAt: bankTransfers.createdAt,
        updatedAt: bankTransfers.updatedAt,
        userName: users.name,
        userEmail: users.email,
        userMemberNo: users.memberNo,
        userPhone: users.phone,
      })
      .from(bankTransfers)
      .leftJoin(users, eq(bankTransfers.userId, users.id))
      .where(where)
      .orderBy(desc(bankTransfers.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db
      .select({ count: count() })
      .from(bankTransfers)
      .leftJoin(users, eq(bankTransfers.userId, users.id))
      .where(where),
  ]);
  return { data: rows, total: tot[0]?.count ?? 0 };
}

// ─── Invoices ───
export async function createInvoice(data: InsertInvoice) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db.insert(invoices).values(data).returning({ id: invoices.id });
  return row.id;
}

export async function getInvoiceById(id: number) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  return r[0] ?? null;
}

export async function getInvoiceByOrderId(orderId: string) {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(invoices).where(eq(invoices.orderId, orderId)).limit(1);
  return r[0] ?? null;
}

export async function updateInvoice(id: number, data: Partial<InsertInvoice>) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(invoices)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(invoices.id, id));
}

export async function listInvoices(opts: {
  page: number;
  limit: number;
  status?: string;
  search?: string;
  userId?: number;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const conds: any[] = [];
  if (opts.status) conds.push(eq(invoices.status, opts.status as any));
  if (opts.userId) conds.push(eq(invoices.userId, opts.userId));
  if (opts.search)
    conds.push(
      or(
        like(invoices.invoiceNumber, `%${opts.search}%`),
        like(invoices.orderId, `%${opts.search}%`)
      )
    );
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db
      .select()
      .from(invoices)
      .where(where)
      .orderBy(desc(invoices.createdAt))
      .limit(opts.limit)
      .offset((opts.page - 1) * opts.limit),
    db.select({ count: count() }).from(invoices).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function createInvoiceAllowance(data: any) {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const [row] = await db
    .insert(invoiceAllowances)
    .values(data)
    .returning({ id: invoiceAllowances.id });
  return row.id;
}

export async function listInvoiceAllowances(invoiceId: number) {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(invoiceAllowances)
    .where(eq(invoiceAllowances.invoiceId, invoiceId))
    .orderBy(desc(invoiceAllowances.createdAt));
}

export async function getInvoiceStats() {
  const db = await getDb();
  if (!db)
    return {
      issued: 0,
      voided: 0,
      allowance: 0,
      error: 0,
      totalAmount: 0,
      monthAmount: 0,
      monthCount: 0,
    };
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [statusCounts, totalAmt, monthAmt, monthCnt] = await Promise.all([
    db
      .select({ status: invoices.status, count: count() })
      .from(invoices)
      .groupBy(invoices.status),
    db
      .select({
        total: sql<number>`COALESCE(SUM(CAST(${invoices.totalAmount} AS NUMERIC)), 0)`,
      })
      .from(invoices)
      .where(eq(invoices.status, "issued")),
    db
      .select({
        total: sql<number>`COALESCE(SUM(CAST(${invoices.totalAmount} AS NUMERIC)), 0)`,
      })
      .from(invoices)
      .where(and(eq(invoices.status, "issued"), gte(invoices.createdAt, monthStart))),
    db
      .select({ count: count() })
      .from(invoices)
      .where(and(eq(invoices.status, "issued"), gte(invoices.createdAt, monthStart))),
  ]);
  const counts: Record<string, number> = {};
  for (const row of statusCounts) counts[row.status] = row.count;
  return {
    issued: counts["issued"] ?? 0,
    voided: counts["voided"] ?? 0,
    allowance: counts["allowance"] ?? 0,
    error: counts["error"] ?? 0,
    totalAmount: Number(totalAmt[0]?.total ?? 0),
    monthAmount: Number(monthAmt[0]?.total ?? 0),
    monthCount: monthCnt[0]?.count ?? 0,
  };
}

// ─── Referral Rewards ───
/** Legacy insertion cannot prove referral-time qualification or exact approved freight.
 * New earning goes exclusively through trusted agent reward sources; no wallet fallback. */
export async function createReferralReward(_data: InsertReferralReward): Promise<number> {
  throw new Error("TRUSTED_STAR_BOSS_REFERRAL_SOURCE_REQUIRED");
}

export const MAX_REFERRAL_LIST_LIMIT = 100;

export async function listReferralRewards(
  userId: number,
  type: "referrer" | "referred" = "referrer",
  options?: { limit?: number }
) {
  const db = await getDb();
  if (!db) return [];
  const col = type === "referrer" ? referralRewards.referrerId : referralRewards.referredId;
  const requestedLimit = options?.limit ?? MAX_REFERRAL_LIST_LIMIT;
  const safeLimit = Math.max(1, Math.min(Math.floor(requestedLimit), MAX_REFERRAL_LIST_LIMIT));
  return db
    .select()
    .from(referralRewards)
    .where(eq(col, userId))
    .orderBy(desc(referralRewards.createdAt))
    .limit(safeLimit);
}

export async function getReferralRewardSummary(
  userId: number,
  type: "referrer" | "referred" = "referrer"
) {
  const db = await getDb();
  if (!db) return { totalRewards: 0, totalPoints: 0 };
  const col = type === "referrer" ? referralRewards.referrerId : referralRewards.referredId;
  const [summary] = await db
    .select({
      totalRewards: count(),
      totalPoints: sql<number>`coalesce(sum(${referralRewards.points}), 0)`,
    })
    .from(referralRewards)
    .where(eq(col, userId));
  return {
    totalRewards: Number(summary?.totalRewards ?? 0),
    totalPoints: Number(summary?.totalPoints ?? 0),
  };
}

export async function updateReferralReward(id: number, data: Partial<InsertReferralReward>) {
  const db = await getDb();
  if (!db) return;
  await db.update(referralRewards).set(data).where(eq(referralRewards.id, id));
}

export async function listAllReferralRewards(opts: {
  page: number;
  limit: number;
  status?: string;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const { page, limit, status } = opts;
  const conds: any[] = [];
  if (status) conds.push(eq(referralRewards.status, status as any));
  const where = conds.length > 0 ? and(...conds) : undefined;
  const [data, tot] = await Promise.all([
    db
      .select({
        id: referralRewards.id,
        referrerId: referralRewards.referrerId,
        referredId: referralRewards.referredId,
        rewardType: referralRewards.rewardType,
        points: referralRewards.points,
        relatedShipmentId: referralRewards.relatedShipmentId,
        status: referralRewards.status,
        creditedAt: referralRewards.creditedAt,
        createdAt: referralRewards.createdAt,
        referrerName: users.name,
        referrerMemberNo: users.memberNo,
      })
      .from(referralRewards)
      .leftJoin(users, eq(users.id, referralRewards.referrerId))
      .where(where)
      .orderBy(desc(referralRewards.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(referralRewards).where(where),
  ]);
  return { data, total: tot[0]?.count ?? 0 };
}

export async function getReferralNetwork(opts: {
  page: number;
  limit: number;
  search?: string;
}) {
  const db = await getDb();
  if (!db) return { data: [], total: 0 };
  const { page, limit, search } = opts;
  const conds: any[] = [
    sql`${users.referrerId} IS NOT NULL`,
  ];
  if (search) {
    conds.push(
      or(
        like(users.name, `%${search}%`),
        like(users.memberNo, `%${search}%`),
        like(users.email, `%${search}%`)
      )
    );
  }
  const where = and(...conds);
  const [referredUsers, [tot]] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        memberNo: users.memberNo,
        referrerId: users.referrerId,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ count: count() }).from(users).where(where),
  ]);
  const referrerIds = Array.from(
    new Set(referredUsers.map((u) => u.referrerId!).filter(Boolean))
  );
  let referrerMap: Record<
    number,
    { id: number; name: string | null; email: string | null; memberNo: string | null }
  > = {};
  if (referrerIds.length > 0) {
    const referrers = await db
      .select({ id: users.id, name: users.name, email: users.email, memberNo: users.memberNo })
      .from(users)
      .where(sql`${users.id} IN (${sql.join(referrerIds.map((id) => sql`${id}`), sql`, `)})`);
    referrers.forEach((r) => {
      referrerMap[r.id] = r;
    });
  }
  const rewardCounts = await db
    .select({ referredId: referralRewards.referredId, cnt: count() })
    .from(referralRewards)
    .where(
      sql`${referralRewards.referredId} IN (${sql.join(referredUsers.map((u) => sql`${u.id}`), sql`, `)})`
    )
    .groupBy(referralRewards.referredId);
  const rewardCountMap: Record<number, number> = {};
  rewardCounts.forEach((r) => {
    rewardCountMap[r.referredId] = r.cnt;
  });
  const data = referredUsers.map((u) => ({
    ...u,
    referrer: u.referrerId ? (referrerMap[u.referrerId] ?? null) : null,
    rewardCount: rewardCountMap[u.id] ?? 0,
  }));
  return { data, total: tot?.count ?? 0 };
}

// ─── User Badge Counts ───
export async function getUserBadgeCounts(userId: number) {
  const db = await getDb();
  if (!db)
    return { notifications: 0, pendingPayment: 0, pendingReview: 0, referralRewards: 0 };
  const [
    unreadNotifications,
    pendingPaymentShipments,
    pendingReviewShipments,
    pendingReferralRewards,
  ] = await Promise.all([
    db
      .select({ count: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false))),
    db
      .select({ count: count() })
      .from(shipments)
      .where(and(eq(shipments.userId, userId), eq(shipments.status, "PENDING_PAYMENT"))),
    db
      .select({ count: count() })
      .from(shipments)
      .where(
        and(
          eq(shipments.userId, userId),
          eq(shipments.status, "AWAITING_REVIEW"),
          isNotNull(shipments.paymentProof),
          ne(shipments.paymentProof, "WALLET_PAY")
        )
      ),
    db
      .select({ count: count() })
      .from(referralRewards)
      .where(
        and(eq(referralRewards.referrerId, userId), eq(referralRewards.status, "pending"))
      ),
  ]);
  return {
    notifications: unreadNotifications[0]?.count ?? 0,
    pendingPayment: pendingPaymentShipments[0]?.count ?? 0,
    pendingReview: pendingReviewShipments[0]?.count ?? 0,
    referralRewards: pendingReferralRewards[0]?.count ?? 0,
  };
}
