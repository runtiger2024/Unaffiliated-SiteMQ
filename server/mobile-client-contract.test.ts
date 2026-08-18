import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

describe("Expo App 認證用戶端契約", () => {
  it("以 LINE、Google 或 Apple OAuth 取得 App token、保存 SecureStore，並在 401 時執行 refresh rotation", async () => {
    const source = await readFile(new URL("../../piggy-mobile/src/api/client.ts", import.meta.url), "utf8");
    expect(source).toContain('"public.lineAppLoginUrl"');
    expect(source).toContain('"public.googleAppLoginUrl"');
    expect(source).toContain('"public.appleAppLogin"');
    expect(source).toContain('"public.appToken.exchangeOAuthCode"');
    expect(source).toContain('"public.appToken.refresh"');
    expect(source).toContain("await tokenStore.save(result.appTokens.accessToken, result.appTokens.refreshToken)");
    expect(source).toContain("error.status !== 401");
  });

  it("限定個人資料更新欄位並透過 App v1 PATCH 寫入，登出時撤銷並清除本機 token", async () => {
    const client = await readFile(new URL("../../piggy-mobile/src/api/client.ts", import.meta.url), "utf8");
    const profile = await readFile(new URL("../../piggy-mobile/app/profile.tsx", import.meta.url), "utf8");
    expect(client).toContain('method: "PATCH"');
    expect(client).toContain('request<{ success: true }>("/api/v1/me"');
    expect(client).toContain('"public.appToken.logout"');
    expect(client).toContain("await tokenStore.clear()");
    expect(profile).toContain("appData.updateProfile({ name: name.trim(), phone: phone.trim(), defaultAddress: defaultAddress.trim()");
    expect(profile).toContain("await appAuth.logout()");
  });

  it("預報包裹只透過既有 App v1 user-bound 寫入端點提交受限欄位", async () => {
    const client = await readFile(new URL("../../piggy-mobile/src/api/client.ts", import.meta.url), "utf8");
    const prealert = await readFile(new URL("../../piggy-mobile/app/package-prealert.tsx", import.meta.url), "utf8");
    expect(client).toContain('request<{ id: number }>("/api/v1/packages"');
    expect(client).toContain('method: "POST"');
    expect(prealert).toContain("appData.createPackage(input[0])");
    expect(prealert).toContain("!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 999");
    expect(prealert).toContain("maxLength={500}");
  });

  it("集運單畫面僅提交可用包裹、完整免責聲明與 App v1 冪等性鍵", async () => {
    const client = await readFile(new URL("../../piggy-mobile/src/api/client.ts", import.meta.url), "utf8");
    const shipmentCreate = await readFile(new URL("../../piggy-mobile/app/shipment-create.tsx", import.meta.url), "utf8");
    expect(client).toContain('"Idempotency-Key": options.idempotencyKey');
    expect(client).toContain('request<{ id: number; shipmentNo?: string | null; status?: string; totalCost?: string | number | null; replayed: boolean; appPaymentHandoff?');
    expect(shipmentCreate).toContain('item.status === "RECEIVED" || item.status === "RETURNED"');
    expect(shipmentCreate).toContain("if (!disclaimerAgreed) return setError");
    expect(shipmentCreate).toContain("保丟不保損原則");
    expect(shipmentCreate).toContain("appData.createShipment(");
  });

  it("集運單畫面可透過 App API 顯示既有計價流程回傳的費用、重量與逐項附加費明細", async () => {
    const client = await readFile(new URL("../../piggy-mobile/src/api/client.ts", import.meta.url), "utf8");
    const shipmentCreate = await readFile(new URL("../../piggy-mobile/app/shipment-create.tsx", import.meta.url), "utf8");
    expect(client).toContain('request<ShipmentPreview>("/api/v1/shipments/preview"');
    expect(shipmentCreate).toContain("await appData.previewShipment({");
    expect(shipmentCreate).toContain("各項費用");
    expect(shipmentCreate).toContain("本次集運預估合計");
    expect(shipmentCreate).toContain("preview.breakdown.surcharges.map");
  });

  it("待付款集運單可顯示銀行帳號並使用原生剪貼簿一鍵複製", async () => {
    const client = await readFile(new URL("../../piggy-mobile/src/api/client.ts", import.meta.url), "utf8");
    const shipments = await readFile(new URL("../../piggy-mobile/app/shipments.tsx", import.meta.url), "utf8");
    expect(client).toContain('request<BankPaymentInfo | null>("/api/v1/payment-info")');
    expect(shipments).toContain('import * as Clipboard from "expo-clipboard"');
    expect(shipments).toContain("await Clipboard.setStringAsync(bankInfo.account)");
    expect(shipments).toContain("複製匯款帳號");
  });

  it("集運單取消只在既有規則可取消的狀態顯示，並使用確認提示後呼叫 App API", async () => {
    const shipments = await readFile(new URL("../../piggy-mobile/app/shipments.tsx", import.meta.url), "utf8");
    expect(shipments).toContain('import { ActivityIndicator, Alert, FlatList');
    expect(shipments).toContain('const cancellable = ["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(item.status)');
    expect(shipments).toContain("Alert.alert(\"取消集運單\"");
    expect(shipments).toContain("await appData.cancelShipment(id)");
  });
  it("待付款銀行轉帳可選取受限圖片並上傳為審核中付款憑證", async () => {
    const client = await readFile(new URL("../../piggy-mobile/src/api/client.ts", import.meta.url), "utf8");
    const shipments = await readFile(new URL("../../piggy-mobile/app/shipments.tsx", import.meta.url), "utf8");
    expect(client).toContain('request<{ success: true; status: "AWAITING_REVIEW" }>(`/api/v1/shipments/${id}/proof`');
    expect(shipments).toContain('import * as ImagePicker from "expo-image-picker"');
    expect(shipments).toContain("ImagePicker.launchImageLibraryAsync");
    expect(shipments).toContain("5 * 1024 * 1024");
    expect(shipments).toContain("await appData.submitShipmentProof(id");
    expect(shipments).toContain("選取並上傳付款憑證");
  });

  it("原生 App 保有可由首頁進入的 LINE／Google／Apple 登入、錢包與通知中心路由", async () => {
    const home = await readFile(new URL("../../piggy-mobile/app/index.tsx", import.meta.url), "utf8");
    const login = await readFile(new URL("../../piggy-mobile/app/login.tsx", import.meta.url), "utf8");
    const wallet = await readFile(new URL("../../piggy-mobile/app/wallet.tsx", import.meta.url), "utf8");
    const notifications = await readFile(new URL("../../piggy-mobile/app/notifications.tsx", import.meta.url), "utf8");
    expect(home).toContain('router.push("/login")');
    expect(home).toContain('route: "/wallet"');
    expect(home).toContain('route: "/notifications"');
    expect(login).toContain("使用 LINE 登入／註冊");
    expect(login).toContain("使用 Google／Gmail 登入／註冊");
    expect(login).toContain("AppleAuthentication.AppleAuthenticationButton");
    expect(wallet).toContain("appData.wallet()");
    expect(notifications).toContain("appData.notifications()");
  });
});
