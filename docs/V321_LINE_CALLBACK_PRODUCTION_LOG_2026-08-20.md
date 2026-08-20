# V321 LINE callback production 日誌發現

唯讀檢閱正式 Render application logs（2026-08-20 10:53–10:55 Asia/Taipei）發現，Android 客戶端以 `piggy` callback scheme 開始 LINE App OAuth 後，LINE callback 固定在 `user_resolution` 階段輸出 `Unexpected error`。這證明目前問題發生於取得 LINE profile 之後、完成 App OAuth handoff 之前；並非 Expo Router、一次性交換碼或客戶端首頁摘要造成。

| 日誌項目 | 觀察 |
|---|---|
| 授權起始 | `callbackOrigin: https://run-piggy.com`、`redirectScheme: piggy`、`hasRequestId: true`。 |
| 失敗階段 | `[LINE Callback] Unexpected error { callbackFlow: 'app', stage: 'user_resolution', errorType: 'Error' }`。 |
| 重現性 | 同一時段連續多次登入重現。 |
| 非受影響對照 | 管理端 `piggy-admin` OAuth 起始未顯示相同 user_resolution 例外。 |

後續修復須聚焦 `lineCallback.ts` 的既有會員查詢、外部身分建立／更新與新會員 `createUser` 的資料約束；不應再從 client callback scheme 或 code exchange 著手。

來源：Render Dashboard Application logs，`https://dashboard.render.com/web/srv-d4a276qdbo4c73c3fa90/logs?t=app&r=1h`（唯讀）。
