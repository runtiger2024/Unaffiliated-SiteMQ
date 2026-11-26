import { describe, expect, it } from "vitest";
import fs from "node:fs";

// Source-only contracts: no mocked native API, LINE service, DB, or product function.
// Every source is the current workspace product, never the managed/historical tree.
const read = (relative: string) => fs.readFileSync(new URL(relative, import.meta.url), "utf8");
const section = (source: string, start: string, end: string) => {
  const from = source.indexOf(start);
  expect(from, `Missing real source boundary: ${start}`).toBeGreaterThanOrEqual(0);
  const to = source.indexOf(end, from + start.length);
  expect(to, `Missing real source boundary: ${end}`).toBeGreaterThan(from);
  return source.slice(from, to);
};

describe("V314 LINE 原生登入身分一致性", () => {
  const callback = read("./lineCallback.ts");
  const db = read("./db.ts");
  const profile = read("../../app/app/profile.tsx");
  const native = read("../../app/src/lib/member/native.ts");
  const memberApi = read("../../app/src/lib/member/api.ts");
  const components = read("../../app/src/lib/member/components.tsx");

  it("LINE 必須優先採用 external identity，並相容查詢舊 lineUserId", () => {
    // A1: unchanged resolution contract, now asserted against the real workspace callback.
    expect(callback).toContain('getUserByExternalIdentity("line", lineUserId) ?? await getUserByLineId(lineUserId)');
    const link = section(db, "export async function linkLineAccount(", "export async function unlinkLineAccount(");
    // Negative ownership contracts: neither the external nor legacy identity may be stolen.
    expect(link).toContain('const identityOwner = await getUserByExternalIdentity("line", data.lineUserId);');
    expect(link).toMatch(/if \(identityOwner && identityOwner\.id !== userId\) \{\s*throw new Error\("此 LINE 帳號已綁定至其他會員，請聯繫客服協助處理"\);\s*\}/);
    expect(link).toContain("const existing = await getUserByLineId(data.lineUserId);");
    expect(link).toMatch(/if \(existing && existing\.id !== userId\) \{\s*throw new Error\("此 LINE 帳號已綁定至其他會員，請聯繫客服協助處理"\);\s*\}/);
    expect(link.indexOf("identityOwner.id !== userId")).toBeLessThan(link.indexOf("await createUserExternalIdentity("));
    expect(link.indexOf("existing.id !== userId")).toBeLessThan(link.indexOf("await createUserExternalIdentity("));
  });

  it("既有 LINE 會員登入時必須補齊外部身分紀錄後再建立原生 App session", () => {
    // A2/A3: retain both original assertions; add branch/order and final owner validation.
    expect(callback).toContain("await linkLineAccount(user.id, {");
    expect(db).toContain('await createUserExternalIdentity({ userId, provider: "line", subject: data.lineUserId });');
    const login = section(callback, 'if (isLoginFlow) {\n      stage = "user_resolution";', "// Get the full user record to get openId");
    const existing = section(login, "} else {\n        // Existing LINE user:", "if (!user) {");
    expect(existing).toContain("await linkLineAccount(user.id, {");
    expect(existing).toContain("lineUserId,");
    expect(login.indexOf("await linkLineAccount(user.id, {")).toBeLessThan(login.indexOf('await completeAppOAuthState({ provider: "line", state: state.slice(4), userId: user.id })'));
    expect(login).toContain('return res.redirect(`${handoff.redirectUri}?provider=line&code=${encodeURIComponent(handoff.code)}`);');
    expect(login).not.toMatch(/res\.redirect\([^\n]*(?:access_token|refresh_token|sessionToken|jwt)/i);
    const identity = section(db, "export async function createUserExternalIdentity(", "export async function touchUserExternalIdentity(");
    expect(identity).toMatch(/if \(!owner \|\| owner\.id !== input\.userId\) throw new Error\("外部登入身分已綁定至其他會員"\)/);
  });

  it("解除 LINE 綁定時同步移除 LINE external identity，避免殘留帳號歸屬", () => {
    // A4: retain provider filter, strengthen to the exact unlink function and same-user transaction.
    expect(db).toContain('eq(userExternalIdentities.provider, "line")');
    const unlink = section(db, "export async function unlinkLineAccount(", "export async function getUserByLineId(");
    expect(unlink).toContain("await db.transaction(async (tx) => {");
    expect(unlink).toContain('await tx.update(users).set({ lineUserId: null, lineDisplayName: null, linePictureUrl: null, lineLinkedAt: null, updatedAt: new Date() }).where(eq(users.id, userId));');
    expect(unlink).toContain('await tx.delete(userExternalIdentities).where(and(eq(userExternalIdentities.userId, userId), eq(userExternalIdentities.provider, "line")));');
    expect(unlink).not.toContain("tx.delete(users)");
  });

  it("LINE 綁定狀態暫時失敗不得阻斷會員基本資料載入", () => {
    // A5: old appAuth.lineBindingStatus().catch(() => null) maps to independent
    // useMemberAccount + useMemberRead; the real API still reads authenticated line.getStatus.
    expect(profile).toContain("const { profile, setProfile, scope, error: accountError } = useMemberAccount();");
    expect(profile).toContain("const line = useMemberRead(scope, ticket => memberApi.line({ scope: ticket }));");
    expect(memberApi).toContain("line: (o?: RequestOptions) => q<LineStatus>('line.getStatus', undefined, o),");
    expect(memberApi).toContain("t.queryTrpc<T>(path, input, { ...o, auth: true })");
    const account = section(native, "export function useMemberAccount()", "export function useMemberRead<T>");
    expect(account).toContain("void api.me().then(p => { if (alive && session.isCurrent(ticket)) { setProfile(p); setScope(session.current()); } }).catch(");
    expect(account).not.toMatch(/memberApi\.line|lineBindingStatus|Promise\.all/);
    const memberRead = section(native, "export function useMemberRead<T>", "let entryTail:");
    expect(memberRead).toContain("catch (e) { if (alive.current && g === generation.current && session.isCurrent(scope)) setError(message(e)); }");
    expect(memberRead).toContain("return { value, setValue, error, loading, load };");
    expect(memberRead).not.toContain("setProfile(");
    expect(profile).toContain('{profile && scope ? <AccordionCard title="聯絡資料">');

    // A6: old setLineLinked(line?.linked ?? false) had a false fallback. The current
    // equivalent is stronger: only a confirmed boolean can authorize bind/unbind;
    // failed/unknown reads remain unknown, while the member's profile stays visible.
    const panel = section(components, "export function MemberLinePanel(", "const lineStyles =");
    expect(panel).toContain("const confirmed = available && !loading && !error && !unknown && typeof value?.linked === 'boolean';");
    expect(panel).toContain("error ? '綁定狀態暫時無法確認' : !confirmed ? '綁定狀態待確認'");
    expect(panel).toContain("confirmed && value?.linked === false");
    expect(panel).toContain("confirmed && value?.linked === true");
    expect(panel).not.toMatch(/linked\s*\?\?\s*false/);
    expect(profile).toContain("error={lineError} unknown={lineUnknown}");
    expect(profile).toContain("lineUnknown || lineError || line.value?.linked !== false) return;");
    expect(profile).toContain("lineUnknown || lineError || line.value?.linked !== true) return;");
  });
});
