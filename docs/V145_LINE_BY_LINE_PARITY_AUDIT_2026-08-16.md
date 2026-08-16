# V145 後逐檔正式網站與雙 App 差異審查

**審查日期：**2026-08-16  
**審查方式：**逐一對照正式網站 `client/src/App.tsx` 路由、對應頁面與後端程序，再核對客戶端 `/home/ubuntu/piggy-mobile/app`、管理端 `/home/ubuntu/piggy-admin-mobile/app/admin` 的實際路由與 API 呼叫。  
**審查範圍：**截至客戶端 V145、管理端 V143 的最新私有 GitHub 版本。

## 結論

正式網站的**日常物流營運流程已在雙 App 完整覆蓋或安全整合**。本輪沒有發現新的包裹、集運、倉庫、計價、付款紀錄、電子發票清單、錢包、收件人、推薦、傢俱代購、內容、費率、管理財務、PDF／CSV 作業或 LINE 營運功能缺口。

以下是仍可由程式碼直接證實、正式網站有而尚未做成原生完整流程的項目。其餘看似缺口者，多為已整合至一個原生工作頁，或因資安需要維持網站／伺服器端交接。

| 優先級 | 正式網站功能 | 正式來源 | App 現況 | 差異與影響 | 後端／安全判定 |
|---|---|---|---|---|---|
| 中 | 信箱驗證、忘記密碼與重設密碼完整流程 | `client/src/App.tsx` 的 `/verify-email`、`/forgot-password`、`/reset-password`，及對應頁面 | 客戶端 App 路由只有 `login.tsx`，未有對應原生頁 | App 使用者遇到未驗證信箱或忘記密碼時，沒有明確的原生自助入口 | 可安全以系統瀏覽器交接既有正式驗證連結；若要原生化，需先確認一次性 Token 的深度連結與 App JWT 交接契約 |
| 低 | 管理員 LINE 推播點擊後的 App 深度導引 | `server/appApiRoute.ts` 的包裹管理員通知 | 管理端已有 `packages.tsx`，但既有通知 `actionUrl` 指向 `/admin/packages` 網頁路徑 | 從 LINE 點擊後目前會開啟網站，而非直接導向管理端 App 的包裹工作頁 | 需新增已驗證 Universal Link／App Link 導引；不應把管理路由或登入憑證直接放入 LINE URL |
| 低 | 公開內容的獨立網站 SEO 路由 | `/about`、`/news`、`/privacy` | 客戶端以 `public-content.tsx` 集中提供新聞、FAQ、隱私與服務說明 | App 已能閱讀內容，但沒有網站式獨立 URL、SEO 或可直接分享的新聞詳情連結 | 非原生 App 必要功能；正式網站保留為公開導流入口是合理架構 |

## 已排除的常見誤判

下列功能已由實際原生檔案或後端契約覆蓋，不應再列為「尚未遷移」。

| 功能 | 原生證據 | 說明 |
|---|---|---|
| 付款紀錄與電子發票清單 | `piggy-mobile/app/finance-records.tsx` | 提供付款／發票切換、狀態篩選、發票搜尋、發票號碼、抬頭與統編顯示。 |
| 統編與發票抬頭資料 | `piggy-mobile/app/recipients.tsx` | 常用收件人可管理統編與發票抬頭，並由建立集運單帶入。 |
| 運費試算 PDF、逐件公式與偏遠派送 | `piggy-mobile/app/calculator.tsx`、`shipment-create.tsx` | V145 已提供 PDF 分享、材積／重量費比較、低消／超長／超重規則、地址自動偏遠判別與派送費。 |
| 倉庫掃碼、手動建檔、分箱與尋找 | `piggy-admin-mobile/app/admin/warehouse.tsx`、`package-detail.tsx` | 專屬網站頁的能力已整合在行動端倉庫工作台與包裹詳細作業。 |
| 管理文件與資料作業 | `piggy-admin-mobile/app/admin/shipments.tsx`、`data-ops.tsx` | V141–V143 已涵蓋 A4 作業單、報關、標籤 PDF、CSV 匯出、範本下載與受驗證預報匯入。 |
| 管理財務與電子發票生命週期 | `piggy-admin-mobile/app/admin/finance.tsx` | 已整合轉帳憑證、篩選、退款、發票開立、重試、作廢與折讓。 |
| 靜態條款、新聞、FAQ 與服務項目 | `piggy-admin-mobile/app/admin/content.tsx` | 已以正式管理 API 管理內容與靜態條款。 |

## 必須保留安全交接的項目

| 功能 | 不直接原生化的理由 |
|---|---|
| 金流、電子發票、LINE、Cloudinary 的密鑰設定 | APK 不可顯示、儲存或傳遞第三方密鑰；應維持受控網站設定交接。 |
| 金流簽章、付款回呼與交易驗證 | 必須由伺服器端處理，客戶端不可自行判定付款成功。 |
| 管理員模擬會員登入 | 現有正式機制使用網站 httpOnly Cookie，尚無可撤銷且有明確模擬標示的 App JWT 契約。 |
| 原生地圖與語音轉文字 | 已由需求明確排除，且不阻礙正式網站與雙 App 平行上線。 |

## 建議

若以「與正式網站同等的日常營運能力」為標準，雙 App 已可進入真機驗收與商店測試軌道。若要追求所有輔助流程也有原生入口，下一個安全且有價值的批次應是**帳號協助／信箱驗證流程**與**LINE 管理通知深度導引**；兩者都應先確認既有 Token、Universal Link 與稽核契約，再開始實作。
