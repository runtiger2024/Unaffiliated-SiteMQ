import { describe, expect, it } from 'vitest';
import { getTableName } from 'drizzle-orm';
import { appRouter } from './routers';
import * as schema from '../drizzle/schema';

/** Composition checks are not a replacement for authenticated HTTP/PG acceptance. */
describe('業務模組主層組合', () => {
 it('registers actual new domain procedures on the application router', () => {
  const names = Object.keys(appRouter._def.procedures);
  for (const name of ['piggyCoins.summary','piggyCoins.rules','piggyCoins.activities','piggyCoins.task','piggyCoins.ledger','piggyCoins.referralProfile','piggyCoins.bind','piggyCoins.adminSaveRules','businessMembership.publicConfig','businessMembership.myStatus','businessMembership.createApplication','proofTracking.pending','proofTracking.receipt','proofTracking.mark','mall.deductionQuote','mall.deductionConfirm','mall.deductionReceipt']) expect(names, name).toContain(name);
  expect(names.some(name => /^piggyCoins\.(?:award|mint|awardReferral)$/.test(name))).toBe(false);
 });
 it('exports the new coin tables from the canonical Drizzle registry without renaming old tables', () => {
  expect(getTableName(schema.users)).toBe('users');
  expect(getTableName(schema.shipments)).toBe('shipments');
  expect(getTableName(schema.piggyCoinAccounts)).toBe('piggy_coin_accounts');
  expect(getTableName(schema.piggyCoinLedger)).toBe('piggy_coin_ledger');
  expect(getTableName(schema.piggyCoinInventory)).toBe('piggy_coin_inventory');
 });
 for (const domain of ['piggyCoins','businessMembership','proofTracking'] as const) {
  it(`rejects anonymous ${domain} private data before database access`, async () => {
   const caller = appRouter.createCaller({ user:null, req:{headers:{}}, res:{} } as any);
   const run = domain === 'piggyCoins' ? () => caller.piggyCoins.summary() : domain === 'businessMembership' ? () => caller.businessMembership.myStatus() : () => caller.proofTracking.pending({afterId:0,limit:50});
   await expect(run()).rejects.toMatchObject({code:'UNAUTHORIZED'});
  });
 }
});
