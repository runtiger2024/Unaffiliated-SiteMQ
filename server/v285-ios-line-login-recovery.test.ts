import { describe, expect, it } from "vitest";
import fs from "node:fs";
const callbackPath = new URL("./lineCallback.ts", import.meta.url);
const mobileRoot = new URL("../../app/", import.meta.url);
const readApp = (path: string) => fs.readFileSync(new URL(path, mobileRoot), "utf8");
const handoffPath = new URL("./services/appOAuthHandoff.ts", import.meta.url);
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
  it("原生登入頁會保留取消行為，並對非取消的 LINE 授權中斷提供可重試指引", () => {
    const source = readApp("app/login.tsx"), controller = readApp("src/auth/oauthCompletion.ts");
    expect(source).toContain('if (result.type === "success") {');
    expect(source + controller).toMatch(/else if \(outcome === 'cancelled'\)[\s\S]*else \{[\s\S]*setError\(OAUTH_INTERRUPTED\)[\s\S]*result.type === 'cancel' \|\| result.type === 'dismiss' \? 'cancelled' : 'interrupted'/);
    expect(controller).toContain("若 LINE 顯示 400，請關閉授權頁後重新嘗試");
  });
  it("新版客戶端使用唯一 scheme，並讓伺服器保留舊版與管理端 scheme 的相容支援", () => {
    const handoff = fs.readFileSync(handoffPath, "utf8"), config = readApp("app.json"), login = readApp("app/login.tsx");
    expect(handoff).toContain("com\\.runpiggy\\.client");
    expect(handoff).toContain("piggy-admin");
    expect(config).toContain('"com.runpiggy.client"');
    expect(login).toContain("WebBrowser.openAuthSessionAsync(start.url, lineAppAuthRedirectUri)");
  });
  it("每次原生 OAuth 啟動都禁止快取並帶入唯一 request ID，避免舊 state 造成 callback 找不到 handoff", () => {
    const publicRouter = fs.readFileSync(new URL("./routers/public.ts", import.meta.url), "utf8");
    const client = readApp("src/api/client.ts"), transport = readApp("src/api/transport.ts");
    expect(publicRouter).toContain('requestId: z.string().min(8).max(128).optional()');
    expect(publicRouter).toContain('ctx.res.setHeader("Cache-Control", "no-store, no-cache, max-age=0, private")');
    expect(publicRouter).toContain('console.info("[LINE App OAuth] Authorization started"');
    expect(client).toContain("const createOAuthRequestId = () => Crypto.randomUUID()");
    expect(client).toMatch(/public\.lineAppLoginUrl[\s\S]*requestId: createOAuthRequestId\(\)[\s\S]*noStore: true, retryRead: false/);
    expect(transport).toContain('cache: options?.noStore ? "no-store" : undefined');
    expect(transport).toContain('Pragma: "no-cache"');
  });
  it("iOS App 定義 auth/complete 路由以接收成功與錯誤 deep link，不會落入 Expo Router 未匹配頁面", () => {
    const route = readApp("app/auth/complete.tsx"), client = readApp("src/api/client.ts"), completion = readApp("src/auth/oauthCompletion.ts");
    expect(route).toContain('export default function AuthCompleteScreen()');
    expect(route).toContain("setTimeout(() => { if (active.current && session.isCurrent(ticket)) router.replace('/login'); }, 1200)");
    expect(route + client + completion).toMatch(/await oauthCompletion.complete\(url\)[\s\S]*appAuth.exchangeLineCode\(code, "RunPiggy native completion fallback", ticket\)[\s\S]*if \(p.flight\) \{ if \(p.code !== code\)/);
    expect(route + client + completion).toMatch(/provider !== 'line' && provider !== 'google'[\s\S]*appAuth.exchangeGoogleCode\(code, "RunPiggy native completion fallback", ticket\)[\s\S]*const code = oauthCallback\(url, provider\)/);
    expect(route).toContain("import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'");
    expect(completion).toMatch(/recoverPersistedAppSession\(config.readProfile, \{ attempts: 16, intervalMs: 250,[\s\S]*owner.assertCurrent\(ticket\)/);
  });
  it("一次性 OAuth state 保留足夠時間完成 LINE App 或 QR 授權，但仍維持短效限制", () => {
    const handoff = fs.readFileSync(handoffPath, "utf8");
    expect(handoff).toContain('const TTL_MS = 10 * 60 * 1000');
  });
});
