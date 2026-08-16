# 第三次正式功能全量差異審查（工作矩陣）

**審查日期：** 2026-08-16（GMT+8）  
**權威順序：** 正式網站路由與現有後端 tRPC／REST 程序，其次才是先前差異報告與 App 畫面。  
**安全邊界：** 本輪僅檢閱與補齊隔離 staging App；正式網站、正式 API 與正式資料庫維持零部署、零寫入。

## 已確認核心覆蓋

客戶端已覆蓋 OTP／Bearer 登入、包裹預報與認領、已入庫包裹選取及合併集運、收件人、偏遠地區、錢包與儲值、付款憑證、試算 PDF 分享、公告／FAQ／隱私內容及線上付款系統瀏覽器交接。管理端已覆蓋儀表板、會員、職務權限、包裹與掃碼入庫、完整分箱規格、集運單、付款憑證、退款、發票生命週期、費率、靜態內容、LINE 模板、CSV／XLSX 匯出及活動日誌。

## 仍需依當前程式碼逐項驗證並補齊的候選差異

| 領域 | 候選差異 | 正式權威證據 | 優先級 | 本輪處置 |
| --- | --- | --- | --- | --- |
| 公開內容／行銷 | 原生 App 尚未完整取代公開首頁、關於我們、SEO、PWA | `client/src/App.tsx`、正式網站公開路由 | P2 | 釐清哪些為網站專屬、哪些須建立原生公開閱讀入口；SEO／PWA 不可由原生 App 等價取代。 |
| 文件與列印 | 報關細節、A4 列印、標籤及部分發票 PDF 的原生替代深度 | `server/routers/admin/shipments.ts`、`server/routers/admin/finance.ts` | P1 | 驗證現有 XLSX／PDF／系統分享覆蓋範圍，缺口改以原生分享或受控網站交接補齊。 |
| 管理端會員 | 密碼重設、會員編號重建、帳號合併、等級調整是否具有正式程序且缺少 App 入口 | `server/routers/admin/users.ts` | P1 | 先以程序為準核對；只有既有安全程序才建立 App 操作。 |
| 職務與日誌 | 權限群組範本、活動日誌日期與管理員篩選 | `server/routers/adminRoles.ts`、`admin.activityLogs` | P2 | 驗證後端輸入支援範圍，再補原生 UI。 |
| 包裹／批次 | 管理端包裹批量操作、標籤與條碼輸出 | `server/routers/admin/packages.ts` | P2 | 補現有程序可支援的批量選取；標籤須先確認正式網站是否有權威行為。 |
| 財務／發票 | 高階對帳、發票 PDF、LINE 通道細部設定 | `server/routers/admin/finance.ts`、`server/routers/admin/content.ts` | P2 | 既有退款、發票、憑證、費率與模板已覆蓋；僅補目前實際程序仍可操作但尚未原生化者。 |
| 資料匯入 | 包裹／會員 CSV 或 XLSX 批次匯入 | `server/routers/admin/` | P2 | 若正式系統無安全的既有匯入程序，不臆造寫入端點；必要時建立受驗證的 staged import 流程。 |

## 已知不應宣稱可等價取代的能力

SEO、搜尋引擎 JSON-LD、PWA Service Worker 與公開網站自然流量是 Web 專屬能力；原生 iOS／Android App 能提供相同內容與深層連結，但不能取代搜尋引擎收錄。公開網站應在 App 上架後繼續保留。

## 正式路由表確認的第二批原生化工作

正式網站 `client/src/App.tsx` 顯示下列路由存在，但目前尚無完整原生 App 對應。此表已逐項以可用後端程序確認；敏感第三方憑證不會搬入一般 App 表單。

| 正式路由 | 可安全原生化範圍 | 後端權威程序 | 處置 |
| --- | --- | --- | --- |
| `/dashboard/furniture` | 會員傢俱代採購申請與歷史訂單 | `furniture.list`、`furniture.create` | 建立客戶端原生申請與清單頁。 |
| `/dashboard/notes` | 會員筆記清單、發表、編輯、按讚、留言 | `notes.*`、`notes.comments.*` | 建立客戶端原生筆記頁；圖片與富文字需分階段驗證。 |
| `/dashboard/invoices`、`/dashboard/payments` | 個人發票／付款清單與明細 | `invoice.*`、`payment.*` | 建立原生唯讀紀錄頁；付款與發票 PDF／載具等敏感流程保留受控網站交接。 |
| `/dashboard/referral` | 推薦碼、分享、回饋與被推薦清單 | `referral.*` | 建立客戶端原生推薦回饋頁。 |
| `/admin/furniture`、`/admin/notes` | 傢俱訂單處理與管理筆記 | `admin.furniture.*`、`admin.notes.*` | 建立管理端原生工作頁。 |
| `/admin/referrals`、`/admin/member-levels` | 推薦獎勵審核、網絡檢視、會員等級 CRUD／評估 | `admin.referrals.*`、`memberLevels.*` | 建立管理端原生作業頁。 |
| `/admin/product-links` | 商品 URL 搜尋、複製與外部開啟 | `admin.packages.listWithUrl` | 建立管理端原生商品連結清單與安全系統瀏覽器交接。 |
| `/admin/ecpay-settings`、`/admin/invoice-settings`、`/admin/line-settings` | 僅顯示設定狀態、受控網站交接 | `admin.settings.*`、`admin.invoices.testConnection`、`admin.lineBroadcast.sendTest` | 金流、發票與 LINE 的私密金鑰保持網站管理後台權威；App 不顯示或儲存敏感 secret。 |

## 審查原始資料

1. `docs/EXACT_PRODUCTION_FEATURE_GAPS_2026-08-16.md`（第二次精確審查；部分缺口已在後續版本補齊）。
2. `/home/ubuntu/third_parity_audit.json`（第三次平行程式碼審查原始結果）。
3. `docs/FORMAL_WEB_PUBLIC_FLOW_EVIDENCE_2026-08-16.md`（正式網站公開流程瀏覽證據）。

## 第三次遷移實作結果

本輪已依現有正式程序完成第二批路由的原生覆蓋。客戶端新增傢俱代採購申請／歷史、推薦碼與回饋、筆記瀏覽／發表／本人編輯／按讚／留言，以及本人付款與電子發票唯讀紀錄。管理端新增會員密碼重設、會員編號重建、帳號合併、會員等級、活動日誌進階篩選、倉庫職務範本、傢俱訂單、推薦獎勵審核與網絡、商品連結及社群筆記審核。

管理端的金流、電子發票與 LINE Channel Secret／Token 不會下載到 App。這些設定改為中文安全說明與正式網站受控後台交接，避免原生 App 儲存、顯示或散布第三方密鑰。此處理維持網站後台作為敏感設定的權威來源。

| 分類 | 結論 | 原因與處置 |
| --- | --- | --- |
| 已原生覆蓋 | 會員與管理端第二批正式路由 | 均已依既有 tRPC／App v1 契約建立原生頁面與回歸測試。 |
| 受控網站交接 | 金流、發票與 LINE 敏感憑證設定 | 具高敏感性；App 僅提供交接，不暴露 secret。 |
| 網站持續保留 | SEO、PWA、公開搜尋收錄、JSON-LD | 原生 App 無法等價取代搜尋引擎與 PWA 能力。 |
| 非臆造缺口 | 會員自行刪除筆記、資料批次匯入 | 目前正式程序沒有對應安全入口；不應自行新增未經授權的寫入行為。 |
| 仍待交付驗證 | 文件列印／標籤的真機交接、全量回歸、新版 APK 與真機驗收 | 依既有 XLSX／PDF 分享、網站交接與 staging APK 進行最終驗證。 |
