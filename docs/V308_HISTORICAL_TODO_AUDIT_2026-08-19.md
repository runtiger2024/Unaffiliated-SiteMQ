# V308 歷史待辦稽核紀錄

本次稽核僅結案已被後續正式版本、OTA 或商店送審流程完全取代的重複歷史待辦；沒有修改正式 API、資料庫、OTA 或任一商店設定。

| 稽核項目 | 結論 | 依據 |
|---|---|---|
| 靜態與單元回歸歷史待辦 | 已結案 | 2026-08-19 `pnpm test`：240 個測試檔通過、2 個跳過；1,632 項測試通過、2 項跳過。 |
| staging preview／本機 Gradle 歷史建置 | 已結案 | 後續 EAS preview 及 production-internal artifact 已取代；沙箱本機缺少可靠 Android SDK build-tools，不產生不可信建置物。 |
| OAuth／OTA 舊驗收項目 | 已結案 | V293–V299 已完成自訂網域 callback、原生回呼、production OTA 與 iOS／Android 真機登入／Email 行為驗收。 |
| 客戶端商店前置與台灣首發 | 已結案 | Google Play versionCode 5 已送交審查；iOS 1.0 build 6 已送交 App Store 公開審查。管理端明確維持內部 APK，不進商店。 |
| Google 審核專用帳號 | 已結案 | 已採 Google 自助登入與 LINE 綁定流程，取代建立受限假審核帳號的舊方案。 |

以下項目不在本次結案範圍：Apple／Google 平台審查結果、管理端 iOS internal 簽章材料與未來必要的外部真機操作。

## 公開審查唯讀追蹤

2026-08-19 以 App Store Connect API 唯讀確認，客戶端 iOS 版本 `1.0` 仍為 `WAITING_FOR_REVIEW`，關聯 build `6` 的處理狀態為 `VALID`，並維持核准後發行設定。此查詢沒有更新、送出或刪除任何 Apple 資源。Google Play versionCode 5 仍保留「審查中的變更」的既有平台狀態；本輪未進入 Google Play Console 進行操作。
