# V315 LINE 登入正式日誌初步發現

來源：使用者已登入的 [Render runpiggy-api Application logs](https://dashboard.render.com/web/srv-d4a276qdbo4c73c3fa90/logs?t=app&r=1h)，於 2026-08-20 04:18（Render 顯示時間）唯讀檢視。

| 時間 | 觀察 | 初步意義 |
|---|---|---|
| 04:13:47、04:14:12 | 出現 `[LINE App OAuth] Authorization started` | 手機確實有發起 LINE App OAuth。 |
| 同筆啟動診斷 | `callbackOrigin: 'https://run-piggy.com'` | 使用既定 production LINE HTTPS callback origin。 |
| 同筆啟動診斷 | `redirectScheme: 'piggy'`、`hasRequestId: false` | 當時的用戶端 OAuth 起始請求仍使用舊 `piggy` deep-link scheme，與目前程式碼的 `com.runpiggy.client://auth/complete` 不一致，需進一步確認該 Android 裝置是否已確實套用最新 OTA／原生版本。 |
| 日誌可見範圍 | 尚未看見相鄰的 LINE callback 成功、handoff 完成或 `/api/v1/me` 失敗紀錄 | 需在使用者下一次重現時即時追蹤；目前不能將此缺口誤判為 callback 成功。 |

後續以 `LINE Callback` 與 `UNAUTHORIZED` 篩選最近一小時 Application logs 均無符合項目。這表示目前可見日誌只證明 OAuth 起始請求抵達 production，無法由伺服器日誌單獨證實 callback 或 App token exchange 是否完成；後續診斷須補足具隱私保護的 request-stage 記錄，不能以空白篩選結果推論成登入成功。

## V316 根因與修復

Google Play Android versionCode 5 的實際 AAB `AndroidManifest.xml` 經唯讀檢查，註冊的是 `piggy://auth/complete`；正式 Render 日誌同時顯示該 Android 裝置的 LINE OAuth 起始請求為 `redirectScheme: 'piggy'`。然而先前為 iOS 修正而發布的 JavaScript callback 使用 `com.runpiggy.client://auth/complete`，這是 TestFlight／App Store iOS build 的正確 scheme，卻不是已上架 Android AAB 的 native intent filter。因此 OTA 雖可更新 JavaScript，卻不能修改既安裝 Android App 的原生 deep-link 註冊，造成 LINE callback 與實際 Android 回呼能力不一致。

V316 將 client callback 依平台固定選擇：Android 使用 `piggy://auth/complete`；iOS 使用 `com.runpiggy.client://auth/complete`。伺服器 handoff 原本已白名單接受兩者。未來 Android 原生 build 也將同時註冊 legacy 與 bundle-ID scheme，避免再次發生因 native manifest 與 OTA JavaScript 不一致而無法返回 App 的情況。

| 發布項目 | 結果 |
|---|---|
| 客戶端 production OTA | update group `c85ac9a1-1c35-41a1-bd67-969c472c89d8`，Android update `01a01bc7-af76-7b1d-be78-cd5403104a2e`、iOS update `01a01bc7-af76-7d41-823a-959997f2a7f8`。 |
| 發布環境 | 明確採用正式 API `https://runpiggy-api.onrender.com` 與 `EXPO_PUBLIC_STAGING_MODE=false`。 |
| 相容驗證 | Android runtime `0.1.0`／`production` channel 可由 Expo 更新端點取得 V316 manifest；V314/V316 回歸共 7 項、client TypeScript 與 Android bundle 均通過。 |

> 本紀錄僅保存唯讀診斷結果，未記錄 LINE user ID、access token、refresh token、會員資料或其他敏感識別值。
