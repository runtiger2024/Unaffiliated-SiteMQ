/**
 * V58 入庫時自動配對客戶預報包裹 - Vitest 測試
 *
 * 測試範圍：
 * 1. findForecastedByTrackingNumber 函式邏輯（純函式層）
 * 2. admin/packages.ts create mutation 的 matchForecastedId 邏輯
 * 3. lookupForecasted query 的輸入驗證
 * 4. 前端 AdminPackages.tsx 的 matchForecastedId 傳遞邏輯
 */

import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";

// ─── 讀取相關檔案內容 ───
const adminPackagesRouterPath = path.resolve(
  __dirname,
  "routers/admin/packages.ts"
);
const dbPackagesPath = path.resolve(__dirname, "db/packages.ts");
const adminPackagesFrontendPath = path.resolve(
  __dirname,
  "../client/src/pages/admin/AdminPackages.tsx"
);

const routerContent = fs.readFileSync(adminPackagesRouterPath, "utf-8");
const dbContent = fs.readFileSync(dbPackagesPath, "utf-8");
const frontendContent = fs.readFileSync(adminPackagesFrontendPath, "utf-8");

// ─── 後端：findForecastedByTrackingNumber ───
describe("V58 - findForecastedByTrackingNumber (server/db/packages.ts)", () => {
  it("函式已 export", () => {
    expect(dbContent).toMatch(
      /export\s+async\s+function\s+findForecastedByTrackingNumber/
    );
  });

  it("查詢條件包含 status = PENDING（只配對待入庫的預報包裹）", () => {
    expect(dbContent).toMatch(/status.*PENDING|PENDING.*status/);
  });

  it("查詢條件包含 trackingNumber 精確比對", () => {
    expect(dbContent).toMatch(/eq\(packages\.trackingNumber/);
  });

  it("JOIN users 表以取得客戶姓名和會員編號", () => {
    expect(dbContent).toMatch(/leftJoin\(users/);
    expect(dbContent).toMatch(/userName.*users\.name|users\.name.*userName/);
    expect(dbContent).toMatch(/memberNo.*users\.memberNo|users\.memberNo.*memberNo/);
  });

  it("回傳欄位包含 userId（用於前端自動填入客戶）", () => {
    // findForecastedByTrackingNumber 的 select 區塊應包含 userId
    const funcStart = dbContent.indexOf("export async function findForecastedByTrackingNumber");
    const funcEnd = dbContent.indexOf("export async function", funcStart + 1);
    const funcBody = dbContent.slice(funcStart, funcEnd === -1 ? undefined : funcEnd);
    expect(funcBody).toMatch(/userId.*packages\.userId|packages\.userId.*userId/);
  });

  it("回傳欄位包含 productName 和 quantity（用於前端預填商品資訊）", () => {
    const funcStart = dbContent.indexOf("export async function findForecastedByTrackingNumber");
    const funcEnd = dbContent.indexOf("export async function", funcStart + 1);
    const funcBody = dbContent.slice(funcStart, funcEnd === -1 ? undefined : funcEnd);
    expect(funcBody).toMatch(/productName/);
    expect(funcBody).toMatch(/quantity/);
  });

  it("使用 .limit(1) 避免多筆結果", () => {
    const funcStart = dbContent.indexOf("export async function findForecastedByTrackingNumber");
    const funcEnd = dbContent.indexOf("export async function", funcStart + 1);
    const funcBody = dbContent.slice(funcStart, funcEnd === -1 ? undefined : funcEnd);
    expect(funcBody).toMatch(/\.limit\(1\)/);
  });

  it("trackingNumber 有 .trim() 處理（避免空白字元導致配對失敗）", () => {
    const funcStart = dbContent.indexOf("export async function findForecastedByTrackingNumber");
    const funcEnd = dbContent.indexOf("export async function", funcStart + 1);
    const funcBody = dbContent.slice(funcStart, funcEnd === -1 ? undefined : funcEnd);
    expect(funcBody).toMatch(/\.trim\(\)/);
  });
});

// ─── 後端：lookupForecasted query ───
describe("V58 - lookupForecasted query (server/routers/admin/packages.ts)", () => {
  it("lookupForecasted 路由已定義", () => {
    expect(routerContent).toMatch(/lookupForecasted\s*:\s*adminProcedure/);
  });

  it("使用 adminProcedure（需管理員權限）", () => {
    const queryStart = routerContent.indexOf("lookupForecasted");
    const queryEnd = routerContent.indexOf("create:", queryStart);
    const queryBody = routerContent.slice(queryStart, queryEnd);
    expect(queryBody).toMatch(/adminProcedure/);
  });

  it("輸入驗證：trackingNumber 為必填字串", () => {
    const queryStart = routerContent.indexOf("lookupForecasted");
    const queryEnd = routerContent.indexOf("create:", queryStart);
    const queryBody = routerContent.slice(queryStart, queryEnd);
    expect(queryBody).toMatch(/trackingNumber.*z\.string/);
  });

  it("呼叫 findForecastedByTrackingNumber", () => {
    const queryStart = routerContent.indexOf("lookupForecasted");
    const queryEnd = routerContent.indexOf("create:", queryStart);
    const queryBody = routerContent.slice(queryStart, queryEnd);
    expect(queryBody).toMatch(/findForecastedByTrackingNumber/);
  });
});

// ─── 後端：create mutation 的 matchForecastedId 邏輯 ───
describe("V58 - create mutation matchForecastedId 邏輯 (server/routers/admin/packages.ts)", () => {
  it("create mutation 的 input schema 包含 matchForecastedId（可選）", () => {
    const createStart = routerContent.indexOf("create:");
    const updateStart = routerContent.indexOf("update:", createStart);
    const createBody = routerContent.slice(createStart, updateStart);
    expect(createBody).toMatch(/matchForecastedId.*z\.number.*optional|z\.number.*optional.*matchForecastedId/);
  });

  it("matchForecastedId 存在時，驗證預報包裹狀態為 PENDING", () => {
    const createStart = routerContent.indexOf("create:");
    const updateStart = routerContent.indexOf("update:", createStart);
    const createBody = routerContent.slice(createStart, updateStart);
    expect(createBody).toMatch(/status.*!==.*PENDING|PENDING.*status/);
  });

  it("matchForecastedId 存在時，驗證物流單號與預報包裹一致", () => {
    const createStart = routerContent.indexOf("create:");
    const updateStart = routerContent.indexOf("update:", createStart);
    const createBody = routerContent.slice(createStart, updateStart);
    expect(createBody).toMatch(/trackingNumber.*!==.*trackingNumber|物流單號與預報包裹不符/);
  });

  it("配對成功時，呼叫 updatePackage 而非 createPackage（不建立新包裹）", () => {
    const createStart = routerContent.indexOf("create:");
    const updateStart = routerContent.indexOf("update:", createStart);
    const createBody = routerContent.slice(createStart, updateStart);
    // matchForecastedId 分支應有 updatePackage
    expect(createBody).toMatch(/await updatePackage\(matchForecastedId/);
  });

  it("配對成功時，將包裹狀態更新為 RECEIVED", () => {
    const createStart = routerContent.indexOf("create:");
    const updateStart = routerContent.indexOf("update:", createStart);
    const createBody = routerContent.slice(createStart, updateStart);
    expect(createBody).toMatch(/status.*RECEIVED|RECEIVED.*status/);
  });

  it("配對成功時，保留客戶填寫的商品名稱（若管理員未填寫）", () => {
    const createStart = routerContent.indexOf("create:");
    const updateStart = routerContent.indexOf("update:", createStart);
    const createBody = routerContent.slice(createStart, updateStart);
    // 應有條件判斷：管理員填寫的商品名稱與預報不同才覆蓋
    expect(createBody).toMatch(/productName.*forecasted\.productName|forecasted\.productName.*productName/);
  });

  it("找不到預報包裹時，拋出 NOT_FOUND 錯誤", () => {
    const createStart = routerContent.indexOf("create:");
    const updateStart = routerContent.indexOf("update:", createStart);
    const createBody = routerContent.slice(createStart, updateStart);
    expect(createBody).toMatch(/NOT_FOUND/);
  });

  it("直接從 db/packages 匯入 findForecastedByTrackingNumber（繞過 barrel export）", () => {
    expect(routerContent).toMatch(
      /from\s+["']\.\.\/\.\.\/db\/packages["']/
    );
    expect(routerContent).toMatch(/findForecastedByTrackingNumber/);
  });
});

// ─── 前端：AdminPackages.tsx 的配對 UI 邏輯 ───
describe("V58 - AdminPackages.tsx 前端配對 UI", () => {
  it("forecastedMatch state 已宣告", () => {
    expect(frontendContent).toMatch(/forecastedMatch.*useState|useState.*forecastedMatch/);
  });

  it("matchForecastedId state 已宣告（null=未選擇, id=配對, -1=忽略）", () => {
    expect(frontendContent).toMatch(/matchForecastedId.*useState|useState.*matchForecastedId/);
  });

  it("trackingDebounce ref 已宣告（避免每次輸入都觸發查詢）", () => {
    expect(frontendContent).toMatch(/trackingDebounce.*useRef|useRef.*trackingDebounce/);
  });

  it("lookupForecastedPackage 函式已定義", () => {
    expect(frontendContent).toMatch(/const\s+lookupForecastedPackage\s*=/);
  });

  it("trackingNumber 輸入時觸發 debounce 查詢（500ms）", () => {
    expect(frontendContent).toMatch(/trackingDebounce.*500|500.*trackingDebounce/);
  });

  it("找到預報時顯示配對提示卡（amber 樣式）", () => {
    expect(frontendContent).toMatch(/border-amber-400|bg-amber-/);
  });

  it("提示卡顯示客戶姓名和會員編號", () => {
    expect(frontendContent).toMatch(/forecastedMatch\.userName/);
    expect(frontendContent).toMatch(/forecastedMatch\.memberNo/);
  });

  it("提示卡顯示預報商品名稱", () => {
    expect(frontendContent).toMatch(/forecastedMatch\.productName/);
  });

  it("有「使用此預報，直接入庫至客戶」按鈕", () => {
    expect(frontendContent).toMatch(/使用此預報.*直接入庫至客戶|直接入庫至客戶/);
  });

  it("有「忽略，建立無主包裹」按鈕", () => {
    expect(frontendContent).toMatch(/忽略.*建立無主包裹|建立無主包裹/);
  });

  it("選擇配對後自動填入 userId 和商品資訊", () => {
    expect(frontendContent).toMatch(/setMatchForecastedId\(forecastedMatch\.id\)/);
    expect(frontendContent).toMatch(/userId.*forecastedMatch\.userId|forecastedMatch\.userId.*userId/);
  });

  it("選擇配對後顯示綠色確認提示（green 樣式）", () => {
    expect(frontendContent).toMatch(/border-green-400|bg-green-/);
  });

  it("createMutation.mutate 傳入 matchForecastedId 參數", () => {
    expect(frontendContent).toMatch(/matchForecastedId.*matchForecastedId|matchForecastedId.*forecastedMatch\.id/);
  });

  it("createMutation.onSuccess 根據是否配對顯示不同 toast 訊息", () => {
    expect(frontendContent).toMatch(/配對入庫|已直接歸屬至客戶/);
  });

  it("Dialog 關閉時重置 forecastedMatch 和 matchForecastedId", () => {
    expect(frontendContent).toMatch(/setForecastedMatch\(null\)/);
    expect(frontendContent).toMatch(/setMatchForecastedId\(null\)/);
  });
});
