# V377 待補充資訊包裹可續填修復

**日期：**2026-10-08  
**範圍：**iOS／Android 客戶端  
**狀態：**程式與驗證完成，待授權發布 OTA

## 問題確認

使用者提供的畫面中，兩筆包裹的狀態為 `PENDING_INFO`（待補充資訊）。此狀態代表無主包裹已歸戶、正在等待會員補齊商品與計費資料。

深度檢閱發現，既有後端已有受登入保護的 `packages.submitClaimInfo` 流程，會在補件後轉為 `PENDING_REVIEW` 並通知管理員；但行動端「我的包裹」只把 `PENDING`、`RECEIVED` 視為可操作，導致 `PENDING_INFO` 卡片沒有 `onPress` 導向，形成使用者看到「待補充資訊」卻無法填寫的死結。

## 修復內容

1. **我的包裹入口**
   - `PENDING_INFO` 卡片可直接點擊。
   - 另提供明確的「立即補充商品資訊」按鈕與無障礙標籤。
   - 如管理員有留下補充說明，會在卡片顯示。

2. **補充資料表單**
   - 共用 `package-edit` 路由接受 `PENDING_INFO`。
   - 顯示物流編號、商品名稱、件數、商品連結、型號、規格／尺寸、計費類別與備註。
   - 送出使用既有受登入保護的 `packages.submitClaimInfo`，不更動包裹所有權或倉庫資料。
   - 成功後狀態進入管理員審核，並沿用 LINE／通知中心提醒。
   - `PENDING_INFO` 的既有流程不強制補交圖片，與後端既有補件契約一致；一般預報包裹與已入庫包裹的商品照片規則維持不變。

3. **計費類別一致性**
   - `PENDING_INFO` 補件表單與即時無主包裹認領表單均提供「特殊設備／機械類」。
   - 補充 `exceptionNote`／`claimReviewStatus` 型別，避免管理員說明在 App 遺失。

## 驗證

| 項目 | 結果 |
|---|---|
| V377 專屬行動端 Vitest | 4 項通過 |
| 相關行動端回歸 | 9 項通過 |
| 行動端完整 Vitest | 16 檔／42 項通過 |
| 行動端 TypeScript | 通過 |
| 後端無主包裹與功能旗標回歸 | 2 檔／30 項通過 |
| 網站 TypeScript | 通過 |
| iOS／Android Hermes export | runtime `0.1.0`、`0.1.1` 均以正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false` 匯出通過 |
| Git diff 檢查 | 通過 |

## 發布範圍

本次是純行動端 JavaScript／表單路由修復；正式 API 已存在且不需資料庫、Render 或商店 binary 變更。

由於公開客戶端仍同時存在 runtime `0.1.0` 與已送審／新版 runtime `0.1.1`，需在 `production` branch 對兩個 runtime 各發布一組 iOS＋Android OTA。使用者完全關閉再開啟 App 後，會載入相容 runtime 的修復版本。
