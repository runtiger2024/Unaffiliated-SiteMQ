# Google／Gmail 登入與 LINE 綁定遷移設計

**版本：** 2026-08-17（實作前設計核定稿）  
**適用範圍：** 客戶端網站、Android App、iOS App；管理端不新增 Google 登入入口。  
**目標：** 讓一般會員可用 Google／Gmail 或既有 LINE／Apple 身分登入，同時將 LINE 改為可綁定的物流通知身分；既有會員、包裹、集運單、錢包、發票及管理權限資料不得因登入方式擴充而遺失或自動合併。

> 本設計不以 Email 作為帳號合併依據。Google 的 `sub` 與 LINE 的 `userId` 才是各自供應商的長期唯一主體；Email 僅為聯絡與發票資料，可能變更、重複或由不同身分提供。

## 1. 已確認的產品規則

| 主題 | 規則 |
|---|---|
| Google 登入 | 客戶端新增「使用 Google 登入／註冊」。網站、Android、iOS 共用同一套後端身分判定與 App JWT。 |
| 既有登入 | 既有 LINE 會員繼續可登入；iOS 客戶端繼續提供 Sign in with Apple；管理端繼續只允許既有受權限控管的登入流程。 |
| LINE 綁定 | Google／Apple 登入會員可在會員中心啟動 LINE OAuth 綁定；僅在 LINE 成功驗證其身分後寫入綁定。 |
| 通知資格 | 未綁定 LINE 的會員仍可使用基本帳戶、包裹與集運功能，但不能接收 LINE 的包裹、付款、集運及物流狀態推播；介面必須清楚顯示綁定提示與入口。 |
| 衝突處理 | 已綁定至其他會員的 LINE 身分不得靜默改綁、不得依同 Email 自動併戶。系統拒絕操作、留下稽核紀錄，轉由人工核驗處理。 |
| Google scope | 僅請求 `openid`、`email`、`profile`。不請求 Gmail、Drive、聯絡人、日曆或其他 Google 資料。 |

## 2. 現況與資料遷移原則

既有 `users` 表以不可為空且唯一的 `openId` 作為主鍵式身分欄位，同時已有可空的 `email`、`lineUserId`、`lineLinkedAt` 與既有 App refresh token／一次性交換碼關聯。物流、集運、錢包、收件人與通知皆由數值 `users.id` 關聯，因此**絕不可因新增 Google 登入而建立第二個會員或重寫原會員 `id`**。

遷移採新增外部身分映射表，而非改變既有 `openId` 的語意。新表 `user_external_identities` 至少包含 `id`、`userId`、`provider`、`subject`、`emailAtVerification`、`emailVerified`、`createdAt`、`lastUsedAt` 與必要稽核欄位；它必須有 `(provider, subject)` 唯一索引及 `(userId, provider)` 唯一索引。Google 新會員建立時，保留現有 `users.openId` 不可為空的契約，使用受控格式 `google:<sub>` 作為新列的初始 `openId`，並同步新增 Google 身分映射。

| 情境 | 系統結果 | 禁止行為 |
|---|---|---|
| 既有 LINE 會員以 LINE 登入 | 找到既有 `users.id`，照舊登入 | 重新建立 Google／LINE 重複會員。 |
| 新 Google 主體首次登入 | 建立一名一般會員、Google 身分映射、會員編號與錢包初始化 | 只因 Email 相同便併入舊帳戶。 |
| Google `sub` 已映射 | 找到同一 `users.id`，更新最後登入時間 | 以 Google 顯示名稱覆寫會員自行設定名稱。 |
| Google Email 與既有會員 Email 相同 | 顯示「請使用原登入方式或在登入後綁定」的安全提示，並記錄待人工核驗的衝突事件 | 自動綁定、合併錢包、包裹、發票或權限。 |
| 綁定的 LINE 已屬其他會員 | 回傳 `LINE_IDENTITY_IN_USE`，顯示客服協助流程 | 覆蓋他人的 `lineUserId` 或拆分既有物流資料。 |

## 3. Google OAuth 技術設計

Google 原生 App 授權必須在系統瀏覽器／受系統保護的授權工作階段中進行，不能放在嵌入式 WebView。原生 OAuth 應採 Authorization Code + PKCE，為每個請求生成高熵 `code_verifier`、使用 `S256` challenge、驗證 `state`，並讓 redirect URI 與已登記 client 完全相符。[1] Android 不使用已淘汰的 loopback redirect，也不將任何 client secret 放入 App。

| 用途 | OAuth client 類型 | 識別／redirect | 後端驗證與保存 |
|---|---|---|---|
| Android 客戶端 | Android OAuth client | 套件 `com.runpiggy.client`、正式簽署 SHA-1／SHA-256 | App 以 TLS 把 Google 回傳的授權結果傳給後端；後端驗證 `iss`、`aud`、`azp`、`exp`、`nonce` 與 `sub`，再簽發既有 App JWT／refresh token。 |
| iOS 客戶端 | iOS OAuth client | Bundle ID `com.runpiggy.client` | 同 Android，不將 client secret 放入 App；保留 Apple 登入並在 UI 顯示兩種選擇。 |
| 網站客戶端 | Web OAuth client | 僅登記 `https://run-piggy.com` 的精確 HTTPS callback URI | 授權碼只在後端以 server secret 交換；secret 僅存放受控環境變數。 |

後端以 Google `sub` 作為唯一身分，不以未驗證 Email 作為主鍵。Google 官方指出安裝型 App 無法可靠保守 client secret，且建議使用 PKCE；授權請求應使用 HTTPS、精確 redirect URI 及 `state` 防護 CSRF。[1] Google API 使用者資料政策要求正確說明存取資料與目的、保持可存取的隱私權政策、僅請求必要權限，並安全處理資料。[2]

## 4. LINE 綁定與物流通知設計

LINE callback 增加明確 `intent`：`login`、`link-line` 與既有原生 handoff。僅 `link-line` 可將驗證後的 LINE `userId` 綁定至目前已驗證的會員 `users.id`。寫入前必須在交易中查核：該 LINE `userId` 是否已屬於另一名會員、目標會員是否啟用、state 是否未過期且僅使用一次。成功後更新現有 `lineUserId`、`lineDisplayName`、`linePictureUrl`、`lineLinkedAt` 並寫入活動稽核。

LINE 推播服務維持既有 `lineUserId` 為實際傳送條件。新的 `canReceiveLineLogisticsNotifications` 應以會員已啟用且 `lineUserId` 非空為準，供 API 與 App 共同使用；未綁定時不假稱已發送 LINE 通知，而是在 App 內通知中心與會員頁提供可操作的「立即綁定 LINE」入口。

## 5. 審核與測試資料

Google Play 審核專用帳號改採 Google 登入，避免交付私人 LINE 密碼。它必須是公司控制、一般客戶最小權限、可長期登入、沒有兩步驟驗證阻礙審核流程的帳號；只載入隔離的測試會員資料。審核說明以英文提供 Google Sign-In、Email 補件、LINE 綁定選擇性流程及物流通知綁定規則。Google Play 對受限功能要求持續有效、可重複使用且各地可用的登入存取方式。[3]

| 測試案例 | 必須驗證的結果 |
|---|---|
| Google 新會員登入 | 只建立一次會員與 external identity，簽發 App JWT，要求補齊發票 Email。 |
| Google 既有 identity | 同一 `sub` 回到原 `users.id`，不重複建立錢包或會員編號。 |
| Email 衝突 | 不自動併戶，顯示安全說明並產生可稽核事件。 |
| LINE 首次綁定 | 完成 OAuth 後可接收 LINE 物流通知。 |
| LINE 已綁他人 | 拒絕改綁，不改寫既有會員資料。 |
| 未綁 LINE 的 Google 會員 | 基本功能可用，LINE 推播狀態顯示未啟用並有綁定入口。 |
| 既有 LINE／Apple 會員 | 登入、Email 發票補件、集運與 OTA 流程不回歸。 |

## 6. 實作順序與上線護欄

先新增 schema、資料庫 preflight 與後端驗證測試，再建立 Google Cloud OAuth clients 及安全環境變數。接著在 staging 使用隔離測試資料驗證 Google、LINE 綁定與衝突路徑；只有在回歸、Android／iOS bundle、Google Play Internal Testing 都通過後，才以明確核准部署 production。正式資料庫 migration 必須只新增表／索引，先執行重複 LINE 身分檢查；若存在衝突資料，停止套用唯一約束並輸出人工處理清單。

Render 的 Google OAuth 設定必須使用服務直接附掛的受控環境變數，禁止寫入 Git 或 Expo bundle。官方 API 的單一變數新增／更新端點為 `PUT /v1/services/{serviceId}/env-vars/{envVarKey}`，請求本文為 `{"value":"..."}`；它只作用於服務直接設定的變數，不能用來列出或覆寫連結環境群組內容。[4]

## 7. 2026-08-17 Android 原生 Redirect URI 修正

真機驗收顯示將 `piggy://auth/complete` 直接作為 Google 授權請求的 `redirect_uri`，會被 Google 拒絕為 `400 invalid_request`。Google 官方文件明確指出，Android 與 Chrome App 不再支援一般自訂 URI scheme 作為 OAuth 授權請求回調；不支援的 scheme 會造成政策驗證錯誤。[1] Expo 文件雖支援自訂原生 redirect，但也要求應依供應商的原生 callback 契約設定，並於 scheme 或 intent filter 變更後重建原生 binary。[5]

修正後，App 改以 Web OAuth client 及 PKCE 向 Google 請求授權，Google **僅**回調已登記的 `https://run-piggy.com/api/auth/google/callback`。後端以 server-only Web client secret 交換授權碼、驗證 ID token 與 state／nonce，建立短效一次性 App handoff code，最後才將系統瀏覽器導向 `piggy://auth/complete?handoff=...`。因此 `piggy://` 僅是本公司 HTTPS callback 發起的 App 返回深連結，而非 Google OAuth redirect URI；URL 也不傳遞 Google token、refresh token 或 App JWT。

## 8. V164 Render 部署請求

Render 官方 Trigger deploy API 要求 `POST /v1/services/{serviceId}/deploys` 帶有明確 request body。V164 的前一次空 JSON 請求收到 HTTP 400；後續須傳送 `{"clearCache":"do_not_clear","deployMode":"build_and_deploy"}`，且不得同時傳遞 `deployMode` 與 commit、image 或其他不相容欄位。[6]

## References

[1] [Google — OAuth 2.0 for iOS & Desktop Apps](https://developers.google.com/identity/protocols/oauth2/native-app)  
[2] [Google — Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy)  
[3] [Google Play Console Help — Provide app access instructions](https://support.google.com/googleplay/android-developer/answer/15748846?hl=en)
[4] [Render API — Add or update environment variable](https://api-docs.render.com/reference/update-env-var)

[5] [Expo — Authentication with OAuth or OpenID providers](https://docs.expo.dev/guides/authentication/)

[6] [Render API — Trigger deploy](https://api-docs.render.com/reference/create-deploy)

## 9. 2026-08-17 GitHub 部署來源異常

Render 在 V164 手動部署時回覆 Git repository access denied。唯讀比對確認 `runpiggy-api` 正確連結 `https://github.com/runtiger2024/runpiggycom` 的 `main`，而 remote `main` 與工作區均為 V164 commit `b4ed5fdb`，因此不是 repository 或分支錯置。

GitHub 官方狀態頁在 2026-08-17 15:42 UTC 的未解決事件表示：Web 與 API 約有 20% 高錯誤率、archive 與 raw repository downloads 約有 50% 高錯誤率；Git Operations 與 Webhooks 為 degraded performance，API Requests 為 major outage。Render dashboard 亦顯示「GitHub Outage — Deploys from GitHub repositories may be affected」。

正式 `https://runpiggy-api.onrender.com` 與 staging `https://runpiggy-staging.onrender.com` 均已以 HTTP 200 唯讀檢查驗證可用。事件解除前必須維持既有 Git deployment credential，禁止 Disconnect 或刪除，並只監測官方狀態；恢復後才重試 V164 部署與 migration。

[7] [GitHub Status — Incident with GitHub.com](https://www.githubstatus.com/)

## 10. 2026-08-17 GitHub 事件恢復監測更新

GitHub 官方事件頁於 2026-08-17 16:36 UTC 更新表示，已識別問題元件並採取修正措施，出現明顯恢復跡象；但事件仍是**未解除**，錯誤率仍略高。當時 Git Operations 與 Webhooks 仍為 degraded performance，API Requests 仍為 major outage，且此前已明示 raw repository 下載曾約有 50% 錯誤率。[7]

因此 V164 的 Render Git-based deploy 仍維持不重試原則：不得斷開既有 Git credential、不得嘗試切換 repository；只有 GitHub Status 顯示事件解除且 Git Operations／API Requests 恢復 operational 後，才執行一次受控正式部署、production migration 與 Android productionInternal APK 重建。
