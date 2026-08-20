# V321 LINE callback production 日誌發現

唯讀檢閱正式 Render application logs（2026-08-20 10:53–10:55 Asia/Taipei）發現，Android 客戶端以 `piggy` callback scheme 開始 LINE App OAuth 後，LINE callback 固定在 `user_resolution` 階段輸出 `Unexpected error`。這證明目前問題發生於取得 LINE profile 之後、完成 App OAuth handoff 之前；並非 Expo Router、一次性交換碼或客戶端首頁摘要造成。

| 日誌項目 | 觀察 |
|---|---|
| 授權起始 | `callbackOrigin: https://run-piggy.com`、`redirectScheme: piggy`、`hasRequestId: true`。 |
| 失敗階段 | `[LINE Callback] Unexpected error { callbackFlow: 'app', stage: 'user_resolution', errorType: 'Error' }`。 |
| 重現性 | 同一時段連續多次登入重現。 |
| 非受影響對照 | 管理端 `piggy-admin` OAuth 起始未顯示相同 user_resolution 例外。 |

後續修復須聚焦 `lineCallback.ts` 的既有會員查詢、外部身分建立／更新與新會員 `createUser` 的資料約束；不應再從 client callback scheme 或 code exchange 著手。

## 根因、修復與發布

管理端 `deleteUserById` 會刪除會員本身及多項相依資料，但在 V321 前遺漏 `user_external_identities`。因此刪除 LINE 會員後，`provider=line` 與 LINE subject 的唯一資料列會殘留；下一次以相同 LINE 帳號註冊時，`upsertUser` 可建立新的 `users` 記錄，卻在 `linkLineAccount` 的 external identity ownership check 失敗，正對應日誌中的 `user_resolution` 例外。

V321 在會員刪除交易中先移除該使用者全部 external identities，並為歷史遺留的「identity 指向不存在 user」資料增加最小化回收：僅在 left join 找不到 live owner 時刪除該孤立列；任何仍連到 live user 的 identity 繼續拒絕覆寫。正式 callback 另記錄不含個資的 `errorCode`，並在例外回呼時保留發起 App 所登錄的 Android 或 iOS redirect URI。

| 發布項目 | 結果 |
|---|---|
| Render production API | commit `907a794e` 已 `live`。 |
| 客戶端 OTA | `production` update group `2c200e6e-c160-4bed-8239-6c9414d50ea5`；Android update `01a01d27-4540-78f0-ad73-48502e89fbcf`；iOS update `01a01d27-4540-72cd-a59d-dd02c99a62aa`。 |
| 驗證 | V321 專項 3 項通過；完整 Vitest 245 個檔案通過、1,649 項通過、2 項跳過；client TypeScript 與 Android bundle 通過。 |

來源：Render Dashboard Application logs，`https://dashboard.render.com/web/srv-d4a276qdbo4c73c3fa90/logs?t=app&r=1h`（唯讀）。
