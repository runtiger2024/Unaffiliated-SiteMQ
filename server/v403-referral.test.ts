import { trustedV414OperationRejection } from "./services/v414OperationRejection";
import * as rewardMath from "./services/referralRewardPoints";
import * as ordinaryPolicy from "./services/ordinaryReferralPolicy";
import { PgDialect } from "drizzle-orm/pg-core";
import { tutorialServiceForDb } from './v403-web-compat-test-helper';
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z } from "zod";
import * as orm from "drizzle-orm";
import * as schema from "../drizzle/schema";
import { ALL_PERMISSIONS } from "../shared/permissions";
import { describe, expect, it, vi } from "vitest";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function load(relative: string, imports: Record<string, any>) {
  const module = { exports: {} as any };
  const code = ts.transpileModule(readFileSync(resolve(root, relative), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  runInNewContext(code, { module, exports: module.exports, URL, URLSearchParams, Buffer, console, require: (name: string) => { if (!Object.hasOwn(imports, name)) throw Error(`UNMODELED_IMPORT:${name}`); return imports[name]; } });
  return module.exports;
}
function fixture() {
  const state = { available: true, user: { id: 7, memberNo: "RP007", referralCode: "RP007", referrerId: null as number | null }, referrer: { id: 9, memberNo: "RP009", referralCode: "RP009", name: "推薦人" }, rows: [] as any[][], rewards: [] as any[], registered: false };
  const forbidden = vi.fn(() => { throw Error("FINANCIAL_SIDE_EFFECT_FORBIDDEN"); });
  const chain = { from: () => chain, where: () => chain, limit: async () => state.rows.shift() ?? [] };
  const policyTx = { execute: vi.fn(async (raw: orm.SQL) => {
    const q = new PgDialect().sqlToQuery(raw);
    if (q.sql.includes('SELECT "settingKey" AS key')) return { rows: [{ key: "member_config", value: { enableReferral: true, referrerPoints: 100, refereePoints: 50 } }] };
    if (q.sql.includes("FROM pg_attribute")) return { rows: [{ ordinary_binding_column: false }] };
    throw Error(`UNMODELED_POLICY_SQL:${q.sql}`);
  }) };
  const database = { select: () => chain, transaction: vi.fn(async (work: (tx: typeof policyTx) => unknown) => work(policyTx)), update: vi.fn(() => ({ set: () => ({ where: async () => undefined }) })) };
  const db: any = { getDb: vi.fn(async () => state.available ? database : null), getUserById: vi.fn(async () => state.user), getSettingByKey: vi.fn(async () => ({ value: { enableReferral: true, referrerPoints: 100, refereePoints: 50 } })), getReferralRewardSummary: vi.fn(async () => ({ totalRewards: state.rewards.length, totalPoints: 0 })), listReferralRewards: vi.fn(async () => state.rewards), getUsersByIds: vi.fn(async () => []), getUserReferrerInfo: vi.fn(async () => state.user.referrerId ? { id: 9, name: "推薦人", memberNo: "RP009" } : null), getReferredByUser: vi.fn(async () => []), getUserByReferralCode: vi.fn(async () => state.referrer), getUserByOpenId: vi.fn(async () => state.user), getUserByEmail: vi.fn(async () => state.rows[0]?.[0] ?? null), upsertUser: vi.fn(async () => { state.registered = true; }), updateUserProfile: vi.fn(async (_id: number, patch: any) => { Object.assign(state.user, patch); }), createReferralReward: forbidden, getOrCreateWallet: forbidden, atomicAddPoints: forbidden, createTransaction: forbidden };
  const rate = { checkRateLimit: () => ({ allowed: true }), getClientIp: () => "OFFLINE" };
  const trpc = load("server/_core/trpc.ts", { "@shared/const": { UNAUTHED_ERR_MSG: "登入", NOT_ADMIN_ERR_MSG: "權限" }, "@trpc/server": { initTRPC, TRPCError }, superjson, "./env": { ENV: {} }, "./rateLimiter": rate, "../services/v414OperationRejection": { trustedV414OperationRejection }, "../db": db });
  const common = { zod: { z }, "@trpc/server": { TRPCError }, "../_core/trpc": trpc, "../db": db, "../../drizzle/schema": schema, "drizzle-orm": orm, "../services/referralRewardPoints": rewardMath, "../services/ordinaryReferralPolicy": ordinaryPolicy };
  const referral = load("server/routers/referral.ts", common).referralRouter;
  const sdk = { createSessionToken: vi.fn(async () => "OFFLINE_SESSION") };
  const publicImports: Record<string, any> = { ...common, "../services/logisticsTutorial": tutorialServiceForDb(db), "../services/email": {}, "../_core/sdk": { sdk }, "../_core/cookies": { getSessionCookieOptions: () => ({ httpOnly: true }) }, "@shared/const": { COOKIE_NAME: "OFFLINE_COOKIE" }, crypto: {}, bcryptjs: { hash: vi.fn(async () => "OFFLINE_HASH") }, "../_core/rateLimiter": rate, "../_core/env": { ENV: {} }, "../_core/staging": { isStagingMode: false } };
  for (const name of ["appAuth", "appOAuthHandoff", "appleAppAuth", "googleAppAuth", "googleIdentityLogin", "clientFeatureFlags", "homeAnnouncement"]) publicImports[`../services/${name}`] = {};
  // These unrelated password procedures may register, but must never authenticate
  // or grant permissions in a referral fixture. Keep the real input schema.
  const unusedPassword = (name: string) => () => { throw Error(`UNUSED_PASSWORD_MODEL:${name}`); };
  const passwordSchema = load("server/services/managementPasswordLogin.ts", {
    zod: { z }, "@trpc/server": { TRPCError },
    bcryptjs: { compare: unusedPassword("bcrypt.compare") },
    "../db": { getUserByLoginIdentifier: unusedPassword("getUserByLoginIdentifier"), getUserPermissions: unusedPassword("getUserPermissions") },
    "../_core/rateLimiter": { checkRateLimit: unusedPassword("checkRateLimit"), getClientIp: unusedPassword("getClientIp") },
    "../../shared/permissions": { ALL_PERMISSIONS },
  });
  publicImports["../services/managementPasswordLogin"] = {
    managementPasswordInput: passwordSchema.managementPasswordInput,
    authenticateManagementPassword: unusedPassword("authenticateManagementPassword"),
    managementLanding: unusedPassword("managementLanding"),
  };
  const publicRouter = load("server/routers/public.ts", publicImports).publicRouter;
  const ctx: any = { user: { id: 7, role: "user", isActive: true }, req: { headers: {}, protocol: "https" }, res: { cookie: vi.fn() } };
  return { state, db, forbidden, sdk, ctx, caller: referral.createCaller(ctx), anonymous: referral.createCaller({ ...ctx, user: null }), registration: publicRouter.createCaller(ctx) };
}
describe("V403 推薦真tRPC router／會員範圍／既有註冊綁定", () => {
  it("一般會員可讀本人摘要、null介紹人、空清單，無admin或錢包要求", async () => { const h = fixture(); expect(await h.caller.getMyCode()).toMatchObject({ referralCode: "RP007", totalRewards: 0, totalReferred: 0 }); expect(await h.caller.myReferrer()).toBeNull(); expect(await h.caller.myRewards()).toEqual([]); expect(h.db.getReferralRewardSummary).toHaveBeenCalledWith(7, "referrer"); expect(h.db.getUserReferrerInfo).toHaveBeenCalledWith(7); expect(h.db.listReferralRewards).toHaveBeenCalledWith(7, "referrer"); expect(h.forbidden).not.toHaveBeenCalled(); });
  it.each(["getMyCode", "myRewards", "myReferrer", "getShareLink"])("訪客不可讀%s", async method => { const h = fixture(); await expect(h.anonymous[method](method === "getShareLink" ? { origin: "https://run-piggy.com" } : undefined)).rejects.toMatchObject({ code: "UNAUTHORIZED" }); expect(h.db.getDb).not.toHaveBeenCalled(); });
  it.each(["getConfig", "getMyCode", "myRewards", "myReferrer", "getShareLink"])("%s DB不可用明確失敗而非預設規則、假零或空清單", async method => { const h = fixture(); h.state.available = false; await expect(h.caller[method](method === "getShareLink" ? { origin: "https://run-piggy.com" } : undefined)).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" }); expect(h.db.listReferralRewards).not.toHaveBeenCalled(); expect(h.db.getReferralRewardSummary).not.toHaveBeenCalled(); });
  it("DB恢復後可重新讀取；查詢例外不吞成null", async () => { const h = fixture(); h.state.available = false; await expect(h.caller.myReferrer()).rejects.toBeDefined(); h.state.available = true; expect(await h.caller.myReferrer()).toBeNull(); h.db.getUserReferrerInfo.mockRejectedValueOnce(Error("OFFLINE_DB_ERROR")); await expect(h.caller.myReferrer()).rejects.toThrow("OFFLINE_DB_ERROR"); });
  it("分享URL完整編碼，仍導向既有首頁ref入口且同步既有會員推薦碼", async () => { const h = fixture(); h.state.user.memberNo = "RP+&/?中文#"; const result = await h.caller.getShareLink({ origin: "https://run-piggy.com/" }); expect(result.link).toBe(`https://run-piggy.com/?ref=${encodeURIComponent(h.state.user.memberNo)}`); expect(new URL(result.link).searchParams.get("ref")).toBe(h.state.user.memberNo); expect(h.db.updateUserProfile).toHaveBeenCalledWith(7, { referralCode: h.state.user.memberNo }); expect(h.forbidden).not.toHaveBeenCalled(); });
  it("無推薦碼不能產生無ref的假成功分享", async () => { const h = fixture(); h.state.user.memberNo = ""; h.state.user.referralCode = ""; await expect(h.caller.getShareLink({ origin: "https://run-piggy.com" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); });
  it("既有密碼註冊沿分享URL的ref自動綁定推薦人且不碰分潤錢包", async () => { const h = fixture(); const url = await h.caller.getShareLink({ origin: "https://run-piggy.com" }); const refCode = new URL(url.link).searchParams.get("ref")!; h.state.rows.push([]); await expect(h.registration.register({ email: "new@example.test", password: "OFFLINE_PASSWORD", refCode })).resolves.toMatchObject({ success: true }); expect(h.db.getUserByReferralCode).toHaveBeenCalledWith(refCode); expect(h.db.updateUserProfile).toHaveBeenCalledWith(7, { referrerId: 9 }); expect(h.state.user.referrerId).toBe(9); expect(h.sdk.createSessionToken).toHaveBeenCalledTimes(1); expect(h.forbidden).not.toHaveBeenCalled(); });
  it.each(["bound", "self"])("既有註冊%s安全條件仍不改綁", async mode => { const h = fixture(); if (mode === "bound") h.state.user.referrerId = 88; else h.state.referrer.id = 7; h.state.rows.push([]); await h.registration.register({ email: "new@example.test", password: "OFFLINE_PASSWORD", refCode: "RP009" }); expect(h.db.updateUserProfile).not.toHaveBeenCalled(); expect(h.forbidden).not.toHaveBeenCalled(); });
  it("既有帳號重註冊不觸及推薦綁定或登入session", async () => { const h = fixture(); h.state.rows.push([{ id: 7 }]); await expect(h.registration.register({ email: "existing@example.test", password: "OFFLINE_PASSWORD", refCode: "RP009" })).rejects.toMatchObject({ code: "CONFLICT" }); expect(h.db.updateUserProfile).not.toHaveBeenCalled(); expect(h.sdk.createSessionToken).not.toHaveBeenCalled(); });
  it.each(["bound", "self"])("useCode %s仍拒絕且無財務副作用", async mode => { const h = fixture(); if (mode === "bound") h.state.user.referrerId = 9; else h.state.rows.push([h.state.user]); await expect(h.caller.useCode({ code: "RP007" })).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(h.db.updateUserProfile).not.toHaveBeenCalled(); expect(h.forbidden).not.toHaveBeenCalled(); });
  it("首頁既有ref擷取及密碼／LINE參數傳遞保持不改寫auth", () => { const home = readFileSync(resolve(root, "client/src/pages/Home.tsx"), "utf8"); expect(home).toContain('params.get("ref")'); expect(home).toContain('localStorage.setItem("pendingRefCode", refCode)'); expect(home).toMatch(/registerMut\.mutateAsync\(\{ email, password, name: name \|\| undefined, refCode\s*,?\s*\}\)/); expect(home).toContain('{ origin: window.location.origin, refCode }'); });
});

describe("V403 推薦依既有Bearer上下文辨識本人，未改寫登入安全", () => {
  function contextFixture(member: any = { id: 7, isActive: true }) {
    const sdk = { authenticateRequest: vi.fn(async () => ({ id: 99, isActive: true })) };
    const verifyAppAccessToken = vi.fn(async () => ({ userId: 7, openId: "OFFLINE_MEMBER" }));
    const getUserByOpenId = vi.fn(async () => member);
    const context = load("server/_core/context.ts", { "@trpc/server": { TRPCError }, "./sdk": { sdk }, "./appJwt": { verifyAppAccessToken }, "../db": { getUserByOpenId } });
    return { context, verifyAppAccessToken, getUserByOpenId };
  }
  it("有效App身分覆蓋殘留網站cookie，推薦資料不查cookie會員", async () => { const h = contextFixture(); const result = await h.context.createContext({ req: { headers: { authorization: "Bearer OFFLINE_FIXTURE" } }, res: {} }); expect(result.user.id).toBe(7); expect(h.getUserByOpenId).toHaveBeenCalledWith("OFFLINE_MEMBER"); });
  it.each([{ id: 7, isActive: false }, { id: 88, isActive: true }, null])("停用／錯配／不存在會員不能繼承cookie身分 %j", async member => { const h = contextFixture(member); await expect(h.context.createContext({ req: { headers: { authorization: "Bearer OFFLINE_FIXTURE" } }, res: {} })).rejects.toMatchObject({ code: "UNAUTHORIZED" }); });
});
