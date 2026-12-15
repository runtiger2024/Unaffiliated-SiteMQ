import { trustedV414OperationRejection } from "./services/v414OperationRejection";
import * as rewardMath from "./services/referralRewardPoints";
import * as ordinaryPolicy from "./services/ordinaryReferralPolicy";
import { ambassadorApplicationActive } from "./services/piggyCoinsRules";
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

function coinProfile(code: string, binding: any = null) {
 const forbidden=vi.fn(()=>{throw Error("COIN_MUTATION_FORBIDDEN");});
 const tx={execute:vi.fn(async(raw:orm.SQL)=>{const q=new PgDialect().sqlToQuery(raw);if(!/^SELECT/.test(q.sql.trim()))return forbidden();if(q.sql.includes('FROM users')){expect(q.params).toContain(9);return {rows:[{memberNo:code,referralCode:"OLD009",referrerId:88,createdAt:"2026-01-01T00:00:00Z"}]};}if(q.sql.includes('FROM piggy_coin_profiles'))return {rows:[]};if(q.sql.includes('FROM piggy_coin_bindings'))return {rows:binding?[binding]:[]};throw Error(q.sql);})};
 const rules={enabled:false,effectiveAt:null,ambassador:{enabled:false,effectiveAt:null}};
 const mod=load("server/services/piggyCoins.ts",{
  "./piggyCoinsNewcomer":{},"drizzle-orm":orm,"node:crypto":{},"./piggyCoinsDailyBudget":{},"../db":{getDb:forbidden},"./adminPermissionMatrix":{},"./piggyCoinsFunding":{},"./piggyCoinsRules":{readPiggyCoinRulesTx:vi.fn(async()=>rules),ambassadorApplicationActive,coinIso:(v:any)=>new Date(v).toISOString()},"../_core/env":{ENV:{appUrl:"https://run-piggy.com/configured?discard=1#discard"}},"./piggyCoins/ranking":{}
  ,"./piggyCoinsAdminRead":{readCoinReferralSourcesTx:forbidden}
  ,"./piggyCoinsAdminAdjust":{readCoinAdminAccountsTx:forbidden,readCoinAdminAccountTx:forbidden,adminAdjustPiggyCoinsTx:forbidden}
 });
 return {read:()=>mod.piggyCoinsQueryTx(tx,9,"referralProfile"),tx,forbidden};
}
describe("目前小豬幣service產生邀請URL及原註冊來源",()=>{
 it("指向實際存在首頁ref入口且不改寫會員碼或原binding",async()=>{const binding={mode:"ORDINARY",referred_at:"2026-01-02T00:00:00Z"};const c=coinProfile("RP009",binding);const result=await c.read();expect(result.shareUrl).toBe("https://run-piggy.com/?ref=RP009");expect(result.code).toBe("RP009");expect(result.binding).toEqual({mode:"ORDINARY",referredAt:"2026-01-02T00:00:00.000Z"});expect(c.forbidden).not.toHaveBeenCalled();expect(c.tx.execute).toHaveBeenCalledTimes(3);});
 it("產生URL解碼後完整保留原會員碼",async()=>{const code="RP+&/?中文#",c=coinProfile(code);const result=await c.read();expect(new URL(result.shareUrl).pathname).toBe("/");expect(new URL(result.shareUrl).searchParams.get("ref")).toBe(code);expect(c.forbidden).not.toHaveBeenCalled();});
 it("App service URL的ref交原註冊router仍綁原推薦人，無金融發放",async()=>{const c=coinProfile("RP009"),result=await c.read(),h=fixture();const refCode=new URL(result.shareUrl).searchParams.get("ref")!;h.state.rows.push([]);await expect(h.registration.register({email:"new@example.test",password:"OFFLINE_PASSWORD",refCode})).resolves.toMatchObject({success:true});expect(h.db.getUserByReferralCode).toHaveBeenCalledWith("RP009");expect(h.db.updateUserProfile).toHaveBeenCalledOnce();expect(h.db.updateUserProfile).toHaveBeenCalledWith(7,{referrerId:9});expect(h.forbidden).not.toHaveBeenCalled();expect(c.forbidden).not.toHaveBeenCalled();});
 it.each(["bound","self"])("新URL不繞過原註冊%s守衛",async mode=>{const c=coinProfile("RP009"),result=await c.read(),h=fixture();if(mode==="bound")h.state.user.referrerId=88;else h.state.referrer.id=7;h.state.rows.push([]);await h.registration.register({email:"new@example.test",password:"OFFLINE_PASSWORD",refCode:new URL(result.shareUrl).searchParams.get("ref")!});expect(h.db.updateUserProfile).not.toHaveBeenCalled();expect(h.forbidden).not.toHaveBeenCalled();});
});
