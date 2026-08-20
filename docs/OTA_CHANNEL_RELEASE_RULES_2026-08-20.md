# OTA 發布通道防錯規則

## 固定對應

| 安裝來源／用途 | App | 必須發布的 OTA branch／channel | 說明 |
|---|---|---|---|
| App Store／Google Play 公開版本 | 客戶端 `com.runpiggy.client` | `production` | 僅供已上架使用者取得。 |
| EAS internal APK | 客戶端 `com.runpiggy.client` | `production-internal` | V317／V325 等內部安裝包使用此通道，不能只發布到 `production`。 |
| EAS internal APK | 管理端 `com.runpiggy.admin` | `production-internal` | 僅供內部管理／倉庫操作。 |
| staging APK／preview | 兩個 App | `preview` | 僅連接隔離 staging。 |

## 發布前必做檢查

每次 App OTA 前，先使用 EAS 唯讀查詢目標 channel，確認該 channel 的 runtime version 與實際安裝 APK 相同；發布後，再核對更新 group 已出現在該 **相同 branch**。只有在確認後，才要求使用者關閉 App、重新開啟以下載並於下一次開啟套用更新。

> V325 已證實：同一份 JavaScript 即使已成功發布至 `production`，綁定 `production-internal` 的 APK 也不會收到它。後續不得以「已發布 OTA」代替「已發布到該 APK 所綁 channel」的驗證。

## 管理端環境變數防錯

管理端 `production-internal` OTA 發布時，除了必須使用 `production-internal` branch，還必須顯式設定 `EXPO_PUBLIC_API_BASE_URL=https://runpiggy-api.onrender.com` 與 `EXPO_PUBLIC_STAGING_MODE=false`。Preview 及 development 才可以設定 staging URL 與 `true`。V329 已將管理端程式的未設定 fallback 改成正式 API，因此即使未帶 OTA 環境變數，也不會再默默回落 staging；但發布命令仍必須顯式傳入這兩個正式值並以更新後 App 真機驗收。
