# V366：Android 客戶端／管理端 LINE 登入對照修復

## 對照證據

使用者最新錄影顯示，兩個 App 都能完成 LINE 外部授權並收到「登入成功」提示，但結果不同。一般 Android 客戶端在約 0:05 至 0:14 進入白底完成頁，接著顯示「登入正在完成，請返回 App 後稍候再試」，必須手動返回；管理端在約 0:35 至 0:39 幾乎立即關閉完成頁並進入工作台。這排除 LINE channel、網路、帳號資格與正式 API 全面不可用，將問題收斂至客戶端的 Android custom-scheme 回跳完成協調。

| 項目 | 一般客戶端 | Android 管理端 |
|---|---|---|
| 原生 package | `com.runpiggy.client` | `com.runpiggy.admin` |
| callback scheme | `piggy://auth/complete` | `piggy-admin://auth/complete` |
| App 內登入完成模式 | AuthSession origin、Router completion 與 owner marker 同時協調 | AuthSession success result 直接交換一次性 code |
| 錄影結果 | 完成頁停留，手動返回 | 自動回跳工作台 |

## 根因

一般客戶端的 `piggy://auth/complete` 回跳會先掛載 Expo Router completion route，這正是錄影中的白底「正在安全完成登入」頁。此前版本把 Router 視為 fallback，若 SecureStore owner marker 尚在就等待 origin Activity 寫入 session；但 Google Play 實際回跳順序中，origin Activity 未保證在該等待窗內完成，因此 Router route 放棄交換並顯示要求手動返回的訊息。管理端沒有這套 owner marker／fallback 協調，而是以自己的 `piggy-admin` AuthSession success result 直接交換，因此可成功。

## V366 修復

Android 改為以**實際被 Google Play 回跳掛載的 Router completion route**作為唯一 handoff code 交換 owner。origin `openAuthSessionAsync` 成功 result 不再競爭一次性 code，而是最多等待 4 秒讓 Router 將 App token 寫入 SecureStore；一旦 session 可讀即自動導向首頁或 Email 補件頁。completion route 在 Android 直接交換 code，且不在交換期間呼叫 browser dismiss；iOS 維持既有 AuthSession owner 與已上架行為不變。

這仍維持 server handoff code 的單次消費安全性：一般 Android 的 code 只由 Router route 交換；origin Activity 只讀取已交換後的 session，不會再次送出 code。

## 驗證與發行影響

| 驗證 | 結果 |
|---|---|
| V362／V364／V343／V353 OAuth 回歸 | 4 檔 10 項通過。 |
| TypeScript | 通過。 |
| Android JavaScript／Hermes bundle | 以正式 API、`staging=false` 匯出成功。 |
| iOS | 無 JavaScript 發布、無 binary 變更；已上架 iOS 維持不變。 |
| Google Play | 此為 runtime `0.1.0` 相容 JavaScript 修復，可用 Android-only `production` OTA；不需建立新商店 binary。 |

待使用者確認後才發布 Android-only production OTA，並要求以 Google Play 安裝版完整關閉／重開兩次後連續測試 LINE 登入三次。

使用者確認後，V366 已發布至公開 `production` OTA group `50d323b5-85ba-4074-84e3-2b8d7690b024`。EAS 唯讀核對顯示僅有 Android update `01a09128-c6d3-71d2-a930-90cd5dfce8be`，runtime 為 `0.1.0`、branch 為 `production`、`isRollBackToEmbedded=false`；發布命令明確使用正式 API與 `EXPO_PUBLIC_STAGING_MODE=false`。未發布 iOS OTA、未建立 Google Play 新 binary，已上架 iOS 版本維持不變。
