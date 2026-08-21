# V333 雙平台最新審查狀態唯讀核對

本次僅查詢 Apple App Store Connect API 與已登入 Google Play Console，未編輯、提交、撤回、上傳、發行或變更任何商店資源。

| 平台 | 最新結果 | 判讀 |
|---|---|---|
| Apple App Store | iOS `1.0` 顯示 `REJECTED`；build `6` 仍存在；release type 為 `AFTER_APPROVAL` | Apple 審查已完成且遭拒，必須先取得並處理具體 rejection reason，修正後重新提交同版或必要時建立新 build。 |
| Google Play | 正式軌道已載入：`5 (0.1.0)` 為「有效」，且「版正處於審核階段」；台灣 1 個國家／地區；安裝數 0 | Google Play versionCode `5` 仍在正式審查，沒有被拒或暫停的跡象。 |

## 後續處理邊界

Apple `REJECTED` 是平台狀態變更，應先讀取 App Store Connect 的 rejection reason／Resolution Center 訊息，再判斷是否可透過伺服器或相容 OTA 修正，或必須上傳新的 iOS binary。未確認 Apple 審查意見前，不應假設原因或重新提交。

Google Play 未出現被拒或暫停證據，正式版 versionCode `5` 仍為有效且審核中。
