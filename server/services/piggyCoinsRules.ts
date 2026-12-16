import { sql } from "drizzle-orm";
import { z } from "zod";
import { coinFail, type PiggyCoinTx } from "./piggyCoinsFunding";
export const activitySchema = z.object({ id:z.string().regex(/^[a-z][a-z0-9_]{1,63}$/),title:z.string().min(1).max(100),coins:z.number().int().min(1).max(100000),periods:z.number().int().min(1).max(12),enabled:z.boolean(),verifiedEvent:z.string().max(100).nullable(),platform:z.enum(["threads","xiaohongshu","tiktok","manual"]) });
export type CoinActivity = z.infer<typeof activitySchema>;
export const defaultCoinActivities:CoinActivity[] = [
 {id:"threads_post",title:"Threads 貼文",coins:1000,periods:3,enabled:true,verifiedEvent:"ADMIN_EXTERNAL_POST_VERIFIED",platform:"threads"},
 {id:"xiaohongshu_post",title:"小紅書貼文",coins:1000,periods:6,enabled:true,verifiedEvent:"ADMIN_EXTERNAL_POST_VERIFIED",platform:"xiaohongshu"},
 {id:"tiktok_follow",title:"TikTok 關注核驗",coins:500,periods:1,enabled:false,verifiedEvent:null,platform:"tiktok"},
 {id:"threads_follow",title:"Threads 關注核驗",coins:100,periods:1,enabled:false,verifiedEvent:null,platform:"threads"},
 {id:"academy",title:"物流學堂完成",coins:2100,periods:1,enabled:false,verifiedEvent:null,platform:"manual"},
 {id:"new_post",title:"新貼文互動",coins:100,periods:1,enabled:false,verifiedEvent:null,platform:"manual"},
 {id:"answer",title:"回答問題（上限50）",coins:50,periods:1,enabled:false,verifiedEvent:null,platform:"manual"},
 {id:"first_blindbox",title:"首次盲盒核實事件",coins:300,periods:1,enabled:false,verifiedEvent:null,platform:"manual"},
 {id:"first_proxy",title:"首次代購核實事件",coins:500,periods:1,enabled:false,verifiedEvent:null,platform:"manual"},
];
export const catalogSchema=z.object({id:z.string().regex(/^[a-z0-9_-]{2,64}$/),title:z.string().min(1).max(100),kind:z.enum(["VOUCHER","SHIPPING_DISCOUNT","MANUAL_ITEM"]),costCoins:z.number().int().min(1).max(1000000),stock:z.number().int().min(0).max(1000000),enabled:z.boolean(),fulfillment:z.enum(["CHECKOUT","MANUAL"]),benefit:z.object({moneyCents:z.number().int().positive().max(10000000).optional(),discountPercent:z.number().int().min(1).max(99).optional(),scope:z.enum(["shipment","mall"]).optional(),description:z.string().max(300).optional()})});
export const coinPolicyActivationSchema=z.object({enabled:z.boolean(),effectiveAt:z.string().datetime({offset:true}).nullable()}).strict();
export const ambassadorPolicySchema=coinPolicyActivationSchema;
export const saveCoinRulesSchema=z.object({requestId:z.string().min(8).max(128),expectedRevision:z.number().int().positive(),enabled:z.boolean(),effectiveAt:z.string().datetime().nullable(),ambassador:ambassadorPolicySchema.optional(),dailyRewards:coinPolicyActivationSchema.optional(),newcomerVouchers:coinPolicyActivationSchema.optional(),activities:z.array(activitySchema).max(30).optional(),shop:z.array(catalogSchema).max(50).optional()});
/** Independent activation dates cannot replace an already recorded policy boundary. */
export function validateCoinPolicyActivation(next:z.infer<typeof coinPolicyActivationSchema>,previous:{effectiveAt?:string|null}|null|undefined,prefix:string,now=Date.now()) {
 if(next.enabled&&!next.effectiveAt)return coinFail(`${prefix}_EFFECTIVE_AT_REQUIRED`);
 if(previous?.effectiveAt&&(!next.effectiveAt||Date.parse(next.effectiveAt)!==Date.parse(previous.effectiveAt)))return coinFail(`${prefix}_EFFECTIVE_AT_IMMUTABLE`);
 if(!previous?.effectiveAt&&next.effectiveAt&&Date.parse(next.effectiveAt)<now)return coinFail(`${prefix}_NO_RETROACTIVE_EFFECT`);
 return {...next,effectiveAt:previous?.effectiveAt??(next.effectiveAt?new Date(next.effectiveAt).toISOString():null)};
}
export async function readPiggyCoinRulesTx(tx:PiggyCoinTx) {
 const r=(await tx.execute(sql`SELECT * FROM piggy_coin_policy WHERE id=1 FOR SHARE`)).rows[0]; if(!r)return coinFail("COIN_SCHEMA_REQUIRED");
 const activities=(r.config?.activities??defaultCoinActivities).map((a:unknown)=>activitySchema.parse(a));
 return {revision:Number(r.revision),enabled:r.enabled===true,effectiveAt:r.effective_at?new Date(r.effective_at).toISOString():null,ordinaryFirstThree:[200,300,500],ambassadorFirstThree:[400,600,1000],ambassadorLaunchCoins:10000,ambassador:{version:1,enabled:r.config?.ambassador?.version===1?r.config.ambassador.enabled===true:r.enabled===true,effectiveAt:r.config?.ambassador?.version===1?r.config.ambassador.effectiveAt??null:r.effective_at?new Date(r.effective_at).toISOString():null,launchCoins:10000,periods:1,minimumWordCount:500,minimumDurationSeconds:180,platform:"manual",verifiedEvent:"ADMIN_AMBASSADOR_VERIFIED",allowedPlatforms:["pixnet","youtube","tiktok","xiaohongshu"]},dailyRewards:r.config?.dailyRewards?.version===2?{version:2,enabled:r.config.dailyRewards.enabled!==false,effectiveAt:r.config.dailyRewards.effectiveAt??null,generalSelfBps:0,businessSelfBps:50,ordinaryReferralBps:50,highReferralBps:100,ordinaryReferralCaps:[200,300,500],highReferralCaps:[400,600,1000],budgetBps:300,ntdToCoins:10,rounding:"FLOOR_COINS",qualificationCombination:"MAX_NOT_MULTIPLY",leaderboardMultiplier:false,newcomerVouchersIndependent:true,ambassadorLaunchIndependent:true}:null,newcomer:{withinHours:24,coins:500,shippingDiscountPercent:90,voucherMoneyCents:10000,voucherCount:5,...(r.config?.newcomerVouchers?{registrationVouchers:{...r.config.newcomerVouchers,enabled:r.config.newcomerVouchers.enabled!==false,effectiveAt:r.config.newcomerVouchers.effectiveAt??null},registrationRequiredOnly:true,maxVouchersPerOrder:1,orderKinds:["shipment","mall"],minimumSpendCents:0,expiresAt:null}: {})},activities,cashWithdrawalEnabled:false as const};
}
export async function requireActivePiggyRulesTx(tx:PiggyCoinTx) {const r=await readPiggyCoinRulesTx(tx); if(!r.enabled||!r.effectiveAt||Date.parse(r.effectiveAt)>Date.now())return coinFail("COIN_POLICY_NOT_ACTIVE");return r;}
export function ambassadorApplicationActive(rules:{ambassador:{enabled:boolean;effectiveAt:string|null}},now=Date.now()) {const p=rules.ambassador;return p.enabled&&!!p.effectiveAt&&Number.isFinite(Date.parse(p.effectiveAt))&&Date.parse(p.effectiveAt)<=now;}
export async function requireActiveAmbassadorRulesTx(tx:PiggyCoinTx) {const r=await readPiggyCoinRulesTx(tx);if(!ambassadorApplicationActive(r))return coinFail("COIN_AMBASSADOR_POLICY_NOT_ACTIVE");return r;}
/** Parser only. NEVER performs HTTP, DNS, redirects, oEmbed, URL preview, or SSRF-prone fetches. */
export function normalizePiggyPostUrl(raw:string,platform?:string):string {
 let u:URL;try{u=new URL(raw);}catch{return coinFail("COIN_POST_URL_INVALID","BAD_REQUEST");}
 if(u.protocol!=="https:"||u.username||u.password||u.port||raw.length>600)return coinFail("COIN_POST_URL_NOT_ALLOWED","BAD_REQUEST");
 const host=u.hostname.toLowerCase().replace(/^www\./,""); let canonical:string|null=null,kind:string|null=null;
 let m:RegExpMatchArray|null;
 if(["threads.net","threads.com"].includes(host)&&(m=u.pathname.match(/^\/@([A-Za-z0-9_.]+)\/post\/([A-Za-z0-9_-]+)\/?$/))){canonical=`https://www.threads.net/@${m[1].toLowerCase()}/post/${m[2]}`;kind="threads";}
 else if(host==="xiaohongshu.com"&&(m=u.pathname.match(/^\/(?:explore|discovery\/item)\/([a-fA-F0-9]{24})\/?$/))){canonical=`https://www.xiaohongshu.com/explore/${m[1].toLowerCase()}`;kind="xiaohongshu";}
 else if(host==="tiktok.com"&&(m=u.pathname.match(/^\/@([A-Za-z0-9_.]+)(?:\/video\/(\d+))?\/?$/))){canonical=`https://www.tiktok.com/@${m[1].toLowerCase()}${m[2]?`/video/${m[2]}`:""}`;kind="tiktok";}
 else if(host==="youtube.com"&&(m=u.pathname.match(/^\/watch\/?$/))&&/^[A-Za-z0-9_-]{11}$/.test(u.searchParams.get("v")??"")){canonical=`https://www.youtube.com/watch?v=${u.searchParams.get("v")}`;kind="youtube";}
 else if(host==="youtu.be"&&(m=u.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/))){canonical=`https://www.youtube.com/watch?v=${m[1]}`;kind="youtube";}
 else if(/^[a-z0-9-]+\.pixnet\.net$/.test(host)&&(m=u.pathname.match(/^\/blog\/post\/(\d+)(?:-[^/]*)?\/?$/))){canonical=`https://${host}/blog/post/${m[1]}`;kind="pixnet";}
 if(!canonical||(platform&&platform!=="manual"&&kind!==platform))return coinFail("COIN_SUPPORTED_CANONICAL_PLATFORM_URL_REQUIRED","BAD_REQUEST");
 return canonical;
}
export const coinIso=(v:unknown)=>v?new Date(v as any).toISOString():null;
export function coinSubmissionDto(r:any){return {id:r.id,activityId:r.activity_id,status:r.status,url:r.canonical_url,coins:Number(r.coins),periods:Number(r.periods),periodsPaid:Number(r.periods_paid),nextDueAt:coinIso(r.next_due_at),lastPaidAt:coinIso(r.last_paid_at),createdAt:coinIso(r.created_at),evidence:r.evidence,verificationEvidence:r.verification_evidence??null,userId:Number(r.user_id),phrase:r.activity_id==="ambassador_launch"?r.details?.phrase??null:null,wordCount:r.details?.wordCount??null,durationSeconds:r.details?.durationSeconds??null};}
