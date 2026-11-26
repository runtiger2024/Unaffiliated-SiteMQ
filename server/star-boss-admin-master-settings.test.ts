import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { agentMasterEntryPatch, readNewClientFeatures } from '../shared/newClientFeatures';
const settings = readFileSync(new URL('../client/src/pages/admin/AdminSettings.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../client/src/App.tsx', import.meta.url), 'utf8');
const rewards = readFileSync(new URL('../client/src/pages/admin/AdminAgentRewards.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('AdminSettings.tsx', settings, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function attribute(name: string, predicate: (text: string) => boolean): string {
  let found: string | undefined;
  function visit(node: ts.Node) { if (ts.isJsxAttribute(node) && node.name.getText(ast) === name && predicate(node.getText(ast))) found = node.initializer && ts.isJsxExpression(node.initializer) ? node.initializer.expression?.getText(ast) : undefined; ts.forEachChild(node, visit); }
  visit(ast); if (!found) throw Error('Actual feature switch attribute not found: ' + name); return found;
}
describe('actual admin master switch source wiring and truthful legacy rules', () => {
  it('actual switch callback delegates only explicit three-entry patch and preserves all preparatory values', () => {
    const expression = attribute('onCheckedChange', text => text.includes('agentMasterEntryPatch'));
    const js = ts.transpile(`const callback = ${expression};`, { target: ts.ScriptTarget.ES2022 });
    const initial = { agentSubscriptionEnabled: false, agentLeaderboardEnabled: false, agentWithdrawalEnabled: false, agentRewardFinancialStageApproved: true, agentRewardsSchemaVersion: 1, agentRewardBusinessBridgeApproved: true, pointsEnabled: false, transferEnabled: false, walletEnabled: false };
    let actual = { ...initial };
    const callback = new Function('setFeatureConfig', 'agentMasterEntryPatch', 'key', 'featureSettingsReady', 'featureBusy', 'featureWriteLock', 'setMasterAction', js + ';return callback;')((update: (old: typeof initial) => typeof initial) => { actual = update(actual); }, agentMasterEntryPatch, 'agentSubscriptionEnabled', true, false, { current: false }, () => {});
    callback(true); expect(actual).toEqual({ ...initial, ...agentMasterEntryPatch(true) });
    expect(readNewClientFeatures(actual)).toMatchObject(agentMasterEntryPatch(true));
    callback(false); expect(actual).toEqual({ ...initial, ...agentMasterEntryPatch(false) });
  });
  it('actual switch callback cannot create master action when unloaded, busy, saving or stringtrue', () => {
    const expression = attribute('onCheckedChange', text => text.includes('agentMasterEntryPatch'));
    const js = ts.transpile(`const callback = ${expression};`, { target: ts.ScriptTarget.ES2022 });
    for (const [ready, busy, locked, value] of [[false, false, false, true], [true, true, false, true], [true, false, true, true], [true, false, false, 'true']] as const) {
      let updates = 0, actions = 0;
      const callback = new Function('setFeatureConfig', 'agentMasterEntryPatch', 'key', 'featureSettingsReady', 'featureBusy', 'featureWriteLock', 'setMasterAction', js + ';return callback;')(() => { updates++; }, agentMasterEntryPatch, 'agentSubscriptionEnabled', ready, busy, { current: locked }, () => { actions++; });
      callback(value); expect(updates).toBe(0); expect(actions).toBe(0);
    }
  });
  it('actual dedicated save expression excludes readiness and original financial flags; server couples points only to explicit activation', () => {
    const expression = attribute('onClick', text => text.includes('saveNewFeatureSettings'));
    expect(expression).toBe('saveNewFeatureSettings');
    expect(settings).toContain('utils.client.admin.settings.saveStarBossFeatures.mutate(input)');
    expect(expression).not.toContain('financial'); expect(expression).not.toContain('pointsEnabled'); expect(expression).not.toContain('enableReferral');
    const disable = attribute('disabled', text => text.includes("key.startsWith('agent')"));
    expect(disable).toContain('featureConfig.agentSubscriptionEnabled !== true');
  });
  it('manager sees separate true ordinary completion settings and B ratio, signup remains stopped', () => {
    expect(app).toContain('<Route path="/admin/agent-rewards" component={AdminAgentRewards} />');
    expect(settings).toContain('href="/admin/agent-rewards"'); expect(rewards).toContain('commissionBps:parseDecimal(draft.percent)');
    for (const field of ['referrerPoints', 'refereePoints', 'monthlyMaxPoints']) {
      const lines = settings.split('\n').filter(line => line.includes(`description="member_config.${field}`));
      expect(lines).toHaveLength(1); expect(lines[0]).toMatch(/历史|歷史|停用|停止/); expect(lines[0]).toMatch(/不|停止|停用/);
    }
    const ordinary = settings.split('\n').filter(line => line.includes('description="member_config.pointsPerShipment'));
    expect(ordinary).toHaveLength(1);expect(ordinary[0]).toMatch(/核款並真完成才入點/);expect(ordinary[0]).toMatch(/0／未設定不發/);expect(ordinary[0]).toMatch(/無 100／50 預設/);
    const cap = settings.split('\n').filter(line => line.includes('description="maxMonthlyReferralPoints'));
    expect(cap).toHaveLength(1);expect(cap[0]).toMatch(/Asia\/Taipei/);expect(cap[0]).toMatch(/pending＋credited/);expect(cap[0]).toMatch(/expired 釋放/);expect(cap[0]).toMatch(/正小數 floor0 是零上限/);
    expect(settings).toContain('普通／歷史積分僅折運費，不付年費或提現');expect(settings).toContain('即使 B 為 0 也不另送普通平額');
    expect(settings).toContain('兩個每月欄位不會自動同步或遷移');
    expect(settings).toContain('原積分開關目前關閉時，續年積分與運費折抵仍不可用');
    expect(settings).toContain('每點 NT$1、20% 上限政策');
    expect(settings).not.toContain('只限有效星星老闆推薦的新用戶且符合後端規則；不承諾人人獲點');
  });
});
