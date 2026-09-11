# V363：Android LINE 登入與管理端登出 P0 修復

## 事件與根因

V362 將 Android LINE OAuth 的一次性交換責任完全交給 Expo Router 的 `/auth/complete` route。最新真機回報顯示此策略仍會落入「登入交換失敗」：Android 在 Custom Tab 結束時可能同時恢復發起 `openAuthSessionAsync` 的 Activity 與 custom-scheme Router Activity；僅讓 Router route 交換，無法穩定處理這個實際回復順序。

V363 將**發起中的 AuthSession 成功 result**恢復為 Android 與 iOS 的主交換入口，Router `/auth/complete` 保留為深連結晚到或無活動 session 時的 fallback。兩個入口仍透過共享的一次性 code promise 避免同一 JavaScript context 重複交換；若 Android 在另一個 JavaScript context 已先成功交換並將 App token 寫入 SecureStore，fallback 或主入口會讀取既有有效 session 並直接進入 App，而不顯示誤導性的「登入交換失敗」。

Android 管理端的登出問題則來自 V360 恢復的管理端程式中，共用 `AdminShell` 只保留操作日誌，沒有將既有 `adminAuth.logout()` 連接至所有管理頁的可見入口。V363 在 AdminShell header 恢復紅色「登出」按鈕，清除管理憑證後導回 `/admin/login`；因此所有總覽、倉庫、包裹、集運、財務與設定頁均可登出。

## 修復與驗證

| 範圍 | V363 行為 |
|---|---|
| Android LINE AuthSession | `openAuthSessionAsync` success result 成為主完成入口，直接交換 handoff code。 |
| Android Router fallback | 保留 code guard；若另一 JS context 已完成交換，使用既有 SecureStore session 回復登入。 |
| iOS | 維持 build 14 已驗收的 AuthSession 行為；未發布 iOS OTA。 |
| Android 管理端 | 每個 AdminShell 頁面可見「登出」，會清除管理 token 並回到管理登入頁。 |

行動端 OAuth 契約 3 檔 7 項通過；完整行動端 Vitest 8 檔 20 項通過；Android 管理端登出回歸 1 項通過；客戶端、正式專案與管理端 TypeScript 均通過；最新 Android 客戶端與管理端 Hermes bundle 匯出成功。

## 發行範圍

此批為 Android JavaScript 修復，需在使用者確認後分別發布：一般 Android 客戶端至公開 `production` OTA，以及 Android 管理端至 `production-internal` OTA。管理端如需提供重新安裝包，會另建 internal APK。此批不建立 Google Play 新版本、不發布 iOS OTA，亦不變更正在 Apple App Review 的 iOS build 14。

使用者授權後，Android 客戶端 V363 已發布至公開 `production` OTA group `7c3c1e34-86d3-4297-8828-020b45d18ba8`，Android update ID 為 `01a090a8-ad2f-78dc-a0e5-6c3e7ebc5eb6`；Android 管理端已發布至 `production-internal` OTA group `5136d724-853b-484d-bbcf-0b4a7f5937d4`，Android update ID 為 `01a090a9-d4f1-75a4-9f86-c04130a3a0a6`。兩者均為 runtime `0.1.0`、正式 API、`staging=false`，且唯讀核對沒有發布至 iOS。

管理端內部 APK build `1419ec75-c787-49b4-8642-46650b0b9e18` 已完成，package 為 `com.runpiggy.admin`、profile 為 `productionInternal`、channel 為 `production-internal`。APK 已下載並通過 ZIP 封裝測試，大小為 94,193,431 bytes，SHA-256 為 `558efc535faa09c9b9da7569b8f66802be0c7e5f3e41a74c84386dfefc404622`。未建立 Google Play 新版本、未發布 iOS OTA，Apple build 14 審查未改動。
