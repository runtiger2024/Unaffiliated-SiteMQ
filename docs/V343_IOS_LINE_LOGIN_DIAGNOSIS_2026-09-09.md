# V343 iOS build 11 LINE 登入失敗診斷

## 審查狀態

Apple 已於 2026-09-09 將 iOS 1.0 build 11 的既有 submission `5a1f91d4-af7b-4870-bcca-8b31161287c5` 設為 **Waiting for Review**。此項狀態與本診斷分開處理；在有完整替代 build 前，不撤回 build 11。

## 真機錄影觀察

使用者提供的 iOS build 11 錄影顯示以下固定流程：

| 階段 | 可觀察到的結果 |
|---|---|
| App 內開始 LINE 登入 | App 以 `WebBrowser.openAuthSessionAsync` 開啟 `access.line.me`。 |
| LINE Web Login | LINE 顯示既有的「無法登入」說明，並提供「使用 LINE 應用程式登入」。 |
| LINE App 返回服務網站 | 回呼抵達 `run-piggy.com` 後，iOS 顯示「這個網站正在嘗試開啟另一個應用程式」。 |
| 使用者操作 | 錄影中按下「不允許」，因此系統不會開啟小跑豬 App，登入未完成。 |

錄影未顯示 staging 標記；客戶端 build 11 的公開 API fallback 為 `https://runpiggy-api.onrender.com`，LINE server callback 則固定為 `https://run-piggy.com/api/line/callback`。

## 根因判斷

build 11 的 `com.runpiggy.client://auth/complete` custom URL scheme 已在 iOS 註冊，後端 handoff whitelist 亦允許該 URI。問題不是 state、token exchange 或 scheme 白名單被拒，而是 LINE 完成 HTTPS callback 後，伺服器以 custom scheme 將使用者由 `run-piggy.com` 帶回 App。iOS 對網站開啟另一個 App 顯示使用者確認提示；錄影中拒絕提示，因此流程被中止。

`run-piggy.com` 目前未提供有效的 `apple-app-site-association` JSON；兩個標準 AASA 路徑均回傳 SPA HTML。故 iOS 無法把 LINE callback URL 視為受驗證的 Universal Link，不能無提示地安全回到小跑豬 App。

Apple 明確建議 Universal Links 優先於 custom URL schemes；LINE 的 iOS 文件亦建議為 LINE Login 設定 Universal Link，以便 LINE 優先開啟 App。[1] [2]

## 修復方向

修復需同時包含：

1. 在 `run-piggy.com` 提供 `/.well-known/apple-app-site-association`，內容綁定 Team ID `V2NGGZ65S8`、bundle ID `com.runpiggy.client` 與限定的 `/line-auth/*` 路徑。
2. 在 iOS app 加入 `applinks:run-piggy.com` Associated Domains entitlement，並新增受單次 OAuth code 保護的 Universal Link handler。
3. 將原生 App LINE OAuth completion 導向 `https://run-piggy.com/line-auth/complete`，而非由網站呼叫 custom URL scheme；保留目前 custom scheme 作為相容 fallback，且不讓 URL 直接攜帶 app token。
4. 保持 LINE Developers Console 現有的 HTTPS callback `https://run-piggy.com/api/line/callback`；Universal Link 是伺服器完成 LINE token exchange 後的第二段安全跳轉，不是 LINE OAuth provider callback，因此不需要改動 LINE channel 設定。

此修復會新增 iOS Associated Domains entitlement，**不能只靠 OTA**；必須完成新 iOS binary 並重新送審。Android 不需要新的商店版本。

## 已完成的程式修復與驗證

已在 `runpiggy-api`／`run-piggy.com` 的同一個正式專案完成以下未發布修復：

| 範圍 | 已完成內容 |
|---|---|
| Apple 網域驗證 | 新增 `/.well-known/apple-app-site-association` 與 `/apple-app-site-association`。兩個端點均回傳 HTTP 200、`application/json`、五分鐘快取，僅關聯 `V2NGGZ65S8.com.runpiggy.client` 的 `/line-auth/complete`。路由在 SPA fallback 前掛載。 |
| 後端 OAuth 安全性 | handoff redirect URI 白名單只新增精確的 `https://run-piggy.com/line-auth/complete`，且只允許 `line` provider；既有 Android／admin custom schemes 未放寬。 |
| iOS 原生設定 | 新增 `applinks:run-piggy.com` Associated Domains entitlement。 |
| iOS LINE 登入／綁定 | iOS 改由一般瀏覽器開啟 LINE 授權，並以 Universal Link 回到 `app/line-auth/complete.tsx` 安全交換一次性 code；Android 仍使用現有 custom scheme 與 `openAuthSessionAsync`。 |

| 驗證 | 結果 |
|---|---|
| AASA 路由 HTTP 實測 | 兩條標準路徑均為 HTTP 200、JSON、正確 app ID 與限定 completion path。 |
| V343 後端回歸 | 2 項通過。 |
| V337／V342／V343 後端相關回歸 | 4 檔、11 項通過。 |
| 行動端完整 Vitest | 3 檔、9 項通過。 |
| 後端與行動端 TypeScript | 均通過。 |
| iOS JavaScript bundle 匯出與 Expo 解析設定 | 通過，設定已解析出 `applinks:run-piggy.com`。 |
| 正式網域 AASA 實測 | V343 Render deploy 已 live；兩個標準路徑均為 HTTP 200、`application/json`，且無 redirect。 |

## build 11 處置

build 11 缺少 Associated Domains entitlement，安裝後無法驗證 Universal Link；**即使先發布 OTA，也不能讓 build 11 取得此原生 entitlement**。因此 build 11 不足以修復錄影中的 LINE 回呼問題，且 Apple 正在等待審查的版本亦不能靠 OTA 補上該能力。

build 11 已依使用者授權撤回，避免帶有 LINE custom-scheme 回呼風險的版本先被核准。後續會建立含 entitlement 的下一個 production binary、真機測試 iPhone/iPad LINE 登入，再於 App Store Connect 以新 build 重新送審。Android 已上線版本僅需取得發布後的 JavaScript OTA，**不建立新的 Android 商店版本**。

## V345 Apple 簽章修復進度

使用者已明確授權後，已於 Apple Developer 的 `Run Piggy Client` App ID（`com.runpiggy.client`）啟用 **Associated Domains** capability。Apple 明確提示此類 capability 變動會使包含該 App ID 的既有 provisioning profiles 失效；因此必須以同一個 App ID 與小跑豬專用 Distribution Certificate 重新產生 App Store Provisioning Profile，才可重試 build 12。

Apple Developer Profiles 清單已確認既有 `Run Piggy Client App Store 2026` 與 `Run Piggy Client App Store V342 2026` 均顯示 **Invalid**。已開始建立新的 `iOS App Store Connect` distribution provisioning profile；將只選擇 `com.runpiggy.client` 與小跑豬新建的 Apple Distribution Certificate `76RXG5R7SD`。

新的 **Run Piggy Client App Store V345 2026** provisioning profile 已產生，profile ID 為 `Z3VKL4FWRM`，到期日為 2027-09-09。它綁定 `V2NGGZ65S8.com.runpiggy.client` 與 Certificate `76RXG5R7SD`，等待下載並匯入 EAS local credentials 後重試 build 12。

V345 profile 已下載、以受保護檔案權限匯入 EAS local credentials，並確認包含 `com.apple.developer.associated-domains` entitlement。第一次 build 12 已因舊 V342 profile 缺少 entitlement 正確失敗；EAS remote build number 會遞增，故重試產出的可用版本為 **iOS 1.0 build 13**（EAS build `0ef73221-61f2-4c14-9809-3fab73ad383b`）。

build 13 已完成。唯讀解開 IPA 後確認：Bundle ID 為 `com.runpiggy.client`、app version 為 `0.1.0`、嵌入描述檔包含 Associated Domains、相機與相簿用途文字仍存在、`NSMicrophoneUsageDescription` 不存在。build 13 尚未上傳至 App Store Connect；下一步是上傳至 TestFlight，完成 iPhone／iPad LINE 登入與 LINE 綁定真機驗收後才重新送審。

build 13 已於 2026-09-09 上傳至 App Store Connect，build ID `324faec2-d3bb-44a3-8ba8-71d139a6899d`，處理狀態為 **VALID**。它已可供具內部 TestFlight 存取權的團隊成員安裝驗收；尚未選取為 App Store 送審版本，也未公開發布。

## V347／V348：build 13 真機錄影的修正結論

使用者提供的 build 13 錄影證實先前 Universal Link 導入並未完成：LINE 授權後在 Chrome 開啟 `run-piggy.com`，網站對 `/line-auth/complete` 呈現 SPA 404；使用者手動允許 custom scheme 時，先前 OAuth state 已被延遲流程耗盡，最後進入 `com.runpiggy.client://auth/complete?...error=state_expired` 的 Expo Router `Unmatched Route`。

使用者提供的 LINE Developers Console 截圖補足關鍵外部設定：iOS Bundle ID `com.runpiggy.client` 正確，**iOS universal link 欄位為空白**。LINE 官方文件指出，若要讓 LINE 優先以 Universal Link 開啟 iOS App，必須同時完成 AASA、Associated Domains、LINE Console Universal Link 與 App 端回呼處理。[3]

因此採取雙層修復：

1. 保留 AASA 與 Associated Domains，並將 LINE Console 的 iOS universal link 設為 `https://run-piggy.com/line-auth/complete`，讓 LINE app-to-app 流程可優先辨識小跑豬。
2. iOS LINE 登入與綁定一律回到已嵌入 build 的 `com.runpiggy.client://auth/complete`，由 `openAuthSessionAsync` 在認證工作階段直接攔截一次性 code；新增 `/auth/complete` fallback，避免使用者在認證工作階段外開啟 callback 時再落入 `Unmatched Route`。不再讓 HTTPS Universal Link 成為唯一登入 completion 依賴。

已完成行動端驗證：V343 callback 契約 2 項、行動端完整 Vitest 3 檔 9 項、TypeScript 與 iOS JavaScript bundle 匯出均通過。尚待 LINE Console 寫入、正式 client OTA 與真機驗收；為讓 Apple 審查可直接驗證程式碼，真機通過後仍需建立新的 iOS binary。

使用者已於 2026-09-09 在 LINE Developers Console 儲存 iOS universal link `https://run-piggy.com/line-auth/complete`。V348 client JavaScript 修復已發布至公開 `production` OTA group `897da578-7c83-4121-bbab-2e0f38a141c0`，適用 runtime `0.1.0` 的 iOS／Android，並明確使用正式 API、`staging=false`。build 13 重新開啟後可接收此更新；待 iPhone／iPad 真機複測後再決定下一個 Apple binary。

## V352：需手動重新整理才登入與授權頁未自動關閉

V348 OTA 後的最新三次登入錄影顯示，前兩次 LINE 授權完成後尚未取得 App login token；第三次在網站手動重新整理後才完成交換，且 `access.line.me` 授權頁仍覆蓋在已登入 App 上。這是回呼競態：Universal Link／custom scheme 可能在 `openAuthSessionAsync` resolve 前交給 Expo Router，或 resolve 後再被 Router 重複接收；原有程式沒有統一完成鎖與主動關閉殘留瀏覽器。

修復在登入頁建立單一 `finishLineCallback`：以 code 作為去重鎖，同時接收 `Linking` event 與 `openAuthSessionAsync` result；取得單次 code 後先呼叫 `WebBrowser.dismissBrowser()`，再交換 token 並立即 `router.replace()` 導向 Email 補件或首頁。`/line-auth/complete`、`/auth/complete` 與會員 LINE 綁定亦在成功交換前關閉瀏覽器。因此使用者不需重新整理，成功時 LINE／Safari 授權頁會自動消失。

驗證結果：行動端完整 Vitest 3 檔 9 項通過、TypeScript 通過、iOS JavaScript bundle 匯出成功並產生 Hermes bundle 與 metadata。此項為 JavaScript 回呼與 UI state 修復，與已安裝 build 13 相容，可由 production OTA 提供真機複測；在真機確認前不建立新的 Apple binary。

使用者授權後，V352 已發布到公開 `production` branch，OTA group 為 `accdf166-41d6-472e-9387-d5c4a22056f1`，runtime version 為 `0.1.0`，適用 iOS 與 Android。EAS 唯讀核對確認 branch 為 `production`、未回退內嵌版本；iOS update ID 為 `01a085ab-15ea-7fd5-b88f-6a72a0e16f75`，Android update ID 為 `01a085ab-15ea-768c-afdb-12aac74f1c51`。發布命令明確帶入正式 API `https://runpiggy-api.onrender.com` 與 `EXPO_PUBLIC_STAGING_MODE=false`。

## V353：V352 OTA 後的最新真機錄影觀察

使用者在兩支 build 13 真機錄影中重現間歇現象。每支錄影均從小跑豬登入頁開始、進入 `access.line.me` 的 LINE 授權頁、切換至 LINE App／`run-piggy.com`，但回 App 的完成順序並不穩定。第一支 37 秒錄影中，約第 12 秒與第 28 秒可觀察到 `run-piggy.com` 顯示「嘗試開啟另一個 App」確認提示；其後多次回到 `access.line.me`，直到約第 36 秒才進入小跑豬已登入首頁。第二支 32 秒錄影中，約第 10 至 18 秒停在 `run-piggy.com`，隨後又回到 LINE 授權頁；約第 28 秒才登入成功。兩段皆可觀察到成功登入前授權瀏覽器仍曾保持可見，與「登入成功立即結束認證工作階段」的預期不符。

這些畫面證據表示 V352 已能在部分時序下完成登入，但仍存在至少一條將 `run-piggy.com` 回呼交給一般瀏覽器或重複開啟認證頁的路徑。後續必須將錄影時序對照 client 的 `openAuthSessionAsync`、`Linking` listener、Expo Router callback 與正式 server handoff redirect，確認是哪一個入口仍未被同一完成鎖接管。

V353 對照後確認兩個獨立因素。第一，iOS 的 `openAuthSessionAsync` 使用 `ASWebAuthenticationSession`，Expo 官方文件指出 iOS 不需要額外 `Linking.addEventListener`，因其會與認證工作階段的 redirect 處理產生副作用；原本登入頁仍保留此競爭入口。第二，正式 Render 日誌在使用者測試時段記錄多次 `App OAuth state expired or was not found`，且在 `token_exchange` 階段出現一次未處理的 `TypeError`。前者與使用者重試後的舊回呼返回一致；後者則是尚未取得 HTTP 回應的傳輸層失敗，而非 LINE 回傳的 `invalid_grant`。

V353 修復將 iOS LINE 登入／綁定的 handoff redirect 改為既有 Associated Domains 的 `https://run-piggy.com/line-auth/complete`，Android 維持已嵌入的 custom scheme。登入頁不再在 iOS 加入第二個 `Linking` listener；若同一 code 由認證工作階段重複遞送，所有消費者會等待同一個完成 promise，而非把有效登入誤判成「未取得交換碼」。新增共用 `dismissOAuthBrowser`，先嘗試關閉 iOS `ASWebAuthenticationSession`，再關閉一般瀏覽器 presentation，套用於登入、Universal Link completion、custom-scheme fallback 與 LINE 綁定。服務端的 LINE token exchange 僅在 `TypeError` 傳輸失敗且尚無 HTTP 回應時重試一次；任何 HTTP 回應（包含 `invalid_grant`）均不重試，避免重複消費一次性 authorization code。

驗證結果：行動端 V343／V353 Vitest 2 檔 5 項通過；服務端 V353 Vitest 1 檔 2 項通過；行動端與服務端 TypeScript 均通過；iOS JavaScript/Hermes bundle 匯出成功。無資料庫遷移、無 entitlement／原生設定變更。待使用者確認後，才部署正式 API 的單次 token transport retry 並發布新的 production OTA 進行 build 13 真機複測。[4]

使用者授權後，正式 Render deploy `dep-dagjj70u01pc73863g1g` 已以 checkpoint commit `dbc241173d720f4367fbb626c0bedf0a9e973d39` 完成並進入 `live`。`https://runpiggy-api.onrender.com/api/health` 與 `https://run-piggy.com/api/health` 皆回傳 HTTP 200 與 `environment: production`。V353 已發布至公開 `production` branch，OTA group 為 `004bc7a2-8c85-4937-b857-038767616432`、runtime `0.1.0`；iOS update ID 為 `01a085cd-1427-74c3-a19d-87c7fa6def45`，Android update ID 為 `01a085cd-1427-78d6-b569-c6013417eafd`。EAS 唯讀核對確認 branch 為 `production`，發布命令明確帶入正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`。下一步僅為 TestFlight build 13 真機驗收；不建立新 binary、不重新提交 Apple 審查。

## V354：V353 OTA 後 iOS LINE AuthSession 啟動回歸

使用者最新錄影顯示，按下 LINE 登入後 App 能取得授權 URL、顯示 iOS「小跑豬想要使用 line.me 登入」同意框，並短暫開啟 `access.line.me`；但空白授權頁隨即自行收起，未出現 `run-piggy.com` 或任何 callback，最後回到登入頁並顯示登入失敗。正式 Render 也只記錄多次 `[LINE App OAuth] Authorization started`，未記錄相應的 LINE callback，證明啟動端點與 state 建立正常，失敗位於 iOS 認證工作階段期待回呼的相容性層。

V353 相對 V352 的關鍵差異是將 `openAuthSessionAsync` 的 iOS `redirectUrl` 從 `com.runpiggy.client://auth/complete` 改成 `https://run-piggy.com/line-auth/complete`。本專案採用 Expo SDK 54；其官方文件明確規定 iOS `ASWebAuthenticationSession` 的 redirect URI 必須使用 app.json 已註冊 scheme，而非 `https`。因此 Universal Link 不可作為本 SDK 54 AuthSession 的主回呼。V354 將以最小化回退方式恢復 iOS custom-scheme AuthSession；Universal Link route、Associated Domains 與 V353 的同 code 去重／AuthSession 關閉修復仍保留為非主路徑相容保護。[5]

V354 已完成最小化修復：`lineAppAuthRedirectUri` 回復為 iOS `com.runpiggy.client://auth/complete`／Android `piggy://auth/complete`；登入和 LINE 綁定在 `openAuthSessionAsync` 前不再呼叫無作用的 session dismiss；成功 callback 後的 `dismissOAuthBrowser`、iOS 不設第二個 `Linking` listener、同 code completion promise、Universal Link fallback route 與 server TypeError 單次 retry 均維持。行動端 V343／V353／V354 Vitest 3 檔 7 項通過、TypeScript 通過、iOS JavaScript/Hermes bundle 匯出成功。沒有新的 server 程式變更，故不需再次部署 API；待使用者確認才發布 V354 production OTA。

使用者授權後，V354 已發布至公開 `production` branch，OTA group 為 `44879aa1-997b-4dd6-899c-9d1817595596`，runtime 為 `0.1.0`；iOS update ID 為 `01a085dd-804c-7333-b7ca-fa2f65204c10`，Android update ID 為 `01a085dd-804c-78c5-8ec9-60b110b0244c`。EAS 唯讀核對確認最新更新在 `production` branch，發布命令明確指定正式 API `https://runpiggy-api.onrender.com` 與 `EXPO_PUBLIC_STAGING_MODE=false`。無 API 部署、無新 iOS binary、無 Apple 審查動作。

## V355：iOS production binary 與 App Store Connect 上傳

使用者確認 V354 build 13 真機 LINE 流程恢復後，已授權建立新的 iOS production binary 並上傳 App Store Connect，但尚未授權選取 build 或重新送審。發行前稽核確認 production profile 使用 `com.runpiggy.client`、`applinks:run-piggy.com`、正式 API、`staging=false`、local signing 與 production channel。EAS 由遠端版本來源將 build number 自動由 13 遞增為 14。

iOS `0.1.0 (14)` EAS build `41c0c204-9a3f-4121-8ac5-c4f4e830d72b` 已完成。IPA 完整性驗證通過；封裝包含 `com.runpiggy.client`、相機／相簿用途說明、Associated Domains entitlement，且無 `NSMicrophoneUsageDescription`。已透過 App Store Connect API key 上傳；Apple build ID `d6007d69-41aa-4e1a-890c-7a4da28d2775` 的 processing state 為 `VALID`、未過期。尚未選取此 build、未建立或修改 review submission、未重新送 Apple App Review。

建議送審說明草稿：

> Resolved the LINE sign-in flow on iPhone and iPad. The app now uses the registered native callback required by iOS authentication sessions, deduplicates the one-time authorization handoff, and automatically returns to the app after successful LINE authentication. The flow was validated through TestFlight OTA testing. The app continues to provide in-app account deletion and unauthenticated access to service information.

使用者在 build 14 TestFlight iPhone／iPad LINE 登入與 LINE 綁定 smoke test 通過後，明確授權重新送審。App Store Connect 已選取 build `d6007d69-41aa-4e1a-890c-7a4da28d2775`，並在既有 App Review notes 保留先前 build 7／11 修正說明的前提下追加 build 14 LINE 修正說明。以 Apple 現行 Review Submissions API 建立並送出 submission `93806178-7f42-4532-bbcb-f6ad6f3a0f34`；唯讀核對 iOS 1.0 App Store version 與該 submission 均為 `WAITING_FOR_REVIEW`。Android 已上線版本及其商店版本未變更。

## 目前待核對項目

- build 12 於真機 iPhone／iPad 的 LINE app login 回呼。

2026-09-09 的唯讀 Console 核對被 LINE Business ID 登入頁阻擋。後續確認目前架構保留既有 LINE HTTPS callback，Universal Link 僅由小跑豬伺服器在完成授權後回跳，因此不需要改動 LINE Console；此登入阻礙不再是發布前依賴。

## References

[1] [Apple: Defining a custom URL scheme for your app](https://developer.apple.com/documentation/xcode/defining-a-custom-url-scheme-for-your-app)

[2] [LINE Developers: Using universal links](https://developers.line.biz/en/docs/line-login-sdks/ios-sdk/swift/universal-links-support/)

[3] [LINE Developers: Using universal links](https://developers.line.biz/en/docs/line-login-sdks/ios-sdk/swift/universal-links-support/)

[4] [Expo: WebBrowser API](https://docs.expo.dev/versions/latest/sdk/webbrowser/)

[5] [Expo SDK 54: WebBrowser API](https://docs.expo.dev/versions/v54.0.0/sdk/webbrowser/)
