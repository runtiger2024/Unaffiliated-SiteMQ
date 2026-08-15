# 管理端 Android App 功能對齊矩陣

本矩陣以正式網站管理後台既有 `adminProcedure` 為唯一權威來源。原生 App 僅負責介面、相機與安全憑證保存；所有業務寫入仍由後端的權限、狀態機、通知與活動日誌處理。

| 功能域 | 管理端 App 作業 | 後端保護與驗證 |
| --- | --- | --- |
| 工作台 | 儀表板、待處理數量、各模組明確捷徑 | `admin.dashboard`、`admin.badgeCounts`、管理員 Bearer token |
| 倉庫 | 首頁拍照、條碼／QR 掃描、手動單號、歸戶、計價類別、分箱、照片、備註、強制重入庫 | `warehouse.scanLookup`、照片上傳、`warehouse.scanIn`、後端重複入庫防護、通知與日誌 |
| 包裹 | 搜尋、批量狀態、單筆明細、歸戶、分類、備註、分箱、認領核准／駁回、刪除 | `admin.packages.*`、無主認領原因規則、後端活動日誌 |
| 集運 | 搜尋、批量狀態／審核／提醒／刪除、付款憑證、包裹照片、費用、重量、CBM、物流、裝貨日期、退回／取消／刪除 | `admin.shipments.*`、退款、包裹回退、通知與發票規則 |
| 會員與財務 | 會員資料、啟停、錢包調整、儲值／轉帳審核、交易、發票統計與列表 | `admin.users.*`、`admin.transactions.*`、`admin.transfers.*`、`admin.invoices.*` |
| 設定與內容 | 設定 JSON、新聞、FAQ、附加服務、LINE 廣播草稿、活動日誌 | `admin.settings.*`、`admin.news.*`、`admin.faqs.*`、`admin.serviceItems.*`、`admin.lineBroadcast.*` |

> 原生 Android 不直接處理金流、退款、通知或稽核；所有敏感作業維持經由既有後端管理程序執行。掃碼與拍照功能僅在使用者授權相機後啟用，且有手動輸入單號備援。
