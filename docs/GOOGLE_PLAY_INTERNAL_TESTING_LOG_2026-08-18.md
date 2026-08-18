# Google Play Internal Testing 操作紀錄

## 2026-08-18（GMT+8）

| 項目 | 狀態 | 驗證／說明 |
| --- | --- | --- |
| 客戶端 App | 小跑豬物流（`com.runpiggy.client`） | Google Play Console app ID `4972428590705796768` |
| Gmail 原生登入 | 已通過 | 使用者以 Android productionInternal APK 驗收成功；正式 API、V164 HTTPS callback 與 production schema 均已生效 |
| Google Play AAB | 已完成 | EAS build `bf0a1913-8324-4acc-a0cf-4b9b90bbf852`；`0.1.0`、versionCode `4`、`production` channel、`STORE` distribution |
| Internal Testing 草稿 | 已建立 | Google Play Console 內部測試 track，release draft `1` |
| AAB 上傳 | 已完成 | 使用者已在 Google Play Console 手動上傳完整產物 `runpiggy-client-0.1.0-v4.aab`（50.2 MB）並儲存為 Internal Testing 草稿 |
| 草稿版本資料 | 已完成 | 內部版本名稱為 `0.1.0 (4) — Google 登入與功能補齊`；繁體中文版本資訊已儲存並被預覽頁辨識為 `zh-TW` |
| 預覽檢查 | 已完成 | App bundle `4 (0.1.0)`、最低 API `24+`、目標 SDK `36`、新安裝大小 `18.5 MB`；去模糊化檔案警告不阻擋 Internal Testing |
| 測試名單 | 已套用 | `Internal QA v4`，僅含 `randyhuang1007@gmail.com` |
| 發布狀態 | 已發布 | 2026-08-18 04:29（GMT+8）顯示「提供給內部測試人員」；僅供受邀測試者，不在公開正式版軌道 |

> 這是 **內部測試** 版本，不是公開正式發布；僅有受邀的 `Internal QA v4` 測試者可以安裝。建議完成 Google 登入、LINE 綁定、包裹／集運詳情、通知偏好等驗收，但不得進行真實付款。
