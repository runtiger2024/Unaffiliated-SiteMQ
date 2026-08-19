# V310 跨平台功能旗標同步設計

## 目標

`feature_config` 是既有正式系統設定的單一來源。V310 將延用此設定，不新增資料表、不改變既有設定值，並讓網站、iOS 與 Android 客戶端以同一份資料控制會員功能的顯示與伺服器端存取。

| 設定欄位 | 預設值 | 會員端停用行為 | 管理端行為 |
|---|---:|---|---|
| `walletEnabled` | `true` | 隱藏錢包入口、餘額摘要、儲值／交易頁；原生 App REST 與錢包儲值／扣款程序拒絕繞過操作 | 可在「客戶端功能開關」啟閉並保留活動日誌 |
| `furnitureEnabled` | `true` | 隱藏傢俱代採購入口與頁面；伺服器拒絕清單／新增 | 管理端仍可依權限處理既有訂單，避免營運資料中斷 |
| `communityEnabled` | `true` | 隱藏我的筆記與社群入口及頁面；伺服器拒絕筆記、互動與留言讀寫 | 管理端仍可依權限審核既有內容，避免內容安全工作中斷 |

## 同步與安全邊界

網站與雙 App 都會在進入會員首頁、會員中心或功能頁時重新讀取公開白名單內的 `feature_config`。入口隱藏只改善介面；實際保護由伺服器端強制執行，因此舊版 App、手動深連結或直接呼叫 API 都不能繞過已停用功能。設定變更不會寫入 App 本機快取，也不會修改尚在審查中的 IPA、AAB 或商店素材。

## 商店審查考量

本設計只會控制已在送審 App 內存在且已實作的會員服務入口，不會下載或解鎖未送審的新程式碼、改變 App 的核心用途、增加付款機制或改寫隱私資料處理。程式碼層的三項功能均採預設啟用，讓尚無舊設定的環境維持既有行為。

Apple 要求商店資訊與 App 功能準確，且不允許隱藏、休眠或未記載的功能；Google Play 同樣要求上架資訊與實際 App 設定完整一致。因此若日後在審查期間將核心功能關閉，須先評估商店說明、審查備註與審查帳號可否仍完整驗證流程。[1][2]

> **V310 發布後的實際風險邊界：** OTA 不會建立新的 IPA、AAB 或送審紀錄，但會改變已安裝 App 的 JavaScript 行為。若審查人員於審查中取得 OTA，則會見到當下 `feature_config` 的服務可用性。因此營運端不應在審查期間關閉 App 核心流程，且若關閉的服務在商店文案或審查操作中被承諾可用，應先恢復啟用或更新審查說明。

## V310 發布紀錄

| 範圍 | 結果 |
|---|---|
| 正式 API | Render `runpiggy-api` 已部署 commit `3a95cf8d`，狀態 `live`。 |
| 客戶端 OTA | `production` channel；update group `c6554d90-a8a6-488f-82e2-e91bfd651490`；iOS 與 Android runtime `0.1.0`。 |
| 管理端 OTA | `production-internal` channel；update group `24440bfd-7422-46b1-8fd2-e0dfd086097b`；內部 Android APK 可於下次開啟自動取得。 |
| 商店版本 | 未建立 IPA／AAB，未修改 Apple 或 Google Play 的送審版本、商店素材或公開發行設定。 |
| 現行正式旗標 | `walletEnabled=false`、`furnitureEnabled=false`、`communityEnabled=true`；代表錢包與傢俱代採購在三端會員入口維持關閉，筆記與社群維持開啟。 |

### V312 管理端設定保護

V312 修正 Android 管理端更新單一功能開關時，會先解析並完整保留 `feature_config` 的既有欄位，再只覆寫被操作的旗標。因此綠界、轉帳或其他未在行動卡片顯示的既有設定不會遭到刪除。回歸測試、TypeScript 與 Android bundle 均通過；修正已發布至 `production-internal` OTA update group `fb9e84a0-6e0e-4c33-9012-981fa0635048`。

## V313 App Bearer 自動恢復

### 根因與修正

App access token 採短效設計。原先當 access token 逾期時，tRPC context 會丟出一般例外，管理端收到的是不可恢復的 `Invalid App Bearer token`，不會觸發 refresh token 輪替。V313 改用標準 HTTP 401／tRPC `UNAUTHORIZED` 回應；客戶端與管理端收到 401 後會以仍有效的 refresh token 換發新的 access token 並重送一次原始請求。若 refresh token 已撤銷、過期或遺失，App 會清除本機憑證並安全回到登入流程。

| 驗證項目 | 結果 |
|---|---|
| Render production API | commit `014be1c4` 已 `live`。 |
| 正式失效 Bearer 合約 | `admin.dashboard` 使用無效 Bearer 回傳 HTTP 401 與 `UNAUTHORIZED`；不再回傳英文內部錯誤。 |
| 客戶端 OTA | `production` update group `ba3b92e8-32f2-474c-b4cb-e6dc8959c66f`。 |
| 管理端 OTA | `production-internal` update group `9ce51332-ad83-4379-a5d4-f14cc8ed3d37`。 |
| 回歸結果 | Vitest 241 個檔案通過、1,636 項通過、2 項跳過；網站與雙 App TypeScript 通過。 |

## V314 LINE 原生登入資料載入

LINE 既有會員原先僅依 `users.lineUserId` 解析，而 Google 已使用 `user_external_identities`。V314 將 LINE 登入改為優先使用相同的 external identity、相容讀取舊欄位，並在既有 LINE 會員下一次成功登入時安全補齊該 identity；保留原 `lineUserId` 欄位以維持既有 LINE 推播與管理流程。解除 LINE 綁定時會同步移除 LINE identity。客戶端會員中心另將 LINE 綁定狀態查詢降級為非阻斷資料，不會再遮蔽基本會員資料。

| 驗證項目 | 結果 |
|---|---|
| Render production API | commit `618fae3c` 已 `live`。 |
| 客戶端 OTA | `production` update group `365daa10-cd1b-4878-9d81-9bf841d3f2db`，涵蓋 Android 與 iOS runtime `0.1.0`。 |
| 回歸結果 | Vitest 242 個檔案通過、1,640 項通過、2 項跳過；網站與客戶端 TypeScript 通過。 |
| 商店影響 | 未建立 IPA／AAB、未改變 Apple 或 Google 的送審版本。 |

## 驗收準則

停用任一功能後，網站、iOS、Android 的會員端入口與直接路由都要立即顯示中文停用說明或回到會員中心；相關伺服器程序回傳明確的拒絕訊息。重新啟用後，三端在下一次資料刷新時恢復既有功能。管理端的功能開關頁只提供具設定權限的管理員使用，並沿用既有設定寫入與活動日誌流程。

## 參考資料

[1]: https://developer.apple.com/app-store/review/guidelines/ "Apple App Review Guidelines"
[2]: https://support.google.com/googleplay/android-developer/answer/113469?hl=en "Google Play Console Help: Create and set up your app"
