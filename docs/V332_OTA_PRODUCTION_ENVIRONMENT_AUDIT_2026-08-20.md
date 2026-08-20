# V332 OTA 正式環境連線唯讀核對

本次只讀取 EAS profiles、App update URL、OTA channel mapping 與現有 API fallback；未發布、回滾、修改或刪除任何 OTA 更新。

| App／安裝類型 | OTA branch／channel | runtime | API 與 staging 核對 | 結論 |
|---|---|---|---|---|
| 客戶端 iOS／Android 公開版 | `production` | `0.1.0` | profile 指向 `https://runpiggy-api.onrender.com`，`EXPO_PUBLIC_STAGING_MODE=false` | 正式版不會連至 staging。 |
| 客戶端 internal APK | `production-internal` | `0.1.0` | 同樣明確使用正式 API 與 `false` | 僅 channel 與公開版不同，不是 staging。 |
| 管理端 internal APK | `production-internal` | app version policy | EAS profile 明確使用正式 API 與 `false`；程式 fallback 也為正式 API，只有明確 `true` 才會視為 staging | 正式 internal 管理端不會回落 staging。 |

## 公開客戶端 OTA 核對

客戶端公開 `production` channel 為 active，指向同名 `production` branch；目前 Android 與 iOS 的相容 runtime 均為 `0.1.0`。最近公開 OTA 是 V323 診斷更新。這個 channel 僅供 App Store build 6 與 Google Play versionCode 5 等公開原生版本取得；它不會與 `preview` staging branch 混用。

客戶端 `production-internal` channel 也為 active，指向同名 branch，runtime 同為 `0.1.0`；這是 V317 internal APK 所需的正式 API 測試通道。V325 已驗證這個內部 channel 可正確套用正式更新。管理端則以獨立 Expo project 的 `production-internal` channel 發布，並於 V329 明確鎖定正式 API。

> `preview` 是唯一設計用於隔離 staging 的 channel。公開 `production`、客戶端 `production-internal` 與管理端 `production-internal` 的設定及程式 fallback 均已核對為正式 API。[1]

## 結論

目前已送審的公開 iOS 與 Android 客戶端，若取得相容 OTA，皆會連到正式 API，而非 staging。管理端不進商店，但其 internal APK 也已鎖定正式 API。之後發行 OTA 時仍必須依安裝包所綁的 channel 發布，並顯式傳入正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`；詳見 V326 的防錯規則。

## References

[1]: https://docs.expo.dev/eas-update/branches/ "Expo EAS Update branches and channels"
