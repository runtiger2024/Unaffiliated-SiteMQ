# Apple iOS 發行前置狀態

**更新日期：** 2026-08-19  
**範圍：** 僅限小跑豬客戶端 `com.runpiggy.client`；不得修改既有「跑跑虎」App。

| 項目 | 狀態 | 說明 |
|---|---|---|
| Apple Developer 協議 | 已解除阻擋 | 帳號持有人已接受協議；App Store Connect 不再顯示協議阻擋。 |
| 帳號角色 | 帳號持有人工作階段 | Apple Developer 顯示團隊 `V2NGGZ65S8`；目前已切換至帳號持有人帳號。 |
| App Store Connect App | 已建立 | 小跑豬物流 iOS App 已建立，Apple app ID 為 `6802984473`；僅使用 `com.runpiggy.client`，未修改既有跑跑虎。 |
| Bundle ID | 已建立 | Apple Developer 已建立描述 `Run Piggy Client` 與 explicit Bundle ID `com.runpiggy.client`；識別碼記錄 ID 為 `79VB55X5HP`。 |
| Sign in with Apple | 已啟用 | 已在 `com.runpiggy.client` 的 capability 表單啟用，並顯示為 primary App ID。 |
| 公開 App Store 審查 | 未送出 | 本輪僅處理識別碼、簽章與 TestFlight 前置。 |

## 保護邊界

Apple Developer 團隊內另有既有跑跑虎 App。所有本輪操作均以 `Run Piggy Client` 與 `com.runpiggy.client` 為唯一新增目標；不得開啟、修改、提交或刪除跑跑虎的版本、商店資料、憑證或識別碼。

除 Sign in with Apple 外，尚未啟用任何其他 capability。下一步是使用此 Bundle ID 建立 App Store Connect 的小跑豬 App 記錄與 TestFlight 簽章前置。

## App Store Connect 建立表單

表單僅選用 iOS 平台與 `Run Piggy Client - com.runpiggy.client`，名稱為「小跑豬物流」，SKU 為 `runpiggy-client-ios`，使用者存取權限為完整，主要語言為「繁體中文」。表單已送出並建立小跑豬專屬記錄，未建立或變更任何跑跑虎資源。

## 簽章前置

EAS 的非互動 iOS 建置尚未找到可供內部分發使用的憑證，因此已由 Apple Developer 啟動新的 **Apple Distribution** 憑證申請。對應的 CSR 與私鑰僅存於權限受限的沙箱暫存目錄，未寫入專案、Git 或正式服務。

Apple 已簽發新的 Distribution 憑證（識別碼 `KAV9WPW3Q6`，到期日 2027-08-19，帳號持有人建立）。下載已由帳號持有人瀏覽器觸發，但該瀏覽器的本機下載檔未同步至沙箱，因此在取得 `.cer` 前不能安全產生包含私鑰的 `.p12` 或上傳 EAS。取得憑證後的下一步是建立 `com.runpiggy.client` 的 App Store provisioning profile。

Apple Developer 已建立小跑豬專屬的 App Store provisioning profile：`Run Piggy Client App Store 2026`，綁定 `V2NGGZ65S8.com.runpiggy.client` 與新的 Distribution 憑證，於 2027-08-19 到期。描述檔下載同樣已由帳號持有人瀏覽器觸發，但不會同步至沙箱；後續 EAS 手動簽章需取得 `.cer` 與 `.mobileprovision` 公開檔案，私鑰仍只保留於沙箱受限暫存位置。

## TestFlight build 3

帳號持有人已提供公開 `.cer`、`.mobileprovision` 及 App Store Connect API 私鑰檔。憑證、描述檔與 API 私鑰皆僅安裝於受限且被 Git 忽略的沙箱目錄；文件、專案原始碼與版本控制均不含私鑰、密碼或 API key 內容。

小跑豬客戶端 iOS `production` build 已使用 App Store distribution 簽章完成 EAS 雲端建置，版本為 `0.1.0`、build number `3`，EAS build ID 為 `9cd8d947-7b2c-4a5d-9cbc-4737f2b9e346`。初次 P12 因 Keychain 匯入相容性失敗；改以相容封裝後，重建已成功完成。

帳號持有人已授權 App Store Connect API 供內部開發、測試與報告使用，並建立名稱為 `Run Piggy EAS TestFlight`、App 管理角色的團隊 key。該 key 已僅用於將 build 3 上傳至小跑豬專屬 App Store Connect 記錄；Apple 已成功接收 binary，後續仍由 Apple 進行 TestFlight processing。公開 App Store 審查未送出，既有跑跑虎 App 未被變更。

## TestFlight 內部測試資格核對

build 3 完成 Apple processing 後已進入 TestFlight 可設定狀態，且內部驗收說明已儲存。依使用者後續決策，外部測試候選表單已取消，未送出 Beta App Review 或任何外部測試邀請。

`randyhuang1007@gmail.com` 已是 App Store Connect 的既有管理者，具有所有 App 存取權、管理 TestFlight 建置版本及測試人員的權限，且最近登入日期為 2026-08-19。平台的「加入現有測試人員」選擇器目前仍暫未列出任何使用者；未變更其既有管理權限，也未建立外部邀請。後續將待 App Store Connect 使用者／TestFlight 資格同步後再次核對並指派 build 3。

重新開啟 build 3 的 TestFlight 設定頁時，平台持續顯示載入中。此狀態下未建立任何群組、未指派任何測試人員，也未改變公開 App Store 審查設定。

TestFlight iOS 建置版本總覽已可正常載入。Apple 顯示 build 3 狀態為「準備提交」、90 天後到期，且目前邀請、安裝、階段作業、當機與回饋皆為空。平台流程明確要求先建立群組，再以電子郵件向測試人員傳送邀請；因此下一步為建立僅限小跑豬的內部 QA 群組，再重新選取既有管理者帳號。

已建立僅限小跑豬的內部 TestFlight 群組「小跑豬內部 QA」，啟用自動分發並包含 build 3。依使用者最終決定，僅將既有 App Store Connect 管理者 `randyhuang1007@gmail.com` 加入群組；Apple 顯示其狀態為「已邀請」。先前輸入的其他兩個外部候選測試者未送出邀請，未送出 Beta App Review，亦未提交公開 App Store 審查。

## iPhone TestFlight 真機驗收

使用者已於 iPhone 透過 TestFlight 安裝並驗收小跑豬 `com.runpiggy.client` iOS build 3。回報結果為 App 可正常開啟，且可使用 Apple 帳號完成登入／註冊；此結果確認 iOS 啟動、TestFlight 內部散布與 Sign in with Apple 的核心流程可用。此驗收不代表已完成所有物流、付款與通知情境測試，亦不代表 App Store 公開審查已提交；公開送審仍須待使用者另行明確確認。

## App Store 公開發佈前唯讀檢視

本次以已登入的帳號持有人工作階段唯讀開啟小跑豬 iOS 發佈頁，但頁面僅載入 App Store Connect 標頭，未顯示版本卡、App Privacy、商店資料或送審控制項。因此無法從此頁確認公開發佈前欄位是否齊備；未編輯、儲存或提交任何資料。公開 App Store 審查仍維持「未送出」。

## V285 iOS LINE 登入阻斷修復待驗收

使用者提供的 iPhone 錄影顯示：LINE App 完成「登入中」後，瀏覽器已到達 `runpiggy-api.onrender.com`，並出現 iOS「這個網站正在嘗試開啟另一個應用程式」提示；使用者允許後卻回到 `access.line.me` 的「無法登入」畫面，而非停留在小跑豬 App。這與 Google／Apple 登入已正常的結果不同，顯示問題集中於 LINE OAuth 的自訂 scheme 喚醒與失敗回復。

V285 已在原始碼中將新版客戶端 callback 改為唯一的 `runpiggy-client://auth/complete`，保留舊版 `piggy://auth/complete` 與管理端 `piggy-admin://auth/complete` 的伺服器相容性；LINE callback 的 state 過期、供應商拒絕、token/profile/handoff 失敗也會回到 App callback 並呈現可重試中文錯誤。此修改**尚未部署至 production API，也尚未建立新的 TestFlight 原生 build**；因 custom scheme 屬原生設定，需新 build 才能驗收。公開 App Store 審查持續暫停。

## V286 已提交新版 TestFlight build，等待 Apple 處理

依使用者 2026-08-19 明確認可，V285 修復來源已保存並同步；production 健康端點在 2026-08-19 10:41:50（GMT+8）回應 `status: ok`、`environment: production`，未見服務中斷。新版 EAS iOS production build 4 已完成簽章，EAS build ID 為 `5a41b311-a99d-41d6-8363-6e24dc61737e`，並已成功上傳至 App Store Connect；EAS submission ID 為 `512e774c-0650-4a09-912c-9fa65f45af6e`。Apple 目前正在 processing，完成後才可由「小跑豬內部 QA」測試者更新並進行 LINE 登入真機重新驗收。

此次僅建立 TestFlight build，未提交公開 App Store 審查，未修改跑跑虎 App、網頁版介面或既有資料。

後續唯讀檢視 App Store Connect TestFlight iOS 頁面，已確認 version `0.1.0` 的 build 4 顯示為「準備提交」、90 天後到期，並已指派「小跑豬內部 QA」群組；build 3 仍保留以利回退比較。Apple processing 已完成至可供內部測試的狀態，下一步是以 iPhone TestFlight 更新 build 4 並重新驗證 LINE 登入。

build 4 的最新 iPhone 錄影仍在使用者允許開啟 App 後顯示「發生錯誤，無法開啟應用程式」。對應的 production Render 日誌於 2026-08-19 18:47（GMT+8）記錄兩次 `[LINE Callback] App OAuth state expired or was not found { callbackFlow: 'app' }`。這證實 HTTPS callback 已執行並識別為 App flow，但 callback 讀不到原先建立的一次性 handoff state；後續修復應聚焦 production handoff state 的持久化／讀取一致性，而非單純調整 iOS scheme。

V287 checkpoint `dcd9bae` 已觸發 runpiggy-api 的 Render Auto-Deploy。唯讀檢視時該部署狀態為 Building，前一個成功版本仍為 `2fc7d01`；因此在 V287 顯示成功／Live 前，不建立下一個 TestFlight build，以避免新版 App 指向尚未更新的 production callback。

部署進行期間於 2026-08-19 11:02:00（GMT+8）唯讀檢查 production `/api/health`，回應維持 `status: ok`、`environment: production`，未見服務中斷。

Render 後續確認 V287 commit `dcd9bae` 已成為 Last successfully deployed commit 並處於 Live 狀態。新版 EAS iOS production build 5 已完成簽章（build ID `f0469d23-4abe-4490-a9e2-ee19b8eb40ee`、version `0.1.0 (5)`），已成功上傳至 App Store Connect（submission ID `bfb4246a-963a-4b32-8c8f-48dba3f5c4c7`）。Apple 正在 processing；完成後由「小跑豬內部 QA」在 iPhone TestFlight 更新 build 5，驗證 LINE 登入不再出現 state not found／無法開啟應用程式。公開 App Store 審查仍未提交。

上傳後的唯讀 TestFlight 檢視暫時僅列出 build 3 與 build 4，尚未顯示 build 5；因此 build 5 仍在 Apple processing，尚不可要求內部 QA 安裝或驗收。

後續唯讀重新整理 TestFlight 頁面，已確認 version `0.1.0` 的 build 5 顯示「準備提交」、90 天後到期，並已指派「小跑豬內部 QA」群組。build 5 現可由內部 QA 在 iPhone TestFlight 更新，進行 V285 的 LINE 登入重新驗收。

使用者回報 build 5 仍無法完成 LINE 登入後，唯讀檢視 production Render 最近一小時日誌：V287 服務於 19:14（GMT+8）啟動並 Live，但沒有出現新的 `[LINE Callback]`、state 或 handoff 診斷事件。先前 18:47–18:48 的 state not found 紀錄屬 build 4／舊服務實例。此證據表示 build 5 的失敗可能發生在 callback 抵達 production API **之前**，後續稽核必須優先比對 iOS 授權返回、LINE 授權 URL 與 callback 註冊／瀏覽器 session 路徑。

最新深度稽核補充：build 4 錄影顯示 LINE 已載入 production HTTPS callback，後續 Safari 提示「這個網站正在嘗試開啟另一個應用程式」，使用者允許後顯示「發生錯誤，無法開啟應用程式」，未回到小跑豬。此現象指向 HTTPS callback 後的 iOS 深連結喚回階段。直接檢視 build 5 已簽章 IPA 的 `CFBundleURLTypes`，確認同時註冊 `runpiggy-client` 與 `com.runpiggy.client`。為避免 LINE／Safari 對自訂連字號 scheme 的相容性差異，V290 改以已簽章 IPA 同樣註冊的 bundle-ID scheme `com.runpiggy.client://auth/complete` 作為所有新 LINE／Google App OAuth 回呼與 state 缺失 fallback，並保留舊 scheme 的伺服器端相容白名單。V290 的 3 個回歸檔共 9 項、後端與客戶端 TypeScript 檢查、iOS 靜態 bundle 均通過；仍需部署 production API、建立新原生 TestFlight build，才可驗證實際 iPhone 行為。

V290 checkpoint 同步後，Render 已自動啟動 `runpiggy-api` 的 production deploy（commit `7d168f5`）。本次唯讀檢視時服務仍處於 Building，前一個 Live commit 為 `035aad8`；因此尚未建立 build 6，會先等待 V290 切換完成，避免 TestFlight 版本在 callback API 尚未生效時被使用者驗收。

V290 Render deploy 已成功切換 production API。iOS production build 6 已完成簽章，EAS build ID 為 `9e3356e9-c80a-42e3-8c50-4c0d53a1e9bb`，並已成功上傳 App Store Connect；EAS submission ID 為 `e6c0bbb9-c18c-4399-ae86-f25345c896ef`。Apple 正在 processing，完成後才會出現在 TestFlight 並供「小跑豬內部 QA」更新。此次未送出公開 App Store 審查，未修改跑跑虎 App、網頁版介面或既有資料。

上傳後以已登入帳號唯讀開啟 TestFlight iOS 頁，頁面僅載入「發佈／分析」標頭，未出現 build 明細；這是 App Store Connect 前端載入不足，不能據此判定 processing 已完成或失敗。以 EAS submission 成功回覆為準，等待 Apple 完成後再請內部 QA 更新 build 6。

直接下載並解析 build 6 的已簽章 IPA，`CFBundleURLTypes` 顯示僅有 `com.runpiggy.client`（出現兩次為同一 bundle-ID URL type 的原生設定結果），不再包含 `runpiggy-client` 或舊 `piggy`。因此 build 6 的 LINE OAuth deep link 與 production callback fallback 均使用同一個實際註冊的 bundle-ID scheme；待 Apple processing 完成後進行真機驗收。

隨後 TestFlight 唯讀頁已正常載入，目前僅顯示 build 3、4、5（皆為「準備提交」並指派「小跑豬內部 QA」），尚未列出 build 6。此結果與 EAS 上傳成功且 Apple processing 的狀態一致；不將 build 6 尚未顯示誤報為可更新，待 Apple 完成處理後再通知內部 QA。

V290 完整回歸已完成：原先 Google HTTPS callback 靜態契約仍期待過期的 `piggy://` 字串，已改為驗證登入頁使用共用 `appAuthRedirectUri` 與客戶端的 bundle-ID scheme 常數，未降低 Google HTTPS callback、PKCE 或一次性交換碼保障。完整 Vitest 為 238 個測試檔、1,625 項通過、2 項跳過；V164／V285 目標回歸 6 項通過。

第二次唯讀刷新 TestFlight iOS 建置頁仍只列出 build 3、4、5，未顯示 build 6；Apple processing 尚未完成，未對測試群組、測試者或公開發行作任何修改。

等待後第三次唯讀檢視仍只列出 build 3、4、5，表示 Apple 尚未完成 build 6 processing。維持不通知內部 QA 更新、不提交公開 App Store 審查的狀態；build 6 一旦出現並可指派，才開始 LINE 真機重新驗收。

後續重載 App Store Connect TestFlight 頁面曾先回傳空白內容，隨後僅顯示小跑豬物流標頭與載入指示而未載入 build 表格；此屬平台前端載入不完整，未取得 build 6 的新狀態。維持以 EAS 成功 submission 與最後一次完整 TestFlight 表格為準，繼續等待 Apple processing。

Apple processing 已完成。TestFlight iOS 建置列表現已顯示 build 6，狀態為「準備提交」、90 天後到期，並已指派「小跑豬內部 QA」群組；其餘 build 3、4、5 維持可用作比較。可通知既有內部測試者以 iPhone 更新 build 6，重新驗證 LINE 登入是否回到小跑豬 App。

build 6 最新錄影的直接證據顯示：LINE 授權完成後已回到 `runpiggy-api.onrender.com` 的 HTTPS callback，系統彈出「這個網站正在嘗試開啟另一個應用程式」提示；測試操作選擇「不允許」後，瀏覽器才返回 `access.line.me` 的登入錯誤頁。因此本次錄影中**立即造成失敗的動作是拒絕系統開啟小跑豬 App**，不能僅以 Render 網域本身判定為根因。

不過，callback 改用已購買的主網域可減少使用者對 Render 主機名稱的疑慮，且經唯讀檢查 `https://run-piggy.com/api/line/callback` 已由正式後端承接（不帶參數時回傳 `Missing code or state`）；`https://www.run-piggy.com/api/line/callback` 會以 301 轉至非 www 主網域。因此若採用自訂網域，LINE Developers 的精確 Callback URL 應設定為 `https://run-piggy.com/api/line/callback`，而不是 www 或 Render API 網域；伺服器的 production LINE callback origin 與 LINE Developers 設定必須在同一次變更中同步，否則 LINE token exchange 會因 redirect URI 不一致失敗。此調整只影響伺服器 callback URL，不需新的原生 TestFlight build。

已在登入的 LINE Developers Console 唯讀確認小跑豬 LINE Login channel 的 Callback URL 清單**已包含** `https://run-piggy.com/api/line/callback`，因此不需要新增或修改該平台欄位；目前程式才是仍固定產生 `runpiggy-api.onrender.com` callback 的一端。V293 將只部署已完成的伺服器 origin 調整，讓 LINE 授權 URL 與 token exchange 使用既有已登錄的自訂主網域；舊 Render callback 暫保留在 LINE 清單以避免未更新舊版的流程受影響。

更關鍵的唯讀核對：同一 LINE Login channel 的「Use LINE Login in your mobile app」已啟用，但 **iOS bundle ID 欄位為空白**；打開編輯面板後僅顯示 `com.example.app` placeholder，沒有任何已儲存值。TestFlight 實際 App bundle ID 為 `com.runpiggy.client`。此缺失與錄影一開始在 `access.line.me` 顯示「無法登入；如已安裝 LINE，請使用 LINE 應用程式登入」的現象高度吻合，表示 iOS 原生 LINE App 登入沒有在 LINE Developers channel 正確登錄小跑豬識別碼。Callback 網域調整仍可降低授權完成後的疑慮，但應將 `com.runpiggy.client` 寫入 LINE Developers iOS bundle ID 視為優先修復；該平台寫入須取得使用者明確確認。

使用者明確認可後，已在**小跑豬傢俱海運專線 LINE Login channel** 儲存 iOS bundle ID `com.runpiggy.client`，並以頁面重新顯示的值確認寫入成功。未修改 iOS universal link、Android package／簽章／URL scheme、其他 LINE channel 或跑跑虎 App。LINE Developers 的自訂主網域 callback 原本已存在，故未變更該清單；下一步只需將已測試的 production server callback origin 部署為 `https://run-piggy.com`，再以現有 TestFlight build 6 重新驗收，不需建立新 iOS build。

V293／V294 checkpoint 同步後，Render 已自動啟動 `runpiggy-api` 的 production deploy（commit `1d8eec6`）；本次唯讀檢視時仍為 Building，前一成功版本 `70fcb7b` 保持 Live，未見服務中斷。因此先等待新版本切換完成，再以 TestFlight build 6 進行 LINE 原生登入重測。

後續唯讀檢視已確認 Render production API 的最新 Live commit 為 `1d8eec6`，V293／V294 deploy 已成功完成（約 1 分 34 秒）。自訂主網域 callback origin 與 LINE Developers iOS bundle ID 修復現已同時在正式流程生效；可直接使用現有 TestFlight build 6 重新測試，無需新增 iOS build。

V296 已依使用者確認完成 production OTA 發布。EAS Update group 為 `024f22ef-a959-457d-bc39-c94acb57b68d`，iOS update ID 為 `01a01a45-a684-78c2-851c-72703f87952d`，branch 為 `production`、runtimeVersion 為 `0.1.0`；因此相容的 TestFlight build 6 在下一次完整重新開啟時會下載 auth/complete 路由與 state error recovery。production `https://run-piggy.com/api/health` 同時確認回應 `status: ok`、`environment: production`。此 OTA 不建立 IPA、不提交 App Store 公開審查，仍待 iPhone LINE 本機登入真機驗收。

V297 使用者真機驗收顯示 LINE 已可登入，但成功登入後初次畫面仍停留登入狀態，重新啟動後才進入會員頁；原因是首頁只在初次掛載時讀取 App JWT，SecureStore 寫入 token 不會主動觸發既有首頁重新載入。現已改為在 Expo Router 重新取得 focus 時重讀會員、包裹、集運單、通知與錢包資料。另因服務端 App OAuth／Apple 原生登入曾以 `emailVerified` 決定 `needsEmail`，與「Email 僅供開立發票、無須驗證」規則不一致；現改為僅在 Email 空白時要求補件，Email 補件頁也會先讀取會員資料並自動略過已有 Email 的會員。V297 目標回歸 3 項、雙端 TypeScript 及完整 Vitest 240 個測試檔／1,632 項通過、2 項跳過；仍待使用者確認 production API 部署與 production OTA 發布，再以 iOS／Android 真機驗收。

V298 已依使用者確認發布至 production OTA。EAS Update group 為 `43fd87ea-bab9-4fd5-83d5-e30dcc104e0b`，Android update ID 為 `01a01a6e-4585-73b3-b330-09541b95592d`，iOS update ID 為 `01a01a6e-4585-7844-abe5-d8976ba687a9`，runtimeVersion 均為 `0.1.0`。production `https://run-piggy.com/api/health` 回應 `status: ok`、`environment: production`。既有 TestFlight build 6 與 Android production 版本在完整關閉並重新開啟後可自動套用本次更新；不建立新 IPA／AAB，未提交 App Store 公開審查，Google Play 既有審查版本未變更。

使用者已完成 V299 跨平台真機驗收並回覆「可以了」：iOS 與 Android 套用 production OTA 後，LINE／Google／Apple 登入均可直接進入會員頁，不需清除 App；已有發票 Email 的會員不再被導向 Email 補件，僅空白 Email 新會員維持一次性補件流程。至此 iOS LINE 原生登入、OAuth callback、App JWT、登入畫面刷新與發票 Email 補件的阻斷問題均完成驗收。Apple App Store 公開審查仍未送出；Google Play versionCode 5 仍維持既有審查追蹤狀態。

使用者已明確認可送交 Apple 公開審查。App Store Connect 的「發佈」頁已開啟小跑豬 App 記錄並顯示載入指示，但尚未載入 iOS 正式版本、可選 build 或「送交審查」控制項；在可讀欄位出現前，尚未選取 build、儲存版本資料或提交公開審查。

正式版本表單後續成功載入，狀態為「iOS App 版本 1.0／準備提交」，但尚未具備可送審條件：iPhone 6.5 吋截圖為 0 張、行銷宣傳文字／描述／關鍵字／支援 URL／版本／版權仍空白、未選擇任何建置版本，且 App 審查登入資訊需要填寫。頁面雖顯示「新增以供審查」控制項，未填齊上述必要資料前未點擊、未儲存，也未提交。預設版本發佈選項目前為手動發佈；此設定不等於公開送審。

已以既有實際 App 畫面建立五張 1242×2688（6.5 吋）Apple 截圖候選。首輪檢視確認登入畫面完整、無個資與錯誤訊息，可保留；試算畫面雖呈現正式運費公式與地址流程，但底部包含 `Failed to fetch` 錯誤提示，已排除，不會上傳公開商店。其餘候選仍須逐張檢視，僅會使用沒有錯誤畫面或個資的實際功能截圖。

第二輪檢視確認「預報包裹」與「建立集運單」均為實際 App 功能畫面，僅顯示空白表單或零筆包裹狀態，不含測試錯誤、使用者個資、住址或付款憑證，可保留為 Apple 公開商店截圖。建立集運單的零筆提示屬正常空資料狀態，非錯誤畫面。

最終檢視發現「傢俱代採購」候選包含 `ExpoSecureStore.default.getValueWithKeyAsync is not a function` 執行錯誤，已排除。Apple 送審素材將只使用三張經檢視無錯誤的實際 App 截圖：登入、預報包裹與建立集運單，均為 1242×2688 RGB PNG，符合頁面所需的 iPhone 6.5 吋直式素材尺寸。

使用者授權公開送審後，已在 App Store Connect iOS App 1.0 草稿上傳三張 6.5 吋截圖、填入繁體中文完整描述、關鍵字「傢俱海運,海快,集運,包裹追蹤,運費試算,跨境物流,台灣」、支援 URL `https://run-piggy.com` 與版權「2026 跑得快國際貿易有限公司」，並選取已完成跨平台真機驗收的 build 6（0.1.0）。這些資料目前仍為未儲存的版本草稿；正式提交控制項尚未點擊。App 審查區仍待補上登入／自助註冊說明、聯絡人資訊與備註；App Store 發佈選項仍需在正式提交前逐項核對。

build 6（0.1.0）已正式關聯至 iOS App 1.0 草稿。App Store Connect 的發佈區目前顯示三個選項；畫面顯示「自動發佈此版本」處於選取狀態，尚未儲存或送出。App 審查備註欄仍空白，需說明審查人員可用 Apple／Google／LINE 自行建立帳號，並說明新帳號會要求填寫未驗證的常用 Email 供電子發票資訊；不提供或建立虛假審查帳號。

已儲存 App 審查備註並嘗試新增以供審查，但 Apple 阻止提交，尚未建立審查提交。平台列出五項必填缺項：在 App 隱私權填寫隱私權政策 URL、填寫聯絡資訊、上傳 13 吋 iPad 顯示器截圖、在 App 資訊設定內容版權資訊，以及完成必要的年齡分級問題。下一步將逐項補齊，完成後才重新執行已獲使用者授權的公開送審操作。

已補齊三張 2064×2752 的 13 吋 iPad 截圖，與 iPhone 截圖同樣使用經檢視的實際登入、預報包裹與建立集運畫面；已在 App Info 設定「具有第三方內容必要權利」。年齡分級問卷進行中，已依實際功能在第一步與第二步選擇不具分級保護、年齡確認、未限制網頁、公開使用者生成內容、社群媒體、訊息／聊天、廣告、粗話、驚悚題材或酒精菸草毒品內容。尚未完成問卷、更未再次提交公開審查。

年齡分級問卷後續已依小跑豬物流實際功能完成：醫療或治療資訊、健康或保健主題、成人或暗示性題材、性內容或裸露、露骨性內容或裸露、卡通／現實／長時間露骨暴力、槍支或其他武器、模擬賭博與競賽皆為「無／否」。目前位於第 6 步「機率活動」，尚待確認實體賭博與轉蛋為「否」，再完成最後一步並儲存。

年齡分級已完成第 7 步：實體賭博與轉蛋皆選「否」，未指定兒童專用或以更高年齡覆蓋，系統計算並儲存為**一般適用 4+**。App Store Connect 顯示加密文件可在提交 build 前選擇提供；App 隱私權及版本頁仍需在最終提交前重新核對，尚未再次點擊公開送審。

使用者已於 App Store Connect 手動完成小跑豬 iOS 1.0 的公開送審。後續以 App Store Connect API 唯讀核對：version `1.0` 目前為 `WAITING_FOR_REVIEW`，release type 為 `AFTER_APPROVAL`；已關聯已驗收的 build 6（Apple build resource ID `539117d9-1843-4815-ae8b-6ac7c510c335`、processing state `VALID`），iPhone 6.5 吋與 iPad 13 吋截圖集合、繁中本地化與 App 審查 detail 均存在。build 6 的 `usesNonExemptEncryption` 為 `false`。App Store Connect API key 僅允許刪除、禁止以 API 建立送審，故最後公開提交由使用者在已登入的 App Store Connect 完成；未變更跑跑虎、管理端 App、Google Play 版本或 production 資料。
