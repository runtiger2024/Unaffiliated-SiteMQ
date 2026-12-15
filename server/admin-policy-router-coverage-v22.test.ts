import { describe, expect, it } from 'vitest';
import { appRouter } from './routers';
const adminApis = Object.keys(appRouter._def.procedures).filter(api => api.startsWith('admin.'));
const policyApis = ['piggyCoins.adminSaveRules', 'piggyCoins.adminReview', 'piggyCoins.adminVerifyDue', 'businessMembership.adminConfig', 'businessMembership.saveConfig', 'businessMembership.adminApplications', 'businessMembership.review', 'businessMembership.adminLifecycle', 'businessMembership.disable', 'businessMembership.adminRequestRefund', 'businessMembership.reviewRefund', 'businessMembership.recordRefundBankEvidence', 'businessMembership.completeRefund', 'businessMembership.lifecycleReceipt'];
const caller: any = appRouter.createCaller({ user: null, req: { headers: {} }, res: {} } as any);
function invoke(api: string) { let fn = caller; for (const key of api.split('.')) fn = fn[key]; return fn({}); }
describe('current runtime management registration and anonymous gate only', () => {
  it('all policy sources remain real runtime procedures', () => { for (const api of policyApis) expect(Object.keys(appRouter._def.procedures)).toContain(api); });
  it.each(adminApis)('%s denies anonymously before DB/provider', async api => { await expect(invoke(api)).rejects.toMatchObject({ code: 'FORBIDDEN' }); });
  it.each(policyApis)('%s denies anonymously before service authorization', async api => { await expect(invoke(api)).rejects.toMatchObject({ code: 'UNAUTHORIZED' }); });
});
