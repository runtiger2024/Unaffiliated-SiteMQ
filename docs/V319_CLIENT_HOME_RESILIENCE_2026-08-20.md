# V319 客戶端首頁資料載入容錯紀錄

## 根因

Android 客戶端首頁原本以單一 `Promise.all` 同時載入會員、包裹、集運、通知、錢包與計價設定。管理端已將 `walletEnabled` 關閉後，`/api/v1/wallet` 依設計回傳 `403 FEATURE_DISABLED`；但首頁將此正常的功能停用視為整個會員首頁的網路錯誤，因而顯示「暫時無法載入」。此問題與 LINE OAuth callback、使用者資料刪除或管理端 App 無關。

## 修正

首頁現在先取得會員資料與最小化客戶端功能旗標。當錢包關閉時，App 不會發送錢包 API 請求，也不會顯示錢包卡片。包裹、集運、通知與計價設定改採 `Promise.allSettled`；單一非核心摘要暫時失敗時，會員首頁保持可用並顯示局部同步提示。只有會員身分本身無法取得時，才會保留登入或全頁錯誤處理。

| 驗證項目 | 結果 |
|---|---|
| 功能旗標回歸 | V310／V312／V319 共 4 項通過。 |
| 完整回歸 | Vitest 243 個檔案通過、1,644 項通過、2 項跳過。 |
| 行動端驗證 | 客戶端 TypeScript 及 Android bundle 通過。 |
| OTA 發布 | `production` update group `954be9d3-eb17-455d-aef2-156172f22a2c`；Android update `01a01d01-1506-74d0-88e6-2dbe05a281f7`；iOS update `01a01d01-1506-777d-a29a-4f21219774a5`。 |

> 本次為既有功能的錯誤修復，不建立 IPA 或 AAB，不修改 Apple iOS build 6、Google Play versionCode 5、商店資料、公開發行設定或會員資料。
