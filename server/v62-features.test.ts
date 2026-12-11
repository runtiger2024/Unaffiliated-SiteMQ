/**
 * V62 Feature Tests
 * - Account merge tool in AdminUsers page
 * - Backend: admin.users.mergeAccounts procedure
 * - Backend: admin.users.searchByKeyword procedure (updated to include email search + lineUserId)
 * - Frontend: Merge dialog UI in AdminUsers.tsx
 */
import { describe, it, expect, vi } from "vitest";
import fs from "fs";
import path from "path";
import ts from "typescript";
import { TRPCError } from "@trpc/server";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import * as schema from "../drizzle/schema";
import { cashWalletOperations } from "../drizzle/cashWalletSchema";
import { assertMembersHaveNoCashForMergeTx } from "./services/legacyCashIsolation";

const ADMIN_TS_PATH = path.resolve("server/routers/admin/users.ts");
const adminContent = fs.readFileSync(ADMIN_TS_PATH, "utf-8");

const DB_TS_PATH = path.resolve("server/db.ts");
const dbContent = fs.readFileSync(DB_TS_PATH, "utf-8");

const ADMIN_USERS_PATH = path.resolve("client/src/pages/admin/AdminUsers.tsx");
const adminUsersContent = fs.readFileSync(ADMIN_USERS_PATH, "utf-8");

const mergeContent = adminContent.slice(adminContent.indexOf("mergeAccounts: adminProcedure"));

// ─── Backend: mergeAccounts procedure ───
describe("V62: admin.users.mergeAccounts procedure", () => {
  it("procedure exists in admin router", () => {
    expect(adminContent).toContain("mergeAccounts: adminProcedure");
  });

  it("accepts sourceId and targetId as number inputs", () => {
    expect(adminContent).toContain("sourceId: z.number()");
    expect(adminContent).toContain("targetId: z.number()");
  });

  it("prevents merging same account", () => {
    expect(adminContent).toContain("input.sourceId === input.targetId");
  });

  it("prevents merging admin accounts", () => {
    expect(adminContent).toContain("sourceUser.role === \"admin\" || targetUser.role === \"admin\"");
  });

  it("transfers packages from source to target", () => {
    // After static import refactor: schema.packages is aliased as packagesSchema
    expect(adminContent).toContain("packagesSchema");
    expect(adminContent).toContain("userId: input.targetId");
  });

  it("transfers shipments from source to target", () => {
    // After static import refactor: schema.shipments is aliased as shipmentsSchema
    expect(adminContent).toContain("shipmentsSchema");
  });

  it("transfers recipients from source to target", () => {
    // After static import refactor: schema.recipients is imported as 'recipients'
    expect(adminContent).toContain("recipients");
    expect(adminContent).toContain("userId: input.targetId");
  });

  it("transfers notifications from source to target", () => {
    // After static import refactor: schema.notifications is aliased as notificationsSchema
    expect(adminContent).toContain("notificationsSchema");
  });

  it("preserves source activity log ownership rather than rewriting audit history", () => {
    expect(adminContent).toContain("Historical audit records must never be rewritten to the target account");
    expect(adminContent).not.toContain("activityLogsSchema");
  });

  it("preserves points-only merge after a cash guard inside the original transaction", () => {
    expect(mergeContent).toContain("await db.transaction(async tx => {");
    const guard = mergeContent.indexOf("await assertMembersHaveNoCashForMergeTx(tx, [input.sourceId, input.targetId])");
    const firstWrite = mergeContent.search(/\btx\s*\.\s*(?:update|insert|delete)\s*\(/);
    expect(guard).toBeGreaterThan(-1);
    expect(firstWrite).toBeGreaterThan(guard);
    expect(mergeContent).not.toMatch(/\bdb\s*\.\s*(?:update|insert|delete)\s*\(/);
    expect(mergeContent).not.toContain("atomicAddBalance");
    expect(mergeContent).not.toMatch(/\.set\(\{\s*balance\s*:/);
    expect(mergeContent).toContain("getOrCreateWallet(input.targetId, tx)");
    expect(mergeContent).toContain('const srcPoints = parseFloat(srcWallet.points ?? "0")');
    expect(mergeContent).toContain("if (srcPoints > 0) await tx.update(wallets).set({ points: sql`${wallets.points} + ${srcPoints.toFixed(2)}`");
  });

  it("transfers transactions from source wallet to target wallet", () => {
    // After static import refactor: schema.transactions is aliased as transactionsSchema
    expect(adminContent).toContain("transactionsSchema");
    expect(adminContent).toContain("walletId: targetWallet.id");
  });

  it("deletes source user after merge", () => {
    // After static import refactor: users table imported directly as 'users'
    expect(mergeContent).toContain("await tx.delete(users).where(eq(users.id, input.sourceId))");
    const guard = mergeContent.indexOf("await assertMembersHaveNoCashForMergeTx(tx,");
    const deleteSource = mergeContent.indexOf("await tx.delete(users).where(eq(users.id, input.sourceId))");
    const audit = mergeContent.indexOf("await tx.insert(activityLogs).values({");
    expect(guard).toBeGreaterThan(-1);
    expect(deleteSource).toBeGreaterThan(guard);
    expect(audit).toBeGreaterThan(deleteSource);
    expect(mergeContent.indexOf("success: true", audit)).toBeGreaterThan(audit);
  });

  it("creates activity log for merge operation", () => {
    expect(adminContent).toContain("action: \"MERGE_ACCOUNTS\"");
    expect(adminContent).toContain("sourceMemberNo: sourceUser.memberNo");
    expect(adminContent).toContain("targetMemberNo: targetUser.memberNo");
  });

  it("returns success message with user names", () => {
    expect(adminContent).toContain("message: `已成功將");
  });
});

// Execute the exact current mutation body with synthetic IO, not a replacement
// cash/security guard. No Pool, URL, real credentials, providers or SQL execution.
function currentMergeHandler(db: unknown) {
  const ast = ts.createSourceFile("users.ts", adminContent, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const properties: ts.PropertyAssignment[] = [];
  function visit(node: ts.Node) {
    if (ts.isPropertyAssignment(node) && node.name.getText(ast) === "mergeAccounts") properties.push(node);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  expect(properties).toHaveLength(1);
  const initializer = properties[0].initializer;
  if (!ts.isCallExpression(initializer) || !ts.isPropertyAccessExpression(initializer.expression) || initializer.expression.name.text !== "mutation") throw Error("CURRENT_MERGE_MUTATION_MISSING");
  const handler = initializer.arguments[0];
  if (!handler || !ts.isArrowFunction(handler)) throw Error("CURRENT_MERGE_HANDLER_MISSING");
  const code = ts.transpileModule(`const mergeHandler = ${handler.getText(ast)};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const env = {
    TRPCError, eq, sql, assertMembersHaveNoCashForMergeTx,
    getDb: async () => db,
    getUserById: async (id: number) => ({ id, role: "user", name: `SYNTHETIC-${id}` }),
    getOrCreateWallet: vi.fn(() => { throw Error("GUARD_MUST_PRECEDE_WALLET_CREATION"); }),
    users: schema.users, wallets: schema.wallets, activityLogs: schema.activityLogs,
    packagesSchema: schema.packages, shipmentsSchema: schema.shipments,
    recipients: schema.recipients, notificationsSchema: schema.notifications,
    furnitureOrdersSchema: schema.furnitureOrders, transactionsSchema: schema.transactions,
  };
  return new Function(...Object.keys(env), `${code}\nreturn mergeHandler;`)(...Object.values(env));
}

function syntheticCashGuardIO(balances: unknown[], operations: unknown[] = []) {
  const ids = [11, 22], dialect = new PgDialect();
  const rows = balances.map((balance, i) => ({ userId: ids[i], balance, points: i ? "3.00" : "7.00" }));
  const before = structuredClone(rows);
  const reads: string[] = [];
  const plan = [
    { name: "shipment-parent-lock", table: schema.shipments, fields: { id: schema.shipments.id }, condition: inArray(schema.shipments.userId, ids), order: asc(schema.shipments.id), lock: "update", limit: undefined, rows: [{ id: 801 }] },
    { name: "owner-lock", table: schema.users, fields: { id: schema.users.id }, condition: inArray(schema.users.id, ids), order: asc(schema.users.id), lock: "update", limit: undefined, rows: ids.map(id => ({ id })) },
    { name: "wallet-lock", table: schema.wallets, fields: { balance: schema.wallets.balance }, condition: inArray(schema.wallets.userId, ids), order: asc(schema.wallets.userId), lock: "update", limit: undefined, rows },
    { name: "cash-operation-read", table: cashWalletOperations, fields: { id: cashWalletOperations.id }, condition: inArray(cashWalletOperations.userId, ids), order: undefined, lock: undefined, limit: 1, rows: operations },
  ];
  const write = vi.fn(() => { throw Error("CASH_GUARD_MUST_REJECT_BEFORE_ANY_WRITE"); });
  const tx = {
    update: write, insert: write, delete: write,
    select(fields: unknown) {
      let table: unknown, condition: any, order: any, lock: string | undefined, limit: number | undefined;
      const query = {
        from(value: unknown) { table = value; return query; },
        where(value: unknown) { condition = value; return query; },
        orderBy(value: unknown) { order = value; return query; },
        for(value: string) { lock = value; return query; },
        limit(value: number) { limit = value; return query; },
        then(resolve: (rows: unknown[]) => unknown, reject: (error: unknown) => unknown) {
          return Promise.resolve().then(() => {
            const step = plan.shift();
            if (!step) throw Error("UNPLANNED_CASH_GUARD_READ");
            expect(table).toBe(step.table);
            expect(fields).toEqual(step.fields);
            expect(dialect.sqlToQuery(condition)).toEqual(dialect.sqlToQuery(step.condition));
            expect(order ? dialect.sqlToQuery(order) : undefined).toEqual(step.order ? dialect.sqlToQuery(step.order) : undefined);
            expect(lock).toBe(step.lock);
            expect(limit).toBe(step.limit);
            reads.push(step.name);
            return step.rows;
          }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  const transaction = vi.fn(async (fn: (value: unknown) => unknown) => fn(tx));
  return { tx, db: { transaction, update: write, insert: write, delete: write }, rows, before, reads, plan, write, transaction };
}

describe("V62: current merge cash guard before every write, synthetic IO only", () => {
  it.each([
    [11, null], [22, null], [11, undefined], [22, "not-a-balance"],
    [11, ""], [22, "-1.00"], [11, "1.00"], [22, "0.001"],
  ])("rejects owner %s balance %s without migrating money, points or ownership", async (owner, balance) => {
    const fixture = syntheticCashGuardIO(owner === 11 ? [balance, "0.00"] : ["0.00", balance]);
    await expect(currentMergeHandler(fixture.db)({ ctx: { user: { id: 99 } }, input: { sourceId: 11, targetId: 22 } }))
      .rejects.toMatchObject({ code: "FORBIDDEN", message: "任一會員已有現金帳本或非零現金餘額，不能自動合併；請聯絡客服核對現金所有權與原收款紀錄" });
    expect(fixture.transaction).toHaveBeenCalledTimes(1);
    expect(fixture.reads).toEqual(["shipment-parent-lock", "owner-lock", "wallet-lock", "cash-operation-read"]);
    expect(fixture.plan).toHaveLength(0);
    expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.rows).toEqual(fixture.before);
  });

  it("rejects a historical cash operation even at zero before any current merge write", async () => {
    const fixture = syntheticCashGuardIO(["0.00", "0.00"], [{ id: "SYNTHETIC-CASH-OPERATION" }]);
    await expect(currentMergeHandler(fixture.db)({ ctx: { user: { id: 99 } }, input: { sourceId: 11, targetId: 22 } }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(fixture.plan).toHaveLength(0);
    expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.rows).toEqual(fixture.before);
  });

  it("zero cash without cash operations preserves original points and noncash merge eligibility", async () => {
    const fixture = syntheticCashGuardIO(["0.00", "0.00"]);
    await expect(assertMembersHaveNoCashForMergeTx(fixture.tx as any, [22, 11, 22])).resolves.toBeUndefined();
    expect(fixture.plan).toHaveLength(0);
    expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.rows).toEqual(fixture.before);
    expect(fixture.rows.map(row => row.points)).toEqual(["7.00", "3.00"]);
  });
});

// ─── Backend: searchByKeyword procedure ───
describe("V62: admin.users.searchByKeyword procedure", () => {
  it("procedure exists in admin router", () => {
    expect(adminContent).toContain("searchByKeyword: adminProcedure");
  });

  it("calls searchUserByKeyword from db", () => {
    expect(adminContent).toContain("searchUserByKeyword(input.keyword)");
  });
});

// ─── Backend: searchUserByKeyword db function ───
describe("V62: searchUserByKeyword db function", () => {
  it("function is exported from db.ts", () => {
    expect(dbContent).toContain("export async function searchUserByKeyword(keyword: string)");
  });

  it("searches by email (case-insensitive)", () => {
    expect(dbContent).toContain("UPPER(${users.email}) LIKE");
  });

  it("searches by name (case-insensitive)", () => {
    expect(dbContent).toContain("UPPER(${users.name}) LIKE");
  });

  it("searches by memberNo (exact, case-insensitive)", () => {
    expect(dbContent).toContain("UPPER(${users.memberNo}) = ${upper}");
  });

  it("returns lineUserId in results", () => {
    expect(dbContent).toContain("lineUserId: users.lineUserId");
  });

  it("limits results to 10", () => {
    expect(dbContent).toContain(".limit(10)");
  });
});

// ─── Frontend: AdminUsers merge dialog ───
describe("V62: AdminUsers merge dialog UI", () => {
  it("imports GitMerge icon from lucide-react", () => {
    expect(adminUsersContent).toContain("GitMerge");
  });

  it("has merge accounts state variables", () => {
    expect(adminUsersContent).toContain("const [mergeOpen, setMergeOpen] = useState(false)");
    expect(adminUsersContent).toContain("const [mergeSourceUser, setMergeSourceUser] = useState<any>(null)");
    expect(adminUsersContent).toContain("const [mergeTargetUser, setMergeTargetUser] = useState<any>(null)");
  });

  it("uses trpc.admin.users.searchByKeyword for source and target search", () => {
    expect(adminUsersContent).toContain("trpc.admin.users.searchByKeyword.useQuery");
  });

  it("uses trpc.admin.users.mergeAccounts mutation", () => {
    expect(adminUsersContent).toContain("trpc.admin.users.mergeAccounts.useMutation");
  });

  it("has 帳號合併 button in toolbar", () => {
    expect(adminUsersContent).toContain("帳號合併");
  });

  it("has merge dialog with 帳號合併工具 title", () => {
    expect(adminUsersContent).toContain("帳號合併工具");
  });

  it("shows 來源帳號 and 目標帳號 labels", () => {
    expect(adminUsersContent).toContain("來源帳號（將被刪除）");
    expect(adminUsersContent).toContain("目標帳號（資料保留到此帳號）");
  });

  it("calls mergeAccountsMutation with sourceId and targetId", () => {
    expect(adminUsersContent).toContain("mergeAccountsMutation.mutate({ sourceId: mergeSourceUser.id, targetId: mergeTargetUser.id })");
  });

  it("invalidates users list after successful merge", () => {
    expect(adminUsersContent).toContain("utils.admin.users.list.invalidate()");
  });

  it("shows confirmation dialog before merge", () => {
    expect(adminUsersContent).toContain("confirm(");
    expect(adminUsersContent).toContain("此操作無法復原");
  });

  it("disables confirm button when same account selected", () => {
    expect(adminUsersContent).toContain("mergeSourceUser?.id === mergeTargetUser?.id");
  });

  it("shows LINE badge for LINE-linked accounts in search results", () => {
    expect(adminUsersContent).toContain("u.lineUserId && <span");
    expect(adminUsersContent).toContain("LINE");
  });
});
