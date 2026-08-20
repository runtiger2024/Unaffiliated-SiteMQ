# V331 商店送審狀態唯讀核對

本紀錄僅以 Apple App Store Connect API 與使用者已登入的 Google Play Console 進行唯讀查詢；未建立、編輯、提交、撤回或發布任何商店資源。

| 平台 | 公開版本 | 最新唯讀狀態 | 原生版本是否需要立即替換 |
|---|---|---|---|
| Apple App Store | iOS `1.0`，build `6` | `WAITING_FOR_REVIEW`；build 6 為 `VALID`；核准後發行 | 否。此次沒有 iOS 原生權限、SDK、runtimeVersion、bundle ID 或 build number 變更。 |
| Google Play | Android `versionCode 5`／`0.1.0` | 正式版顯示「有效」，版本 5 正處於審核階段，台灣 1 個國家／地區，安裝數 0 | 否。此次未建立或上傳新的 AAB。 |

## OTA 與新版本的邊界

目前修復主要為伺服器端、相容 runtime `0.1.0` 的 JavaScript OTA、登入流程與管理端 internal OTA。公開客戶端會使用 `production` OTA；內部 APK 使用 `production-internal` OTA。這些更新不會更改 Google Play 的 versionCode 5 或 App Store Connect 的 iOS build 6。

只有變更 native Android/iOS binary 時才需要建立新商店版本，例如新增原生權限、SDK、Expo native module、URL scheme／intent filter、runtimeVersion、bundle／package ID、版本號或 Android AAB／iOS IPA。審查等待期間，公開版 OTA 僅應用於原有用途內的錯誤修復與小型相容性調整；重大新功能或原生變更應保留給下一個送審版本。
