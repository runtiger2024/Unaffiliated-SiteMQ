# Staging 驗收紀錄

**驗收日期：** 2026-08-13  
**範圍：** 小跑豬 staging service、隔離 PITR 資料庫與白名單測試登入。  
**正式環境原則：** 本次驗收未修改正式 Render service、正式資料庫、DNS、流量設定或 GitHub 發布分支。

## 資源與隔離範圍

| 類別 | 識別資料 | 驗收狀態 |
|---|---|---|
| Staging service | `runpiggy-staging` / `srv-d9umberm8hqs73d39kdg` | Render 狀態為 `live`、`not_suspended`，auto-deploy 為 `no`。 |
| Staging URL | https://runpiggy-staging.onrender.com | `system.health` 回傳 HTTP 200 與 `ok=true`。 |
| 隔離資料庫 | `runpiggy-stage0-restore-20260813-0532` / `dpg-d9uldvnlk1mc73e09ovg-a` | 以 READ ONLY 交易確認 9 個核心表皆可用。 |
| 隔離保留期限 | 至 2026-08-30 | 到期前應決定延長或刪除；不可連接至正式服務。 |
| 正式環境 | `runpiggy-api`、`runpiggy-db` | 未寫入、未變更、未切換流量。 |

## 白名單登入驗收

已在**隔離 DB** 建立僅供驗收的帳號 `randyhuang1007@gmail.com`（`userId=77933`），其設定為 `role=admin`、完整 27 項既有管理權限、無密碼、無 LINE／Email／付款／發票外部通知。此帳號僅可透過 `STAGING_MODE=true` 且 `STAGING_TEST_LOGIN_EMAILS` 白名單的測試登入流程取得 session。

| 驗證項目 | 結果 |
|---|---|
| 白名單 Email 登入 | 成功建立隔離 session。 |
| `auth.me` | HTTP 200，回傳隔離測試帳號與其隔離錢包資料。 |
| `admin.dashboard` | HTTP 200，回傳隔離資料庫統計資料。 |
| 非白名單 Email | HTTP 403，訊息為「此帳號不在 staging 測試白名單中」。 |
| 未知帳號建立 | 程式設計與 V79 測試均確認不會自動建立未知帳號。 |

## 外部副作用與程式回歸驗證

`STAGING_MODE=true` 的統一護欄會阻擋 LINE、Email、電子發票、綠界、藍新及豐收款的真實外部請求。`server/v78-staging-external-effects.test.ts` 的 3 項測試、`server/v79-staging-test-login.test.ts` 的 3 項測試，以及 Cloudinary 前綴隔離的 `server/v80-staging-cloudinary-prefix.test.ts` 的 3 項測試均通過；完整 Vitest 結果為 **93 個測試檔通過、1 個跳過、1,247 項測試通過**。

## 二次 UI 驗收與暫態載入說明

第二次完整驗收以「登出 → staging 白名單登入 → 自動導向 `/admin`」重跑流程。登入成功後會先呈現短暫的載入／無資料過渡畫面；在 staging 查詢完成後，系統會自動導向並顯示完整管理儀表板與 27 項管理選單。`admin.dashboard` 與 `admin.badgeCounts` 皆回傳隔離 DB 統計資料。因此目前**未重現需修改程式碼的登入導向或儀表板資料缺陷**。

## 後續完成的設定隔離

| 項目 | 完成狀態 | 說明 |
|---|---|---|
| `APP_URL` | 已驗證 | staging 指向 `https://runpiggy-staging.onrender.com`。 |
| Session cookie | 已驗證 | 未設定共用 `Domain`，為 host-only cookie，不會與正式網域共享。 |
| `ADMIN_EMAIL` | 已設定 | 僅在 staging Render service 設為白名單測試管理員。 |
| `site_url` | 已設定 | 僅在隔離 DB 更新為 staging URL，交易內回讀確認成功。 |
| Cloudinary public ID | 程式保護完成 | `STAGING_MODE=true` 時一律加上 `staging/`；既有前綴不重複加；非 staging 行為不變。 |
| Cloudinary 憑證 | 待使用者提供 | staging service 與隔離 DB 均未保存 Cloudinary 憑證；在憑證設定前，上傳功能會安全地因未設定而失敗，且不會使用正式媒體路徑。 |

## V80 部署後驗收

2026-08-14 已以手動部署方式將 V80 部署至 `runpiggy-staging`（`dep-d9vas3m417fc73cik6cg`）；狀態為 `live`，且 auto-deploy 持續為 `no`。部署後重新開啟 staging 網站，`system.health` 回傳 HTTP 200／`ok=true`，白名單測試登入可重新建立 session 並自動導向 `/admin`，帳號顯示為 **Staging Test Administrator / Admin**。管理儀表板完成載入並回傳隔離資料庫統計；正式環境未部署、未寫入、未切換流量。

## App 集運單寫入驗收

2026-08-14 已將 App 集運單冪等性 migration 套用至**隔離**資料庫 `dpg-d9uldvnlk1mc73e09ovg-a`，並完成欄位 `shipments.appRequestKey` 及使用者範圍唯一索引 `shipments_userId_appRequestKey_unique` 的回讀驗證。其後手動部署 `dep-d9voag7mal7c7382tgo0` 至 `runpiggy-staging`，最終狀態為 `live`。

| 驗證項目 | 結果 |
|---|---|
| 白名單 session 與 App 讀取端點 | `public.stagingTestLogin`、`/api/v1/packages`、`/api/v1/shipments` 均回傳 HTTP 200。 |
| App 集運單建立 | 使用隔離測試帳號建立最小 `RECEIVED` 測試包裹後，`POST /api/v1/shipments` 以銀行轉帳方式回傳 HTTP 200。 |
| 冪等重送 | 以相同 `Idempotency-Key` 重送回傳 HTTP 200、同一集運單 ID 且 `replayed=true`，未重複建立訂單。 |
| 包裹狀態與歸屬 | 回讀確認測試包裹轉為 `SHIPPED` 並綁定至剛建立的集運單。 |
| 測試資料清理 | 驗收工具在 finally 區塊刪除測試集運單、付款記錄、系統通知及測試包裹；未保留測試物流資料。 |
| 正式環境 | 未部署、未寫入、未切換任何正式服務或資料庫。 |

## App 費用預覽驗收

2026-08-14 已部署 `dep-d9vofpht0dsc73e4s720` 至 `runpiggy-staging`，最終狀態為 `live`。在隔離帳號的可清理端對端驗收中，`POST /api/v1/shipments/preview` 對最小 `RECEIVED` 包裹回傳 HTTP 200、正確的單一包裹計價結果與有效總費用；同一測試接續驗證建立集運單、相同冪等性鍵重送與包裹綁定均回傳 HTTP 200。驗收工具已清理建立的包裹、集運單、付款與通知資料；正式環境未變更。

## App 銀行付款資訊驗收

2026-08-14 已部署 `dep-d9vojrbm8hqs73du6pig` 至 `runpiggy-staging`，最終狀態為 `live`。以隔離白名單 session 對 `GET /api/v1/payment-info` 進行唯讀驗證，回傳 HTTP 200 及 JSON 格式；當 `bank_info` 已設定時，回傳欄位限於 `bankName`、`branch`、`account`、`holder`。本驗證未新增或修改隔離資料；正式環境未變更。

## App 集運單取消驗收

2026-08-14 已部署 `dep-d9voq2m417fc73eedj60` 至 `runpiggy-staging`，最終狀態為 `live`。可清理驗收依序完成費用預覽、集運單建立、同一冪等性鍵重送、取消集運單與包裹回到 `RECEIVED` 的驗證；各 App API 請求均回傳 HTTP 200。驗收工具已於 finally 區塊清理測試包裹、集運單、付款及通知資料；正式環境未變更。

## App 付款憑證上傳驗收

2026-08-14 已部署 `dep-d9vp3n1t0dsc73e6ad6g` 至 `runpiggy-staging`，最終狀態為 `live`。以隔離白名單 session 對 `POST /api/v1/shipments/:id/proof` 提交不支援的 `image/gif` 格式，端點回傳 HTTP 400、`BAD_REQUEST` 與「僅支援 JPEG、PNG 或 HEIC 付款憑證」，確認格式限制在儲存前生效且未產生檔案或資料寫入。正向圖片上傳會建立共享物件儲存資產；為避免在未設定 staging 專屬儲存前留下不可自動清理的測試物件，本輪不執行正向寫入。其 user-bound 流程、5 MB 限制與既有 `submitProof` 狀態轉換已由型別及契約測試保護；正式環境未變更。

2026-08-15 已將使用者提供的 Cloudinary 憑證僅寫入 `runpiggy-staging`，並重新部署 `dep-d9vtsbm7bikc73b5d70g` 至 `live`。Cloudinary 唯讀資源清單憑證測試通過；可清理正向驗收上傳最小 PNG 付款憑證，確認集運單轉為 `AWAITING_REVIEW`、Cloudinary URL 使用 `staging/shipment-proofs/` 前綴，接續取消集運單後包裹回到 `RECEIVED`。驗收工具以 Cloudinary API 刪除該測試媒體，並刪除隔離 DB 的測試集運單與包裹；正式環境未變更。

## 海快中間狀態驗收

2026-08-15 已部署 `dep-d9vu90tg1s2s73btid5g` 至 `runpiggy-staging`，最終狀態為 `live`。可清理驗收建立一筆隔離 `PENDING` 集運單後，管理端 status procedure 成功轉為 `OCEAN_EXPRESS`；嘗試直接轉為 `SHIPPED` 被拒絕並回傳「須先裝櫃」規則訊息；再轉為 `PROCESSING` 成功且 `containerDate` 已記錄。驗收資料（集運單、包裹與通知）於 finally 區塊清理；正式環境未變更。

## 管理端高頻列表錯誤恢復驗收

2026-08-15 已部署 `dep-d9vuov1t0dsc738fea00` 至 `runpiggy-staging`，最終狀態為 `live`。最新版包含集運單、付款審核、錢包交易與會員管理列表的 query error 顯示與手動重試介面；隔離 staging 首頁回傳 HTTP 200。對應 TypeScript、專屬 Vitest 與完整後端回歸均通過；本批為介面恢復路徑，未對隔離資料庫新增測試資料，正式環境未變更。

## 付款管理詳細資訊與日期篩選驗收

2026-08-15 已部署 `dep-d9vv1ubl550s73c6klng` 至 `runpiggy-staging`，最終狀態為 `live`。以白名單管理員 session 呼叫 `admin.payments.list`，帶入 `startDate=2026-08-01` 與 `endDate=2026-08-15`，回傳 HTTP 200、付款陣列、總數及關聯集運單 `shipmentNo`。此為只讀 query 驗收，未新增或修改隔離資料；正式環境未變更。

## 付款待審核批量操作驗收

2026-08-15 已部署 `dep-d9vv7l7lk1mc73enucn0` 至 `runpiggy-staging`，最終狀態為 `live`。以白名單管理員 session 呼叫付款列表 query，回傳 HTTP 200、待處理資料陣列、總數及集運單關聯欄位，確認批量選取介面所需資料契約可用。批量動作逐筆重用既有 `updateStatus` mutation，因其會產生付款、通知、發票與活動日誌副作用，本輪未對共用 staging 資料執行正向寫入；正式環境未變更。

## 主頁倉庫收件人會員編號驗收

2026-08-15 已部署 `dep-d9vvcp0jo6nc73dc6klg` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `a992cdf0`。未登入開啟首頁後，傢俱倉地址卡片正常載入且收件人顯示「小跑豬+會員」；頁面同時顯示登入後自動帶入會員編號的提示。再以白名單管理員登入後，首頁卡片正確顯示「小跑豬+STG0001」，確認使用隔離帳號的會員編號而非姓名。驗收僅建立既有白名單 session，未新增或修改隔離業務資料；正式環境未變更。

## 銀行轉帳憑證必填驗收

2026-08-15 已部署 `dep-d9vvhs3l550s73c7oni0` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `abe20d02`。以白名單隔離 session 對 `wallet.deposit` 提交金額與 `BANK_TRANSFER`，但刻意不附憑證，端點回傳 HTTP 400 與「銀行轉帳儲值必須上傳轉帳憑證截圖」。此拒絕發生在交易建立前，未新增錢包交易或其他隔離業務資料；正式環境未變更。

## 錢包儲值免責聲明驗收

2026-08-15 已部署 `dep-d9vvm361egvs73fhgu3g` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `619e5f22`。由於隔離 staging 的既有 `feature_config.walletEnabled` 為 `false`，驗收期間以白名單管理員暫時設為 `true`，完成後已精確還原原設定。錢包頁驗證儲值按鈕先開啟六條可配置免責聲明；未勾選時「同意並繼續儲值」不可用，勾選後才可進入空白儲值表單。驗收未輸入金額、未上傳憑證、未送出交易，且未保留暫時設定；正式環境未變更。

## 無主包裹認領可靠性驗收

2026-08-15 已部署 `dep-d9vvs9vlk1mc73epe97g` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `1800a428`。以白名單管理員開啟「無人認領」管理頁，無主包裹清單與「待審核認領」分頁均正常載入；待審核頁顯示等待客戶補充與待審核計費的流程說明，當前為 0 筆待處理。未執行認領、審核、包裹歸戶或任何設定寫入；正式環境未變更。

## 計費類型中文化驗收

2026-08-15 已部署 `dep-d9vvvjjl550s73c8pefg` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `8f6e98fe`。以白名單管理員對包裹列表執行只讀查詢，當前 100 筆資料中沒有已設定 `billingCategory` 的包裹，故無法在不建立測試資料的前提下取得實際英文代碼的畫面截圖。中文映射的單元測試、TypeScript 與完整回歸均通過；本輪未新增、修改或刪除隔離業務資料，正式環境未變更。

## 管理端列印與 PWA 動態資產驗收

2026-08-15 已部署 `dep-da007d7lk1mc73eq9irg` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `b33b3c3a`。新版 service worker 已提供 `run-piggy-v2`，確認快取策略包含導覽與 `/assets/` 的網路優先規則。白名單管理員重新載入後，管理端集運單頁與 145 筆既有集運單清單正常載入，不再出現動態匯入失敗；開啟第一筆集運單的列印／報關預覽後，系統 LOGO、收件人表格、包裹空資料說明、日期與「列印」控制均正常呈現。本輪沒有點擊實際列印、未修改集運單或其他隔離業務資料；正式環境未變更。

## 批量集運單狀態更新進度驗收

2026-08-15 已部署 `dep-da00bqbl550s73c9nqj0` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `176f5c93`。白名單管理員重新載入集運單管理頁後，145 筆既有清單正常載入；開啟「批量操作」後可見全選本頁、逐筆選取框、批量狀態選單與目前為 0 筆的確認控制。進度列僅在實際執行後呈現，為避免改變既有集運單狀態、建立通知或觸發其他副作用，本輪未選取資料、未確認更新；正式環境未變更。

## 費用調整常用原因管理驗收

2026-08-15 已部署 `dep-da00entg1s2s73c24h50` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `c1b956a3`。白名單管理員開啟「系統設定」中的「費用調整原因」分頁，正常讀取六項既有快選原因（超重補收、尺寸重新計算、體積計費調整、偏遠地區加收、特殊包裹加收及客戶申請調整），並顯示新增、刪除、還原預設與儲存控制。驗收未輸入、刪除或儲存任何設定；正式環境未變更。

## Cloudinary 設定頁安全驗收

2026-08-15 已部署 `dep-da00hg61egvs73fjjdq0` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `0b0704d9`。白名單管理員開啟「系統設定」中的 Cloudinary 分頁，畫面包含 Cloud Name、API Key、API Secret、測試連線與儲存控制；API Secret 欄位為 password 輸入且未回填任何既有值，並顯示敏感資訊安全提醒。驗收未輸入憑證、未測試連線、未儲存設定；正式環境未變更。

## LINE 推播模板內容管理驗收

2026-08-15 已部署 `dep-da00kf8jo6nc73deum20` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `99c7595c`。白名單管理員開啟「系統設定」中的 LINE 推播模板分頁，正常呈現 14 項事件模板（含包裹、集運、付款、錢包、認領、逾期與廣播），每項均提供編輯入口；畫面並說明 `{{userName}}`、`{{memberNo}}`、`{{amount}}`、`{{status}}` 及 `{{trackingNo}}` 可用變數。驗收未點選編輯、未新增或儲存模板，亦未觸發任何外部推播；正式環境未變更。

## Amego 發票設定官方規格驗收

2026-08-15 已部署 `dep-da00u2vlk1mc73es1nog` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `a6edccb0`。白名單管理員開啟發票設定 API 分頁，頁面摘要與詳細認證說明均顯示表單編碼與 MD5 簽名：`application/x-www-form-urlencoded`、`invoice`、`data`、`time`、`sign` 與 `md5(data + time + App Key)`；不再出現 HTTP Header 認證字樣。驗收未儲存設定、未測試外部 API、未開立或查詢發票；正式環境未變更。

## 帳號合併審計完整性驗收

2026-08-15 已部署 `dep-da011v7lk1mc73esabl0` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `99437a03`。白名單管理員開啟會員管理頁，151 筆既有會員清單、帳號合併入口與個別會員操作控制均正常呈現。為保留既有會員、包裹、錢包與活動日誌資料，本輪未開啟、選擇或確認任何帳號合併操作；正式環境未變更。

## 管理端活動日誌覆蓋驗收

2026-08-15 已部署 `dep-da014s7lk1mc73esgpv0` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `94b09b55`。白名單管理員開啟「操作日誌」頁，操作類型與日期篩選控制正常載入；隔離資料庫目前沒有既有活動紀錄。為不新增新聞、FAQ、靜態內容、服務項目或 LINE 廣播的測試寫入，本輪僅執行零寫入介面驗收；新增活動日誌覆蓋與正文保護由 3 項專屬單元測試驗證。正式環境未變更。

## V96 LINE router 分域與廣播護欄驗收

2026-08-15 已部署 `dep-da019h67bikc73e87oug` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `63054a11`。白名單管理員開啟 LINE 廣播管理頁，顯示 116 位已綁定 LINE 會員、新增推播控制與空的推播紀錄清單，確認抽取後的 list 與 linkedUsers procedures 可正常讀取。驗收未新增、編輯或發送推播；廣播 send 的 staging 外部副作用護欄由專屬單元測試驗證。正式環境未變更。

## 集運精靈附加服務備註驗收

2026-08-15 已部署 `dep-da01cf8jo6nc73dglic0` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `3c94c3ae`。白名單測試帳號開啟集運單頁與建立集運單入口，免責聲明對話框正常呈現且可安全取消；該帳號目前沒有可集運包裹，因此未在零寫入條件下進入附加服務步驟。動態 remark 讀取、服務選項橙色提示與確認付款摘要保留備註均由 3 項專屬單元測試覆蓋。本輪未選取包裹、未同意免責聲明、未建立集運單或付款；正式環境未變更。

## 客戶端集運單費用明細 PDF 驗收

2026-08-15 已部署 `dep-da01hhtg1s2s73c4e4o0` 至 `runpiggy-staging`，最終狀態為 `live`，並對應 checkpoint commit `2b28138f`。白名單測試帳號重新載入集運單頁，客戶端主程式與新增 PDF 依賴正常初始化，頁面未發生動態模組或渲染錯誤。該帳號目前沒有集運單，故在維持零寫入原則下無法開啟詳情點擊 PDF 按鈕；下載流程、繁體中文離屏內容、多頁分割與保留既有列印由 3 項專屬單元測試及完整回歸覆蓋。本輪未建立集運單或付款；正式環境未變更。

## 清理與安全提醒

1. 隔離 DB 與 `randyhuang1007@gmail.com` 測試帳號僅用於 staging；2026-08-30 前需決定是否延長，否則依規劃刪除 staging service、隔離 DB 與該測試帳號。
2. Render API Key 目前依使用者指示暫時保留，以完成所有 staging 任務；完成後應由持有人在 Render Dashboard 立即撤銷或輪替。
3. 本次未確認 Render 方案費率或帳務金額。保留期間的實際費用應以 Render Dashboard 的 Billing 頁面為準。
4. Cloudinary 的 `Cloud Name`、`API Key`、`API Secret` 必須由持有人專門提供或自行設定到 staging Render service；不得從正式 service 讀取、匯出或複用憑證，也不得將 staging 設定複製至正式環境。
