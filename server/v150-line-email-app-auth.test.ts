import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { effectiveInvoiceEmail } from "./services/v414InvoiceEmail";
import { lineCallback, loginDestination } from "../../app/src/lib/member/rules";

// Compatibility source mapping only: read the actual workspace web/App, never
// managed checkout, fabricated piggy-mobile source, aliases, or a native API stub.
const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const publicRouter = source("./routers/public.ts");
const callback = source("./lineCallback.ts");
const handoff = source("./services/appOAuthHandoff.ts");
const appApi = source("./appApiRoute.ts");
const login = source("../../app/app/login.tsx");
const appClient = source("../../app/src/api/client.ts");
// The actual route renders InvoiceEmailForm imported directly from this production
// module. Read both real sources; do not replace the current App with an old route.
const emailSetup = source("../../app/app/email-setup.tsx") + source("../../app/src/lib/member/components.tsx");
const completion = source("../../app/src/auth/oauthCompletion.ts");
const callbackRules = source("../../app/src/lib/member/rules.ts");

// The current parser rejects duplicate/unknown/mixed fields before code validation.
// Preserve the same hostile input and require rejection with no usable return value;
// pin the actual stricter guard instead of renaming an obsolete error expectation.
function rejectsMalformedCallback(url: string, binding = false) {
  let returned: string | undefined;
  expect(() => { returned = lineCallback(url, binding); }).toThrow();
  expect(returned).toBeUndefined();
  expect(callbackRules).toContain("if (!allowed.has(key) || u.searchParams.getAll(key).length !== 1) throw new Error('LINE 回傳網址無效')");
  expect(callbackRules).toContain("if (!error || u.searchParams.has('code') || u.searchParams.has('binding') || !/^[a-z_]{1,64}$/.test(error)) throw new Error('LINE 回傳網址無效')");
}

// Original assertion IDs below map one-for-one to the pinned original's 15
// assertions; additive assertions exercise the real pure functions without I/O.
describe("V150 LINE 主登入與發票 Email 補件", () => {
  it("LINE 原生登入只深連結短效單次交換碼，JWT 仍由 TLS 程序簽發", () => {
    expect(publicRouter).toContain("lineAppLoginUrl"); // C1-A1: same real procedure.
    expect(publicRouter).toContain("exchangeOAuthCode"); // C1-A2: same TLS exchange.
    expect(callback).toContain("completeAppOAuthState"); // C1-A3: real callback handoff.
    expect(callback).toContain("?provider=line&code="); // C1-A4: exchange code only.
    expect(callback).not.toContain("accessToken="); // C1-A5: no access JWT in redirect.
    expect(callback).not.toContain("refreshToken="); // C1-A6: no refresh token in redirect.
    expect(handoff).toContain("stateHash"); // C1-A7: hashed state is retained.
    expect(handoff).toContain("codeHash"); // C1-A8: hashed code is retained.
    expect(handoff).toContain("consumedAt"); // C1-A9: one-time consumption is retained.

    // Stronger source wiring: real native API still exchanges LINE code through
    // the existing procedure; issuing tokens is confined to the exchange service.
    // Inline exchange moved to the shared single-flight completion controller.
    expect(login).toContain("lineCallback(result.url);");
    expect(login).toContain("oauthCompletion.register('line', lineAppAuthRedirectUri, ticket)");
    expect(login).toContain("const route = await oauthCompletion.complete(result.url)");
    expect(completion).toContain("const code = oauthCallback(url, provider)");
    expect(completion).toContain("const result = await config.exchange(provider, code, p.ticket)");
    expect(completion).toContain("if (p.flight) { if (p.code !== code)");
    expect(appClient).toContain('provider === "line" ? appAuth.exchangeLineCode(code, "RunPiggy native completion fallback", ticket)');
    expect(appClient).toContain('"public.appToken.exchangeOAuthCode", { provider: "line", code, deviceName }');
    expect(handoff).toContain("const TTL_MS = 10 * 60 * 1000");
    expect(handoff).toContain("gt(appOAuthHandoffs.expiresAt, new Date())");
    expect(handoff).toContain("isNull(appOAuthHandoffs.consumedAt)");
    expect(handoff).toContain("appTokens: await issueAppTokens(user");

    // Synthetic non-secret code; exercise the actual native callback parser, not
    // a reimplementation. Reject wrong identity/provider and ambiguous codes.
    const code = "synthetic_line_exchange_code_15000";
    const url = `piggy://auth/complete?provider=line&code=${code}`;
    expect(lineCallback(url)).toBe(code);
    expect(() => lineCallback(url.replace("piggy:", "https:"))).toThrow("LINE 回傳網址無效");
    expect(() => lineCallback(url.replace("auth/", "other/"))).toThrow("LINE 回傳網址無效");
    expect(() => lineCallback(url.replace("provider=line", "provider=apple"))).toThrow("LINE 回傳網址無效");
    expect(() => lineCallback(`${url}&provider=line`)).toThrow("LINE 回傳網址無效");
    rejectsMalformedCallback(`${url}&code=${code}`);
    expect(() => lineCallback("piggy://auth/complete?provider=line&code=short")).toThrow("LINE 授權未完成");
    rejectsMalformedCallback(`${url}&error=state_expired`);
    rejectsMalformedCallback(`${url}&error=binding_conflict`);
    expect(() => lineCallback("piggy://auth/complete?provider=line&error=state_expired")).toThrow("登入已逾時");
    expect(() => lineCallback("piggy://auth/complete?provider=line&error=binding_conflict")).toThrow("此 LINE 帳號已綁定其他會員");
    expect(() => lineCallback(url, true)).toThrow("LINE 授權未完成");
    expect(lineCallback(`${url}&binding=success`, true)).toBe(code);
    expect(login).toContain("unknownLock.current");
    expect(login).toContain("請勿重複送出");
  });

  it("LINE 或 Apple 新會員必須補齊未驗證的發票 Email 才可從 App 建立集運單", async () => {
    expect(appApi).toContain("INVOICE_EMAIL_REQUIRED"); // C2-A1: same 428 safety gate.
    expect(appApi).toContain('user.loginMethod === "line" || user.loginMethod === "apple"'); // C2-A2: retain both providers.
    // C2-A3: old !user.email now maps to the real delivery-only projection. The
    // invoiceEmail field is distinct from identity email; missing/invalid
    // projection fails closed instead of silently using undefined identity data.
    expect(appApi).toContain("const deliveryEmail = effectiveInvoiceEmail(user)");
    expect(appApi).toContain('&& !deliveryEmail) return fail(res, 428, "INVOICE_EMAIL_REQUIRED"');
    expect(login).toContain("使用 LINE 登入／註冊"); // C2-A4: exact actual LINE button.
    // C2-A5: router.replace(exchange.needsEmail ? ... ) was replaced by a fresh
    // authenticated profile read and the real loginDestination function. Assert
    // live wiring and both branches; do not use stale OAuth identity-email flags.
    expect(login).toContain("loginDestination(() => api.me(), needsLineBinding)");
    expect(login).toContain("session.isCurrent(ticket)");
    expect(login).toContain("router.replace(route as any)");
    expect(login).toContain("await finishLogin(ticket)");
    // LINE now navigates only after the same authenticated fresh-profile gate.
    expect(completion).toContain("recoverPersistedAppSession(config.readProfile");
    expect(completion).toContain("owner.assertCurrent(ticket)");
    expect(completion).toContain("return profile.effectiveInvoiceEmail?.trim() ? needsLineBinding ? '/profile' : '/' : '/email-setup'");
    expect(login).not.toContain("requestEmailOtp(email)"); // C2-A6: no new OTP requirement.
    expect(emailSetup).not.toContain("requestEmailOtp");
    expect(emailSetup).toContain("不更改登入 Email 或登入方式");

    // The original server branch must occur before any shipment caller, not be
    // satisfied by unrelated error text or an earlier invalid input rejection.
    const createRoute = appApi.slice(appApi.indexOf('appApiRouter.post("/api/v1/shipments",'));
    expect(createRoute.indexOf("INVOICE_EMAIL_REQUIRED")).toBeGreaterThan(-1);
    expect(createRoute.indexOf("INVOICE_EMAIL_REQUIRED")).toBeLessThan(createRoute.indexOf("caller.create("));
    expect(createRoute).toContain('return fail(res, 503, "SERVICE_UNAVAILABLE", "發票寄送 Email 暫時無法讀取，請稍後再試")');

    // Same synthetic member id in all fixtures. No DB, token issuance, provider,
    // route mocks or feature-enabling fixtures: execute only real pure functions.
    for (const loginMethod of ["line", "apple"] as const) {
      const member = { id: 150, loginMethod, email: null, emailVerified: false, invoiceEmail: null, effectiveInvoiceEmail: null };
      expect(effectiveInvoiceEmail(member)).toBeNull();
      expect(await loginDestination(async () => member)).toBe("/email-setup");
      const saved = { ...member, invoiceEmail: "invoice-only@example.invalid", effectiveInvoiceEmail: "invoice-only@example.invalid" };
      expect(effectiveInvoiceEmail(saved)).toBe("invoice-only@example.invalid");
      expect(await loginDestination(async () => saved)).toBe("/");
      expect(saved.email).toBeNull();
      expect(saved.emailVerified).toBe(false);
      expect(saved.loginMethod).toBe(loginMethod);
      expect(() => effectiveInvoiceEmail({ ...member, invoiceEmail: undefined } as never)).toThrow("發票寄送 Email 暫時無法確認儲存");
      expect(() => effectiveInvoiceEmail({ ...member, invoiceEmail: "not-an-email" })).toThrow();
      expect(() => effectiveInvoiceEmail({ ...member, invoiceEmail: "   " })).toThrow();
    }
    // Existing unverified identity-email fallback remains delivery-only, and
    // Google/LINE binding navigation does not bypass the missing invoice branch.
    expect(effectiveInvoiceEmail({ invoiceEmail: null, email: "legacy@example.invalid" })).toBe("legacy@example.invalid");
    expect(await loginDestination(async () => ({ id: 150, effectiveInvoiceEmail: null }), true)).toBe("/email-setup");
    expect(await loginDestination(async () => ({ id: 150, effectiveInvoiceEmail: "saved@example.invalid" }), true)).toBe("/profile");
  });
});
