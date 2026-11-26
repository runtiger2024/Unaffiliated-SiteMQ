import { describe, expect, it } from 'vitest';
import { agentMasterEntryPatch, DEFAULT_NEW_CLIENT_FEATURES, NEW_CLIENT_FEATURES, readNewClientFeatures, memberFeaturePathAllowed } from '../shared/newClientFeatures';
import { parseAgentStage, stageBlockers } from './services/agentSubscriptionRules';
const prep = { agentSubscriptionsEnabled: true, agentSubscriptionFinancialStageApproved: true, agentSubscriptionSchemaVersion: 1, agentRewardsEnabled: true, agentRewardFinancialStageApproved: true, agentRewardsSchemaVersion: 1, agentRewardBusinessBridgeApproved: true, agentLeaderboardEnabled: true, agentWithdrawalEnabled: true };
describe('sole star boss master, literal and fail closed', () => {
  it.each([undefined, false, 'true', 1, null])('master %j hides all three despite every prep and child true', master => {
    const raw = { ...prep, agentSubscriptionEnabled: master, inviteCampaignEnabled: true };
    const flags = readNewClientFeatures({ value: JSON.stringify(raw) });
    expect(flags).toMatchObject({ agentSubscriptionEnabled: false, agentLeaderboardEnabled: false, agentWithdrawalEnabled: false, inviteCampaignEnabled: true });
    for (const path of ['/dashboard/agent-subscription', '/dashboard/agent-rewards', '/dashboard/private-verification']) expect(memberFeaturePathAllowed(path, raw)).toBe(false);
    expect(stageBlockers(parseAgentStage(raw))).toContain('SUBSCRIPTIONS_DISABLED');
  });
  it('one admin master action patches exactly three entries and never alters approvals/points/wallet/legacy sharing', () => {
    const old = { ...prep, agentSubscriptionEnabled: false, pointsEnabled: false, transferEnabled: false, walletEnabled: false, member_config: { enableReferral: false } };
    const patch = agentMasterEntryPatch(true);
    expect(Object.keys(patch)).toEqual(['agentSubscriptionEnabled', 'agentLeaderboardEnabled', 'agentWithdrawalEnabled']);
    const changed = { ...old, ...patch };
    expect(readNewClientFeatures(changed)).toMatchObject(patch);
    expect(changed).toMatchObject({ pointsEnabled: false, transferEnabled: false, walletEnabled: false, member_config: { enableReferral: false } });
    expect(parseAgentStage(changed).subscriptionsEnabled).toBe(true);
    expect(readNewClientFeatures({ ...changed, agentLeaderboardEnabled: false })).toMatchObject({ agentSubscriptionEnabled: true, agentLeaderboardEnabled: false, agentWithdrawalEnabled: true });
    expect(agentMasterEntryPatch(false)).toEqual({ agentSubscriptionEnabled: false, agentLeaderboardEnabled: false, agentWithdrawalEnabled: false });
    expect(() => agentMasterEntryPatch('true' as never)).toThrow();
  });
  it('master alone never fabricates financial/schema readiness or legacy plural alias', () => {
    expect(stageBlockers(parseAgentStage({ agentSubscriptionEnabled: true }))).toEqual(['FINANCIAL_STAGE_NOT_APPROVED', 'SCHEMA_NOT_APPLIED']);
    expect(parseAgentStage({ ...prep, agentSubscriptionsEnabled: true }).subscriptionsEnabled).toBe(false);
    expect(parseAgentStage({ ...prep, agentSubscriptionsEnabled: false, agentSubscriptionEnabled: true }).subscriptionsEnabled).toBe(true);
    for (const value of [undefined, null, {}, 'invalid']) expect(readNewClientFeatures(value)).toEqual(DEFAULT_NEW_CLIENT_FEATURES);
    expect(NEW_CLIENT_FEATURES.every(({ key }) => DEFAULT_NEW_CLIENT_FEATURES[key] === false)).toBe(true);
  });
});
