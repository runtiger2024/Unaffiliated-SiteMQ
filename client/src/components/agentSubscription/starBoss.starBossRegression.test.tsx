import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { starBossText, starBossFeatureLabel, starBossQualification, referralQualificationNotice } from '@/lib/starBossPresentation';
import { RewardSummary, SubscriptionHeader, PurchaseSummary } from './Presentation';
import { MemberSummaryContent } from './MemberSummary';
import { purchaseInput, memberPointsNotice } from './model';
import { canApply } from './rewardsModel';
vi.mock('wouter', () => ({ Link: ({href,children,...p}: any) => <a href={href} {...p}>{children}</a> }));
const checkedAt='2031-06-01T12:00:00.000Z';
const evidence={businessCapability:'AGENT_SUBSCRIPTION',state:'ACTIVE',timeZone:'Asia/Taipei',checkedAt,activePeriod:{purchaseId:42,startAt:checkedAt,endAt:'2032-06-01T12:00:00.000Z'}};
const status=()=>({...evidence,periods:[evidence.activePeriod],configRevision:7,minimumPoints:1000,settlementPolicy:'B_ELIGIBLE_SOURCES',rewardPoints:{availablePoints:5000,withdrawablePoints:1200,frozenPoints:300,sources:null},capabilities:{canPurchase:true,canSubmitProof:true,canWithdraw:false,blockers:[]},message:'代理資格與帳本結果以真證據為準'} as any);
const plans={configRevision:7,termsVersion:'canonical-agent-v7',termsText:'代理年費條款原文',currency:'TWD',plans:[{code:'YEARLY',months:12,moneyCents:360000}],capabilities:{canPurchase:true,canSubmitProof:true,canWithdraw:false,blockers:[]},message:''} as any;
describe('star boss real status evidence, canonical immutability and safety',()=>{
 it('server period start is inclusive and end exclusive; device clock irrelevant',()=>{vi.useFakeTimers();vi.setSystemTime(new Date('1999-01-01'));expect(starBossQualification(evidence).active).toBe(true);expect(starBossQualification({...evidence,checkedAt:evidence.activePeriod.endAt}).active).toBe(false);expect(starBossQualification({...evidence,checkedAt:'2031-06-01T11:59:59.999Z'}).active).toBe(false);vi.useRealTimers();});
 it.each([null,undefined,{role:'agent'},{...evidence,state:'UNAVAILABLE'},{...evidence,state:'EXPIRED'},{...evidence,activePeriod:null},{...evidence,checkedAt:'invalid'},{...evidence,activePeriod:{...evidence.activePeriod,purchaseId:0}},{...evidence,businessCapability:'other'},{...evidence,timeZone:'UTC'},{...evidence,activePeriod:{...evidence.activePeriod,startAt:evidence.activePeriod.endAt}}])('unknown/expired/malformed fail closed %j', v=>expect(starBossQualification(v as any).active).toBe(false));
 it('current business name mapping never renames legal/proxy/authorized text or internal keys',()=>{expect(starBossText('成為當代理・代理年費・代理積分・代理提現')).toBe('成為星星老闆・星星老闆年費・星星老闆積分・星星老闆提現');expect(starBossText('法定代理人／授權代理／網路代理伺服器／物流代理服務／agent_subscription')).toBe('法定代理人／授權代理／網路代理伺服器／物流代理服務／agent_subscription');expect(starBossFeatureLabel('agentSubscriptionEnabled','old')).toBe('成為星星老闆');expect(starBossFeatureLabel('agentLeaderboardEnabled','old')).toBe('星星老闆排行榜');expect(starBossFeatureLabel('agentWithdrawalEnabled','old')).toBe('星星老闆提現');});
 it('ordinary members may earn freight points, but ordinary/history points never become withdrawable; active cash remains new-source/manual-review conditional',()=>{
  for(const value of [null,{...evidence,state:'INACTIVE'},{...evidence,state:'EXPIRED'},{...evidence,state:'UNAVAILABLE'},{...evidence,activePeriod:null},{...evidence,checkedAt:evidence.activePeriod.endAt}]){
   const notice=referralQualificationNotice(value);
   expect(notice).toContain('一般會員也可邀請好友賺積分折運費');
   expect(notice).toContain('提現須有有效星星老闆資格，且限有效期間的新推薦回饋');
   expect(notice).toContain('一般會員期間及歷史積分不轉為可提現積分');
   expect(notice).not.toContain('普通會員推薦不給新積分');
   expect(notice).not.toContain('星星老闆資格有效；');
  }
  const notice=referralQualificationNotice(evidence);
  expect(notice).toContain('星星老闆資格有效');
  expect(notice).toContain('有效期間的新推薦回饋可依規則申請提現');
  expect(notice).toContain('仍需本人資料及人工審核');
  expect(notice).not.toContain('全部積分可提現');
 });
 it('actual member summary uses true evidence, not historical period or balances; B amounts retained',()=>{const html=renderToStaticMarkup(<MemberSummaryContent agentEnabled pointsEnabled status={status()}/>);expect(html).toContain('會員積分與星星老闆');expect(html).toContain('星星老闆資格有效');expect(html).toContain('1,200 點');const bad={...status(),activePeriod:null};expect(renderToStaticMarkup(<MemberSummaryContent agentEnabled pointsEnabled status={bad}/>)).toContain('資格待確認');expect(renderToStaticMarkup(<MemberSummaryContent agentEnabled pointsEnabled status={{...status(),settlementPolicy:'A_ALL_AVAILABLE'}}/>)).not.toContain('1,200 點');});
 it('read-only terms mapping never mutates accepted version, DTO or canonical purchase payload',()=>{const p={id:41,userId:101,revision:0,status:'AWAITING_PROOF',snapshot:{...plans.plans[0],planCode:'YEARLY',currency:'TWD',configRevision:7,termsVersion:plans.termsVersion,termsText:plans.termsText,minimumPoints:1000,commissionBps:100,settlementPolicy:'B_ELIGIBLE_SOURCES',cashEligibilityPolicy:'NOT_READY'},createdAt:checkedAt,submittedAt:null,reviewedAt:null,proofEventId:null,customerReason:null,period:null} as any;const before=JSON.stringify(p);const html=renderToStaticMarkup(<PurchaseSummary purchase={p}/>);expect(html).toContain('星星老闆年費條款原文');expect(JSON.stringify(p)).toBe(before);expect(p.snapshot.termsText).toBe('代理年費條款原文');expect(purchaseInput(plans,'YEARLY',true,'canonical_agent_operation_001')).toEqual({operationKey:'canonical_agent_operation_001',expectedRevision:7,planCode:'YEARLY',expectedMoneyCents:360000,acceptedTermsVersion:'canonical-agent-v7',paymentMethod:'BANK_TRANSFER'});});
 it('actual subscription header/status contains new name but no old business label',()=>{const html=renderToStaticMarkup(<><SubscriptionHeader/><RewardSummary status={status()}/></>);expect(html).toContain('星星老闆年費 NT$3,600');expect(html).not.toContain('代理資格');expect(html).toContain('到期前取得可提領來源');expect(memberPointsNotice).toContain('20%');expect(memberPointsNotice).toContain('到期不沒收積分');expect(memberPointsNotice).toContain('3,600 點');});
 it('withdrawal requires current genuine period, original server permission and source balance',()=>{const s={state:'READY',checkedAt,activePeriod:evidence.activePeriod,canWithdraw:true,minimumPointQty:1000,balances:{withdrawablePointQty:1200}} as any;expect(canApply(s,'1000')).toBe(true);for(const bad of [{...s,canWithdraw:false},{...s,activePeriod:null},{...s,checkedAt:evidence.activePeriod.endAt},{...s,checkedAt:'invalid'},{...s,state:'UNAVAILABLE'}])expect(canApply(bad,'1000')).toBe(false);expect(canApply(s,'1201')).toBe(false);expect(canApply(s,'999')).toBe(false);expect(canApply(s,'1000.5')).toBe(false);});
 it('LINE visible labels changed but internal event keys, routes, predicate and fingerprint preserved',()=>{const read=(p:string)=>readFileSync(`${process.cwd()}/${p}`,'utf8');const push=read('server/linePush.ts'),manager=read('server/services/agentSubscriptionNotifications.ts');expect(push).toContain('agent_application_admin: "星星老闆年費申請通知（管理員）"');expect(push).toContain('agent_payment_proof_admin: "星星老闆銀行費用憑證待審通知（管理員）"');expect(manager).toContain("'星星老闆年費申請（管理員）'");expect(manager).toContain("'/admin/agent-subscriptions'");expect(manager).toContain("sql`u.role = 'admin'`");expect(manager).toContain("createHash('sha256').update(JSON.stringify(normalized))");});
});
