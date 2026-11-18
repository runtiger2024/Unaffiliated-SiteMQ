import { describe, expect, it } from 'vitest';
import { fixtureGX } from './v402-gx-fixture';

describe('GX actual auth.updateProfile caller through CN locked merge', () => {
  it('extracts only explicitly present email/line and preserves current historical preferences', async () => {
    const f = fixtureGX();
    await expect(f.caller('user').auth.updateProfile({ name: '新姓名', phone: '123', notificationPrefs: { email: true, historical: false, push: true } })).resolves.toEqual({ success: true });
    expect(f.profile).toHaveBeenCalledWith(37, { name: '新姓名', phone: '123' });
    expect(f.state.members.get(37).notificationPrefs).toEqual({ email: true, line: false, historical: true });
    expect(f.state.members.get(99).notificationPrefs).toEqual({ email: false, line: true });
    expect(f.state.patches[0].params).toContain('{"email":true}');
    expect(f.state.patches[0].sql).toContain('coalesce(');
    expect(f.state.patches[0].sql).toContain('||');
    expect(f.state.locks).toEqual([{ table: 'users', id: 37, lock: 'update' }]);
  });
  it('concurrent legacy email patch and CN LINE CAS serialize without lost keys', async () => {
    const f = fixtureGX();
    await Promise.all([f.caller('user').auth.updateProfile({ notificationPrefs: { email: true } }), f.channels.updateLinePreference(37, { enabled: true, expectedStored: false })]);
    expect(f.state.members.get(37).notificationPrefs).toEqual({ email: true, line: true, historical: true });
    expect(f.state.patches).toHaveLength(2);
    expect(f.state.locks).toHaveLength(2);
  });
  it('latest row, not stale caller profile snapshot, is merged', async () => {
    const f = fixtureGX(), caller = f.caller('user');
    f.state.members.get(37).notificationPrefs = { email: false, line: true, historical: false, newer: true };
    await caller.auth.updateProfile({ notificationPrefs: { email: true } });
    expect(f.state.members.get(37).notificationPrefs).toEqual({ email: true, line: true, historical: false, newer: true });
  });
  it.each([{}, { historical: false }, { push: true }])('empty or unknown-only preference never overwrites or adds keys: %j', async notificationPrefs => {
    const f = fixtureGX();
    await f.caller('user').auth.updateProfile({ notificationPrefs });
    expect(f.state.patches).toHaveLength(0);
    expect(f.state.members.get(37).notificationPrefs).toEqual({ email: false, line: false, historical: true });
    expect(f.profile).toHaveBeenCalledWith(37, {});
  });
  it('profile-only delegates original fields with no preference transaction', async () => {
    const f = fixtureGX();
    await f.caller('user').auth.updateProfile({ name: '保留', defaultAddress: 'LOCAL', avatar: 'https://invalid.example/avatar.png' });
    expect(f.profile).toHaveBeenCalledWith(37, { name: '保留', defaultAddress: 'LOCAL', avatar: 'https://invalid.example/avatar.png' });
    expect(f.state.locks).toHaveLength(0);
  });
  it('company invoice normalization still occurs before preference/profile writes', async () => {
    const f = fixtureGX();
    await expect(f.caller('user').auth.updateProfile({ defaultTaxId: 'bad', defaultInvoiceTitle: 'LOCAL', notificationPrefs: { email: true } })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(f.state.patches).toHaveLength(0); expect(f.profile).not.toHaveBeenCalled();
  });
  it.each([null, 'false', 1])('original boolean input validation rejects malformed preference %j', async value => {
    const f = fixtureGX();
    await expect(f.caller('user').auth.updateProfile({ notificationPrefs: { email: value } } as any)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(f.profile).not.toHaveBeenCalled(); expect(f.state.locks).toHaveLength(0);
  });
  it('unauthenticated update rejected before any db or merge', async () => {
    const f = fixtureGX();
    await expect(f.caller('user', null).auth.updateProfile({ notificationPrefs: { email: true } })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(f.profile).not.toHaveBeenCalled(); expect(f.state.locks).toHaveLength(0);
  });
  it.each(['inactive', 'missing'])('CN active member guard retains fail-closed %s', async mode => {
    const f = fixtureGX();
    if (mode === 'inactive') f.state.members.get(37).isActive = false;
    else f.state.members.delete(37);
    await expect(f.caller('user').auth.updateProfile({ notificationPrefs: { email: true } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(f.profile).not.toHaveBeenCalled(); expect(f.state.patches).toHaveLength(0);
  });
  it('CN unbound LINE enable guard retained; no profile write after preference rejection', async () => {
    const f = fixtureGX(); f.state.members.get(37).lineUserId = null;
    await expect(f.caller('user').auth.updateProfile({ name: '不落檔', notificationPrefs: { line: true } })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(f.profile).not.toHaveBeenCalled(); expect(f.state.patches).toHaveLength(0);
  });
  it('null stored preferences merge only selected false without implicit consent defaults', async () => {
    const f = fixtureGX(); f.state.members.get(37).notificationPrefs = null;
    await f.caller('user').auth.updateProfile({ notificationPrefs: { email: false } });
    expect(f.state.members.get(37).notificationPrefs).toEqual({ email: false });
  });
  it('unknown transaction failure not reported success and profile is not dispatched', async () => {
    const f = fixtureGX(); f.state.writerFailure = true;
    await expect(f.caller('user').auth.updateProfile({ name: '不落檔', notificationPrefs: { email: true } })).rejects.toThrow('GX_LOCAL_TX_UPDATE_FAILURE');
    expect(f.profile).not.toHaveBeenCalled(); expect(f.state.members.get(37).notificationPrefs.email).toBe(false);
  });
});
