# V317 Android 重新安裝包交付紀錄

本次產物僅供內部重新安裝驗收，未提交 Google Play、App Store 或其他商店，亦不會取代正在審查中的客戶端 AAB／iOS build。

| App | Package | EAS Build | Profile／Channel | 下載連結 | 基本驗證 |
|---|---|---|---|---|---|
| 客戶端 | `com.runpiggy.client` | `b0f47828-dcde-47cc-a495-93e643dc3b07` | `productionInternal`／`production-internal` | [下載 client APK](https://expo.dev/artifacts/eas/YfQuV45-i2OGI_dxu6ccn_K_U6Jvn3eeIeMmS5BA428.apk) | ZIP header `PK\x03\x04`；正式 API；納入 Android `piggy://auth/complete` LINE callback。 |
| 管理端 | `com.runpiggy.admin` | `f2b8829e-e3db-45af-a10d-2623c1ef34ef` | `productionInternal`／`production-internal` | [下載 admin APK](https://expo.dev/artifacts/eas/YeeHbRPHMokA9D9ZMSQQd29e0wnpkBRLNkXbBzbvMzA.apk) | ZIP header `PK\x03\x04`；正式 API；納入 App Bearer 自動恢復。 |

| 本機附件檔名 | 完整性結果 |
|---|---|
| `runpiggy-client-productioninternal-v317.apk` | 71MB；ZIP 結構通過；SHA-256 `33caed144dd7be856f032990b9630a98eb43d6b36c782c746d207ce0defe20e7`。 |
| `runpiggy-admin-productioninternal-v317.apk` | 93MB；ZIP 結構通過；SHA-256 `435064f382369c0a36b11f827ef932493a333203877e1cf5dae0544f27e3ffa7`。 |

## 安裝與驗收

請先解除安裝手機上的舊測試版客戶端與管理端，再分別從上述連結下載及安裝。安裝時，Android 系統可能要求允許瀏覽器或檔案管理器安裝未知來源 App。首次開啟時請保持網路正常，讓 `production-internal` OTA 完成檢查；客戶端請以「物流助手皮卡超」LINE 帳號登入並進入會員中心，管理端請以原管理員帳號登入。

> **iOS 與審查影響：** 未建立 iOS IPA、未修改 iOS build 6、未上傳或修改 Google Play versionCode 5，也未改商店頁面、審查資料或發行設定。這兩個 APK 是獨立 internal distribution 產物，不會影響既有雙商店公開審查。
