import { describe, expect, it } from "vitest";
import fs from "node:fs";

const callbackPath = "/home/ubuntu/piggy-code-review/server/lineCallback.ts";
const loginPath = "/home/ubuntu/piggy-mobile/app/login.tsx";
const handoffPath = "/home/ubuntu/piggy-code-review/server/services/appOAuthHandoff.ts";
const appConfigPath = "/home/ubuntu/piggy-mobile/app.json";
const authCompletePath = "/home/ubuntu/piggy-mobile/app/auth/complete.tsx";

describe("V285 iOS LINE 登入失敗復原", () => {
  it("原生 LINE callback 在 state 過期、供應商拒絕或交換失敗時仍回到 App 深連結", () => {
    const source = fs.readFileSync(callbackPath, "utf8");

    expect(source).toContain('const redirectAppOrWebError = (errorCode: string) =>');
    expect(source).toContain('let appRedirectUri = "com.runpiggy.client://auth/complete"');
    expect(source).toContain('if (appState?.redirectUri) appRedirectUri = appState.redirectUri');
    expect(source).toContain('return res.redirect(`${appRedirectUri}?provider=line&error=${encodeURIComponent(errorCode)}`)');
    expect(source).toContain('return redirectAppOrWebError("state_expired")');
    expect(source).toContain('return redirectAppOrWebError("provider_rejected")');
    expect(source).toContain('return redirectAppOrWebError("token_failed")');
    expect(source).toContain('return res.redirect(`${appRedirectUri}?provider=line&error=${errorCode}`)');
  });

  it("iOS 原生登入頁會向使用者呈現取消與 callback error，而非靜默結束流程", () => {
    const source = fs.readFileSync(loginPath, "utf8");

    expect(source).toContain('if (result.type !== "success") {');
    expect(source).toContain('LINE 授權未完成，請重新嘗試。');
    expect(source).toContain('const providerError = typeof parsed.queryParams?.error === "string"');
    expect(source).toContain('state_expired: "LINE 授權已逾時，請重新開始登入。"');
    expect(source).toContain('token_failed: "LINE 授權交換失敗，請稍後再試。"');
  });

  it("新版客戶端使用唯一 scheme，並讓伺服器保留舊版與管理端 scheme 的相容支援", () => {
    const handoff = fs.readFileSync(handoffPath, "utf8");
    const config = fs.readFileSync(appConfigPath, "utf8");
    const login = fs.readFileSync(loginPath, "utf8");

    expect(handoff).toContain("com\\.runpiggy\\.client");
    expect(handoff).toContain("piggy-admin");
    expect(config).toContain('"scheme": "com.runpiggy.client"');
    expect(login).toContain("appAuthRedirectUri");
  });

  it("每次原生 OAuth 啟動都禁止快取並帶入唯一 request ID，避免舊 state 造成 callback 找不到 handoff", () => {
    const publicRouter = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/public.ts", "utf8");
    const client = fs.readFileSync("/home/ubuntu/piggy-mobile/src/api/client.ts", "utf8");

    expect(publicRouter).toContain('requestId: z.string().min(8).max(128).optional()');
    expect(publicRouter).toContain('ctx.res.setHeader("Cache-Control", "no-store, no-cache, max-age=0, private")');
    expect(publicRouter).toContain('console.info("[LINE App OAuth] Authorization started"');
    expect(client).toContain("const createOAuthRequestId");
    expect(client).toContain("requestId: createOAuthRequestId()");
    expect(client).toContain('cache: options?.noStore ? "no-store" : undefined');
    expect(client).toContain('Pragma: "no-cache"');
  });

  it("iOS App 定義 auth/complete 路由以接收成功與錯誤 deep link，不會落入 Expo Router 未匹配頁面", () => {
    const route = fs.readFileSync(authCompletePath, "utf8");
    const login = fs.readFileSync(loginPath, "utf8");

    expect(route).toContain('export default function AuthCompleteScreen()');
    expect(route).toContain('router.replace({ pathname: "/login", params: { authError } })');
    expect(route).toContain('await appAuth.exchangeLineCode(code, `RunPiggy ${Platform.OS === "ios" ? "iOS" : "Android"}`)');
    expect(route).toContain('await appAuth.exchangeGoogleCode(code, `RunPiggy ${Platform.OS === "ios" ? "iOS" : "Android"}`)');
    expect(route).toContain('import { ActivityIndicator, Platform, StyleSheet, Text, View } from "react-native"');
    expect(login).toContain('const { authError } = useLocalSearchParams');
    expect(login).toContain('setError(messages[authError]');
  });

  it("一次性 OAuth state 保留足夠時間完成 LINE App 或 QR 授權，但仍維持短效限制", () => {
    const handoff = fs.readFileSync(handoffPath, "utf8");
    expect(handoff).toContain('const TTL_MS = 10 * 60 * 1000');
  });
});
