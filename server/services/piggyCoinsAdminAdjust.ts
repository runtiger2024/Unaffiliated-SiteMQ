import { z } from "zod";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { requireFullActor } from "./adminPermissionMatrix";
import {
  COIN_UNIT,
  coinFail,
  coinReceiptTx,
  lockPiggyCoins,
  postPiggyCoinLedgerTx,
  type PiggyCoinTx,
} from "./piggyCoinsFunding";
import { coinIso } from "./piggyCoinsRules";

const MAX_COINS = 9_000_000_000_000;
const inputError = "請確認輸入資料是否正確";
const userIdSchema = z.number({ error: "請選擇有效會員" })
  .int({ error: "請選擇有效會員" })
  .min(1, { error: "請選擇有效會員" })
  .max(2_147_483_647, { error: "請選擇有效會員" });
const positivePage = z.number({ error: "頁碼須為正整數" })
  .int({ error: "頁碼須為正整數" })
  .min(1, { error: "頁碼須為正整數" });

export const adminCoinAccountsSchema = z.object({
  search: z.string({ error: "請輸入會員編號或姓名" }).trim()
    .min(1, { error: "請輸入會員編號或姓名" })
    .max(80, { error: "搜尋文字不得超過80字" }),
  limit: z.number({ error: "搜尋筆數須為1至20的整數" })
    .int({ error: "搜尋筆數須為1至20的整數" })
    .min(1, { error: "搜尋筆數須為1至20的整數" })
    .max(20, { error: "搜尋筆數須為1至20的整數" }).optional(),
}, { error: inputError }).strict();

export const adminCoinAccountSchema = z.object({
  userId: userIdSchema,
  month: z.string({ error: "月份格式須為西元年及月份" })
    .regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, { error: "月份格式須為西元年及月份" }).optional(),
  kind: z.literal("ADMIN_ADJUST", { error: "記錄類型不正確" }).optional(),
  page: positivePage.optional(),
  pageSize: z.number({ error: "每頁筆數須為1至100的整數" })
    .int({ error: "每頁筆數須為1至100的整數" })
    .min(1, { error: "每頁筆數須為1至100的整數" })
    .max(100, { error: "每頁筆數須為1至100的整數" }).optional(),
}, { error: inputError }).strict().refine(
  value => Number.isSafeInteger(((value.page ?? 1) - 1) * (value.pageSize ?? 20)),
  { error: "頁碼超出可查詢範圍" },
);

export const adminCoinAdjustSchema = z.object({
  requestId: z.string({ error: "操作識別碼不正確" })
    .min(8, { error: "操作識別碼不正確" })
    .max(128, { error: "操作識別碼不正確" })
    .regex(/^[A-Za-z0-9_:./-]+$/, { error: "操作識別碼不正確" }),
  userId: userIdSchema,
  deltaCoins: z.number({ error: "調整額須為非零整數" })
    .int({ error: "調整額須為非零整數" })
    .min(-MAX_COINS, { error: "調整額超出可用範圍" })
    .max(MAX_COINS, { error: "調整額超出可用範圍" })
    .refine(value => value !== 0, { error: "調整額不得為零" }),
  expectedBalanceCoins: z.number({ error: "預期餘額須為非負整數" })
    .int({ error: "預期餘額須為非負整數" })
    .min(0, { error: "預期餘額須為非負整數" })
    .max(MAX_COINS, { error: "預期餘額超出可用範圍" }),
  note: z.string({ error: "請填寫調整備註" }).trim()
    .min(1, { error: "請填寫調整備註" })
    .max(1000, { error: "調整備註不得超過1000字" }),
}, { error: inputError }).strict();

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return coinFail(parsed.error.issues[0]?.message ?? inputError, "BAD_REQUEST");
  return parsed.data;
}
function accountUser(row: any) {
  return { id: Number(row.id), memberNo: row.memberNo ?? null, name: row.name ?? null };
}
function trustedBalance(value: unknown) {
  const balance = Number(value ?? 0);
  if (!Number.isSafeInteger(balance) || balance < 0 || balance > MAX_COINS)
    return coinFail("會員餘額資料異常，請聯絡管理員");
  return balance;
}
async function activeTargetTx(tx: PiggyCoinTx, userId: number) {
  const row = (await tx.execute(
    sql`SELECT id,"memberNo",name FROM users WHERE id=${userId} AND "isActive"=true FOR SHARE`,
  )).rows[0];
  if (!row) return coinFail("會員不存在或已停用", "NOT_FOUND");
  return accountUser(row);
}

export async function readCoinAdminAccountsTx(tx: PiggyCoinTx, actorId: number, raw: unknown) {
  const input = parseInput(adminCoinAccountsSchema, raw);
  await requireFullActor(tx, actorId);
  const pattern = `%${input.search.replace(/[!%_]/g, value => `!${value}`)}%`;
  const rows = (await tx.execute(
    sql`SELECT id,"memberNo",name FROM users WHERE "isActive"=true AND ("memberNo" ILIKE ${pattern} ESCAPE '!' OR name ILIKE ${pattern} ESCAPE '!') ORDER BY (upper("memberNo")=${input.search.toUpperCase()}) DESC NULLS LAST,"memberNo" ASC NULLS LAST,id ASC LIMIT ${input.limit ?? 20}`,
  )).rows;
  return { items: rows.map(accountUser) };
}

export async function readCoinAdminAccountTx(tx: PiggyCoinTx, actorId: number, raw: unknown) {
  const input = parseInput(adminCoinAccountSchema, raw);
  await requireFullActor(tx, actorId);
  const user = await activeTargetTx(tx, input.userId);
  const balance = (await tx.execute(
    sql`SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=${input.userId}`,
  )).rows[0];
  const month = input.month
    ? sql`AND to_char(created_at AT TIME ZONE 'Asia/Taipei','YYYY-MM')=${input.month}` : sql``;
  const kind = input.kind ? sql`AND kind=${input.kind}` : sql``;
  const page = input.page ?? 1, pageSize = input.pageSize ?? 20;
  const count = (await tx.execute(
    sql`SELECT count(*)::text AS total FROM piggy_coin_ledger WHERE user_id=${input.userId} ${month} ${kind}`,
  )).rows[0];
  const rows = (await tx.execute(
    sql`SELECT id,delta_coins,balance_coins,kind,created_at,metadata FROM piggy_coin_ledger WHERE user_id=${input.userId} ${month} ${kind} ORDER BY created_at DESC,id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
  )).rows;
  return {
    user, unit: COIN_UNIT, balanceCoins: trustedBalance(balance?.balance_coins),
    items: rows.map(row => ({
      id: row.id as string, deltaCoins: Number(row.delta_coins),
      balanceCoins: trustedBalance(row.balance_coins), kind: row.kind as string,
      createdAt: coinIso(row.created_at), metadata: row.metadata,
    })),
    page, pageSize, total: Number(count.total),
  };
}

export async function adminAdjustPiggyCoinsTx(tx: PiggyCoinTx, actorId: number, raw: unknown) {
  const input = parseInput(adminCoinAdjustSchema, raw);
  await lockPiggyCoins(tx);
  await tx.execute(sql`SELECT id FROM users WHERE id=${actorId} FOR SHARE`);
  const actor = await requireFullActor(tx, actorId);
  const { requestId, ...payload } = input;
  try {
    return await coinReceiptTx(tx, actorId, requestId, "adminAdjust", payload, async receiptId => {
      const target = await activeTargetTx(tx, input.userId);
      await tx.execute(sql`INSERT INTO piggy_coin_accounts(user_id) VALUES(${input.userId}) ON CONFLICT DO NOTHING`);
      const account = (await tx.execute(
        sql`SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=${input.userId} FOR UPDATE`,
      )).rows[0];
      const balanceBeforeCoins = trustedBalance(account?.balance_coins);
      if (balanceBeforeCoins !== input.expectedBalanceCoins)
        return coinFail("會員餘額已變更，請重新查詢後再調整", "CONFLICT");
      const balanceCoins = balanceBeforeCoins + input.deltaCoins;
      if (balanceCoins < 0) return coinFail("扣減後餘額不得為負數", "BAD_REQUEST");
      if (!Number.isSafeInteger(balanceCoins) || balanceCoins > MAX_COINS)
        return coinFail("調整後餘額超出可用範圍", "BAD_REQUEST");
      const operatorId = Number(actor.user.id);
      const operatorMemberNo = actor.user.memberNo ?? null;
      const operatorName = actor.user.name ?? null;
      const posted = await postPiggyCoinLedgerTx(tx, {
        userId: input.userId, deltaCoins: input.deltaCoins, kind: "ADMIN_ADJUST",
        businessKey: `admin-adjust:${receiptId}`, receiptId,
        metadata: {
          note: input.note, operatorId, operatorMemberNo, operatorName,
          targetMemberNo: target.memberNo, targetName: target.name, balanceBeforeCoins,
        },
      });
      return {
        userId: input.userId, deltaCoins: input.deltaCoins, balanceBeforeCoins,
        balanceCoins: posted.balanceCoins, ledgerId: posted.ledgerId, unit: COIN_UNIT,
        note: input.note, operatorId, operatorMemberNo, operatorName,
      };
    });
  } catch (error) {
    if (error instanceof TRPCError && error.message === "COIN_REQUEST_ID_PAYLOAD_MISMATCH")
      return coinFail("操作識別碼已用於不同調整，請查詢原收據", "CONFLICT");
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "調整結果尚待確認，請查詢原操作收據，勿重複送出",
      cause: error,
    });
  }
}
