# V320 Android LINE 回呼交換碼去重

Android 原生 OAuth 回呼可同時完成 `WebBrowser.openAuthSessionAsync` 的等待結果，並啟動 Expo Router 的 `/auth/complete` 路徑。原流程中，兩個消費者都會向伺服器交換同一個僅能使用一次的 handoff code；先到者成功後，後到者會收到「登入交換碼無效或已使用」。

V320 以 `provider:code` 作為 process-local key，快取單一交換 Promise。登入頁與回呼頁若接到相同 URI，會等待同一個安全交換結果與同一組 App tokens；若交換失敗，快取會清除，因此使用者仍可重新開始 LINE 授權。成功交換保留於本次 App process，避免 Android 重新傳遞相同深連結時再次使用 server code。

| 驗證項目 | 結果 |
|---|---|
| 專項回歸 | V320 去重契約 2 項通過。 |
| 完整回歸 | Vitest 244 個檔案通過、1,646 項通過、2 項跳過。 |
| 行動端驗證 | 客戶端 TypeScript 與 Android bundle 通過。 |
| OTA 發布 | `production` update group `af31ba78-fe00-4aaa-b88e-2e061b86fbfd`；Android update `01a01d12-9f23-7841-96b5-fd6b37883f52`；iOS update `01a01d12-9f23-74f3-b135-ba69ff5fe391`。 |

> 未建立 IPA 或 AAB，未變更 App Store／Google Play 送審版本、資料庫、會員資料或管理端 App。
