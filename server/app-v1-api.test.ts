import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

describe("App v1 API 契約", () => {
  it("提供版本化 user-bound 端點與統一 envelope", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.use("/api/v1"');
    expect(source).toContain('res.json({ data, error: null, meta })');
    expect(source).toContain('"/api/v1/me"');
    expect(source).toContain('"/api/v1/packages"');
    expect(source).toContain('appApiRouter.get("/api/v1/packages/:id"');
    expect(source).toContain('"/api/v1/shipments"');
    expect(source).toContain('appApiRouter.get("/api/v1/shipments/:id"');
    expect(source).toContain('"/api/v1/wallet"');
    expect(source).toContain("Math.min(100");
    expect(source).toContain("verifyAppAccessToken");
  });
  it("個人資料更新只允許有限欄位並維持使用者綁定", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.patch("/api/v1/me"');
    expect(source).toContain('"defaultAddress"');
    expect(source).toContain("await updateUserProfile((req as any).appUser.id, update)");
    expect(source).toContain("沒有可更新的欄位");
  });
  it("預報包裹建立重用 user-bound 共用 router，統一套用商品照片與管理員通知流程", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.post("/api/v1/packages"');
    expect(source).toContain("packagesRouter.createCaller");
    expect(source).toContain("caller.create({");
    expect(source).toContain("productImages: Array.isArray(input.productImages) ? input.productImages : []");
  });
  it("App 包裹詳情重用 user-bound packages.getById，避免以列表資料或任意 ID 洩露照片與分箱", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.get("/api/v1/packages/:id"');
    expect(source).toContain("caller.getById({ id })");
    expect(source).toContain('"NOT_FOUND"');
  });
  it("已入庫包裹補件只將實際 JSON 欄位轉交共用 router，避免 omitted 欄位誤觸安全 guard", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    const inputAdapter = await readFile(new URL("./services/appPackageUpdateInput.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.patch("/api/v1/packages/:id"');
    expect(source).toContain("const update = selectAppPackageUpdateInput(req.body)");
    expect(source).toContain("await caller.update({ id, ...update })");
    expect(inputAdapter).toContain("Object.prototype.hasOwnProperty.call(source, field)");
    expect(inputAdapter).toContain("source[field] !== undefined");
  });
  it("App 集運詳情重用 user-bound shipments.getById，避免任意集運單 ID 存取收件與付款資訊", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.get("/api/v1/shipments/:id"');
    expect(source).toContain("await caller.getById({ id })");
    expect(source).toContain('"NOT_FOUND"');
  });
  it("錢包端點提供受錢包所有權限制的交易分頁，且維持 page 上限", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.get("/api/v1/wallet"');
    expect(source).toContain("listTransactions(wallet.id, { page, limit })");
    expect(source).toContain("transactions: transactionPage");
    expect(source).toContain("Math.min(100, Math.max(1");
  });
  it("App 集運單寫入重用既有交易流程，要求免責聲明、輸入邊界與使用者範圍冪等性鍵", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    const routerSource = await readFile(new URL("./routers/shipments.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.post("/api/v1/shipments"');
    expect(source).toContain('req.headers["idempotency-key"]');
    expect(source).toContain("getShipmentByAppRequestKey(user.id, requestKey)");
    expect(source).toContain("shipmentsRouter.createCaller");
    expect(source).toContain("請同意免責聲明才能建立集運單");
    expect(source).toContain('"ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"');
    expect(source).toContain('"NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"');
    expect(routerSource).toContain("appRequestKey: z.string().min(8).max(128).optional()");
  });
  it("App 集運單費用預覽重用既有 user-bound 計價 procedure 並限制輸入邊界", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.post("/api/v1/shipments/preview"');
    expect(source).toContain("caller.preview({ packageIds, deliveryLocationRate");
    expect(source).toContain("packageIds.length > 50");
    expect(source).toContain("偏遠地區費率無效");
  });
  it("待付款 App 集運單可讀取已限制欄位的銀行付款資訊", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.get("/api/v1/payment-info"');
    expect(source).toContain('getSettingByKey("bank_info")');
    expect(source).toContain("account ? { bankName, branch, account, holder } : null");
  });
  it("App 集運單取消重用既有 user-bound 取消 procedure，避免重複實作退款與包裹回退規則", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    const shipmentSource = await readFile(new URL("./routers/shipments.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.delete("/api/v1/shipments/:id"');
    expect(source).toContain("await caller.cancel({ id })");
    expect(shipmentSource).toContain('await updateShipment(input.id, { status: "CANCELLED" } as any)');
    expect(shipmentSource).toContain('await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any)');
  });
  it("付款憑證上傳限制圖片 MIME、5 MB 大小，並重用既有 user-bound submitProof 審核流程", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.post("/api/v1/shipments/:id/proof"');
    expect(source).toContain('"image/jpeg": "jpg"');
    expect(source).toContain("buffer.length > 5 * 1024 * 1024");
    expect(source).toContain("shipment-proofs/${user.id}/${nanoid()}.${ext}");
    expect(source).toContain("caller.submitProof({ id, proofUrl: url })");
  });
  it("App 綠界與藍新重新付款沿用既有 user-bound procedure，僅回傳短效簽章 handoff", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    const handoff = await readFile(new URL("./services/appPaymentHandoff.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.post("/api/v1/shipments/:id/payment-retry"');
    expect(source).toContain("caller.retryEcpayPayment");
    expect(source).toContain("caller.retryNewebpayPayment");
    expect(source).toContain("paymentHandoff((req as any).appUser.id");
    expect(handoff).toContain("crypto.timingSafeEqual");
    expect(handoff).toContain("HANDOFF_TTL_MS");
  });
});
