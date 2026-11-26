import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LINE_CALLBACK, lineCallback } from "../../app/src/lib/member/rules";

const root = resolve(import.meta.dirname, "..");
const source = (path: string) => readFileSync(resolve(root, path), "utf8");
// Compatibility mapping is to the actual current member App, never a legacy tree or stub.
const appSource = (path: string) => readFileSync(resolve(root, "../app", path), "utf8");
const callbackRules = appSource("src/lib/member/rules.ts");

 describe("V161 Google native sign-in and LINE binding", () => {
  it("uses authorization code plus PKCE rather than exposing Google tokens in a redirect", () => {
    const login = appSource("app/login.tsx");
    const client = appSource("src/api/client.ts");
    const router = source("server/routers/public.ts");
    const callback = source("server/googleCallback.ts");
    const verification = source("server/services/googleAppAuth.ts");
    // Original L13 googleAppLoginUrl: current native Google initiation is AuthSession,
    // not the retained server-mediated handoff. Assert its real code-only PKCE request.
    expect(login).toContain("AuthSession.useAuthRequest");
    expect(login).toContain("responseType: AuthSession.ResponseType.Code");
    expect(login).toContain("usePKCE: true");
    expect(login).toContain("extraParams: { nonce: googleNonce, prompt: \"select_account\" }");
    // Original L14 exchangeGoogleCode: same security purpose now uses the real
    // exchangeCodeAsync verifier, then server-verified identity over a mutation.
    expect(login).toContain("AuthSession.exchangeCodeAsync");
    expect(login).toContain("code: result.params.code");
    expect(login).toContain("code_verifier: googleRequest.codeVerifier");
    expect(login).toContain("appAuth.signInWithGoogle({ identityToken: token.idToken, nonce: googleNonce");
    expect(client).toContain('>("public.googleAppLogin", input)');
    expect(router).toContain("verified = await verifyGoogleIdentityToken(input.identityToken, input.nonce)");
    expect(verification).toContain("jwtVerify(identityToken, googleJwks");
    expect(verification).toContain("issuer: GOOGLE_ISSUERS");
    expect(verification).toContain("audience: audiences");
    expect(verification).toContain("if (nonce && payload.nonce !== nonce) throw new Error");
    // Original L15-L17 retained: server-mediated Google handoff is still real source.
    expect(router).toContain("code_challenge_method: \"S256\"");
    expect(callback).toContain("code_verifier: handoff.oauthVerifier");
    expect(callback).toContain("completeAppOAuthState");
    expect(callback).toContain("verifyGoogleIdentityToken(tokenPayload.id_token, handoff.oauthNonce)");
    expect(callback).toContain('if (!handoff || handoff.provider !== "google" || !handoff.oauthVerifier || !handoff.oauthNonce)');
    expect(callback).toContain("?provider=google&code=${encodeURIComponent(completed.code)}");
    // Negative source contracts: neither native authorization nor a server redirect
    // may use the implicit token response or put Google identity/access tokens in URLs.
    expect(login).not.toContain("AuthSession.ResponseType.Token");
    expect(login).not.toContain("AuthSession.ResponseType.IdToken");
    expect(callback).not.toMatch(/\?provider=google&(?:id_token|access_token|identityToken)=/);
    expect(login).toContain("if (!token.idToken) throw new Error");
    expect(login).toContain("if (!googleLoginReady || !googleRequest || !googleDiscovery || !googleClientId)");
  });

  it("binds native LINE identity only through a short-lived state tied to the initiating member", () => {
    const handoff = source("server/services/appOAuthHandoff.ts");
    const callback = source("server/lineCallback.ts");
    const router = source("server/routers/public.ts");
    const client = appSource("src/api/client.ts");
    // Original L23-L26 unchanged; additionally verify expiry, single-use and
    // protected initiation rather than relying on a member identifier's mere presence.
    expect(handoff).toContain('intent === "bind_line"');
    expect(handoff).toContain("initiatorUserId");
    expect(callback).toContain('appState?.intent === "bind_line"');
    expect(callback).toContain("existingUser.id !== bindUserId");
    expect(handoff).toContain("const TTL_MS = 10 * 60 * 1000");
    expect(handoff).toContain('input.intent === "bind_line" && (!input.initiatorUserId || input.provider !== "line")');
    expect(handoff).toContain("gt(appOAuthHandoffs.expiresAt, new Date())");
    expect(handoff).toContain("isNull(appOAuthHandoffs.codeHash)");
    expect(handoff).toContain("isNull(appOAuthHandoffs.consumedAt)");
    expect(router).toContain("lineAppBindUrl: protectedProcedure");
    expect(router).toContain("initiatorUserId: ctx.user.id");
    expect(client).toContain('>("public.lineAppBindUrl", { deviceName }, "GET")');
    expect(callback).toContain('if (!bindUserId) return redirectAppOrWebError("invalid_binding_state")');
    expect(callback).toContain('return redirectAppOrWebError("binding_conflict")');
    expect(callback).toContain("linkLineAccount(bindUserId,");
    // Execute the current native callback parser, not a substitute native API.
    // Valid synthetic code is only parsed locally; no OAuth exchange/provider I/O.
    const code = "synthetic-line-binding-code-1824-08";
    const valid = `${LINE_CALLBACK}?provider=line&binding=success&code=${code}`;
    expect(lineCallback(valid, true)).toBe(code);
    expect(() => lineCallback(`evil://auth/complete?provider=line&binding=success&code=${code}`, true)).toThrow("LINE 回傳網址無效");
    expect(() => lineCallback(`${LINE_CALLBACK}?provider=google&binding=success&code=${code}`, true)).toThrow("LINE 回傳網址無效");
    expect(() => lineCallback(`${valid}&provider=line`, true)).toThrow("LINE 回傳網址無效");
    // Same duplicate-code input must reject with no usable result. The current
    // parser fails earlier at its stricter duplicate-field guard, not code length;
    // assert the real guard rather than renaming the old error-string expectation.
    let returnedCode: string | undefined;
    expect(() => { returnedCode = lineCallback(`${valid}&code=${code}`, true); }).toThrow();
    expect(returnedCode).toBeUndefined();
    expect(callbackRules).toContain("if (!allowed.has(key) || u.searchParams.getAll(key).length !== 1) throw new Error('LINE 回傳網址無效')");
    expect(() => lineCallback(`${LINE_CALLBACK}?provider=line&code=${code}`, true)).toThrow("LINE 授權未完成");
    expect(() => lineCallback(`${LINE_CALLBACK}?provider=line&error=binding_conflict`, true)).toThrow("已綁定其他會員");
    expect(() => lineCallback(`${LINE_CALLBACK}?provider=line&error=state_expired`, true)).toThrow("登入已逾時");
  });

  it("shows the user an actionable LINE notification eligibility state in the member center", () => {
    const profile = appSource("app/profile.tsx");
    const panel = appSource("src/lib/member/components.tsx");
    const preferences = appSource("app/preferences.tsx");
    const controller = appSource("src/lib/member/line.ts");
    // Original L31 notification eligibility copy: the actual current member panel
    // distinguishes known/unbound/unknown and avoids promising delivery. The linked
    // preferences page shows per-event enabled/disabled/unknown evidence separately.
    expect(profile).toContain("MemberLinePanel value={line.value}");
    expect(panel).toContain("const confirmed = available && !loading && !error && !unknown && typeof value?.linked === 'boolean'");
    expect(panel).toContain("'尚未綁定'");
    expect(panel).toContain("'綁定狀態待確認'");
    expect(panel).toContain("綁定不代表每則提醒都已送達，完整進度請看通知中心。");
    expect(profile).toContain("['提醒與常用入口','/preferences']");
    expect(preferences).toContain("channels.value.line.events.map(event");
    expect(preferences).toContain("enabled: '已開啟', disabled: '已關閉', unknown: '待確認'");
    expect(preferences).toContain("綁定、偏好與事件開啟不等於已送達。");
    // Original L32 action moved from the profile's inline JSX to its real panel.
    expect(panel).toContain('label="綁定 LINE"');
    expect(panel).toContain("confirmed && value?.linked === false");
    expect(profile).toContain("onBind={bindLine}");
    // Original L33 lineAppBindUrl unchanged after mapping the source to workspace/app.
    expect(profile).toContain("lineAppBindUrl");
    expect(profile).toContain("lineUnknown || lineError || line.value?.linked !== false) return");
    expect(profile).toContain("lineCallback(result.url, true)");
    expect(profile).toContain("appAuth.exchangeLineBindCode(code, 'RunPiggy Mobile', ticket)");
    // Unknown or stale identity cannot become a second bind/exchange attempt.
    expect(controller).toContain("if (busy || unknown || !current()) throw Error");
    expect(controller).toContain("result.linked !== linked) throw Error");
    expect(panel).toContain("LINE 操作結果待確認，請重新讀取；請勿重複送出。");
  });
});
