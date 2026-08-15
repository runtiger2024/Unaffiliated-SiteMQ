/**
 * V62 Feature Tests
 * - Account merge tool in AdminUsers page
 * - Backend: admin.users.mergeAccounts procedure
 * - Backend: admin.users.searchByKeyword procedure (updated to include email search + lineUserId)
 * - Frontend: Merge dialog UI in AdminUsers.tsx
 */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const ADMIN_TS_PATH = path.resolve("server/routers/admin/users.ts");
const adminContent = fs.readFileSync(ADMIN_TS_PATH, "utf-8");

const DB_TS_PATH = path.resolve("server/db.ts");
const dbContent = fs.readFileSync(DB_TS_PATH, "utf-8");

const ADMIN_USERS_PATH = path.resolve("client/src/pages/admin/AdminUsers.tsx");
const adminUsersContent = fs.readFileSync(ADMIN_USERS_PATH, "utf-8");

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

  it("merges wallet balances using atomicAddBalance", () => {
    expect(adminContent).toContain("atomicAddBalance(targetWallet.id");
  });

  it("transfers transactions from source wallet to target wallet", () => {
    // After static import refactor: schema.transactions is aliased as transactionsSchema
    expect(adminContent).toContain("transactionsSchema");
    expect(adminContent).toContain("walletId: targetWallet.id");
  });

  it("deletes source user after merge", () => {
    // After static import refactor: users table imported directly as 'users'
    expect(adminContent).toContain("db.delete(users).where(eq(users.id, input.sourceId))");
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
