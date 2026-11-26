import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { validatedInvitationLink, invitationPointsLabel } from '../shared/referralInvitationPresentation';
const origin = 'https://run-piggy.com', code = 'RP6009999';
describe('unified invitation exact presentation', () => {
  it('accepts the current account original share link', () => expect(validatedInvitationLink(`${origin}/?ref=${code}`, code, origin)).toBe(`${origin}/?ref=${code}`));
  it.each(['https://evil.invalid/?ref=RP6009999', 'https://run-piggy.com.evil.invalid/?ref=RP6009999', 'https://user:secret@run-piggy.com/?ref=RP6009999', `${origin}/?ref=RP_OTHER`, `${origin}/dashboard?ref=${code}`, `${origin}/?ref=${code}&ref=${code}`, `${origin}/?ref=${code}&redirect=https://evil.invalid`, `${origin}/?ref=${code}#token`, 'javascript:alert(1)', null])('rejects foreign/malformed/mismatched links %j', value => expect(validatedInvitationLink(value, code, origin)).toBeNull());
  it.each([[0,'0'], [100.99,'100'], ['12.99','12'], ['1000.01','1,000'], [null,'待確認'], [undefined,'待確認'], ['', '待確認'], [-1,'待確認'], [Infinity,'待確認'], ['1e3','待確認'], ['9007199254740993','待確認']])('renders %j as integer or unknown', (input, expected) => expect(invitationPointsLabel(input)).toBe(expected));
  it('native LINE login uses the original server-held invite code', () => {
    const source = fs.readFileSync(new URL('./lineCallback.ts', import.meta.url), 'utf8');
    expect(source).toContain('refCode = appState?.refCode ?? undefined;');
    expect(source).toContain('if (refCode && user)');
    expect(source).toContain('await db.updateUserProfile(user.id, { referrerId: referrer.id });');
    expect(source).not.toContain('createReferralReward(');
  });
});
