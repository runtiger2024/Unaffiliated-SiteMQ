# 管理端 Android 內部安裝包交付紀錄

## 交付範圍

此安裝包僅供小跑豬管理端內部安裝，未提交 Google Play 或其他商店。應用程式識別碼為 `com.runpiggy.admin`，使用 `productionInternal` profile、`production-internal` OTA channel，並對接正式 API `https://runpiggy-api.onrender.com`；`EXPO_PUBLIC_STAGING_MODE` 為 `false`。

| 項目 | 結果 |
|---|---|
| EAS build ID | `f5c99a6f-684f-42fe-975f-ca7ab621b3c1` |
| 套件版本 | `0.1.0` |
| Android build version | `1` |
| runtimeVersion | `0.1.0` |
| 發佈型態 | Internal APK，未送商店 |
| APK 完整性 | ZIP 結構驗證通過 |
| SHA-256 | `09843d9ecab969ea6a9dc2ecde7686875e65ab8f883510a5278f79bbe60997a0` |

## 安裝方式

請在 Android 裝置下載 APK 後，於系統提示時允許本次下載來源安裝未知應用程式，再完成安裝。首次開啟時會使用正式 API；管理員帳號須依既有權限登入。此包採 `production-internal` channel，後續相容的管理端 OTA 會在重新開啟 App 時自動取得。

> 此 APK 不屬於 Google Play 公開版本，也不會變更客戶端 `com.runpiggy.client`、Apple App Store 送審或既有 production 資料。
