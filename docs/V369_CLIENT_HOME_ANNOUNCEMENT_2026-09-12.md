# V369 客戶端首頁公告彈窗

## 需求與資料來源

網頁管理端「系統設定 → 公告管理」的首頁公告會持續使用既有正式 `calculator.config` 回應的 `announcement` 欄位，包含 `enabled`、`text` 與 `color`。iOS 與 Android 客戶端共用同一份首頁程式與 API client，因此不新增第二份公告資料、資料表或管理入口。

正式 API 唯讀核對已確認目前回傳公告欄位，且公告為啟用、具有非空文字及 warning 樣式。V369 將此公告帶入 App 首頁，而不改變網頁端既有公告顯示方式。

## 顯示與暫停規則

| 情況 | App 行為 |
|---|---|
| 公告未啟用或公告文字為空 | 不顯示彈窗。 |
| 公告啟用且客戶沒有有效暫停紀錄 | 首頁顯示「小跑豬重要公告」彈窗。 |
| 點選「知道了」 | 關閉本次彈窗；下次重新進入首頁仍可顯示。 |
| 點選「三天內不再顯示」 | 僅在該裝置安全保存 72 小時暫停紀錄；不會影響帳號登入資料、其他裝置或其他客戶。 |
| 暫停到期 | 公告如仍啟用，重新顯示。 |
| 管理端修改公告文字或樣式 | 以文字加樣式產生新版本，立即視為新版公告再次提示，不受舊公告暫停紀錄遮蔽。 |

公告內容支援較長文字的彈窗內捲動，按鈕保持可見。暫停紀錄僅使用獨立 SecureStore key `runpiggy_home_announcement_snooze_v1`，不會覆寫 OAuth token、會員 session 或其他 App 資料。

## 驗證與發行判定

V369 Vitest 共 5 項驗證公告啟用、空內容、版本變更、72 小時暫停與資料契約；一般客戶端 TypeScript 通過；在明確正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false` 下，iOS 與 Android Expo export 均各產出一個 Hermes bundle。這是 runtime `0.1.0` 相容的 JavaScript 功能，發布時可使用公開 client `production` OTA 同步推送 iOS 與 Android，不需建立 Google Play 或 App Store 新 binary；仍需使用者明確發行授權。

## 正式發布紀錄

使用者已明確授權後，V369 已發布至公開 `production` OTA group `b6dbac40-f177-48bd-b2d4-8326aa9e0b4a`。EAS 唯讀核對確認此群組僅含 iOS update `01a09e87-ab40-7f13-a1e9-4669557a696f` 與 Android update `01a09e87-ab40-75a5-bd58-2c3ebb48d500`；兩者皆為 branch `production`、runtime `0.1.0`、且 `isRollBackToEmbedded=false`。發布明確使用正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`。未建立 Google Play 或 App Store 新 binary，Android 管理端未受本次客戶端 OTA 影響。
