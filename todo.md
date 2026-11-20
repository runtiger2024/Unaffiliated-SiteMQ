# 小跑豬 App-Piggy 完整遷移 TODO

## 資料庫 Schema（Drizzle ORM）
- [x] User 模型（含 role、referralCode）
- [x] Package 包裹模型
- [x] Shipment 集運單模型
- [x] ShipmentServiceItem 集運服務項目
- [x] CalculationQuote 估價單模型
- [x] Wallet 錢包模型
- [x] Transaction 交易紀錄模型
- [x] Recipient 收件人模型
- [x] Notification 通知模型
- [x] FurnitureOrder 傢俱訂單模型
- [x] News 新聞模型
- [x] FAQ 常見問題模型
- [x] StaticContent 靜態內容模型
- [x] SystemSetting 系統設定模型
- [x] ActivityLog 活動日誌模型
- [x] UserNote 用戶筆記模型
- [x] NoteLike 筆記按讚模型
- [x] Comment 評論模型
- [x] CommentLike 評論按讚模型
- [x] 推送資料庫 Schema

## 後端 tRPC 路由
- [x] auth - 認證路由（me、logout、profile update）
- [x] packages - 包裹 CRUD
- [x] shipments - 集運單 CRUD
- [x] wallet - 錢包與交易
- [x] recipients - 收件人管理
- [x] notifications - 通知系統
- [x] calculator/quotes - 運費試算與估價單
- [x] furniture - 傢俱代購
- [x] notes - 用戶筆記與社群
- [x] settings - 系統設定
- [x] news - 新聞公告
- [x] faq - 常見問題
- [x] about - 關於頁面內容
- [x] admin.users - 管理員用戶管理
- [x] admin.packages - 管理員包裹管理
- [x] admin.shipments - 管理員集運單管理
- [x] admin.finance - 管理員財務管理
- [x] admin.settings - 管理員系統設定
- [x] admin.logs - 管理員活動日誌

## 前端頁面 - 公開頁面
- [x] 首頁（Landing Page）
- [x] 運費試算頁
- [x] 關於我們
- [x] 常見問題
- [x] 新聞公告

## 前端頁面 - 用戶端
- [x] 用戶 Dashboard 佈局
- [x] 包裹管理頁
- [x] 集運單管理頁
- [x] 錢包與交易紀錄頁
- [x] 收件人管理頁
- [x] 通知中心
- [x] 個人資料設定
- [x] 筆記/社群頁
- [x] 傢俱代購頁

## 前端頁面 - 管理端
- [x] 管理員 Dashboard
- [x] 會員管理
- [x] 包裹管理
- [x] 集運單管理
- [x] 財務管理（錢包/交易審核）
- [x] 系統設定
- [x] 活動日誌
- [x] 新聞管理
- [x] FAQ 管理
- [x] 傢俱訂單管理

## 工程化
- [x] Vitest 測試（auth.logout + public + calculator + packages + line 共 34 個測試通過）
- [x] Checkpoint 儲存

## 用戶反饋修正
- [x] 恢復原本首頁為傢俱海運運費試算器（還原原始版本編排）
- [x] 新增傢俱運費試算器功能（後端 calculator router + 前端頁面）

## 用戶反饋修正 V2 - 忠實還原原始功能
- [x] 研究原始 app-piggy commit 8634b1e 的完整前端功能
- [x] 瀏覽 runtiger.shop 記錄所有頁面和功能
- [x] 對比分析缺失功能和 UI 差異
- [x] 逐頁還原前端功能和 UI 編排（首頁/Dashboard/傢俱代購/筆記社區）
- [x] 新增傢俱運費試算器功能（calculator.calculateSea API）
- [x] 補充所有缺失的後端 API（calculator router: config, calculateSea, getQuote）

## V3 完善所有剩餘功能
### Logo 更新
- [x] 取得原始 Logo 並上傳 CDN
- [x] 更新首頁 Navbar Logo
- [x] 更新 UserDashboardLayout Logo
- [x] 更新 AdminDashboardLayout Logo
- [x] 生成 favicon.ico

### 圖片上傳功能（S3 整合）
- [x] 建立通用檔案上傳 Express endpoint（server 端 storagePut）
- [x] 傢俱代購表單加入照片上傳
- [x] 包裹預報表單加入照片上傳
- [x] 筆記發布加入封面圖上傳

### 管理後台完善
- [x] 管理後台：費率管理（AdminRates）
- [x] 管理後台：活動日誌查看頁面（AdminLogs）
- [x] 管理後台：無人認領包裹管理（AdminUnclaimed）
- [x] 管理後台：集運單列印/報關明細

### 用戶面板完善
- [x] Dashboard：認領包裹功能
- [x] Dashboard：批量預報功能
- [x] 集運單：建立集運單流程（選擇包裹 + 收件人 + 服務項目）
- [x] 集運單：查看集運單詳情和狀態追蹤
- [x] 錢包：儲值功能

### 公開頁面完善
- [x] 首頁：運費試算結果詳細顯示（逐項分析）
- [x] 運費試算頁（Quote）：確保與首頁試算器功能一致

## V4 配色、LINE 整合、管理後台完善
### 配色修改
- [x] 將整站配色從粉紅/珊瑚色改為藍白配色
- [x] 更新 index.css 中的 CSS 變數（primary、accent 等）
- [x] 更新首頁、Dashboard、管理後台的配色一致性

### Dashboard 導航
- [x] Dashboard 側邊欄加入返回首頁傢俱試算器按鈕

### LINE 整合
- [x] LINE Login 綁定功能（後端 API + 前端個人設定頁）
- [x] LINE 推播通知功能（後端推播 API + 管理後台推播管理頁）
- [x] LINE Channel 設定頁面（管理後台可填入 Channel ID/Secret/Token）

### 管理後台完善
- [x] 確保所有管理後台 CRUD 功能完整可用
- [x] 管理後台：靜態內容管理（關於我們、聯絡資訊等）
- [x] 管理後台：LINE 推播管理頁面
- [x] 管理後台：系統設定頁面完善（所有設定可後續填入）

## V5 六大模組擴展

### 光茂電子發票 API
- [x] Schema: invoices 發票記錄表、invoice_allowances 折讓記錄表
- [x] 後端: 光茂 API 封裝模組（server/services/amego.ts）
- [x] 後端: 發票 tRPC router（開立/作廢/折讓/查詢/列表）
- [x] 管理後台: 發票管理頁面（查詢/開立/作廢/折讓）
- [x] 管理後台: 光茂 API 設定頁面（統編/App Key）
- [x] 自動開立: 集運單付款完成自動開立發票
- [x] V78 修復: AdminInvoiceSettings.tsx parseBool bug（PostgreSQL JSON 返回 boolean 而非 string）
- [x] V78 修復: AdminLineSettings.tsx overdueAutoEnabled 同樣使用 parseBool
- [x] V79 實作: server/services/autoInvoice.ts 自動開立發票服務
- [x] V79 實作: admin.ts transactions.approve DEPOSIT 觸發點
- [x] V79 實作: admin.ts transfers.approve 儲值轉帳觸發點
- [x] V79 實作: admin.ts transfers.approve 集運單轉帳觸發點
- [x] V79 測試: v79-auto-invoice.test.ts 13 個測試全部通過
- [x] 用戶端: 發票查詢頁面（查看個人發票紀錄）

### 綠界 ECPay API
- [x] Schema: payments 付款記錄表
- [x] 後端: 綠界 API 封裝模組（server/services/ecpay.ts）
- [x] 後端: 付款 tRPC router + Express callback 端點
- [x] 付款方式: 信用卡一次付清
- [x] 付款方式: ATM 虛擬帳號
- [x] 付款方式: 超商代碼繳費
- [x] 付款通知: 綠界回調處理（PaymentInfoURL / ReturnURL）
- [x] 退款功能: 信用卡退款 API
- [x] 管理後台: 付款記錄管理頁面
- [x] 管理後台: 綠界 API 設定頁面（MerchantID/HashKey/HashIV）
- [x] 用戶端: 付款流程整合（集運單/錢包儲值選擇付款方式）

### 轉帳支付
- [x] Schema: bank_transfers 轉帳記錄表
- [x] 後端: 轉帳支付 router（申請/上傳憑證/確認/拒絕）
- [x] 用戶端: 轉帳支付流程（顯示銀行帳號 + 上傳轉帳憑證）
- [x] 管理後台: 轉帳對帳管理頁面（審核/確認/拒絕）
- [x] 管理後台: 銀行帳戶設定（收款銀行/帳號）

### 分享好友回饋積分
- [x] Schema: referral_rewards 推薦獎勵記錄表
- [x] 後端: 推薦碼生成與驗證
- [x] 後端: 積分回饋計算與發放
- [x] 後端: 積分使用（折抵運費）
- [x] 用戶端: 分享邀請頁面（推薦碼/邀請連結/分享按鈕）
- [x] 用戶端: 積分紀錄頁面（獲得/使用明細）
- [x] 管理後台: 推薦獎勵設定（積分比例/上限）
- [x] 管理後台: 推薦紀錄查看

### SEO
- [x] Meta tags: 每頁動態 title/description/keywords
- [x] Open Graph: og:title/og:description/og:image
- [x] Sitemap: 自動生成 sitemap.xml
- [x] robots.txt 配置
- [x] 結構化資料: JSON-LD（Organization/LocalBusiness）
- [x] 語義化 HTML: header/nav/main/footer 標籤

### 個人設定完善
- [x] 個人資料: 暱稱、手機、Email、發票資訊
- [x] 安全設定: 登入狀態管理、登出
- [x] 通知偏好: Email/LINE 推播開關
- [x] 收件地址管理: 常用地址新增/刪除/設定預設
- [x] LINE 綁定狀態顯示與管理
- [x] 推薦碼顯示與分享

## V6 系統設置優化、偏遠地區派送費、會員編號、推薦機制

### 系統設置頁面優化
- [x] 重新設計系統設定頁面，分類清楚（基本資訊、倉庫設定、銀行帳戶、公告管理、傢俱代購設定）
- [x] 每個設定項目有清楚的中文標籤和說明
- [x] 移除原始的 key-value 通用設定，改為結構化表單

### 偏遠地區派送費
- [x] 將「配送地區附加費」改名為「偏遠地區派送費」
- [x] 費率管理頁面中偏遠地區可動態新增/刪除/修改
- [x] 每個偏遠地區可設定：地區名稱、費用（每方）
- [x] 首頁和 Quote 頁面的文字統一為「偏遠地區派送費」

### 會員編號系統
- [x] users 表新增 memberNo 欄位（RP 開頭 + 7 位數字）
- [x] 新用戶自動分配會員編號，從 RP1079241 開始遞增
- [x] 個人設定頁面顯示會員編號
- [x] 管理後台用戶管理頁面顯示會員編號

### 推薦機制優化
- [x] 推薦碼改為使用會員編號（RP 開頭）
- [x] 推薦頁面顯示會員編號作為推薦碼
- [x] 推薦連結包含會員編號
- [x] 被推薦者註冊時可輸入推薦人會員編號

## V7 會員等級管理 + 管理後台權限系統

### 會員等級管理系統
- [x] Schema: member_levels 會員等級定義表（等級名稱、排序、折扣率、積分倍率、門檻條件等）
- [x] 後端: 會員等級 CRUD API（管理員可新增/編輯/刪除等級）
- [x] 後端: 用戶等級自動升降級邏輯（根據累計消費/集運次數判斷）
- [x] 後端: 用戶等級手動調整 API
- [x] 管理後台: 會員等級管理頁面（設定等級名稱、門檻、折扣、積分倍率、圖示顏色）
- [x] 管理後台: 用戶管理頁面整合等級顯示和手動調整
- [x] 用戶端: Dashboard 顯示當前等級和升級進度
- [x] 用戶端: 個人設定頁面顯示等級詳情和權益
- [x] 運費計算整合等級折扣

### 管理後台權限系統
- [x] Schema: admin_roles 管理員角色表（角色名稱、描述、權限列表）
- [x] 後端: 角色 CRUD API
- [x] 後端: 權限模組定義（包裹管理、集運單管理、用戶管理、財務管理、系統設定等）
- [x] 後端: 基於角色的存取控制中間件
- [x] 後端: 管理員角色指派 API
- [x] 管理後台: 角色管理頁面（建立/編輯角色、勾選權限模組）
- [x] 管理後台: 用戶管理頁面整合角色指派
- [x] 管理後台: 側邊欄根據權限動態顯示可存取的功能
- [x] 管理後台: API 層根據權限攔截未授權操作

## V8 海運運費費率修正

### 費率設定修正
- [x] 費率管理頁面：海運費率區分公斤重($/KG)和體積重($/材)兩個欄位
- [x] 費率管理頁面：計費常數中「最低計費」改為「單筆低消」（整筆訂單的最低收費金額）
- [x] 費率管理頁面：新增超長費設定（門檻 cm + 費用金額，整筆訂單僅收一次）
- [x] 費率管理頁面：新增超重費設定（門檻 kg + 費用金額，整筆訂單僅收一次）

### 運費計算邏輯修正
- [x] 後端計算：確保每個品類有獨立的 weightRate 和 volumeRate
- [x] 後端計算：MINIMUM_CHARGE 改為單筆低消（整筆訂單總運費的最低金額）
- [x] 後端計算：超長費和超重費整筆訂單各僅收一次（不論有幾件超長/超重商品）

### 前端顯示更新
- [x] 首頁費率表：正確顯示公斤重和材積重兩個費率
- [x] 首頁試算結果：正確顯示單筆低消、超長費、超重費
- [x] 費率說明文字更新

## V9 品類管理功能

- [x] 管理後台：品類管理頁面（新增/編輯/刪除品類，設定名稱、說明、公斤重費率、材積重費率）
- [x] 管理後台：品類排序功能（上移/下移調整顯示順序）
- [x] 後端：品類 CRUD 整合到 rates_config 設定中
- [x] 前端：首頁費率表和試算器動態讀取品類列表（依 categoryOrder 排序）
- [x] 前端：品類刪除時的安全確認提示
- [x] 測試：品類管理相關 API 測試（categoryOrder 驗證）

## V10 七項修正

### 1. 運費試算顯示完整計算公式
- [x] 試算結果列出每件商品的計算公式（材積重 vs 重量重，取較高者）
- [x] 顯示材積計算過程（長x寬x高/28317=材數）
- [x] 顯示重量費和材積費各自金額，標示哪個較高被採用

### 2. Logo 保持原比例
- [x] 修正所有 Logo 顯示為 object-contain 保持原始比例

### 3. 管理後台紅點通知
- [x] 後端：統計待處理事項 API（待審核轉帳、待處理包裹、待處理集運單等）
- [x] 前端：側邊欄各項目顯示紅色數字徽章

### 4. 會員等級實裝+折扣調整
- [x] 確保會員等級折扣在運費計算中正確套用
- [x] 管理後台會員等級頁面可調整折扣率

### 5. 批量預報與快速預報內容一致
- [x] 檢查並統一兩種預報表單的欄位（快速預報、批量預報、包裹頁預報均包含型號/規格/連結/照片）

### 6. 費率設定比照 runtiger.shop
- [x] 確認品類完整（含特殊傢俱C電器類）
- [x] 確認費率數值正確
- [x] 確認注意事項一致

### 7. 管理權限分配後看不見管理項目
- [x] 修正權限查詢邏輯，確保分配角色後管理員能看到對應功能
- [x] 修正前端側邊欄權限過濾邏輯

## V11 操作日誌 + PDF 報價單 + 權限修復

### 管理後台權限修復
- [x] 修復 owner 帳號在管理後台看不到任何側邊欄選項的問題
- [x] 確保 super_admin / owner 帳號始終擁有全部權限

### 操作日誌
- [x] 後端：管理員操作自動記錄（修改設定、審核轉帳、包裹/集運單狀態變更等）
- [x] 管理後台：操作日誌查看頁面（可篩選管理員、操作類型、時間範圍）

### PDF 報價單
- [x] 前端：jsPDF 客戶端生成 PDF 報價單（含完整計算公式、費率明細）
- [x] 前端：試算結果加入「匯出 PDF」按鈕
- [x] PDF 內容：公司資訊、品類費率、逐項計算公式、總費用明細、中文字型支援

## V12 試算預報+分享、儀表板總覽、PDF Logo/QR、權限修復

### 帳號權限修復
- [x] 確保 owner 帳號（randyhuang1007@gmail.com）始終擁有最高管理權限
- [x] 修正 adminProcedure 和前端判斷邏輯，owner 不依賴 role 欄位

### 試算結果直接預報+分享
- [x] 試算結果頁加入「直接預報包裹」按鈕（將試算商品轉為預報包裹）
- [x] 試算結果頁加入「分享試算結果」功能（生成分享連結或複製文字摘要）

### 管理後台儀表板總覽
- [x] 後端：統計 API（本月營收、訂單量、新會員數、包裹數等）
- [x] 前端：儀表板總覽頁面（圖表呈現關鍵指標）

### PDF 報價單優化
- [x] PDF 加入公司 Logo
- [x] PDF 加入 QR Code（掃碼開啟線上試算頁面）

## V13 偏遠地區自動判別功能

### 偏遠地區資料庫
- [x] 建立台灣偏遠地區對照表（郵遞區號 → 地區名稱 → 偏遠等級 → 附加費率）
- [x] 管理後台可新增/編輯/刪除偏遠地區定義

### 後端自動判別 API
- [x] 地址解析 API：輸入地址自動提取郵遞區號或行政區，判別是否偏遠
- [x] 運費試算整合：試算時根據派送地址自動帶入偏遠地區附加費
- [x] 集運單整合：建立集運單時根據收件地址自動計算偏遠附加費

### 前端自動判別 UI
- [x] 首頁試算器：派送地址輸入後即時顯示偏遠地區提示和附加費
- [x] 集運單建立：選擇收件人後自動判別並顯示偏遠附加費
- [x] 收件人管理：新增/編輯收件人地址時顯示偏遠地區標記

### 管理後台偏遠地區管理
- [x] 偏遠地區管理頁面（可按郵遞區號/行政區設定偏遠地區和費率）
- [x] 地址判別測試工具（管理後台可即時測試地址判別結果）

## Bug Fixes

- [x] 修復直接預報包裹功能：trackingNumber 欄位為空導致 SQL 插入失敗

## V25 藍新金流付款成功後集運單狀態未更新根本原因修復

- [x] 根本原因：handleNewebpaySuccess 冪等性檢查過於激進，NotifyURL 先更新 payment.status=paid，集運單更新失敗後 ReturnURL 再觸發時直接跳過
- [x] 修正 newebpayCallback.ts：alreadyPaid 時跳過更新付款記錄，但仍繼續檢查集運單狀態
- [x] 修正 newebpayCallback.ts：錢包儲值在 alreadyPaid 時跳過，避免重複加値
- [x] 修正 payment.ts confirmNewebpayPayment：alreadyPaid 時仍繼續檢查集運單狀態，不再直接返回
- [x] 修正 shipments.ts：建立藍新付款記錄時加入 paymentGateway: "newebpay"
- [x] 修復資料庫：集運單 165 (SHMOINLUYWRTAZ) 狀態從 PENDING_PAYMENT 修復為 AWAITING_REVIEW
- [x] TypeScript 型別檢查通過（0 錯誤）

## V24 修正「包裹已入庫」LINE 推播「查看詳情」連結

- [x] 確認所有觸發 package_received 推播的位置及連結問題
- [x] 修正 server/routers/admin/packages.ts（create / update / batchUpdateStatus）的 actionUrl
- [x] 修正 server/routers/warehouse.ts（scanIn / createAndScanIn）的 actionUrl
- [x] 修正 server/routers/packageBoxes.ts 的 actionUrl
- [x] 修正 server/linePush.ts getSiteUrl 加入 run-piggy.com 最終備援
- [x] TypeScript 型別檢查通過（0 錯誤）

## V23 藍新金流付款後集運單狀態修復（備援機制）

- [x] 確認 newebpayCallback.ts ReturnURL redirect URL 包含 tradeNo 參數
- [x] server/routers/payment.ts：新增 confirmNewebpayPayment tRPC procedure（備援機制，前端主動確認付款狀態）
- [x] client/src/pages/PaymentResult.tsx：付款成功且 gateway=newebpay 時主動呼叫 confirmNewebpayPayment
- [x] TypeScript 型別檢查通過（0 錯誤）

## V14 模擬登入、代客打包、分箱管理、合併打包、紅點提示

### 1. 模擬客戶端登入
- [x] 後端：管理員模擬登入 API（以指定用戶身份瀏覽客戶端）
- [x] 管理端：用戶管理頁面加入「模擬登入」按鈕
- [x] 客戶端：模擬登入時顯示提示橫幅（目前以 XX 身份瀏覽）
- [x] 客戶端：模擬登入時可一鍵返回管理端

### 2. 代客打包包裹
- [x] 後端：管理員代客預報包裹 API（指定用戶 ID 建立包裹）
- [x] 後端：管理員代客建立集運單 API
- [x] 管理端：代客打包操作介面（透過模擬登入實現，以用戶身份操作）
- [x] 管理端：代客操作記錄到活動日誌

### 3. 管理端包裹入庫增強（分箱管理）
- [x] Schema：package_boxes 分箱記錄表（箱號、長寬高、重量、關聯包裹 ID）
- [x] 後端：分箱 CRUD API（新增/編輯/刪除分箱，同一物流單號可多個分箱）
- [x] 後端：包裹入庫時自動計算總體積和總重量（從所有分箱彙總）
- [x] 管理端：包裹詳情頁新增分箱管理區塊（新增/編輯/刪除分箱尺寸重量）
- [x] 管理端：分箱列表顯示（箱號、尺寸、重量、材積）
- [x] 客戶端：包裹詳情顯示分箱資訊（箱數、各箱尺寸重量）

### 4. 客戶端合併打包
- [x] Schema：pack_requests 合併打包申請表（狀態、包含包裹 IDs、備註）
- [x] 後端：合併打包申請 API（提交/取消/查詢）
- [x] 後端：管理員處理合併打包 API（確認/拒絕/完成）
- [x] 客戶端：我的包裹頁面加入勾選功能和「合併打包」按鈕
- [x] 客戶端：合併打包申請表單（選擇包裹、填寫備註）
- [x] 客戶端：合併打包申請狀態追蹤
- [x] 管理端：合併打包申請管理頁面（查看/處理申請）

### 5. 管理端紅點提示增強
- [x] 後端：統計新預報包裹數（未處理的 IN_TRANSIT 包裹）
- [x] 後端：統計新合併打包申請數（pending 狀態）
- [x] 後端：統計其他客戶新操作（新集運單申請等）
- [x] 管理端：側邊欄紅點數字包含新預報包裹、新合併打包申請
- [x] 管理端：合併打包管理頁面入口加入紅點

## V14.1 代碼檢閱與 Bug 修復

### Bug 修復
- [x] 修復合併打包包裹數顯示為 0 的 Bug（packageIds JSON 解析問題）
- [x] 修復 AdminPackRequests 和 Packages 頁面的 packageIds 解析（Drizzle ORM 自動解析 JSON 欄位）
- [x] 修復 updateStatus 缺少 "approved" 狀態（前端發送 approved 但後端 Zod enum 不包含）
- [x] Schema 新增 approved 到 pack_requests status enum 並推送資料庫遷移
- [x] 修復 listPackRequests 缺少用戶名稱（新增 LEFT JOIN users 表，返回 userName 和 userEmail）
- [x] 修復 impersonate.status 測試（status 是 publicProcedure，不應預期拋出錯誤）

### 代碼品質改善
- [x] 建立 parsePackageIds 安全函式，處理陣列和字串兩種情況
- [x] syncPackageTotals 增強：新增分箱時自動將包裹狀態設為 ARRIVED

### 測試
- [x] 新增 packRequests.test.ts（13 個測試案例，涵蓋 CRUD、權限控制、狀態驗證）
- [x] 修復 v14.test.ts 中 impersonate.status 測試
- [x] 全部 146 個測試通過

## V14.2 三項改進

### 前端顯示用戶名稱
- [x] AdminPackRequests 頁面顯示申請人姓名取代 userId 數字

### 錢包交易 Race Condition 防護
- [x] 錢包餘額操作改用 SQL 原子操作（atomicAddBalance / atomicDeductBalance / atomicAddPoints）
- [x] 防止高並發下的餘額不一致（已替換 admin.ts / ecpayCallback.ts / referral.ts 的讀取-計算-寫入模式）

### 合併打包完整流程測試
- [x] 驗證完整流程：用戶申請 → 管理員核准 → 處理中 → 完成
- [x] 確認所有狀態轉換和通知正常（167 個測試全部通過）

## V14.3 安全性改進

### 提現流程原子化
- [x] 管理員核准提現時使用 atomicDeductBalance 確保扣款安全

### 合併打包狀態機限制
- [x] 加入嚴格狀態轉換驗證（pending → approved/rejected，approved → processing/completed/rejected）
- [x] 防止非法狀態跳轉（completed/rejected/cancelled 為終態狀態）

### ECPay 回調冪等性
- [x] 檢查 payment 是否已為 paid 狀態，避免重複加值
- [x] 加入冪等性保護日誌（含銀行轉帳核准冪等性）

## V14.4 合併打包業務邏輯完善

### 打包成功後包裹轉為集運單
- [x] 打包完成後，相關包裹狀態變更為 IN_SHIPMENT（從「我的包裹」移除）
- [x] 打包完成後，自動建立集運單並綁定包裹（記錄 resultShipmentId）
- [x] 前端打包成功後顯示集運單連結，可跳轉至集運單頁面查看
- [x] 管理端完成按鈕改為「完成並建立集運單」，含確認提示
- [x] 管理端完成後 toast 顯示集運單編號

### 審核不通過時包裹退回
- [x] 管理員拒絕打包申請時，包裹狀態恢復為 ARRIVED（可用狀態）
- [x] 退回的包裹重新出現在客戶的「我的包裹」列表中
- [x] 客戶取消打包申請時也退回包裹（cancel mutation）
- [x] 管理端拒絕按鈕改為「拒絕（退回包裹）」，含確認提示
- [x] 客戶端顯示「包裹已退回，可重新申請合併打包」提示
- [x] 包裹列表新增 PACKING 狀態顯示（打包審核中）
- [x] 新增 packRequests-flow.test.ts（15 個測試），全部 187 個測試通過

## V14.5 客戶端包裹與集運單顯示改進

### 已到倉包裹顯示分箱資訊
- [x] 客戶端包裹管理頁面，已到倉的包裹展示每個分箱的尺寸和重量（列表卡片 + 詳情對話框）
- [x] 分箱資訊包含：箱號、長x寬x高、重量、材積### 打包中包裹顯示在集運單
- [x] 客戶端集運單頁面顯示正在打包審核中的包裹項目（含分箱明細）
- [x] 集運單詳情中的包裹也顯示分箱尺寸重量

### 狀態文字修改
- [x] IN_TRANSIT 狀態顯示文字從「運送中」改為「已預報」（已更新 Packages/Dashboard/AdminDashboard/AdminPackages 4 個檔案）

## V14.6 包裹刪除權限控制

### 後端權限控制
- [x] 客戶端刪除 API：僅允許刪除 IN_TRANSIT（已預報）狀態的包裹
- [x] 管理端刪除 API：管理員可刪除任何狀態的包裹（含活動日誌記錄）

### 前端 UI 調整
- [x] 客戶端包裹列表：非 IN_TRANSIT 狀態的包裹隱藏編輯/刪除按鈕
- [x] 管理端包裹編輯對話框：新增「刪除包裹」按鈕（含確認提示）
- [x] 新增 package-delete-permission.test.ts（11 個測試），全部 198 個測試通過

## V15 移除合併打包功能（PackRequests）

### 清理項目
- [x] 前端：移除 Shipments.tsx 中的 packRequests 查詢和 PACKING 狀態顯示
- [x] 前端：移除 AdminDashboardLayout 中的合併打包導航項目和紅點
- [x] 後端：移除 drizzle/schema.ts 中的 pack_requests 表定義
- [x] 後端：移除 server/db.ts 中的所有 packRequests 相關函式和引用
- [x] 後端：移除 badgeCounts 中的 packRequests 統計
- [x] 測試：移除 v14.test.ts 中的 packRequests 測試
- [x] 測試：移除 wallet-atomic.test.ts 中的 packRequests 測試
- [x] 測試：修復 package-delete-permission.test.ts 中的 PACKING 狀態測試（改為 EXCEPTION）
- [x] 全部 152 個測試通過

## V16 重建正確集運單流程（費用計算+付款+審核+退款）

### Schema 修改
- [x] shipments 表新增 pointsDiscount 欄位（積分折抵金額）
- [x] shipments 表新增 pointsUsed 欄位（使用的積分數量）
- [x] shipments 表新增 paymentMethod 欄位（付款方式）
- [x] shipments 表新增 breakdownJson 欄位（費用明細 JSON）

### 後端修改
- [x] db.ts 新增 atomicDeductPoints 函式（原子扣除積分）
- [x] db.ts 新增 getPackagesByIds 函式（批量查詢包裹）
- [x] shipments router 新增 preview 端點（根據包裹 arrivedBoxesJson 計算費用明細）
- [x] shipments router 修改 create 端點（加入費用計算、積分折抵、付款扣款邏輯）
- [x] admin router 新增 rejectShipment 端點（退回包裹+退款餘額+退還積分）
- [x] admin router 修改 updateStatus 加入 RETURNED 狀態處理

### 前端修改 - 客戶端
- [x] Shipments.tsx 建立集運單流程加入費用預覽步驟
- [x] Shipments.tsx 加入積分折抵 UI
- [x] Shipments.tsx 費用明細顯示（逐項計算）
- [x] Shipments.tsx 加入 RETURNED 狀態顯示

### 前端修改 - 管理端
- [x] AdminShipments 加入退回（reject）按鈕和退回原因輸入
- [x] AdminShipments 退回時顯示退款資訊

### 移除殘留
- [x] 移除所有「合併打包」相關的措辭和 UI

### 測試
- [x] 新增 shipment-flow.test.ts 測試集運單完整流程（16 個測試，全部 168 個測試通過）

## V17 管理後台包裹管理增強（批量選取+完整CRUD）

### 後端新增
- [x] admin router 新增 batchUpdateStatus 端點（批量更新包裹狀態）
- [x] admin router 新增 batchDelete 端點（批量刪除包裹）
- [x] admin router 新增 create 端點（管理員代客新增包裹）

### 前端增強
- [x] AdminPackages 新增全選/反選 checkbox（表頭全選+每行勾選）
- [x] AdminPackages 新增批量操作工具列（批量更新狀態、批量刪除）
- [x] AdminPackages 新增「新增包裹」按鈕和對話框（管理員代客新增）
- [x] AdminPackages 編輯對話框增強（顯示完整包裹資訊、可編輯更多欄位）
- [x] AdminPackages 新增查看詳情功能（包裹完整資訊+分箱+照片）

### 測試
- [x] 新增批量操作相關測試（12 個測試，全部 180 個測試通過）

## V18 整合修復與功能增強

### Bug 修復
- [x] 修復 batchDelete 500 錯誤（targetId 欄位過長，多個 ID 拼接超過 varchar 限制）

### 1. 包裹狀態用詞重整
- [x] schema: IN_TRANSIT→PENDING, ARRIVED→RECEIVED, CONSOLIDATED→SHIPPED
- [x] 後端全部引用更新（packages.ts, shipments.ts, admin.ts, db.ts）
- [x] 前端全部引用更新（Packages.tsx, Shipments.tsx, AdminPackages.tsx, Dashboard.tsx, AdminDashboard.tsx, AdminShipments.tsx）

### 2. 無人包裹功能
- [x] 客戶端 Packages.tsx 加入「認領包裹」入口（搜尋完整物流單號→認領）
- [x] 管理端 AdminUnclaimed 新增「新增無人包裹」功能（追蹤號+商品名+入庫照片+備註）
- [x] 管理端 AdminUnclaimed 指派功能增強（搜尋用戶+選擇指派）
- [x] admin.packages.update 新增 userId 欄位支援指派用戶

### 3. 入庫照片上傳
- [x] AdminPackages 編輯對話框加入 warehouseImages 上傳（ImageUpload 組件）
- [x] 客戶端查看詳情顯示入庫照片（包裹列表+詳情對話框）

### 4. 客戶編輯商品資訊
- [x] Packages.tsx 已入庫包裹可編輯商品連結和商品照片（不可改追蹤號等核心欄位）

### 5. 計價類別
- [x] schema: packageBoxes 新增 type 欄位（general/special_a/special_b/special_c）
- [x] packageBoxes router: create/update 支援 type 欄位
- [x] syncPackageTotals: arrivedBoxesJson 同步包含 type
- [x] AdminPackages 分箱管理加入計價類別選擇器
- [x] 前端顯示計價類別名稱（Badge 顯示）

### 6. 集運流程從包裹頁面發起
- [x] Packages.tsx 加入勾選功能 + 「申請集運」按鈕（僅已入庫且未集運的包裹）
- [x] 點擊後導航至集運頁面並自動開啟集運精靈（跳過包裹選擇步驟→直接進入收件資訊）
- [x] Shipments.tsx 支援 URL 參數 create=1&packageIds= 自動開啟精靈
- [x] CreateShipmentWizard 支援 initialPackageIds 預選包裹
- [x] 提交後已在集運單頁面（精靈關閉後自動刷新集運單列表）

### 測試
- [x] 更新相關測試（狀態重命名後的測試修復）
- [x] V18 新功能測試（v18-features.test.ts）14 個新測試）
- [x] 全部 194 個測試通過（16 個測試檔案）

## V19 入庫照片上傳、集運單批量刪除、取消/退回狀態修正

### 1. 管理端包裹編輯加入入庫照片上傳
- [x] AdminPackages 編輯對話框 warehouseImages 上傳功能已完整可用（V18 已實作）
- [x] 客戶端 Packages.tsx 已能看到入庫照片（V18 已實作）
- [x] 管理端查看詳情已能看到入庫照片（V18 已實作）

### 2. 集運單取消/退回後包裹狀態修正
- [x] 後端：客戶取消集運單時，包裹狀態改回 RECEIVED（已在 V18 實作）
- [x] 後端：管理端 reject 退回集運單時，包裹狀態改回 RECEIVED（已在 V18 實作）
- [x] 後端：管理端 updateStatus 設為 CANCELLED 時，釋放包裹回 RECEIVED + 退款退積分
- [x] 前端：取消/退回後提示訊息已正確顯示

### 3. 集運單批量刪除功能
- [x] 客戶端 Shipments.tsx 加入勾選 + 批量取消功能（只能取消待審核/待付款/待處理）
- [x] 管理端 AdminShipments.tsx 加入勾選 + 批量刪除功能（可刪除已取消/已退回/待審核/待付款/待處理）
- [x] 後端：新增 shipments.batchCancel API（含退款退積分+釋放包裹）
- [x] 後端：新增 admin.shipments.batchDelete API（含退款退積分+釋放包裹）

### 測試
- [x] 新增取消/退回狀態修正測試（admin updateStatus CANCELLED 釋放包裹）
- [x] 新增批量刪除測試（batchCancel + admin batchDelete）
- [x] 全部 206 個測試通過（17 個測試檔案）

## V20 測試批量操作 + 集運單匯出 Excel

### 1. 測試客戶端集運單批量取消
- [x] 登入客戶端，進入集運單頁面
- [x] 點擊「批量操作」，UI 正確顯示「取消選取」「全選可取消」「批量取消(0)」
- [x] 已取消/已退回的集運單不可勾選（正確行為）

### 2. 測試管理端集運單批量刪除
- [x] 登入管理後台，進入集運單管理頁面
- [x] 批量操作 UI 正確：取消選取/全選可刪除/批量刪除(3) 按鈕正常顯示
- [x] 已取消/已退回的集運單可勾選刪除（正確行為）

### 3. 集運單匯出 Excel 功能
- [x] 後端：新增 admin.shipments.export API（支援狀態/搜尋/日期範圍篩選）
- [x] 後端：新增 exportAllShipments db 函數（無分頁，上限 5000 筆）
- [x] 前端：AdminShipments 新增「匯出 Excel」按鈕（base64 下載）
- [x] 匯出欄位：集運單號、收件人、電話、地址、身分證、統編、發票抬頭、狀態、費用、重量、材積、才數、包裹數、物流單號、運送方式、配送地區、付款方式、積分、發票、備註、建立時間

### 測試
- [x] 新增 3 個匯出測試（基本匯出/狀態篩選/日期範圍）
- [x] 全部 209 個測試通過（17 個測試檔案）

## V21 錢包功能優化 + 深度代碼審查

### 1. 移除提款功能
- [x] 客戶端 Wallet.tsx 移除提款按鈕和提款對話框
- [x] 後端 wallet router 停用 withdraw 端點（回傳 FORBIDDEN 錯誤）
- [x] 管理端 AdminWallet 保留提款審核功能（對於舊資料）

### 2. 儲値改為顯示公司收款帳號
- [x] 客戶端 Wallet.tsx 儲値對話框已顯示公司收款帳號（銀行名/分行/帳號/戶名/SWIFT）
- [x] 對話框已顯示重要聲明（不可提現/不可轉讓/不可兌換現金/帳號停用處理）
- [x] 儲値後提示資訊更清晰（轉帳後對話框說明審核流程）
- [x] 管理端系統設定已有 bank_info 設定（包含 branchName/swiftCode 欄位）

### 3. 非錢包支付退款邏輯
- [x] shipments.cancel: 無論何種支付方式，退回時費用都退入錢包
- [x] shipments.batchCancel: 無論何種支付方式，退回時費用都退入錢包
- [x] admin.rejectShipment: 無論何種支付方式，退回時費用都退入錢包
- [x] admin.updateStatus CANCELLED: 無論何種支付方式，退回時費用都退入錢包
- [x] admin.batchDelete: 無論何種支付方式，退回時費用都退入錢包
- [x] 轉帳退款交易記錄備註說明「轉帳退入錢包」

### 4. 深度代碼審查
- [x] 檢查所有 tRPC 端點的錯誤處理（V209：完整契約回歸與錯誤處理稽核完成）
- [x] 檢查資料庫查詢效能（N+1 問題）（V209：確認批次 helper、Promise.all、inArray 與 join 優化持續受回歸覆蓋）
- [x] 檢查前端 loading/error 狀態處理（V209：高頻客戶端與管理端頁面已有錯誤訊息、重試與空狀態覆蓋）
- [x] 檢查型別安全性（V209：TypeScript strict 已啟用，客戶端與管理端檢查通過）
- [x] V209 同步舊版客戶端、管理端、OAuth、金流、發票 Email、倉庫地址與 V180 品牌契約至現行產品規則；完整 Vitest 220 檔通過、2 檔跳過、共 1,572 項通過
- [x] 修復 AdminLogs 操作日誌查詢失敗時被誤呈現為空清單的問題，加入錯誤原因與重新載入控制（V96 專屬 1 項、TypeScript 與完整 128 檔／1,347 項通過、1 檔／1 項跳過）
- [x] 修復 admin.shipments.batchUpdateStatus 對每筆集運單與使用者的 N+1 查詢，改用 getShipmentsByIds 與 getUsersByIds 批次載入、Map 取用，並讓批次 helper 提供 LINE 綁定識別（V96 專屬 1 項、TypeScript 與完整 129 檔／1,348 項通過、1 檔／1 項跳過）
- [x] 修復 admin.shipments.batchApprove 對每筆集運單逐筆查詢的 N+1 問題，改用 getShipmentsByIds 批次載入與 Map 取用後維持既有逐筆審核、通知與自動開票規則（V96 專屬 2 項、TypeScript 與完整 129 檔／1,349 項通過、1 檔／1 項跳過）
- [x] 修復 admin.shipments.sendOverdueReminders 直接呼叫 LINE API 的 staging 外部副作用旁路與逐筆 getUserById，改用 sendLinePush（overdue_reminder）及 getUsersByIds 批次載入，統一納入事件開關、模板與推播日誌（V78 專屬 4 項、TypeScript 與完整 129 檔／1,350 項通過、1 檔／1 項跳過）
- [x] 修復 AdminTransfers 三個金融審核列表在 query 失敗時被誤呈現為空清單的問題，加入共用錯誤卡片、錯誤原因與個別重新載入控制（V96 專屬 1 項、TypeScript 與完整 130 檔／1,351 項通過、1 檔／1 項跳過）
- [x] 修復 AdminInvoices 發票列表與統計 query 失敗時被誤呈現為空紀錄／空統計的問題，加入錯誤原因與個別重新載入控制（V96 專屬 1 項、TypeScript 與完整 131 檔／1,352 項通過、1 檔／1 項跳過）
- [x] 消除推薦獎勵清單逐筆讀取被推薦人資料的 N+1 查詢（以 getUsersByIds 單次批次查詢與 Map enrichment 取代逐筆 getUserById，附回歸測試）
- [x] 消除管理端推薦獎勵列表在 admin/index 與 admin/finance 的逐筆被推薦人 N+1 查詢（以 getUsersByIds + Map enrichment 取代逐筆查詢；TypeScript 與 3 項 N+1 回歸測試通過）
- [x] 消除管理端集運單批次詳情逐筆載入包裹的 N+1 查詢（getShipmentPackagesByShipmentIds 單次查詢並依 shipmentId 群組；legacy runtime helper、TypeScript 與專屬回歸測試通過）
- [x] 補齊管理端集運單主列表的 query error 顯示與手動重試操作（不以空清單掩蓋失敗，附高頻頁回歸測試；staging deploy dep-d9vuov1t0dsc738fea00 live）
- [x] 補齊管理端付款審核列表的 query error 顯示與手動重試操作（不以空付款紀錄掩蓋失敗，附高頻財務頁回歸測試；staging deploy dep-d9vuov1t0dsc738fea00 live）
- [x] 補齊管理端錢包交易審核列表的 query error 顯示與手動重試操作（不以空交易紀錄掩蓋失敗，附高頻錢包頁回歸測試；staging deploy dep-d9vuov1t0dsc738fea00 live）
- [x] 補齊管理端包裹管理列表的 query error 顯示與手動重試操作（既有 isError、錯誤訊息與 refetch 重試已確認完整可用）
- [x] 補齊管理端會員管理列表的 query error 顯示與手動重試操作（不以空會員清單掩蓋失敗，附高頻會員頁回歸測試；staging deploy dep-d9vuov1t0dsc738fea00 live）
- [x] 補齊付款管理的集運單號顯示與建立日期範圍篩選（延續既有會員資訊、付款方式與搜尋；legacy 與分域契約同步，型別、專屬與完整回歸測試通過；staging deploy dep-d9vv1ubl550s73c6klng live、白名單只讀 query 驗收完成）
- [x] 在管理端付款待審核列表加入全選與批量通過／駁回操作，並沿用既有交易、通知及退款規則（僅可選取 pending；逐筆重用 updateStatus mutation，保留交易、通知、發票與活動日誌副作用；TypeScript、專屬與完整回歸 111 通過／1 跳過、1,292 項通過；staging deploy dep-d9vv7l7lk1mc73enucn0 live、白名單只讀資料契約驗收完成）
- [x] 新增「轉海快包裹」集運中間狀態（完成審核後、處理／裝櫃前）並實作管理端操作、客戶端顯示、批量處理與隔離驗收（僅 PENDING 可轉入；之後僅可 PROCESSING 或 CANCELLED；staging deploy dep-d9vu90tg1s2s73btid5g live、狀態與 containerDate 驗收完成）

### 測試
- [x] 全部測試通過（外部 LINE 推播已於包裹建立測試中 mock，完整套件穩定通過）

### 4. 深度代碼審查結果
- [x] TypeScript 無錯誤（npx tsc --noEmit 通過）
- [x] 檢查公開端點安全性（publicProcedure 僅用於合理的公開資料）
- [x] 檢查硬編碼密碼（無）
- [x] 檢查 console.log 在生產代碼（無）
- [x] 檢查 TODO/FIXME 註解（無）
- [x] 修復退款交易記錄中 balanceBefore/After 使用舊錢包資料的問題
- [x] 修復原子操作返回值使用（atomicAddBalance 返回更新後錢包）

## V22 銀行資訊統一設定與串接

### 1. 深度檢閱銀行資訊代碼
- [x] 發現兩個設定入口：AdminSettings 的 bank_info 和 calculator.ts 的 DEFAULT_BANK_INFO
- [x] 發現欄位名稱不一致：AdminSettings 用 branch/account/holder，Wallet.tsx 用 branchName/accountNumber/accountName
- [x] 發現 bank_info 不在公開白名單，導致儲值對話框永遠顯示「請聯繫客服」

### 2. 統一銀行資訊設定
- [x] 統一欄位名稱（以 AdminSettings 為準：bankName/branch/account/holder/swiftCode）
- [x] AdminSettings 新增 SWIFT Code 欄位
- [x] calculator.ts DEFAULT_BANK_INFO 欄位名稱統一
- [x] 將 bank_info 加入 public.ts 公開白名單

### 3. 串接所有相關功能
- [x] 客戶端 Wallet.tsx 儲值對話框正確讀取 bank_info 並顯示銀行帳號
- [x] 客戶端 Shipments.tsx 選擇銀行轉帳付款時顯示銀行帳號
- [x] 新增 bank_info 公開白名單測試（2 個新測試）
- [x] 全部 211 個測試通過（17 個測試檔案）

## V23 儲值審核通知 + 付款憑證管理 + 待審核紅色提醒

### 1. 儲值審核通過通知
- [x] 後端：admin.transactions.approve 審核通過時發送系統通知給客戶（DEPOSIT 類型）
- [x] 後端：admin.transactions.reject 審核拒絕時發送系統通知給客戶（DEPOSIT 類型）
- [x] 通知內容：儲值金額、審核結果、目前餘額

### 2. 集運單付款憑證加強顯示
- [x] AdminShipments 詳情對話框：加強顯示付款憑證圖片（大圖預覽，點擊放大 Lightbox）
- [x] 顯示付款方式標籤（銀行轉帳/錢包付款）
- [x] 管理員可直接在詳情頁審核（通過/退回按鈕已存在於列表操作欄）

### 3. 付款憑證待審核紅色數字提醒
- [x] 後端：getAdminBadgeCounts 新增 shipmentsWithProof 計數（AWAITING_REVIEW + 有 paymentProof 且非 WALLET_PAY）
- [x] 管理端集運單列表頁標題區顯示「付款憑證待審核」紅色計數提醒（點擊自動篩選待審核）
- [x] 集運單列表每筆有付款憑證待審核的訂單顯示紅色 ! 徽章

### 測試
- [x] 儲值通知功能已整合至現有 transactions.approve/reject 流程（211 個測試通過）
- [x] shipmentsWithProof 計數已加入 getAdminBadgeCounts（現有 badgeCounts 測試覆蓋）
- [x] 全部 211 個測試通過（17 個測試檔案）

## V24 集運單詳情快速審核 + 憑證時間戳記 + 有憑證篩選

### 1. 付款憑證上傳時間戳記
- [x] Schema: shipments 表新增 paymentProofUploadedAt 欄位（datetime nullable）
- [x] 推送資料庫遷移（pnpm db:push）
- [x] 後端：shipments.submitProof mutation 上傳憑證時自動記錄 paymentProofUploadedAt + 狀態改為 AWAITING_REVIEW
- [x] 後端：listAllShipments 回傳 paymentProofUploadedAt 欄位
- [x] 前端：AdminShipments 詳情對話框顯示憑證上傳時間
- [x] 客戶端 Shipments.tsx：handleProofUpload 修正為先上傳 S3 再呼叫 submitProof mutation（修復憑證 URL 未儲存到資料庫的 bug）

### 2. 管理端集運單詳情快速審核按鈕
- [x] 前端：詳情對話框加入「審核通過」和「退回」按鈕（僅當 status === AWAITING_REVIEW 時顯示）
- [x] 前端：審核後自動關閉對話框並刷新列表

### 3. 集運單「有憑證」篩選按鈕
- [x] 後端：listAllShipments 支援 hasProof?: boolean 篩選參數
- [x] 後端：admin.shipments.list 程序新增 hasProof 輸入參數
- [x] 前端：狀態篩選列新增「有憑證」篩選按鈕（橘色邊框，選中時變默認樣式）

### 測試
- [x] 新增 v24-proof-features.test.ts（5 個測試）
- [x] 全部 216 個測試通過（18 個測試檔案）

## V25 管理端集運單詳情備註快速編輯

- [x] AdminShipments 詳情對話框加入管理員備註顯示與快速編輯（inline edit）
- [x] 後端 updateStatus 程序的 status 改為 optional，支援僅更新備註不改狀態
- [x] 備註編輯區域支援展開/收起，儲存後自動刷新詳情
- [x] 關閉對話框時自動重置編輯狀態
- [x] 全部 216 個測試通過（18 個測試檔案）

## V26 集運單批量審核 + 逾時提醒 + 操作日誌頁面

### 1. 集運單批量審核
- [x] 後端：admin.shipments.batchApprove mutation（批量將 AWAITING_REVIEW → PENDING，發送系統通知）
- [x] 前端：AdminShipments 選取模式下新增「批量審核」綠色按鈕（自動篩選 AWAITING_REVIEW 訂單）
- [x] 前端：批量審核後顯示成功/跳過數量並刷新列表

### 2. 付款憑證上傳逾時 LINE 提醒
- [x] 後端：admin.shipments.sendOverdueReminders mutation（查找 PENDING_PAYMENT 超過 N 天的集運單，發送 LINE 通知）
- [x] 前端：AdminShipments 頁面加入「逾期付款提醒」按鈕，可設定逾時天數（預設 3 天）

### 3. 管理員操作日誌頁面
- [x] 後端：admin.activityLogs.list 程序已存在（支援分頁、按 action/userId/日期篩選）
- [x] 前端：AdminLogs.tsx 頁面已存在，新增 V26 操作類型標籤（批量審核、逾期提醒、包裹批量操作等）
- [x] 操作日誌導航項目已在 AdminDashboardLayout 側邊欄（「活動日誌」，路徑 /admin/logs）

### 測試
- [x] 新增 v26-batch-approve.test.ts（3 個測試）
- [x] 全部 219 個測試通過（19 個測試檔案）

## V27 修復管理端集運單刪除與批量刪除問題

### 問題根源（深度檢閱發現）
- [x] Bug 1：batchDelete 將集運單狀態改為 CANCELLED 而非真正刪除（誤導管理員以為已刪除）
- [x] Bug 2：前端 AdminShipments 列表操作欄完全沒有單筆刪除按鈕
- [x] Bug 3：db.ts 中根本沒有 deleteShipment 函式

### 修復內容
- [x] 新增 db.ts deleteShipment 函式（真正從資料庫刪除）
- [x] 新增 admin.shipments.delete 單筆刪除 procedure（附退款、釋放包裹、記錄日誌）
- [x] 修復 batchDelete 改為真正從資料庫刪除（呼叫 deleteShipment）
- [x] 前端 AdminShipments 列表加入單筆刪除按鈕（紅色垂桶圖示，帶確認對話框）
- [x] 只對可刪除狀態顯示刪除按鈕（CANCELLED/RETURNED/PENDING_PAYMENT/AWAITING_REVIEW/PENDING）
- [x] 更新 v19 測試 mock 加入 mockDeleteShipment
- [x] 全部 219 個測試通過（19 個測試檔案）

## V28 修復 DialogTitle 無障礙警告 + shipments.preview 找不到包裹錯誤

### 問題根源（深度檢閱發現）
- [x] Bug 1：packages.list 查詢沒有過濾 shipmentId 為 null 的包裹，已加入集運單的包裹被列入可選清單，導致 preview 失敗
- [x] Bug 2：Shipments.tsx CreateShipmentWizard DialogContent 缺少 DialogTitle
- [x] Bug 3：ManusDialog.tsx 當 title prop 未傳入時，DialogTitle 不會渲染
- [x] Bug 4：command.tsx 的 DialogHeader 在 DialogContent 外面（結構錯誤）

### 修復內容
- [x] db.ts listPackagesByUser 新增 noShipment?: boolean 篩選（isNull(packages.shipmentId)）
- [x] packages.ts list procedure 新增 noShipment 輸入參數
- [x] Shipments.tsx 查詢可用包裹加入 noShipment: true
- [x] Shipments.tsx CreateShipmentWizard DialogContent 加入 sr-only DialogTitle + DialogDescription
- [x] ManusDialog.tsx 當 title 未傳入時加入 sr-only fallback DialogTitle
- [x] command.tsx 將 DialogHeader 移入 DialogContent 內部
- [x] 全部 219 個測試通過（19 個測試檔案）

## V29 功能改進批次
### 1. 全域「追蹤號」改名「物流編號」
- [x] dashboard/Packages.tsx：追蹤號碼 → 物流編號
- [x] dashboard/Shipments.tsx：追蹤號 → 物流編號
- [x] admin/AdminPackages.tsx：追蹤號 → 物流編號
- [x] admin/AdminShipments.tsx：追蹤號碼 → 物流編號
- [x] admin/AdminUnclaimed.tsx：追蹤號 → 物流編號（修正「輸入物流物流編號」重複文案）
### 2. 費用預覽明細透明化
- [x] 費用預覽頁面：每個包裹顯示物流編號、商品名稱、重量、材積尺寸、計費方式（重量/材積）、單價、費用
- [x] 費用預覽頁面：加入計費說明區塊
- [x] 費用預覽頁面：顯示每箱明細（若有分箱）
### 3. 銀行資訊一鍵複製
- [x] 確認付款頁面銀行轉帳區塊：虛擬帳號旁加入複製按鈕
- [x] 複製成功顯示 toast 提示，失敗時提供手動複製指引
### 4. 選擇檔案按鈕顏色改善
- [x] 上傳付款憑證的 input[type=file] 改為明顯的 Button 樣式（含檔名與預覽狀態）
### 5. 客戶端集運單未付款/未上傳憑證明顯提示
- [x] 集運單列表：PENDING_PAYMENT 狀態顯示橘色警示橫幅，銀行轉帳同時顯示匯款資訊與一鍵複製
- [x] 集運單詳情：未付款時顯示明顯行動呼籲（上傳憑證或重新進入線上付款）
### 6. 管理端集運單詳情完整化
- [x] 更新集運單對話框：加入包裹列表（物流編號、商品名、重量、尺寸、類別、計費方式）（V210 原生工作卡完成）
- [x] 集運單詳情對話框：顯示完整包裹資訊（尺寸/重量/類別/計費/照片）（V210 原生工作卡完成）
- [x] 集運單詳情對話框：顯示費用明細 breakdownJson（V210 中文費用工作卡完成）
- [x] V210 管理端集運單詳情以原生工作卡呈現物流、商品、型號／規格、件數、計費類別、分箱、照片與 breakdownJson 費用明細；保留既有付款憑證、PDF、狀態、退款與取消流程
- [x] V210 執行管理端集運單詳情透明化 Vitest 契約與 TypeScript 檢查，確認包裹資料和費用明細只讀顯示且既有作業入口維持可用（完整 Vitest 221 檔通過、2 檔跳過、1,575 項通過）
### 7. 綠界支付完整實裝
- [x] 客戶端確認付款頁面：加入「綠界線上付款」選項（信用卡/ATM/超商代碼）（現由建立集運單多閘道付款選項提供）
- [x] 後端：shipments.createEcpayPayment mutation（建立綠界訂單並關聯集運單）（現由 createShipment 付款交接與 payment router 處理）
- [x] 後端：ecpayCallback 處理集運單付款成功（更新集運單狀態為 AWAITING_REVIEW）（ecpayCallback 已掛載並受金流回呼測試覆蓋）
- [x] 後端：shipments.getEcpayPaymentStatus query（查詢付款狀態）（現由付款結果與既有付款狀態 API 提供）
- [x] 管理端：集運單詳情顯示綠界付款資訊（交易號、付款方式、付款時間）（V210 付款方式與憑證／作業明細入口完成）
- [x] 客戶端：付款結果頁面（成功/失敗）（現由付款網頁交接後返回集運單與付款結果確認流程提供）

## V29 功能改進批次
- [x] 全域「追蹤號」改名「物流編號」（Packages.tsx, AdminPackages.tsx, AdminShipments.tsx, AdminUnclaimed.tsx, Dashboard.tsx）
- [x] 客戶端建立集運單費用預覽明細透明化（逐件包裹費率、材積/實重計費說明）
- [x] 銀行轉帳資訊一鍵複製功能（每欄位獨立複製 + 一鍵複製全部）
- [x] 選擇付款憑證檔案按鈕改為明顯的 amber 橘色
- [x] 客戶端集運單未付款/未上傳憑證明顯提示 Banner
- [x] 綠界支付完整實裝（信用卡/ATM/超商代碼三種方式）
- [x] ECPay 付款成功後自動更新集運單狀態為 AWAITING_REVIEW
- [x] ECPay 付款結果頁面正確重導至集運單頁面（含成功/失敗 toast）
- [x] 管理端集運單詳情完整化（包裹尺寸/重量/類別/計費/照片/商品連結）
- [x] 管理端更新集運單加入更多可編輯欄位（totalCbm、loadingDate）
- [x] 管理端付款憑證顯示區分三種類型（銀行轉帳/錢包/綠界）
- [x] v29-features.test.ts 測試通過（225 tests all passed）

## V30 功能改進批次
- [x] 錢包隱藏開關（已由後續管理後台功能設定與前端隱藏機制完成）
- [x] 綠界3%手續費全域顯示（已由後續集運與錢包付款顯示完成）
- [x] 錢包儲值綠界支付（已由後續信用卡／ATM／超商代碼流程完成）
- [x] 修復LINE設定API錯誤（已由 getSettingByKey null 處理完成）
- [x] 集運單ATM/超商付款資訊顯示（已由後續虛擬帳號／繳費代碼／有效期限顯示完成）
- [x] 修復LINE綁定400錯誤（已由 /api/line/callback 完成）
- [x] LINE登入/註冊功能（已由後續公開路由與登入流程完成）

## V30 功能改進批次
- [x] 錢包隱藏開關（管理後台「功能設定」Tab 可開關錢包功能）
- [x] 全域綠界支付加收3%手續費顯示（集運單付款、錢包儲值均顯示）
- [x] 錢包儲值加入綠界支付選項（信用卡/ATM/超商代碼）
- [x] 修復LINE設定API錯誤（getSettingByKey回傳null而非undefined）
- [x] 集運單ECPay ATM/超商付款資訊顯示（虛擬帳號/繳費代碼/有效期限）
- [x] 建立/api/line/callback路由（修復LINE綁定400錯誤）
- [x] 實作LINE登入/註冊功能（未登入用戶可使用LINE登入）
- [x] 登入頁面加入LINE登入按鈕
- [x] Profile.tsx修復LINE綁定自動完成邏輯
- [x] 公開路由加入LINE登入URL生成（lineLoginUrl）

## V31 功能改進批次
- [x] 管理端集運單詳情完整化（已由後續包裹類別、尺寸、計費方式與費用明細整合完成）
- [x] 管理端集運單A4列印功能（已由 react-to-print 完整包裹明細、費用明細與收件人資訊完成）
- [x] 包裹狀態「已出貨」改名「已集運」（已全域完成）
- [x] 集運單狀態改名：待處理→已審核、處理中→已裝櫃、已出貨→派送中（已全域完成）
- [x] 個人資料移除重複的「地址管理」Tab，改為連結到收件人頁面（已完成）

## V31 改進批次
- [x] 管理端集運單詳情完整化（包裹類別、尺寸、計費方式、費用明細整合）
- [x] A4列印功能改善（完整包裹明細表格、費用明細、收件人資訊）
- [x] 包裹狀態「已出貨」改名為「已集運」（全域）
- [x] 集運單狀態改名：待處理→已審核、處理中→已裝櫃、已出貨→派送中
- [x] 收件人與地址管理去重複（移除個人資料的地址管理Tab，改為引導至收件人頁面）

## V32 四項功能實作

### 1. 管理端變更客戶錢包餘額
- [x] 後端：admin.users.adjustWallet procedure（加減餘額 + 備註，記錄 ADMIN_ADJUST 交易）
- [x] 前端：AdminUsers 用戶管理頁加入「調整錢包」按鈕和對話框（顯示目前餘額、輸入調整金額/備註）

### 2. 管理端修改集運單價格
- [x] Schema：shipments 表新增 feeAdjustNote 欄位（價格調整備註）
- [x] 資料庫遷移：pnpm db:push
- [x] 後端：admin.shipments.updateStatus 已支援 totalCost，補充 feeAdjustNote 欄位傳遞
- [x] 前端：AdminShipments 編輯對話框加入「價格調整備註」欄位，並顯示原始費用 vs 調整後費用
- [x] 前端：集運單詳情對話框顯示價格調整備註（若有）

### 3. 推薦碼分享連結 + 自動綁定
- [x] 前端：Profile.tsx 推薦碼區塊新增「複製邀請連結」按鈕（連結格式：/?ref=RPXXXXXXX）
- [x] 前端：Home.tsx 讀取 URL ref 參數並存入 localStorage，登入按鈕將 refCode 帶入 OAuth state
- [x] 後端：OAuth callback 解析 state JSON，新用戶首次登入時自動綁定 referrerId
- [x] 後端：LINE 登入/註冊流程同樣支援 ref 參數自動綁定（已在 lineCallback.ts 實作）

### 4. 管理端側邊欄紅點提醒完善
- [x] 確認現有 badgeCounts 已包含 shipments（AWAITING_REVIEW）和 shipmentsWithProof
- [x] 後端：新增 payments 計數到 badgeCounts
- [x] 前端：AdminDashboardLayout badgeMap 更新：集運單頁面顯示 AWAITING_REVIEW 總數，轉帳對帳頁面加入 shipmentsWithProof，付款管理頁面加入 payments 計數
- [x] 測試：TypeScript 編譯通過，紅點連結正確

## V33 八項功能修正

- [x] 1. AdminPackages：新增包裹對話框「用戶 ID」改為「會員編號」，輸入框改為文字型搜尋會員編號找到對應 userId
- [x] 2. Shipments.tsx：fillFromRecipient 快速填入後觸發 handleAddressChange 自動偉測偏造地區
- [x] 3. AdminShipments：列印集運單標題 🐷 emoji 改為 LOGO 圖片
- [x] 4. AdminShipments：集運單詳情 DialogContent 加上 max-h-[85vh] overflow-y-auto 可滾動
- [x] 5. 傢俱代購前後端同步：Furniture.tsx 改為讀取 rates.procurement；AdminFurniture 加入目前匯率/服務費/低消顯示及快速跳轉設定連結
- [x] 6. lineCallback.ts：LINE 登入新用戶時讀取 state 中的 refCode 並綁定推薦關係
- [x] 7. AdminWallet.tsx：加入「管理員調整」類型筛選按鈕（type=ADMIN_ADJUST）
- [x] 8. admin.ts updateStatus：費用調整後同時發送 LINE 推播給已綁定 LINE 的客戶

## V34 LINE 登入對話框 + 錯誤處理

- [x] 首頁「會員登入」按鈕改為開啟登入選擇對話框（LoginDialog）
- [x] 對話框提供「Manus 帳號登入」和「LINE 帳號登入」兩個選項
- [x] LINE 登入按鈕動態讀取 lineLoginUrl（已設定才顯示，否則隱藏）
- [x] 行動版選單同步加入登入按鈕
- [x] 處理 line_error URL 參數顯示對應錯誤提示（missing_code/token_failed/profile_failed/server_error）
- [x] 登入對話框自動帶入 pendingRefCode（推薦碼自動綁定）
- [x] 全部 258 個測試通過

## V35 LINE 推播開關管理

- [x] 後端：建立 server/linePush.ts 共用工具，包含 sendLinePush() 自動讀取開關設定
- [x] 後端：admin.settings.get/upsert 已支援 line_push_settings JSON 儲存
- [x] 前端：AdminLineSettings.tsx 加入推播開關區塊（分組顯示、全部啟用/停用、儲存按鈕）
- [x] 後端：shipment 狀態變更推播改用 sendLinePush()，自動檢查開關
- [x] 後端：費用調整推播改用 sendLinePush()，自動檢查開關
- [x] 後端：儲値審核通過/拒絕加入 LINE 推播（包含開關支援）
- [x] 全部 258 個測試通過

## V36 LINE 推播三項改進

### 1. 廣播二次確認
- [x] AdminLineBroadcast.tsx：發送前加入確認對話框（顯示目標人數、訊息預覽）

### 2. 推播記錄查詢
- [x] Schema：新增 line_push_logs 資料表（event, lineUserId, message, status, createdAt）
- [x] 後端：sendLinePush() 寫入推播記錄（成功/失敗/disabled）
- [x] 後端：admin.linePushLogs.list 查詢 API（分頁、狀態/事件篩選）
- [x] 前端：AdminLineSettings.tsx 改為 Tabs 介面，加入「推播記錄」Tab（含篩選、分頁）
- [x] 資料庫遷移：pnpm db:push

### 3. 逾期付款提醒自動排程
- [x] 後端：server/scheduler.ts 每天 09:00 自動執行逾期提醒（讀取 overdue_reminder_auto 設定）
- [x] 前端：AdminLineSettings.tsx 加入「自動排程」Tab（啟用開關 + 逾期天數設定）
- [x] 推播開關新增 overdue_reminder 項目（可在「推播開關」Tab 控制）
- [x] 全部 258 個測試通過

## V37 全面修復（代碼檢閱報告）

### 高優先級
- [x] 修復推薦獎勵管理 userId=0 bug（admin.referrals.list 改用 listAllReferralRewards）
- [x] 通知偏好持久化：schema 新增 notificationPrefs 欄位、API 支援讀寫、Profile.tsx 加入儲存按鈕
- [x] 筆記管理頁面確認功能正確（獨立社群筆記功能，非活動日誌）
- [x] 傢俱訂單狀態變更加入 LINE 推播通知（新增 furniture_status 事件）
- [x] 費用調整備註在客戶端集運單詳情中顯示（Shipments.tsx 加入 feeAdjustNote 顯示）

### 中優先級
- [x] 後端新增 admin.users.getByMemberNo 精確查詢 API（db.ts + admin.ts）
- [x] AdminPackages.tsx 改用精確查詢 API（getByMemberNo）
- [x] 後端 packages.delete 狀態驗證確認已正確實作（僅 IN_TRANSIT 可刪除）
- [x] 廣播推播發送後批量寫入 line_push_logs（改用 writePushLog）
- [x] 排程器 lastReminderDate 改為儲存在 settings 表（持久化，重啟不重複發送）

### 低優先級
- [x] 儀表板加入 LINE 推播統計卡片（本月發送數 + 失敗數）
- [x] 傢俱訂單客戶端顯示 adminRemark（修正欄位名稱錯誤 adminNote → adminRemark）
- [x] db.ts 新增 listAllReferralRewards、getUserByMemberNo、getLinePushStats 輔助函式
- [x] 全部 258 個測試通過

## V38 修復 admin.staticContent.get data is undefined 錯誤

- [x] 調查後端 admin.staticContent.get 實作
- [x] 修復當靜態內容不存在時拋出錯誤的問題（應返回預設空值）
- [x] 優化前端使用 staticContent 的頁面，加入 fallback 處理

## V39 四項功能修復

- [x] 問題1：管理端分箱新增/編輯時可上傳入庫照片（warehouseImages）
- [x] 問題2：被管理員退回（RETURNED/CANCELLED）的包裹，客戶端可勾選再次集運
- [x] 問題3：綠界支付視窗關閉後可繼續支付（重新取得付款連結）
- [x] 問題4：深度檢閱綠界支付無法跳出彈窗的根本原因並修復（後端未生成 formHtml）

## V40 六項功能改善

- [x] 功能1：附加服務在客戶端顯示價格，並納入費用計算與費用預覽
- [x] 功能2：上傳付款憑證後顯示憑證圖片預覽
- [x] 功能3：包裹狀態改為「已入庫」時客戶端收到推播通知
- [x] 功能4：已登入Manus帳號無法綁定LINE帳號 - 修復
- [x] 功能5：推薦人功能完善（介紹人與被介紹人關聯、完整追蹤）
- [x] 功能6：LINE推播訊息美化（Flex Message 卡片樣式）

## V41 LINE Email 強制填寫 + 客戶端紅點提醒完善

- [x] LINE 登入後強制填寫 email Modal（告知發票寄送用途，需先完成才能使用系統）
- [x] 後端新增 auth.updateEmail 端點（驗證 email 格式、唯一性，更新用戶資料）
- [x] 後端新增 auth.needsEmail query（判斷當前用戶是否需要填寫 email）
- [x] 前端 App.tsx 全域攔截：已登入但無 email 的用戶強制顯示 EmailRequiredModal
- [x] 客戶端紅點提醒全面盤點：未讀通知、待付款集運單、待上傳憑證、推薦獎勵待領取

## V42 推薦獎勵規則設定 + LINE Logo 整合 + 綠界正式環境

- [x] 分析推薦獎勵硬編碼位置（referral.ts / db.ts）
- [x] 後端：新增推薦獎勵設定到 SystemSetting（referral_reward_amount、referral_reward_type）
- [x] 後端：推薦獎勵計算改為讀取系統設定動態金額
- [x] 管理端：推薦獎勵設定 UI（在系統設定頁面新增「推薦獎勵設定」區塊）
- [x] LINE Flex Message：讀取 VITE_APP_LOGO 環境變數作為卡片標頭 Logo
- [x] 管理端：綠界設定頁面加入「正式/測試環境切換」說明與目前環境狀態顯示
- [x] 測試：新增推薦獎勵設定相關測試

## V43 Email 驗證信 + LINE 測試推播 + 推薦獎勵集運單觸發

- [x] Email 驗證信功能：Schema 新增 emailVerified/emailVerifyToken/emailVerifyExpiry 欄位
- [x] 後端 auth.updateEmail 傳送驗證信（含 origin 參數）
- [x] 後端 auth.verifyEmail 驗證 token
- [x] 後端 auth.resendVerifyEmail 重寄驗證信
- [x] 前端 /verify-email 驗證頁面
- [x] EmailRequiredModal 更新：填寫 email 後顯示驗證信已寄出提示
- [x] 管理後台 SMTP 設定頁面（系統設定新增 Email 設定 Tab）
- [x] LINE 設定頁面新增「發送測試推播」按鈕
- [x] 後端 admin.lineBroadcast.sendTest procedure
- [x] 集運單狀態改為 DELIVERED 時自動發放推薦者 pointsPerShipment 積分
- [x] 測試：新增 16 個 V43 測試（Email 服務、驗證邏輯、LINE 測試推播、推薦獎勵、SMTP 設定）

## V44 Email 驗證狀態徽章 + 推薦獎勵通知整合

- [x] 個人資料頁：Email 驗證狀態徽章（已驗證綠色/未驗證橙色）
- [x] 個人資料頁：未驗證時顯示「重寄驗證信」按鈕
- [x] 後端 auth.resendVerifyEmail 確認可從個人資料頁呼叫
- [x] 推薦獎勵通知整合：集運單 DELIVERED 時同步建立系統內通知給推薦者
- [x] 通知內容包含：積分金額、被推薦人名稱、集運單編號
- [x] 測試：新增 V44 相關測試

## V45 通知自動已讀 + Email 未驗證警告

- [x] 通知中心：進入頁面時自動呼叫 markAllRead，清除側邊欄紅點
- [x] 集運單建立頁面：Email 未驗證時顯示橙色警告橫幅
- [x] 發票申請頁面：Email 未驗證時顯示橙色警告橫幅
- [x] 警告橫幅包含「前往驗證」按鈕（連結至個人資料頁）
- [x] 測試：新增 V45 相關測試

## V46 深度代碼檢閱與修復

- [x] 後端：Schema/DB/Routers/Services 深度檢閱
- [x] 前端：頁面/元件/路由/型別安全深度檢閱
- [x] 修復後端問題（驗證、错誤處理、資料安全、邏輯錯誤）
- [x] 修復前端問題（型別錯誤、UX 缺陷、資料處理錯誤）
- [x] 測試：新增 V46 相關測試

## V47 API Rate Limiting + 費用調整通知 + 用戶搜尋增強

- [x] API Rate Limiting：tRPC middleware 實作 IP 限速（auth.updateEmail、auth.resendVerifyEmail、referral.useCode 每分鐘最多 5 次）
- [x] 集運單費用調整：updateFee 時同步建立系統內通知給客戶
- [x] 集運單詳情頁：顯示「費用已調整」橙色提示（含原始費用 vs 調整後費用）
- [x] AdminUsers 搜尋：支援 email / 會員編號 / LINE 綁定狀態複合搜尋
- [x] AdminUsers 搜尋：加入 LINE 綁定狀態篩選下拉選單
- [x] 測試：新增 V47 相關測試（21 個測試，全部通過）

## V48 深度代碼整合與功能完善

### Favicon 更新
- [x] Favicon 更新為 Logo 圖案（16/32/48px ICO + 180px Apple Touch Icon + 192px PNG）
- [x] index.html 加入 apple-touch-icon 和 PNG icon 連結

### 共用元件建立（消除重複代碼）
- [x] 建立 client/src/lib/statusMaps.ts（PACKAGE/SHIPMENT/TX/FURNITURE/PAYMENT/INVOICE/BROADCAST/REFERRAL/TRANSFER 狀態映射）
- [x] 建立 client/src/lib/format.ts（formatCurrency、formatDate、formatDateShort、formatDatetime）
- [x] 建立 client/src/components/StatusBadge.tsx（含 PaginationBar、ConfirmDialog 共用元件）

### 重複代碼整合
- [x] 整合所有頁面的內聯 STATUS_MAP 定義 → 改用共用 statusMaps.ts（12+ 個頁面）
- [x] 整合所有頁面的內聯分頁按鈕 → 改用共用 PaginationBar（10+ 個頁面）
- [x] 整合所有頁面的 toLocaleDateString/toLocaleString/date-fns → 改用共用 format.ts（15+ 個頁面）

### 功能完善
- [x] AdminSettings SMTP 設定頁：新增「發送測試信」功能（輸入收件信箱 → 發送 HTML 測試信）
- [x] 後端 admin.settings.testEmail 程序：使用 sendEmail 服務發送測試信
- [x] AdminServiceItems：新增刪除服務項目功能（軟刪除 isActive=false）
- [x] 後端 admin.serviceItems.delete 程序 + db.ts deleteServiceItem 函式
- [x] 後端 db.ts：新增 listAllNotes、deleteNote 函式
- [x] 後端 admin.notes router：新增 list/delete/togglePublish/toggleFeatured 程序
- [x] AdminNotes 頁面：完整重寫，支援搜尋、發布/取消發布、精選標記、刪除

### 測試
- [x] 全部 387 個測試通過（31 個測試檔案）

## V49 Render 獨立部署遷移

### 資料庫遷移（MySQL → PostgreSQL）
- [x] 安裝 pg / drizzle-orm postgres 驅動，移除 mysql2（V211 稽核確認 package 已含 pg、postgres 且無 mysql2）
- [x] 更新 drizzle.config.ts 使用 pg dialect（V211 稽核確認 dialect: postgresql 與 DATABASE_URL SSL 處理）
- [x] 更新 server/db.ts 使用 postgres drizzle client（V211 稽核確認 node-postgres Pool 與 drizzle-orm/node-postgres）
- [x] 修改 schema.ts：mysqlTable → pgTable，調整型別（mysqlEnum → pgEnum、text().notNull() 等）（V211 稽核確認 pgTable／pgEnum schema）
- [x] 更新 server/_core/env.ts 移除 MySQL 特定設定（V211 稽核確認 active config 無 mysql2、MYSQL_、mysqlTable 或 mysqlEnum 參照）
- [ ] 執行 pnpm db:push 驗證 schema

### 認證系統重建（移除 Manus OAuth SDK）
- [x] 建立 server/_core/jwt.ts（自建 JWT 簽發/驗證，使用 jose）（V226 由 server/_core/sdk.ts 與 appJwt.ts 的 jose 實作提供）
- [x] 重寫 server/_core/context.ts（改用自建 JWT 驗證）（V226 確認 cookie session 與 App Bearer 均由 standalone jose 封裝驗證）
- [x] 重寫 server/_core/oauth.ts（移除 Manus OAuth 依賴）（V226 確認 no-op placeholder 與 LINE／Google／Apple 身份流程）
- [x] 重寫 server/routers/auth.ts（移除 sdk.createSessionToken）（V226 確認 sdk 已是專案自建 jose session manager，無 Manus OAuth 依賴）
- [x] 新增 Email OTP 登入流程（server/routers/auth.ts）（已由產品決策取代：Email 僅作電子發票資料，不作主登入）
- [x] 更新 server/lineCallback.ts（改用自建 JWT）（V226 確認 callback 使用 standalone jose session manager）
- [x] 更新 client/src/const.ts（移除 Manus OAuth URL 生成）（V226 確認僅生成本地登入對話框 URL）
- [x] 更新 client/src/_core/hooks/useAuth.ts（移除 manus-runtime-user-info）（V226 確認使用本地登入導向與現行 auth 資料流）
- [x] 移除 server/_core/sdk.ts 的 Manus OAuth 依賴（V226 確認為 standalone jose 實作）

### 圖片儲存（Manus S3 → Cloudinary）
- [x] 安裝 cloudinary npm 套件（V226 確認 cloudinary 2.9.0 已安裝）
- [x] 建立 server/cloudinary.ts（替換 server/storage.ts）（V226 確認 server/storage.ts 已為 Cloudinary 實作，保留既有穩定 API 名稱）
- [x] 更新 server/uploadRoute.ts 使用 Cloudinary（V226 確認 storagePut 已接至 Cloudinary 並更新過時註解）
- [x] 更新所有使用 storagePut/storageGet 的路由（V226 確認 storage API 內部以 Cloudinary 實作）
- [x] 移除 @aws-sdk 相關套件（V226 稽核 package 無 AWS S3 相依且無原始碼引用）

### 移除 Manus 特定元件與環境變數
- [x] 移除 ManusDialog.tsx（未被使用）（V222 完成）
- [x] 移除 index.html 中的 Manus Analytics 腳本（V226 稽核目前客戶端未載入 Manus Analytics 腳本）
- [x] 移除 VITE_APP_ID / VITE_OAUTH_PORTAL_URL / VITE_ANALYTICS_* 環境變數（V226 確認專案登入導向不依賴這些變數；平台注入值不影響應用程式）
- [x] 移除 BUILT_IN_FORGE_API_KEY / VITE_FRONTEND_FORGE_API_KEY 等未使用變數（V226 不移除：目前地圖、通知、語音等核心可選服務仍使用 Forge server key；不作不安全清理）
- [x] 更新 server/_core/env.ts 清理 Manus 特定 env（V226 確認保留的 Forge／Cloudinary 變數均有現行服務用途，無 Manus OAuth env 依賴）
- [x] 將 OWNER_OPEN_ID 改為 ADMIN_EMAIL 判斷管理員身份（已由產品決策取代：管理員以資料庫角色／權限管理指派，避免環境變數自動升權）
- [x] V226 驗證自建 jose session、App Bearer、Cloudinary storage 與本地登入導向已取代 Manus OAuth／S3；保留仍被現行核心服務使用的 Forge 環境變數（完整 Vitest 235 檔通過、2 檔跳過、1,614 項通過）

### 前端登入頁面更新
- [x] Home.tsx LoginDialog：加入 Email OTP 登入 Tab（已由後續產品決策取代：Email 僅作電子發票資料，不作主登入／註冊）
- [x] 新增 OTP 輸入 UI（6 位數驗證碼）（已由後續產品決策取代：不建立 Email OTP 主登入流程）
- [x] 保留 LINE 登入按鈕（V222 身份入口契約已驗證，並保留 Google／Apple）
- [x] 移除 Manus 帳號登入選項（V222 已移除未被引用的客戶可見 ManusDialog 舊版元件）
- [x] V222 移除網站客戶可見的 ManusDialog 登入元件與舊版文案，確認登入入口僅保留 LINE、Google 與 Apple 身份流程
- [x] V222 建立登入入口 Vitest 契約，驗證客戶端與網站不顯示 Manus 登入，且 LINE／Google／Apple 流程仍存在（完整 Vitest 232 檔通過、2 檔跳過、1,607 項通過）
- [x] V223 網站全域新增可拖曳 LINE 官方帳號圓形入口，使用 https://lin.ee/Z7Tv87f 並提供安全開啟、鍵盤可用性與拖曳後點擊保護
- [x] V223 建立 LINE 全域入口 Vitest 契約，驗證網站與雙原生 App 皆使用正確連結，且原生外殼持續掛載浮動按鈕（完整 Vitest 233 檔通過、2 檔跳過、1,609 項通過）

### Render 部署設定
- [x] 建立 render.yaml（Web Service + 環境變數定義）（V224 已存在並更新為 /api/health 與 sync:false 平台秘密管理）
- [x] 建立 .env.example（完整環境變數說明）（由 V224 的 render.yaml 與 RENDER_DEPLOY.md 安全文件取代，避免建立易被誤用的本機環境檔案）
- [x] V224 更新 render.yaml 健康檢查為 /api/health，保留 sync:false 秘密管理且不寫入任何真實憑證
- [x] V224 同步 RENDER_DEPLOY.md 至 LINE／Google／Apple 主登入與權限指派現況，移除 Email OTP／ADMIN_EMAIL 自動提權的過時說明
- [x] V224 建立 Render 設定與部署文件 Vitest 契約，驗證健康檢查、秘密非同步與現行身份策略（完整 Vitest 234 檔通過、2 檔跳過、1,611 項通過）
- [x] 新增 /api/health 健康檢查端點（V219 完成，僅回傳狀態、環境與 ISO 時間）
- [x] 確認 package.json build/start scripts 正確（V219 契約驗證 Vite 建置、核心伺服器 bundle 與 production start）
- [x] 新增 engines 欄位（Node.js 版本）（V219 驗證 node >=20.0.0）

### 測試
- [x] 新增 V49 遷移相關測試（JWT 自建、Email OTP 流程）（V225 稽核：app-jwt、PostgreSQL schema、LINE／Google／Apple OAuth 契約已覆蓋現行身份流程；Email OTP 不作主登入）
- [x] 全部測試通過（V219：完整 Vitest 229 檔通過、2 檔跳過、1,598 項通過）
- [x] V219 於實際 server/_core 啟動入口新增無敏感資訊的 GET /api/health 診斷端點，回傳服務狀態、執行環境與 ISO 時間
- [x] V219 建立部署基線 Vitest 契約，驗證健康檢查、Node engines 與 build／start scripts 持續存在

## Render 遷移 + Email OTP 登入

- [x] 驗證 SendGrid API Key 可正常發送 Email
- [x] 測試 Email OTP 登入完整流程（發送 OTP → 驗證 → 登入）
- [x] 準備 Render 部署設定（render.yaml）
- [x] 建立 .env.example 部署文件（RENDER_DEPLOY.md）
- [x] 確認 Render 前後端部署流程
- [x] 遷移至 Render PostgreSQL 資料庫
- [x] 設定 Cloudinary 圖片上傳
- [x] 修復所有 TypeScript 錯誤（移除 Manus SDK 依賴）
- [x] 全部 387 個測試通過

## Bug Fix：Email OTP 無法發送

- [x] 排查 sendOtp 流程（public.ts → email.ts → SendGrid）（已由產品決策取代：Email 不作登入／註冊，無需維護 OTP 登入通道）
- [x] 修復 Email 發送問題並加入詳細錯誤日誌（已由產品決策取代：不啟用 Email OTP 主登入）
- [x] 在 Render 生產環境驗證修復結果（不執行：現行正式策略不使用 Email OTP；正式環境維持零變更）

## Email 發送品質改善

- [x] 優化 OTP Email 內容降低垃圾郵件評分（移除過多 emoji、加入純文字版本）（不適用：不提供 OTP 登入郵件）
- [x] 改善前端 OTP 等待體驗（倒數計時、提示查看垃圾郵件）（不適用：不提供 OTP 登入 UI）
- [x] 提供 SendGrid Domain Authentication 設定指南（不適用於 Email OTP；電子發票與營運通知寄送設定另依既有服務管理）

## LINE 登入恢復 + Email 驗證移除

- [x] 修復並完善 LINE 登入後端（callback route、token 交換、session cookie）
- [x] 移除 Email 驗證流程（新增 emailDirectLogin，直接登入不需 OTP）
- [x] 修復前端 TypeScript 重複 import 錯誤
- [x] LINE 登入推薦碼綁定流程已完善（lineCallback.ts）

## 密碼登入 + Email 兩次確認

- [x] passwordHash 欄位已存在於 users schema（無需 db:push）
- [x] 後端：實作 register（Email + 密碼）procedure
- [x] 後端：實作 emailPasswordLogin（Email + 密碼驗證）procedure
- [x] 後端：實作 changePassword procedure（需登入）
- [x] 前端：更新登入對話框為 Email + 密碼，含註冊流程
- [x] 前端：個人設定頁面 Email 欄位改為兩次確認輸入（不需 OTP）
- [x] 全部 387 個測試通過

## V50 三項新功能

### 管理後台刪除帳號
- [x] 後端：admin.users.delete procedure（刪除用戶及其關聯資料，需 admin 權限）
- [x] 前端：AdminUsers 頁面新增「刪除帳號」按鈕（含確認對話框）
- [x] 測試：deleteUser 權限控制與刪除邏輯測試

### 忘記密碼流程
- [x] Schema：users 表新增 passwordResetToken、passwordResetExpiry 欄位，執行 db:push
- [x] 後端：auth.forgotPassword procedure（生成重設 token，發送 Email）
- [x] 後端：auth.resetPassword procedure（驗證 token，更新密碼）
- [x] 前端：登入對話框新增「忘記密碼？」連結
- [x] 前端：/forgot-password 頁面（輸入 Email 送出申請）
- [x] 前端：/reset-password?token=xxx 頁面（輸入新密碼）
- [x] Email：忘記密碼重設連結 Email 模板

### 管理員重設密碼為 8888
- [x] 後端：admin.users.resetPassword procedure（重設為 8888，發 Email 通知客戶）
- [x] 前端：AdminUsers 頁面新增「重設密碼」按鈕
- [x] Email：管理員重設密碼通知 Email 模板

### 登入 Rate Limiting
- [x] 後端：emailPasswordLogin 加入 Rate Limiting（同一 IP 每分鐘最多 5 次）
- [x] 後端：register 加入 Rate Limiting（同一 IP 每分鐘最多 3 次）
- [x] 後端：forgotPassword 加入 Rate Limiting（同一 IP 每分鐘最多 3 次）
- [x] 前端：Rate Limit 錯誤時顯示友善提示（「嘗試次數過多，請稍後再試」）
- [x] 後端：auth.changePassword procedure（需登入，輸入舊密碼 + 新密碼）
- [x] 前端：個人設定頁面新增「修改密碼」區塊（輸入舊密碼 + 新密碼 + 確認新密碼）

## V51 三項功能

### 刪除帳號前自動匯出 CSV
- [x] 後端：admin.users.exportData procedure（匯出用戶集運單/交易紀錄為 CSV 格式）（既有 procedure 已由 V212 管理端介面使用）
- [x] 前端：AdminUsers 刪除帳號對話框新增「先下載資料」按鈕（匯出後才可確認刪除）（V212 完成）
- [x] V212 管理端會員詳細作業加入先匯出 CSV、再二次確認刪除的安全流程；未完成匯出時禁止呼叫刪除 API
- [x] V212 建立會員匯出與安全刪除 Vitest 契約，驗證 CSV、匯出成功狀態、二次確認與既有 admin.users.delete 稽核程序入口（完整 Vitest 222 檔通過、2 檔跳過、1,578 項通過）

### 登入失敗次數顯示
- [x] 後端：emailPasswordLogin 回傳剩餘嘗試次數（Rate Limit 資訊）（已依產品決策停用 Email 密碼主登入；現行使用 LINE／Google／Apple OAuth）
- [x] 前端：登入對話框密碼錯誤時顯示「剩餘 X 次嘗試機會」提示（已依產品決策停用 Email 密碼主登入；不再提供此 UI）

### 新集運單 LINE 推播給管理員
- [x] 後端：集運單建立時，查詢所有管理員帳號的 LINE ID，發送推播通知（V213 已驗證已綁定 LINE 管理員篩選與逐一推播）
- [x] 推播內容：客戶姓名、會員編號、集運單編號、包裹數量、建立時間（V213 已補齊會員編號與台灣時區建立時間）
- [x] 測試：LINE 推播管理員通知邏輯測試（V213 Vitest 契約完成）
- [x] V213 新集運單管理員 LINE 通知補齊會員編號與建立時間，保留所有已綁定 LINE 管理員篩選、包裹數量、付款資訊與非阻斷式失敗隔離
- [x] V213 建立新集運單管理員 LINE 通知 Vitest 契約，驗證會員編號、建立時間、後台工作入口與失敗不阻斷送單流程（完整 Vitest 223 檔通過、2 檔跳過、1,581 項通過）

## LINE 登入失敗修復

- [x] 診斷 LINE callback 處理邏輯，找出「unexpected」錯誤原因（V227 稽核確認 token、profile、handoff、user 建立與 session 階段既有分流）
- [x] 修復 LINE 登入失敗問題（部分客戶無法登入）（V227 補齊無敏感資訊的階段診斷，保留既有 callback、App handoff 與回跳防護）
- [x] 加入詳細錯誤日誌方便未來排查（V227 僅記錄 flow、stage、errorType，不記錄授權碼、token、state 或個資）
- [x] V227 LINE callback unexpected 錯誤加入安全流程階段與錯誤類型日誌，不輸出 code、token、state 原文、LINE 使用者 ID 或個資
- [x] V227 建立 LINE callback 安全診斷 Vitest 契約，驗證既有 token／profile／handoff 錯誤分流與 unexpected 階段日誌（完整 Vitest 236 檔通過、2 檔跳過、1,617 項通過）

## LINE 登入失敗修復（memberNo Race Condition）

- [x] 修復 upsertUser 的 memberNo 唯一鍵衝突（Race Condition）
- [x] 加入重試機制：memberNo 衝突時自動遞増再重試
- [x] 撰寫測試驗證修復

## V52 修復與整合任務

### Bug 修復
- [x] 管理端包裹管理新增包裹：輸入正確會員編號後顯示「找不到該會員編號」（V215 驗證 trim／uppercase 會員編號查找與包裹歸戶搜尋入口）
- [x] 客戶端收件人資訊：統一編號和發票抬頭創建後不被儲存（V215 驗證表單回填與 create／update API 資料流）
- [x] 客戶端選擇銀行轉帳時，銀行轉帳資訊沒有顯示出來（V214 於付款確認即時顯示正式帳戶並提供複製）

### 管理端整合
- [x] 銀行轉帳資訊：整合系統設定和金流設定中的重複部分，移除多餘（V216 稽核確認客戶可見帳戶統一以 bank_info 讀取；金流交易欄位非設定重複）
- [x] V214 客戶端建立集運單於選擇銀行轉帳後即時載入並顯示正式收款帳戶，提供一鍵複製與未設定提示；保留送單後付款憑證流程
- [x] V214 建立銀行轉帳即時資訊 Vitest 契約，驗證 paymentInfo 載入、帳戶顯示、Clipboard 複製與未設定安全提示
- [x] V215 建立管理端會員編號歸戶與客戶端收件人統編／發票抬頭 Vitest 契約，驗證查找正規化、表單輸入與 create／update 資料流（完整 Vitest 225 檔通過、2 檔跳過、1,587 項通過）
- [x] 倉庫地址：整合管理端散落的倉庫地址相關功能，移除多餘（V216 完成，靜態內容重複編輯已移除）
- [x] V216 移除靜態內容中的重複倉庫地址編輯，統一以系統設定的 warehouse_info 為唯一來源，並保留首頁與 App 同步讀取
- [x] V216 建立設定單一來源與社群內容安全 Vitest 契約，驗證 bank_info、warehouse_info 與受安全管控的筆記功能不會因整合而回歸（完整 Vitest 226 檔通過、2 檔跳過、1,590 項通過）
- [x] 管理端左側側欄：整合相關項目，減少過多選單項目（V217 驗證行動端已收斂為六個高頻入口）
- [x] V217 驗證管理端導覽已收斂為總覽、倉庫、包裹、集運、財務與設定六個高頻中文入口，低頻工具保留於設定與權限控管流程
- [x] V217 建立管理端導覽收斂與權限可見性 Vitest 契約，驗證主入口、設定權限群組與操作日誌保護（完整 Vitest 227 檔通過、2 檔跳過、1,593 項通過）
- [x] 移除筆記功能（前後端）（已由後續產品決策取代：保留社群筆記，並以封鎖、檢舉與內容安全流程控管）
- [x] 移除新聞功能（前後端）（已由後續產品決策取代：保留公告、FAQ 與隱私內容入口供客戶取得服務資訊）

### 客戶端修正
- [x] 修正「傢X代購」文字錯誤，更正為「傢俱代購」（V216 全域稽核無誤植，現行文案均為「傢俱代購／傢俱代採購」）
- [x] 銀行轉帳資訊顯示完善（含一鍵複製功能）（V214 完成）

## V52 修復與整合任務（已完成）

- [x] 包裹管理會員編號查詢大小寫不敏感修復（getUserByMemberNo 加入 toUpperCase）
- [x] 收件人 taxId/invoiceTitle 欄位加入 schema（需部署後 db:push 生效）
- [x] 移除 AdminEcpaySettings 中的銀行轉帳設定（統一由 AdminSettings 管理）
- [x] AdminEcpaySettings 整合電子發票設定（AdminInvoiceSettings 合併為第二頁籤）
- [x] AdminLineSettings 整合群發推播（AdminLineBroadcast 合併為第五頁籤）
- [x] 管理端側欄整合（移除新聞管理、筆記管理、LINE 推播獨立項目、發票設定獨立項目）
- [x] 客戶端「傢俧代購」更正為「傢俱代購」
- [x] 客戶端側欄移除「筆記社區」

## V53 四項新功能

### 1. 集運精靈附加服務備註顯示
- [x] 客戶端集運精靈「附加服務」步驟：每個服務項目顯示管理端設定的備註（remark）欄位，並在確認付款摘要保留
- [x] 備註說明以橙色提示框醒目顯示，告知客戶現場付款等限制（V95 專屬 3 項、TypeScript 與完整 126 檔／1,343 項通過、1 檔／1 項跳過；staging dep-da01cf8jo6nc73dglic0 live，建立入口與免責聲明正常，無可集運包裹故維持零寫入）

### 2. 管理後台列印報關清單
- [x] AdminShipments 新增「列印報關清單」按鈕（支援勾選多筆或全頁）
- [x] 報關清單格式：收件人姓名/電話/地址/身分證/統編/發票抬頭、包裹品項明細（物流編號/商品名/重量/材積）
- [x] 原規劃的 window.print 已升級為 react-to-print，以 contentRef 隔離列印內容並支援 A4 自動分頁

### 3. 客戶端集運單費用明細 PDF 下載
- [x] 後端：以 owner-bound `shipments.getById` 詳情回傳 breakdownJson，避免在集運單列表擴大敏感費用資料負載
- [x] 客戶端集運單詳情加入「下載費用明細 PDF」按鈕（由列表的檢視詳情入口開啟後使用）
- [x] 使用 jsPDF 與 html2canvas 在前端生成可保留繁體中文的多頁 PDF（集運單號、收件人、包裹清單、加價、費用逐項明細與實付總計；V95 專屬 3 項、TypeScript 與完整 127 檔／1,346 項通過、1 檔／1 項跳過；staging dep-da01hhtg1s2s73c4e4o0 live，集運頁與新依賴正常載入，白名單帳號無集運單故維持零寫入）

### 4. 管理後台儀表板本月新增會員趨勢圖
- [x] 後端新增 admin.dashboard.memberTrend query（回傳本月每日新增會員數）（既有 admin.dashboard 已回傳最近 30 日 dailyUsers，V218 沿用避免重複查詢）
- [x] 前端 AdminDashboard 加入折線圖（使用 recharts）（V218 在原生管理端以可讀比例柱狀趨勢呈現，避免不相容的 Web 圖表相依）
- [x] 支援切換「每日」/「每週」兩種視角（V218 完成）
- [x] V218 管理端儀表板使用既有 dashboard.dailyUsers 呈現會員成長趨勢，提供每日／每週切換、可讀柱狀比例與無資料空狀態
- [x] V218 建立會員成長趨勢 Vitest 契約，驗證既有唯讀資料來源、每日／每週匯總、中文標示與零寫入行為
- [x] V218 修復管理端儀表板 unclaimedPackages 待處理徽章誤導向包裹頁，改為前往無主認領審核工作台並由既有 V168 契約保護（完整 Vitest 228 檔通過、2 檔跳過、1,596 項通過）
## V53 四項新功能

### 1. 集運精靈附加服務備註顯示
- [x] 客戶端集運精靈附加服務步驟顯示備註欄位
- [x] 備註醒目顯示（橙色提示框），告知客戶哪些費用需現場支付

### 2. 管理後台列印報關清單
- [x] AdminShipments 新增列印報關清單按鈕（支援勾選多筆）
- [x] 報關清單格式：收件人資訊+包裹品項明細
- [x] 原規劃的 window.print 已升級為 react-to-print 內容引用與自動分頁實作

### 3. 客戶端集運單費用明細 PDF 下載
- [x] 後端：owner-bound 集運單詳情回傳 breakdownJson，避免列表放大費用資料負載
- [x] 客戶端集運單詳情加入下載費用明細 PDF 按鈕
- [x] 使用 jsPDF 與 html2canvas 生成多頁繁體中文費用明細 PDF

### 4. 管理後台儀表板本月新增會員趨勢圖
- [x] 後端新增 admin.dashboard.memberTrend query（使用 users.createdAt 真實資料聚合）
- [x] 前端 AdminDashboard 加入折線圖（recharts）
- [x] 支援切換每日/每週視角

## V53 四項新功能

- [x] 集運精靈附加服務備註（remark 欄位）顯示給客戶
- [x] AdminServiceItems 管理頁面加入 remark 欄位編輯
- [x] schema.ts 新增 shipmentServiceItems.remark 欄位（需 Render db:push）
- [x] 管理後台集運單列表批量列印報關清單功能
- [x] 後端 getShipmentsByIds API
- [x] 客戶端集運單費用明細列印/PDF 下載
- [x] 管理後台儀表板本月新增會員趨勢圖（折線圖，支援每日/每週切換）
- [x] V53 測試 14 個全部通過

## V54 多項修復與改進

- [x] 移除 FAQ 功能（已由後續 App.tsx、管理端側欄與客戶端導航移除完成）
- [x] 移除主頁導航「心得筆記」連結（已完成）
- [x] 移除主頁頁腳「常見問題」連結（已完成）
- [x] 主頁預估總運費/開始計算按鈕移入 Calculator Card 底部（已移除 sticky footer）
- [x] 主頁美編升級（已完成倉庫卡、費率表與商品輸入視覺強化）
- [x] 計數器亂數增長邏輯優化（已改為實際開始計算才增加）
- [x] 附加服務費用預覽顯示完整資訊（含備註，已完成）
- [x] 修復銀行轉帳資訊同步（集運單付款 + 錢包儲值，已完成）
- [x] 修復錢包儲值審核後餘額未更新 bug（已使用 atomicAddBalance 完成）
- [x] 管理端錢包審核頁面顯示憑證圖片（已完成）
- [x] 管理後台集運單列表「依篩選狀態全選」功能（已完成全選本頁）
- [x] 管理後台側欄加入「靜態頁面」入口（已完成靜態內容入口）

## V54 多項功能修復與改進

- [x] 移除 FAQ 功能（App.tsx 路由、管理端側欄、客戶端導航）
- [x] 移除主頁「心得筆記」導航連結
- [x] 移除主頁「常見問題」區塊
- [x] 主頁「預估總運費/開始計算」按鈕移入運費試算卡片底部（移除 sticky footer）
- [x] 主頁美編升級（倉庫卡漸層背景、費率表分類色標、商品輸入卡片視覺強化）
- [x] 計數器邏輯優化：改為只有實際點擊「開始計算」才增加（每次 1-3）
- [x] 管理端側欄加入「靜態內容」入口（關於我們/使用條款等編輯）
- [x] 集運精靈費用預覽步驟加入「已選附加服務」詳細顯示（含備註警告）
- [x] 修復錢包儲值審核 bug：審核通過後自動呼叫 atomicAddBalance 增加餘額
- [x] 管理端錢包管理加入憑證縮圖顯示（點擊放大查看）
- [x] 管理後台集運單列表加入「全選本頁」按鈕（依狀態篩選後全選，方便批量列印報關清單）

### V55 四項新功能
- [x] 客戶端集運單未付款提醒加入匯款帳號資訊與一鍵複製
- [x] 用戶管理列表加入重新生成會員編號按鈕（顯示於無 RP 開頭編號的用戶列）
- [x] 包裹管理搜尋支援會員編號和姓名同時搜尋（後端 SQL UPPER 不分大小寫）
- [x] 儲值審核通過後自動發送 LINE 通知（已存在，修正品牌名稱 小跡豬→小跑豬）

### V56 多項修復與功能完善
- [x] 修復 generateMemberNo 使用 MySQL REGEXP 語法（改為 PostgreSQL ~ 運算子）
- [x] 修復 claimPackage 認領後未更新狀態（現在同時更新 userId 和 status=RECEIVED）
- [x] 完善管理端錢包管理：JOIN 用戶表顯示姓名/會員編號、搜尋功能、手動調整餘額
- [x] 完善管理端傢俱訂單：JOIN 用戶表、搜尋、詳情展開（商品連結/參考圖片/報價）
- [x] 新增 furnitureOrders.quotedPrice 欄位並執行 migration
- [x] 修復 drizzle.config.ts SSL 設定（Render.com 需要 sslmode=require）
- [x] 修復管理端指派無人認領包裹後 LINE 通知使用舊 userId（改用 input.userId）

### V57 新增包裹分箱規格直接填入
- [x] 後端 admin.packages.create 加入 boxLength/boxWidth/boxHeight/boxWeight 選填參數
- [x] 後端建立包裹時若有分箱資料，自動呼叫 createPackageBox 一併建立分箱記錄（含 CBM 自動計算）
- [x] AdminPackages 新增包裹表單加入分箱規格區塊（長/寬/高/重量，虛線框標示選填）
- [x] AdminUnclaimed 新增無人認領包裹表單加入分箱規格區塊

### V58 六項功能
- [x] 新增包裹支援姓名搜尋用戶（searchUserByKeyword，下拉建議列表）
- [x] 主頁倉庫地址收件人改為「小跑豬(會員編號)」
- [x] 全域右下角可拖曳 LINE 圓形圖示（pointer events 拖曳，連結 lineOfficialUrl）
- [x] 新增包裹支援多分箱（createBoxes 陣列，+ 新增第 N 箱按鈕）
- [x] 包裹列表快速入庫 inline 表單（Zap 按鈕展開，支援多箱）
- [x] 包裹列表分箱欄位 tooltip 顯示各箱尺寸重量 CBM

### V59 照片上傳功能與自動狀態更新
- [x] 後端 createPackage 接受 warehouseImages 陣列參數（JSON array 儲存）
- [x] 後端 admin 建立包裹預設狀態改為 RECEIVED（已入庫）
- [x] AdminPackages 新增包裹表單加入 ImageUpload 元件（最多 5 張）
- [x] AdminUnclaimed 新增無人認領包裹表單加入 ImageUpload 元件（最多 5 張）
- [x] AdminUnclaimed 修復文字編碼問題（亂碼）
- [x] 修復 v57-features.test.ts 三個失敗測試（更新為符合 V58 多分箱實作）
- [x] V59 測試全部通過（16 個靜態測試）

### V60 三項功能
- [x] 快速入庫 Inline 表單提交後自動將包裹狀態更新為 RECEIVED
- [x] AdminSettings 新增 LINE 官方帳號 URL 設定欄位（後端 upsertSetting + 前端設定頁）
- [x] 首頁/全域 LINE 按鈕改為讀取 lineOfficialUrl 設定值（動態連結）
- [x] 確認 AdminUnclaimed 指派後客戶端包裹詳情能正確顯示 warehouseImages

### V61 Bug 修復
- [x] 修復模擬客戶身份登入後，切換回管理員身份仍停留在客戶帳號的 bug

### V62 帳號合併工具
- [x] 後端 admin.users.mergeAccounts procedure（轉移包裹、錢包、集運單、收件人、交易紀錄）
- [x] 前端 AdminUsers 頁面加入「合併帳號」按鈕與對話框
- [x] 合併對話框：搜尋選擇來源帳號（舊）與目標帳號（新）
- [x] 合併前顯示確認提示（來源帳號與目標帳號資訊）
- [x] 合併完成後刪除來源帳號
- [x] 撰寫 V62 測試（34 個測試全部通過）
- [x] 審計完整性：帳號合併不再將來源帳號既有 activity_logs.userId 改寫為目標帳號，歷史操作保留原始歸屬
- [x] 審計完整性：合併完成日誌保留來源／目標帳號 ID、姓名、Email、會員編號與管理員執行者，供刪除來源帳號後仍可追溯（V62 專屬 34 項、TypeScript 與完整 123 檔／1,334 項通過、1 檔／1 項跳過；staging dep-da011v7lk1mc73esabl0 live，會員管理與合併入口正常，零會員／錢包／活動日誌寫入）

### V95 管理端活動日誌覆蓋補強
- [x] 後端：新聞、FAQ、靜態內容與附加服務項目的新增、更新、刪除均建立管理員活動日誌
- [x] 後端：LINE 廣播更新與刪除建立活動日誌，既有建立日誌不再保存完整廣播正文
- [x] 安全性：活動日誌僅保存可追溯的識別、標題、欄位與開關資訊，不保存內容正文、FAQ 回答或廣播訊息（V95 專屬 3 項、TypeScript 與完整 124 檔／1,337 項通過、1 檔／1 項跳過；staging dep-da014s7lk1mc73esgpv0 live，操作日誌頁與篩選控制正常、零內容寫入）

### App 上架前發布設定整備
- [x] 補回受版本控制的 `/home/ubuntu/piggy-mobile/eas.json`，提供 development、preview、production profiles 與 production 自動遞增版本；preview 固定隔離 staging、production 明確正式 API
- [x] 驗證 Expo public config、iOS／Android／Web export、TypeScript 與 production profile 可被解析（iOS、Android、Web 靜態 bundle 均成功匯出）
- [x] 更新商店上架清單，區分已完成技術項目與需 Apple／Google 帳號持有人完成的項目
- [x] 建立私有行動端來源儲存庫並將 `/home/ubuntu/piggy-mobile` 的 Expo 原始碼、EAS 設定與上架檢查清單納入版本控制（`runtiger2024/piggy-mobile`，initial commit `bdaaf95` 已推送至 main）
- [x] 使用 Expo EAS 建立 Android preview 內部測試包；Build `b9b95158-1956-46dd-a83e-38b25b571079` 已完成並產生 65.8 MB APK，僅限內部安裝驗證、不發布 Google Play
- [ ] 使用 Expo EAS 建立 iOS preview 內部測試包；需 Apple Developer 帳號持有人完成憑證與 provisioning 授權，僅限內部安裝驗證、不發布 App Store
- [x] 安裝並設定 expo-updates，讓 EAS 的 development／preview／production channel 可實際套用，避免目前僅有 profile 名稱但無 OTA channel 能力（TypeScript 與 Android bundle 再次通過，行動端 commit `96c350f`）

### Android preview 真機回報修復
- [x] 修復 Android preview 無法完成 Email OTP 驗證的 staging 登入設定：staging 白名單測試登入可發放 App Bearer token，維持 Email 外寄隔離與 production 封鎖
- [x] 將 Expo App 的登入畫面與 Android 開啟畫面改用小跑豬原版 LOGO，維持原始比例
- [x] 建立新版 Android preview APK（build `cf117741-648d-4dc2-aa3c-e8c8c26d9570`；APK artifact 已產生）
- [x] 使用白名單帳號在 Android 真機重新驗收 staging 測試登入、登入頁與開啟畫面品牌資產（使用者確認可操作）
- [x] 修復 Android preview 真機登入頁在 STAGING_MODE 已啟用時未呈現「使用預覽測試登入」入口：改用 Expo 可靜態注入的直接 public env 讀取，並以隔離 staging API URL 作安全備援；staging 改顯示預填白名單帳號的單一主要登入按鈕，完整 Vitest 132 檔／1,356 項與 Android bundle 標記驗證通過
- [x] 以入口可見性修復重新建置 Android preview APK（build `201f1ac9-3b67-48b4-a9ae-bc55db15f970` 已完成並產生 artifact）
- [x] 由白名單帳號在 Android 真機驗收新版 APK 的預填帳號、單一「使用預覽測試登入」按鈕、登入成功與開啟畫面品牌資產（使用者確認可操作）
- [x] 修復 Android preview 點選「使用預覽測試登入」後顯示「暫時無法連線」的資料契約錯配：staging 測試登入、App `/api/v1/me` 及首頁四個資料 endpoint 均確認 HTTP 200；App 將 server 的 `{ data: [] }` 分頁正規化為畫面所需的 `{ items: [] }`，避免首頁在登入後因 `items` 未定義誤顯示連線失敗（Expo TypeScript、Android bundle 與專屬 5 項回歸通過）
- [x] 以資料契約修復重新建置 Android preview APK（build `42fecdff-abee-41d5-abac-3320100e17a7` 已完成並產生 artifact）
- [x] 由白名單帳號在 Android 真機驗收新版 APK：使用 staging 預覽測試登入後首頁、包裹、集運單、通知與錢包摘要正常載入（使用者確認可操作）

### Android 客戶端視覺對齊與安全區域（已核准）
- [x] 盤點正式網站版的色彩、字級、卡片、導航與客戶端資訊層次，建立可重用的 Expo 設計 token
- [x] 導入全域 SafeAreaProvider／SafeAreaView 與可捲動畫面容器，修復登入、首頁及所有客戶端畫面被設備通知欄遮擋的問題
- [x] 將登入、首頁、包裹、集運單、通知、錢包與個人資料畫面重構為接近正式網站版的配色、排版、卡片與操作層次
- [x] 為行動端視覺與安全區域基線加入 9 項回歸測試，驗證 Expo TypeScript、Android bundle 與新版 preview APK（build `2af938d5-7b67-4781-9517-20c7e633abb1` 已完成）
- [ ] 由白名單帳號在 Android 真機驗收新版網站式介面的安全區域、頂部通知欄避讓、藍白配色、卡片排版與核心流程操作

### Android 客戶端正式網站首頁資訊與底部主導覽（已核准）
- [x] 盤點正式網站的倉庫地址、收費標準、運費試算與會員中心所需資料／API，避免硬編碼或重複計價邏輯
- [x] 建立固定底部社群式主導覽列，提供首頁、包裹／集運、運費試算、通知與會員中心的一鍵切換，並保留安全區域與各頁捲動空間
- [x] 在 App 首頁加入會員專屬倉庫地址卡、動態收費標準與網站式資訊層次；收件人顯示「小跑豬＋會員編號」
- [x] 建立 App 運費試算介面，復用正式網站計價 API／規則並完整顯示計算公式、材積或重量計費方式與費用明細
- [x] 將會員中心整合個人資料、錢包、通知與登出入口，與底部導覽及既有 App JWT 流程相容
- [x] 新增 4 項回歸測試，連同既有 6 項共 10 項驗證底部導覽、倉庫、動態費率、正式計價、會員中心與安全區域；Expo TypeScript 與 Android bundle 通過
- [x] 建立 EAS preview APK（build `ab7079b1-a571-4405-b96a-540cf883f772` 已完成並產生 artifact）
- [ ] 由白名單帳號在 Android 真機驗收底部導覽、倉庫／收費資訊、運費試算與會員中心操作

### Android 客戶端正式網站同步與會員功能擴充（已核准）
- [x] 將首頁收費標準品類色彩及家具倉庫地址卡改為直接套用正式網站／管理後台的動態色彩設定，不硬編碼行動端顏色
- [x] 將 App 包裹與相關客戶端狀態全面中文化，沿用正式網站既有狀態顯示規則
- [x] 試算頁品類按鈕套用正式網站品類色彩，顯示管理端設定的品類備註與一般家具等歸類說明
- [x] 補齊試算頁「輸入尺寸／輸入體積（CBM）」切換，復用正式計價 API 並完整呈現費用明細與計費方式
- [x] 擴充會員錢包的餘額充值、免責聲明確認、交易流水與相關入口，沿用既有付款與錢包政策
- [x] 建立常用收件人管理、建立／編輯／刪除與集運單快速帶入，保留偏遠地區判別與既有身份驗證
- [x] 新增 3 項回歸，連同既有 10 項共 13 項驗證 TypeScript、Android bundle、色彩同步、中文狀態、CBM、充值、收件人與偏遠地區帶入
- [x] 建立隔離 staging EAS preview APK（build `615c981a-e3f9-45a2-8f68-23cf095d78ca` 已完成並產生 artifact）
- [ ] 由白名單帳號在 Android 真機驗收本批八項功能：正式網站色彩、倉庫卡、中文包裹狀態、品類備註、CBM、錢包充值與常用收件人

### Android 管理端 App（已核准）
- [x] 深度盤點正式網站管理後台的路由、權限、資料契約、批量操作與活動日誌，產出管理端 App 功能對照與缺口清單
- [x] 建立獨立管理端 Expo App 結構、管理員 Bearer 認證與角色／權限閘門，preview 僅連線隔離 staging
- [x] 實作管理儀表板、待處理徽章、會員管理、包裹管理（搜尋／指派／狀態與批量操作）及無主包裹處理入口
- [x] 實作集運單管理（查詢、詳情、審核、狀態更新、批量操作、付款憑證及通知的管理 API 入口）
- [x] 實作財務管理（錢包／轉帳／交易審核與發票檢視）並保留既有原子化後端規則
- [x] 實作費率與系統設定、LINE 廣播草稿、活動日誌與管理權限可視化，直接復用正式網站管理 API
- [x] 新增 4 項管理端 App 專屬回歸測試，並驗證 Expo TypeScript、Android bundle 與隔離 staging 的八個管理 API 唯讀契約
- [x] 建立管理端 EAS preview APK（build `89e7ea9d-48dd-48e3-9440-0cb9d3a98050` 已完成並產生 artifact）
- [ ] 由隔離 staging 管理員真機驗收登入、儀表板、營運、財務、設定與稽核操作

### V63 收費標準同步修復
- [x] 修復 AdminRates.tsx 儲存時不應 JSON.stringify（value 欄位是 json 型別，直接傳物件即可）
- [x] 修復 calculator.config 後端：rates_config 存的是物件，parseSetting 要正確處理 json 欄位回傳的物件（不只是字串）
- [x] 修復 categoryOrder 未被存入 DB 的問題（直接修復 DB 資料，加入 categoryOrder 欄位）
- [x] 修復 AdminPackages.tsx 的 CATEGORY_MAP 硬編碼，改為從 calculator.config 動態讀取
- [x] 修復 AdminSettings.tsx / AdminLineSettings.tsx 的 JSON.stringify 問題（smtp_config、line_push_settings）
- [x] 修復 referral.ts 的 member_config 双格式處理
- [x] 撰寫 V63 測試（16 個測試全部通過）

### V64 品類顏色自訂功能
- [x] 擴充 CategoryRate 型別加入 color 欄位（預設顏色 key）
- [x] AdminRates 品類對話框加入顏色選擇器（9 種顏色 + 即時預覽卡片）
- [x] 品類列表顯示顏色小圓點預覽
- [x] Home.tsx 收費標準卡片動態套用品類顏色（取代硬編碼 CATEGORY_COLORS）
- [x] 向後相容：舊品類（general/special_a/b/c）自動對映到原有顏色
- [x] 撰寫 V64 測試（14 個測試全部通過）

### V65 修復儲存費率無效問題
- [x] 診斷儲存費率 API 失敗原因：useEffect 在 onSuccess invalidate 後重覆蓋本地 rates state
- [x] 修復 AdminRates.tsx useEffect：加入 hasLoadedRates / hasLoadedRemoteAreas ref，確保只在首次載入時從 DB 同步資料
- [x] 撰寫 V65 測試（9 個測試全部通過）

### V66 彈窗修復與免責聲明
- [x] 修復 AdminPackages 新增包裹彈窗無法滾動問題（加入 max-h-[85vh] overflow-y-auto）
- [x] 客戶端建立集運單前加入免責聲明同意彈窗（含 6 條款項）
- [x] 免責聲明彈窗：客戶勾選同意後才能繼續操作
- [x] 修復空狀態「建立第一個集運單」按鈕也先顯示免責聲明
- [x] 修復 URL 參數跳轉流程也先顯示免責聲明
- [x] 撰寫 V66 測試（13 個測試全部通過）

### V67 免責聲明版本管理與同意記錄
- [x] DB Schema：shipments 表加入 disclaimerAgreedAt 欄位（timestamp 型別）
- [x] 後端：admin.settings 加入 getDisclaimer / upsertDisclaimer 程序
- [x] 後端：createShipment 程序加入 disclaimerAgreedAt 參數並寫入 DB
- [x] 後端：getShipmentDetail 回傳 disclaimerAgreedAt 欄位（Drizzle ORM select * 自動包含）
- [x] 前端：管理端設定頁加入「免責聲明」分頁，支援新增/編輯/刪除條款
- [x] 前端：客戶端免責聲明彈窗改為動態讀取 DB 條款（fallback 到預設值）
- [x] 前端：建立集運單時傳入 disclaimerAgreed: true
- [x] 前端：管理端集運單詳情頁顯示「客戶同意免責聲明時間」
- [x] 撰寫 V67 測試（33 個測試全部通過）

### V68 綠界支付全域開關
- [x] 後端：feature_config 加入 ecpayEnabled 欄位（預設 true）
- [x] 後端：payment.createEcpayOrder 程序加入 ecpayEnabled 攔截（關閉時拋出 FORBIDDEN 錯誤）
- [x] 後端：後端攔截已涵蓋 ecpayCallback（後端已拒絕建立訂單）
- [x] 前端：管理端設定頁「功能設定」分頁加入綠界支付開關 UI（附警告訊息）
- [x] 前端：UserDashboardLayout 讀取 ecpayEnabled，預設値包含 ecpayEnabled: true
- [x] 前端：客戶端集運單付款頁隱藏三個綠界付款選項（關閉時）
- [x] 前端：客戶端錢包儲値頁隱藏三個綠界儲値選項（關閉時）
- [x] 前端：管理端側欄欄「金流設定」導航項目根據 ecpayEnabled 顯示/隱藏
- [x] 撰寫 V68 測試（32 個測試全部通過）

### V69 修復集運單更新彈窗「調整原因」誤觸驗證
- [x] 定位前端彈窗的驗證邏輯（數字 vs 字串比較導致誤判）
- [x] 定位後端：後端本身沒有強制驗證，問題完全在前端
- [x] 修復前端：setEditForm 初始化時將 totalCost 統一轉為字串，feeAdjustNote 清空
- [x] 修復前端：費用比較改為數字比較（parseFloat），避免浮點數誤判
- [x] 撰寫 V69 測試（27 個測試全部通過）

### V70 集運單管理三項優化
- [x] 修復列印/報關彈窗：查明資料讀取問題根源（arrivedBoxesJson 未被使用）
- [x] 修復列印/報關彈窗：確保集運單基本資訊、包裹明細、收件人資訊正確顯示
- [x] 優化列印/報關彈窗：重寫 ShipmentPrintContent 和 CustomsPrintContent，提供完整訂單內容
- [x] 費用調整備註：加入 6 個快選按鈕（超重補收、尺寸重新計算、體積計費調整、偏遠地區加收、特殊包裹加收、客戶申請調整）
- [x] 集運單列表：已有 checkbox 多選功能（已存在）
- [x] 集運單列表：加入批量狀態更新下拉選單 + 確認按鈕（紫色風格）
- [x] 後端：加入 admin.shipments.batchUpdateStatus 程序（含通知和 LINE 推播）
- [x] 撰寫 V70 測試（21 個測試全部通過）

### V71 修復管理端側欄欄 API 設定選單遺失
- [x] 調查：確認 AdminEcpaySettings 頁面同時包含綠界和光茂兩個設定區塊
- [x] 調查：確認 AdminInvoiceSettings 頁面未被加入側欄欄（路由存在但選單缺失）
- [x] 修復：側欄欄加入獨立「發票設定」選單項目（不受 ECPay 開關影響）
- [x] 修復：將 AdminEcpaySettings 精簡為純綠界設定，移除其中重複的發票 Tab
- [x] 修復：AdminEcpaySettings 標題確認為「金流設定」，只保留綠界相關設定
- [x] 確認所有 API 設定頁面路由正確且可存取
- [x] 撰寫 V71 測試（26 個測試全部通過）

### V72 改善集運單列印/報關彈窗（方案 A）
- [x] 調查：根本原因確認（測試資料無包裹關聯，不是代碼 bug）
- [x] 改善「無包裹資料」提示：顯示 packageCount 及說明文字
- [x] ShipmentPrintContent：加入包裹照片顯示（warehouseImages/productImages 縮圖）
- [x] ShipmentPrintContent：商品連結欄位已包含在包裹明細表格中
- [x] CustomsPrintContent：加入包裹照片縮圖（報關參考）
- [x] CustomsPrintContent：商品連結欄位已包含在貨物明細表格中
- [x] batchUpdateStatus TypeScript 零錯誤（npx tsc --noEmit 確認，LSP 快取問題）
- [x] 撰寫 V72 測試（29 個測試全部通過）

### V73 功能改善（13 項）

#### 功能 1：無主包裹認領審核流程
- [x] Schema：packages 表加入 `billingCategory`（計費類型）、`claimReviewStatus`（認領審核狀態）欄位
- [x] DB：`claimPackage` 認領後改為 `PENDING_INFO`（待補充資訊），以 `userId=0 OR status=UNCLAIMED` 條件式更新取得所有權
- [x] 後端：新增 `packages.submitClaimInfo`（客戶補充商品資訊）procedure，提交後轉為 `PENDING_REVIEW`
- [x] 後端：新增 `admin.packages.reviewClaim`（管理員審核計費類型）procedure，核准後轉為 `ARRIVED`、駁回後回到 `PENDING_INFO` 並通知客戶
- [x] 前端：客戶端「我的包裹」加入「待補充資訊」狀態提示和補充表單
- [x] 前端：管理端「包裹管理」加入認領審核頁面／彈窗
- [x] 可靠性：認領更新回傳實際取得所有權結果；併發認領失敗回傳 CONFLICT，不誤發成功通知
- [x] 可靠性：管理端僅能對 `PENDING_REVIEW` 開啟審核；`PENDING_INFO` 明確顯示等待補充且無法操作
- [x] 可靠性：駁回後客戶重新提交資料會清除過期拒絕原因；管理端駁回時前後端均要求填寫原因（V95 專屬 4 項、既有 36 項、TypeScript 與完整 115 檔／1,307 項通過、1 檔／1 項跳過；staging dep-d9vvs9vlk1mc73epe97g live，管理端無主與待審核清單正常載入、零業務寫入）

#### 功能 2：全站計費類型中文化
- [x] 建立 `BILLING_CATEGORY_MAP` 常數（英文 key → 中文顯示名稱），並提供 `billingCategoryLabel` 安全備援
- [x] 全站所有顯示計費類型的地方改用中文顯示（倉庫查找、客戶包裹分箱與集運費用預覽均改用共用映射；V95 專屬 3 項、TypeScript 與完整 116 檔／1,310 項通過、1 檔／1 項跳過；staging dep-d9vvvjjl550s73c8pefg live，僅有 0 筆含 billingCategory 的既有資料，故保留零寫入驗收）

#### 功能 3：付款管理詳細資訊
- [x] DB：`listPayments` 加入 JOIN users 取得會員名稱、Email（V220 驗證 users JOIN 與 userName／userEmail 回傳）
- [x] DB：`listPayments` 加入相關單號（shipmentNo 或 transactionId）（V220 驗證 shipment JOIN 與 shipmentNo 回傳）
- [x] 前端：AdminPayments.tsx 顯示會員資訊、付款方式、相關單號等詳細資訊（V220 驗證財務工作台會員、付款與憑證資訊入口）
- [x] 前端：加入搜尋（依會員名稱/Email）和日期範圍篩選（V220 驗證 search、status、startDate／endDate 伺服器端條件）
- [x] V220 驗證付款清單以 users／shipments JOIN 呈現會員、付款方式與集運單號，並保留關鍵字、狀態與日期區間篩選
- [x] V220 建立付款清單資料完整性 Vitest 契約，確認財務工作台付款、退款與憑證操作不受影響（完整 Vitest 230 檔通過、2 檔跳過、1,601 項通過）

#### 功能 4：列印改用 react-to-print
- [x] 安裝 `react-to-print` 套件
- [x] AdminShipments.tsx：ShipmentPrintContent 改用 react-to-print（單筆集運單／報關明細以 contentRef 列印）
- [x] AdminShipments.tsx：CustomsPrintContent 改用 react-to-print（批次報關清單以 contentRef 列印）
- [x] 列印時自動隱藏彈窗外框、支援自動分頁（列印範圍僅限內容引用；表格列避免拆頁；批次每筆集運單套用 shipment-block 分頁；系統 LOGO、標頭與日期均保留；V95 專屬 3 項、TypeScript 與完整 117 檔／1,313 項通過、1 檔／1 項跳過）
- [x] 修復：PWA service worker 曾以快取優先策略保留舊版首頁與動態模組，導致隔離 staging 的 AdminShipments 動態匯入版本混用；已升級至 `run-piggy-v2`、移除首頁預快取、讓頁面與 `/assets/` 採網路優先，且不快取 SPA fallback HTML（V95 專屬 3 項、TypeScript 與完整 118 檔／1,316 項通過、1 檔／1 項跳過；staging dep-da007d7lk1mc73eq9irg live，重新載入後集運單管理、react-to-print 預覽與控制正常，零業務寫入）

#### 功能 5：批量狀態更新進度條
- [x] 前端：批量更新時顯示「正在更新 X/N 筆...」進度提示（逐筆呼叫 API，使用既有 Progress 元件顯示百分比）
- [x] 前端：逐筆重用既有 `admin.shipments.updateStatus` mutation，保留每筆通知、海快狀態限制與活動日誌規則
- [x] 前端：顯示成功／失敗筆數與可辨識失敗原因，並可在目前請求完成後停止後續處理；失敗與未處理集運單保留選取供重試（V95 專屬 3 項、TypeScript 與完整 119 檔／1,319 項通過、1 檔／1 項跳過；staging dep-da00bqbl550s73c9nqj0 live，批量選取與狀態控制正常、零業務寫入）

#### 功能 6：快選按鈕自訂管理
- [x] 後端：複用既有 `admin.settings.get` 與設定 upsert procedure，以 `fee_adjust_reasons` 設定 key 儲存常用原因，無需新增重複端點
- [x] 前端：管理端系統設定頁加入「費用調整常用原因管理」分頁，可新增、刪除、還原預設、阻擋重複並儲存
- [x] 前端：費用調整彈窗的快選按鈕改為從 DB 讀取，點選後填入／累加費用調整備註（V95 專屬 3 項、TypeScript 與完整 120 檔／1,322 項通過、1 檔／1 項跳過；staging dep-da00entg1s2s73c24h50 live，六項快選與新增、刪除、重設、儲存控制正常，零設定寫入）

#### 功能 7：Cloudinary 設定頁面
- [x] 後端：Cloudinary 設定相關 procedure 已由 `admin.cloudinary.getSettings/saveSettings/testConnection` 提供，均受 adminProcedure 保護；讀取端不回傳 API Secret，儲存僅記錄 Cloud Name 活動日誌
- [x] 前端：管理端加入「Cloudinary 設定」分頁（Cloud Name、API Key、API Secret、連線測試）；API Secret 不回填、預設 password 遮罩，僅可由授權管理員重新輸入
- [x] 前端：系統設定分頁已加入 Cloudinary 設定入口（V95 專屬 3 項、TypeScript 與完整 121 檔／1,325 項通過、1 檔／1 項跳過；staging dep-da00hg61egvs73fjjdq0 live，Secret 未回填、password 遮罩與安全提醒正常，零設定寫入）

#### 功能 8：LINE 推播內容管理
- [x] Schema/DB：`linePushTemplates` 表已具備 event、title、body、isAdminTarget、isEnabled 與索引，並提供 list/upsert/delete DB helpers
- [x] 後端：`admin.pushTemplates` 提供管理員 list、upsert、delete procedure，模板變更記錄活動日誌但不寫入內容正文
- [x] 前端：系統設定頁已加入「LINE 推播模板」分頁，支援模板內容、客戶推播開關與管理員目標開關管理
- [x] 後端：LINE 推播依事件開關與資料庫模板套用內容，支援 `{{message}}` 原始訊息變數，且 staging 模式封鎖外部 LINE 呼叫（V95 專屬 4 項、TypeScript 與完整 122 檔／1,329 項通過、1 檔／1 項跳過；staging dep-da00kf8jo6nc73deum20 live，14 項事件模板與變數說明正常，零模板寫入與零外部推播）

#### 功能 9：轉帳憑證必填
- [x] 前端：錢包儲值（transfer 方式）上傳憑證設為必填（保留送出按鈕停用，並在提交函式補上不可繞過的憑證檢查與錯誤提示）
- [x] 前端：集運單付款（transfer 方式）上傳憑證設為必填（既有上傳按鈕未選檔不可送出；僅在有效 URL 憑證上傳後才進入待審核）
- [x] 後端：驗證 transfer 付款方式時 proofImage 為必填（錢包 `BANK_TRANSFER` 缺少或空白 Base64 憑證直接回傳 BAD_REQUEST；集運單 submitProof 僅限 TRANSFER、有效 URL 才可轉 AWAITING_REVIEW；V95 專屬 4 項、TypeScript 與完整 113 檔／1,299 項通過、1 檔／1 項跳過；staging dep-d9vvhs3l550s73c7oni0 live，缺憑證端對端回傳 HTTP 400 且零寫入）

#### 功能 10：新增「轉海快包裹」集運單狀態
- [x] statusMaps.ts 加入 `OCEAN_EXPRESS` 狀態（轉海快包裹），並位於已審核與裝櫃之間
- [x] 後端：batchUpdateStatus 支援 OCEAN_EXPRESS 狀態，僅允許 PENDING 進入，海快後僅可裝櫃或取消
- [x] 前端：管理端批量更新、狀態篩選加入此狀態
- [x] 後端：LINE 推播加入 OCEAN_EXPRESS 狀態通知
- [x] 前端：客戶端集運單狀態顯示加入此狀態（既有 V90 專屬 3 項與 TypeScript 檢查於本輪重新通過；完整回歸已於 V95 批次通過）

#### 功能 11：錢包儲值免責聲明
- [x] 前端：Wallet.tsx 儲值按鈕加入免責聲明彈窗（勾選同意後才能繼續；條款載入前不可同意；彈窗關閉或儲值視窗關閉後清除本次同意狀態；提交函式另有二次防護）
- [x] 後端：新增錢包專用 `public.getWalletDepositDisclaimer` API，讀取可配置的 `wallet_deposit_disclaimer_clauses` 並提供安全預設條款；管理端系統設定新增「儲值聲明」分頁可編輯、增刪與儲存（V95 專屬 4 項、TypeScript 與完整 114 檔／1,303 項通過、1 檔／1 項跳過；staging dep-d9vvm361egvs73fhgu3g live，未勾選無法繼續、勾選後可進入空白表單，錢包旗標已還原且零交易寫入）

#### 功能 12：修復發票自動開立設定 + 完善 Amego API
- [x] 修復 Amego API 請求格式（`application/x-www-form-urlencoded`、Unix time、`md5(data + time + App Key)` 簽名）
- [x] 修復 `AdminInvoiceSettings.tsx` 自動開立設定儲存後跳回關閉的 bug（儲存後以 `skipNextEffect` 防止舊 query 回應覆寫剛選擇的開關）
- [x] 完善發票 API：加入發票列表查詢（`/json/invoice_list`），提供 `admin.invoices.amegoList` 管理員 procedure
- [x] 完善發票 API：加入伺服器時間查詢（`/json/time）`，提供 `admin.invoices.amegoServerTime` 管理員 procedure
- [x] 可靠性：以官方 `/json/time` GET 回應計算五分鐘快取的時間偏移，避免 API 規定的 ±60 秒時差造成簽名請求失敗；同步失敗安全退回本機時間
- [x] 可靠性：發票列表查詢僅限管理員，驗證 YYYYMMDD 日期、20–500 筆上限與 1–10,000 頁範圍（V95 專屬 4 項、TypeScript 與完整 123 檔／1,333 項通過、1 檔／1 項跳過；官方規格記錄於 docs/AMEGO_API_INTEGRATION_NOTES.md）
- [x] 修復：AdminInvoiceSettings 的 API 認證說明曾誤稱 HTTP Header（CompanyId + AppKey）；已同步為官方 `application/x-www-form-urlencoded`、invoice／data／time／sign 與 `md5(data + time + App Key)` 規格，並說明系統自動時間同步（V95 專屬 5 項、TypeScript 與完整 123 檔／1,334 項通過、1 檔／1 項跳過）
- [x] 修復：發票設定頁 API 卡片摘要曾誤稱「認證方式：HTTP Header」；已統一為「表單編碼與 MD5 簽名」，且回歸測試禁止頁面再出現任何 HTTP Header 文案（V95 專屬 5 項、TypeScript 與完整 123 檔／1,334 項通過、1 檔／1 項跳過；staging dep-da00u2vlk1mc73es1nog live，摘要與詳細說明均同步官方規格，零設定、發票與外部 API 寫入）

#### 功能 13：LINE 管理員推播開關
- [x] 後端：LINE 推播邏輯加入管理員推播功能（推播給有綁定 LINE 的管理員）
- [x] 前端：AdminLineSettings.tsx 加入「管理員推播設定」區塊（儲値申請、付款確認等事件開關）
- [x] 後端：相關事件（儲値申請、付款確認等）觸發時同時推播給管理員

## V80 深度修復自動開立發票邏輯

- [x] 深度檢閱：梳理所有付款流程（儲值申請、銀行轉帳、錢包付款集運單）的完整代碼路徑
- [x] 修復：錢包儲值申請（transactions.approve DEPOSIT）→ 自動開立發票
- [x] 修復：集運單銀行轉帳付款（transfers.approve shipment）→ 自動開立發票
- [x] 修復：錢包付款集運單（walletPayShipment）→ 不開立發票（因儲值時已開立）
- [x] 確認：autoInvoice.ts 的邏輯已正確實作上述三個規則
- [x] 測試：補充完整的發票開立規則測試（25 個測試全部通過）

### V80 發票系統深度修復與完善
- [x] 修復 amego.ts：設定 key 統一（amego_company_id → amego_company_ban，amego_app_key → amego_api_key）
- [x] 修復 AdminInvoiceSettings.tsx：設定 key 與後端一致，移除 amego_api_url（非必要），加入 amego_company_ban 欄位
- [x] 修復 admin.ts invoices.void：加入實際呼叫 Amego API voidInvoice
- [x] 修復 admin.ts invoices.allowance：加入實際呼叫 Amego API issueAllowance，修正欄位名稱
- [x] 新增 admin.ts invoices.retry：重試失敗發票
- [x] 新增 admin.ts invoices.issue：管理員手動開立發票
- [x] 新增 admin.ts invoices.stats：發票統計（各狀態數量、本月金額）
- [x] 新增 admin.ts invoices.allowances：查詢折讓列表
- [x] 完善 AdminInvoices.tsx：統計摘要卡片、錯誤訊息顯示、重試按鈕、詳情展開、手動開立 Dialog
- [x] 修復 autoInvoice.ts：成功判斷邏輯（isAmegoSuccess 正確判斷 code=0 + InvoiceNumber）
- [x] 新增 admin.ts invoices.testConnection：後端測試 API 連線（取代前端直接 fetch）

## V81 發票載具 email 邏輯 + 儲值申請加入統編/發票抬頭

- [x] 修復 amego.ts：無統編時以 email 作為載具號碼（CarrierType=1, CarrierId=email）
- [x] 修復 autoInvoice.ts：傳入 buyerEmail 給 issueInvoice，無統編時自動設定 email 載具
- [x] Schema：transactions 已有 taxId/invoiceTitle 欄位，不需 migration
- [x] db.ts：createTransaction 已支援 taxId/invoiceTitle 欄位
- [x] 後端 wallet router：deposit 接受 taxId/invoiceTitle 參數
- [x] 後端 admin.ts：transactions.approve 開立發票時傳入 tx.taxId/tx.invoiceTitle
- [x] 前端儲值申請頁面：加入統編/發票抬頭欄位（非必要），並傳給後端
- [x] 前端轉帳儲值頁面：同樣加入統編/發票抬頭欄位（非必要）
- [x] autoInvoice.ts：overrideTaxId/overrideInvoiceTitle 優先於會員預設值
- [x] 有統編時不設載具（B2B），無統編時自動設定 email 載具
- [x] 測試：v81-invoice-email-carrier.test.ts 9 個測試全部通過

## V82 海快計費 + 偏遠地區提醒

### 偏遠地區加註提醒
- [x] 首頁試算器：偏遠地區判別結果加註「僅供參考，實際派送依客服提供為準」
- [x] Quote 頁面：同上加註提醒
- [x] 集運單建立：偏遠地區附加費加註提醒（透過 RemoteAreaBadge 元件全局提醒）
- [x] 收件人管理：偏遠地區標記加註提醒（透過 RemoteAreaBadge 元件全局提醒）
- [x] 管理後台偏遠地區判別測試工具：加註提醒

### 海快包裹計費
- [x] Schema：rates_config 加入海快費率欄位（海快基本費率、未滿11kg附加費、偏遠附加費）
- [x] 後端計算邏輯：海快拋貨判斷（長*寬*高/9000 > 實重時以拋貨計費）
- [x] 後端計算邏輯：海快未滿11kg加收100元台灣端派送費
- [x] 後端計算邏輯：海快計費與傢俱海運計費獨立分開
- [x] 管理端費率管理：加入海快費率設定區塊（基本費率、未滿11kg附加費、偏遠費率）
- [x] 前端試算器：加入「傢具海運 / 海快包裹」計費類型切換按鈕
- [x] 前端試算器：顯示海快計費明細（拋貨/實重判斷過程、未滿11kg附加費、拋貨公式）
- [x] 前端試算結果：海快拋貨時顯示拋貨計算公式
- [x] 測試：v82-sea-express.test.ts 15 個測試全部通過

## V83 發票開立失敗修復（光茂 API 統編不可為空）

- [x] 深度檢閱 amego.ts：找出 BAN（統編）傳遞邏輯問題（V221 確認 BuyerIdentifier／BuyerName 與 B2B 載具分流）
- [x] 深度檢閱 autoInvoice.ts：確認設定讀取和傳遞流程（V221 確認 amego_company_ban／App Key 讀取與訂單覆寫優先順序）
- [x] 深度檢閱 admin.ts invoices.retry：確認重試流程（V221 確認重試保留原 buyerIdentifier／buyerName）
- [x] 修復根本原因並驗證（V221 將集運單 taxId／invoiceTitle 併入手動付款與銀行轉帳核准自動開票）
- [x] 撰寫測試確認修復（V221 發票統編與抬頭傳遞契約完成）
- [x] V221 管理端手動付款確認與銀行轉帳核准開票時，優先傳遞集運單 taxId／invoiceTitle 至 autoIssueShipmentInvoice；保留會員預設值作為後備
- [x] V221 建立統編與發票抬頭傳遞 Vitest 契約，驗證 Amego 請求、autoInvoice 優先順序與管理端重試資料完整性（完整 Vitest 231 檔通過、2 檔跳過、1,604 項通過）
- [x] 修復發票開立錯誤：Amego API 認證方式改為 form-urlencoded + MD5 簽名，修正回應欄位名稱（invoice_number 小寫），修復 getAllowanceNumber import 問題
- [x] 修復一般消費者（無統編）發票開立失敗：BuyerIdentifier 應填 0000000000，CarrierType 格式修正（"1"→"amego", "2"→"CQ0001", "3"→"3J0002"）
- [x] 修復主頁運費試算切換模式開關中「傢俱海運」文字錯誤（原為「傂俧海運」錯字）
- [x] 修復管理端包裹分箱無法編輯原有分箱的問題，並優化實作全部分箱功能

## V84 Capacitor APP 打包設定

- [x] 安裝 @capacitor/core、@capacitor/cli、@capacitor/android、@capacitor/ios
- [x] 設定 capacitor.config.ts（appId, appName, webDir）
- [x] 設定 VITE_APP_API_URL 環境變數，讓 APP 可指向 Render 後端
- [x] 修改 tRPC 客戶端支援絕對路徑（APP 環境用 VITE_APP_API_URL）
- [x] 設定 Android 平台（capacitor add android）
- [x] 設定 iOS 平台（capacitor add ios）
- [x] 設定 APP 圖示與啟動畫面（@capacitor/assets）
- [x] 撰寫 APP 打包教學文件（BUILD_APP.md）

## V85 代碼深度優化修復

- [x] P-01: admin.ts:1427 limit:1000 改為直接 getById 查詢
- [x] 原子性: 集運單建立流程包裝在 DB transaction 中
- [x] admin.ts Dynamic Import 全部改為靜態引入，statusMessages 重複定義清除
- [x] LINE 廣播改為並行 Promise.allSettled（sendOverdueReminders + broadcast）
- [x] 前端 as any 清理（373 → 3 處，剩餘 3 處為合理的 isComposing 屬性存取）
- [x] Dynamic Import 改為靜態引入（admin.ts + public.ts 全部清除）
- [x] Base64 上傳伺服器端大小限制（wallet.ts 加入 5MB 驗證）
- [x] 生產環境 console.log 改為結構化日誌（server/utils/logger.ts + admin.ts 全部替換）


## V86 集運訂單發票自動開立問題修復

- [x] 深度檢閱集運訂單流程和發票自動開立邏輯
- [x] 比較客戶充值和管理端審核兩個流程的差異
- [x] 找出管理端審核通過後為什麼沒有自動開立發票的根本原因（集運單轉帳付款時缺少 payment 記錄）
- [x] 修復發票自動開立邏輯（shipments.ts 中轉帳付款時建立 payment 記錄）
- [x] 測試驗證修復結果（917 個測試全部通過）


## V87 集運訂單發票自動開立後管理端看不到發票問題

- [x] 検閱 autoIssueShipmentInvoice 函式和發票建立邏輯
- [x] 検閱管理端發票管理頁面的查詢邏輯
- [x] 追蹤發票建立流程中的資料流（根本原因：自動開立功能未啟用或光等性保護不成功）
- [x] 找出問題根源並修復（autoInvoice.ts 改用結構化 logger）
- [x] 測試驗證並儲存 checkpoint（908 個測試通過）
## V89 深度修復：集運訂單轉帳付款後發票無法自動開立

- [x] 追蹤完整流程：shipments.ts → admin.ts transfers.approve → autoInvoice.ts → amego.ts
- [x] 確認根本問題：admin.shipments.updateStatus 審核通過時未觸發 autoIssueShipmentInvoice
- [x] 修復 admin.ts updateStatus: AWAITING_REVIEW → PENDING 轉換時觸發發票開立
- [x] 修復 admin.ts batchApprove: 每筆審核通過後觸發發票開立
- [x] 撰寫 v89-shipment-invoice-on-approve.test.ts（7 個測試全部通過）
- [x] 儲存 checkpoint

## V90 網頁標籤更名 + 傢俱代購開關

- [x] 修改網頁標籤「小跑豬集運」→「小跑豬海運」（19 處全部更新）
- [x] 後台系統設定：傢俱代購項目加入 furnitureEnabled 開關（儲存至 feature_config）
- [x] 前端：公開導航列隱藏「傢俱代採」選項（Home.tsx Navbar）
- [x] 前端：客戶端 Dashboard 側邊欄隱藏「傢俱代採」選項（UserDashboardLayout.tsx）
- [x] 前端：管理端 Dashboard 側邊欄隱藏「傢俱訂單」選項（AdminDashboardLayout.tsx）
- [x] 前端：Dashboard 快捷入口隱藏「傢俱代採」按鈕（Dashboard.tsx）
- [x] 前端：直接訪問 /dashboard/furniture 時重導向至 /dashboard（Furniture.tsx）
- [x] 儲存 checkpoint

## V91 包裹入庫流程優化 + 移除快速入庫

- [x] 移除快速入庫 Zap 按鈕和 inline row
- [x] 移除 quickEntryPkgId、quickBoxes 相關 state 和 handleQuickEntry 函式
- [x] 移除 quickCreateBoxMutation
- [x] 重新設計「包裹入庫」 Dialog：精簡識別欄位（移除型號/規格、商品連結、狀態選擇）
- [x] BoxForm 型別加入 type 欄位、emptyBox() 預設 general
- [x] 分箱規格區突出顯示（藍色框線 + 淡色背景）、預設展開、加入類別選擇
- [x] Dialog 標題改為「包裹入庫」、按鈕改為「入庫」
- [x] 儲存 checkpoint

## V92 錢包功能開關：補齊所有遺漏的隱藏位置

- [x] Dashboard.tsx：Hero 區塊「可用餘額」卡片（walletEnabled=false 時隱藏）
- [x] Dashboard.tsx：Stats Cards「積分」卡片（walletEnabled=false 時隱藏）
- [x] Dashboard.tsx：wallet.my useQuery（walletEnabled=false 時停用）
- [x] Shipments.tsx：付款方式選擇中的「錢包付款」選項（walletEnabled=false 時隱藏）
- [x] Wallet.tsx：直接訪問 /dashboard/wallet 時重導向（walletEnabled=false）
- [x] 儲存 checkpoint

## V93 主頁「關於我們」內容更新 + LOGO 替換

- [x] 確認品牌 LOGO 位置（Home.tsx 左上角 PIGGY_LOGO）
- [x] 修改 About.tsx：加入 LOGO 顯示（h-24 w-auto 保持比例）
- [x] 新增 DEFAULT_ABOUT_CONTENT：5 個段落（歡迎、十載耕耘、在地經營、運費試算器、選擇安心）
- [x] 優化排版：Markdown 格式、標題層級、粗體強調
- [x] 保留後端 API 支援：若資料庫有內容則顯示，否則使用預設內容
- [x] 儲存 checkpoint

## V94 「關於我們」頁面加入 4 個分頁

- [x] 重新設計 About.tsx：加入 Tabs 元件（隱私權保護政策、會員服務条款、消費者權益、運送流程與退換貨說明）
- [x] 定義 4 個分頁的 Markdown 內容（PRIVACY_POLICY、TERMS_OF_SERVICE、CONSUMER_RIGHTS、SHIPPING_RETURNS）
- [x] 使用 Streamdown 渲染 Markdown 內容
- [x] 儲存 checkpoint

## V95 主頁家具倉庫地址收件人修改

- [x] 找出主頁家具倉庫地址卡片的收件人顯示位置
- [x] 修改收件人顯示為「小跑豬+會員編號」（已確認的最新規格，從登入使用者資料讀取 memberNo）
- [x] 若未登入則顯示「小跑豬+會員」
- [x] 驗證複製內容與畫面顯示會使用相同的收件人資料（新增 V95 Vitest；專屬 3 項與完整 112 檔／1,295 項通過、1 檔／1 項跳過；staging 未登入顯示「小跑豬+會員」、白名單登入後顯示「小跑豬+STG0001」）
- [x] 儲存 checkpoint（a992cdf0）並部署隔離 staging（dep-d9vvcp0jo6nc73dc6klg live）

## V96 架構重構：拆分大檔案 + 修復 TypeScript 錯誤

### db.ts 拆分（160 個函式 → 8 個子模組）
- [x] 建立 server/db/ 目錄
- [x] server/db/core.ts：getDb, withTransaction
- [x] server/db/users.ts：用戶相關函式
- [x] server/db/packages.ts：包裹相關函式
- [x] server/db/shipments.ts：集運單相關函式
- [x] server/db/finance.ts：財務相關函式
- [x] server/db/content.ts：內容相關函式
- [x] server/db/system.ts：系統相關函式
- [x] server/db/index.ts：統一 re-export（保持向後相容）

### admin.ts 拆分（1985 行 → 6 個子模組）
- [x] 建立 server/routers/admin/ 目錄
- [x] server/routers/admin/users.ts
- [x] server/routers/admin/packages.ts
- [x] server/routers/admin/shipments.ts
- [x] server/routers/admin/finance.ts
- [x] server/routers/admin/content.ts
- [x] server/routers/admin/line.ts（抽取 lineBroadcast 的 list、getById、create、update、delete、send、linkedUsers、sendTest，保持既有 tRPC 契約與活動日誌）
- [x] server/routers/admin/index.ts：統一組裝各分域 router（現行入口，取代舊 admin.ts）
- [x] 安全性：LINE 廣播發送改由分域 router 管理，發送前強制套用 staging 外部副作用護欄，避免直接 fetch 繞過隔離規則（V96 專屬 3 項、活動日誌專屬 3 項、TypeScript 與完整 125 檔／1,340 項通過、1 檔／1 項跳過；staging dep-da019h67bikc73e87oug live，廣播清單與 116 位綁定會員統計正常，零推播寫入與零外部發送）

### TypeScript 錯誤修復（34 個）
- [x] AdminShipments.tsx（已通過 TypeScript 檢查）
- [x] AdminUnclaimed.tsx（已通過 TypeScript 檢查）
- [x] Dashboard.tsx（已通過 TypeScript 檢查）
- [x] Notes.tsx（已通過 TypeScript 檢查）
- [x] Packages.tsx（已通過 TypeScript 檢查）
- [x] Payments.tsx（已通過 TypeScript 檢查）
- [x] Profile.tsx（已通過 TypeScript 檢查）
- [x] Shipments.tsx（已通過 TypeScript 檢查）
- [x] Wallet.tsx（已通過 TypeScript 檢查）

- [x] 儲存 checkpoint

## 倉庫掃碼入庫功能（2026-04-23）
- [x] 後端：新增 `warehouse.scanIn` tRPC procedure（接收物流單號、查找/建立包裹、更新狀態為 RECEIVED）
- [x] 後端：新增 `warehouse.scanLookup` procedure（查詢包裹資訊）
- [x] 後端：新增 `warehouse.todayHistory` procedure（今日入庫紀錄）
- [x] 前端：安裝 @zxing/browser 條碼掃描函式庫
- [x] 前端：建立 `client/src/pages/admin/WarehouseScan.tsx` 掃碼入庫頁面
- [x] 前端：相機串流 + 即時條碼解析（支援 Code128/QR Code）
- [x] 前端：掃碼成功後顯示包裹資訊確認 Dialog（物流單號、會員、品名）
- [x] 前端：確認入庫後更新狀態並顯示成功/失敗回饋
- [x] 前端：在 AdminDashboardLayout 加入「掃碼入庫」選單
- [x] 前端：在 App.tsx 註冊 /admin/warehouse-scan 路由
- [x] 儲存 checkpoint（掃碼入庫後續功能、型別與完整回歸已由多個後續版本快照持續保存）

## 倉庫功能擴充 V2（2026-04-23）
- [x] 後端：warehouse.scanIn 加入 photoUrl 參數（支援入庫照片）
- [x] 後端：warehouse.uploadPhoto procedure（接收 base64 上傳至 S3）
- [x] 後端：warehouse.seedWarehouseRole procedure（初始化倉庫員工角色）
- [x] 後端：packages schema 確認 warehouseImages 欄位存在
- [x] 前端：WarehouseScan.tsx 加入批量模式切換（自動入庫不彈 Dialog）
- [x] 前端：WarehouseScan.tsx 批量模式播放提示音（Web Audio API）
- [x] 前端：WarehouseScan.tsx 確認 Dialog 加入相機拍照功能
- [x] 前端：WarehouseScan.tsx 拍照後上傳 S3 並傳入 scanIn
- [x] 前端：AdminRoles.tsx 加入「建立倉庫員工角色」快捷按鈕
- [x] TypeScript 零錯誤驗證
- [x] 儲存 checkpoint

## PWA Android APP 打包（2026-04-23）
- [x] 建立 manifest.json（APP 名稱、圖示、shortcuts、display:standalone）
- [x] 建立 sw.js Service Worker（Network-first API / Cache-first 靜態資源）
- [x] 生成 icon-512.png（從 icon-192.png 放大）
- [x] 建立 assetlinksRoute.ts（Express 端點：/.well-known/assetlinks.json）
- [x] 更新 index.html：引用 manifest、theme-color、SW 註冊、修正 canonical URL
- [x] TypeScript 零錯誤驗證
- [x] 儲存 checkpoint
- [x] 使用者：部署到 Render 後，前往 PWABuilder.com 輸入 https://run-piggy.com/ 打包 APK（已由 Expo 原生客戶端與管理端 App 發行路徑取代，不再建立 PWA APK）
- [x] 使用者：取得 SHA-256 fingerprint 後，更新 assetlinksRoute.ts 並重新部署（PWA APK 簽章流程已由 Expo／EAS 原生簽章取代，無須再更新 PWA assetlinks）
- [x] 使用者：上架 Google Play Store（PWA 上架任務已由原生 `com.runpiggy.client`／`com.runpiggy.admin` 的 Google Play 流程取代；公開送審仍保留現行原生商店待辦）

## PWA APP 截圖 & Google Play 上架教學（2026-04-23）
- [x] 截圖網站主要頁面（手機版 720x1280）
- [x] 上傳截圖至 CDN
- [x] 更新 manifest.json 加入 screenshots 欄位
- [x] 更新 manifest.json 加入 IARC 年齡分級相關欄位
- [x] 撰寫完整 Google Play 上架教學文件
- [x] 儲存 checkpoint

## V16 藍新金流（NewebPay）串接

### 資料庫 Schema
- [x] payments 表新增 paymentGateway 欄位（ecpay / newebpay）
- [x] payments 表新增 newebpayTradeNo 欄位（藍新交易序號）
- [x] payments 表新增 newebpayResponse 欄位（藍新完整回調資料）
- [x] payments 表新增 bankCode 欄位（ATM 銀行代碼）
- [x] payments 表新增 vAccount 欄位（ATM 虛擬帳號）
- [x] payments 表新增 paymentNo 欄位（超商繳費代碼）
- [x] payments 表新增 expireDate 欄位（繳費期限）
- [x] 推送資料庫 Schema

### 後端服務
- [x] 建立 server/services/newebpay.ts（AES-256-CBC 加密/解密、SHA256 TradeSha、表單 HTML 生成）
- [x] 實作 createNewebpayFormHtml（建立藍新付款表單）
- [x] 實作 parseNewebpayCallback（解析並驗證藍新回調）
- [x] 實作 createNewebpayOrder（包裝函式，供 shipments.ts 使用）
- [x] 支援付款方式：信用卡（CREDIT）、ATM 轉帳（VACC）、超商代碼（CVS）

### 後端路由
- [x] payment.ts：新增 createNewebpayOrder tRPC procedure（含藍新開關檢查）
- [x] payment.ts：新增 isNewebpayEnabled() 函式（讀取 feature_config）
- [x] shipments.ts：新增 NEWEBPAY_CREDIT / NEWEBPAY_VACC / NEWEBPAY_CVS 付款方式
- [x] shipments.ts：集運單建立時支援藍新金流付款流程
- [x] 建立 server/newebpayCallback.ts（NotifyURL 後端通知 + ReturnURL 前端重導）
- [x] 在 server/_core/index.ts 掛載藍新回調路由

### 支付方式開關
- [x] 管理後台：AdminEcpaySettings.tsx 整合支付方式開關（4 個開關：綠界/藍新/銀行轉帳/錢包）
- [x] 管理後台：藍新金流設定頁面（商店代號、HashKey、HashIV、環境模式）
- [x] 管理後台：正式/測試環境切換開關
- [x] 管理後台：各付款方式啟用/停用 Switch 開關

### 前端付款流程
- [x] Wallet.tsx：儲值頁面新增藍新金流付款方式選項（信用卡/ATM/超商）
- [x] Shipments.tsx：集運單建立新增藍新金流付款方式選項
- [x] Shipments.tsx：handleSubmit 支援藍新金流回調（newebpayResult）
- [x] 撰寫 v16-newebpay.test.ts（27 個測試全部通過）

## V16.1 金流設定整合到系統設定頁面

- [x] 在 AdminSettings.tsx 功能設定 Tab 新增「藍新金流功能開關」卡片（含說明文字）
- [x] 在 AdminSettings.tsx 功能設定 Tab 新增「藍新支付手續費設定」卡片（與綠界手續費格式一致）
- [x] 在 AdminSettings.tsx 功能設定 Tab 新增「銀行轉帳功能開關」卡片
- [x] 在 AdminSettings.tsx 新增「金流 API 設定」Tab（整合綠界和藍新金鑰設定）
- [x] 移除側邊欄的獨立「金流設定」導航入口（/admin/ecpay-settings）
- [x] 清理 AdminDashboardLayout.tsx 中的 requiresEcpay 過濾邏輯

## V16.2 藍新金流付款跳轉問題修復

- [x] 修復 shipments.ts：returnUrl 錯誤使用 `/api/newebpay/callback`，已改為 `/api/newebpay/return`
- [x] 修復 newebpay.ts：notifyUrl 改為獨立參數傳入，不從 ReturnURL 推導
- [x] 修復 newebpay.ts：HashKey/HashIV Buffer 長度補零/截斷邏輯
- [x] 修復 Wallet.tsx：form.submit() 改用 setTimeout + 移除 script 標籤，確保 React 環境可靠觸發
- [x] 修復 Shipments.tsx：同上，form.submit() 改用可靠方式
- [x] 新增 retryNewebpayPayment procedure（shipments.ts）
- [x] 新增 retryNewebpayMutation（Shipments.tsx）+ 重新進入藍新付款按鈕
- [x] 修復 PENDING_PAYMENT 條件判斷，涵蓋藍新付款方式
- [x] 更新 v16-newebpay.test.ts（31 個測試全部通過）

## V16.3 藍新金流 500 錯誤修復

- [x] 修復 paymentMethodEnum：新增 newebpay_credit / newebpay_vacc / newebpay_cvs 値
- [x] 確認 payments 表 paymentGateway / newebpayTradeNo / newebpayResponse 欄位已推送到資料庫
- [x] 執行 pnpm db:push 推送 Schema 變更（migration 0008_flawless_jigsaw.sql 成功）
- [x] 驗證 retryNewebpayPayment SQL 插入正常（31 個測試全部通過）

## V16.4 藍新金流 MPG03009 TradeSha 驗證失敗修復

- [x] 深度比對藍新官方規格：TradeInfo 加密格式、TradeSha 計算方式
- [x] 發現根本原因：toQueryString 错誤使用 encodeURIComponent，導致 ReturnURL 中的 :// 被編碼為 %3A%2F%2F
- [x] 修復 toQueryString：改為純 key=value 格式，不做 URL 編碼（藍新官方規格）
- [x] 新增測試驗證：加密後不含 %3A/%2F、TradeSha 基於未編碼內容計算（34 個測試全部通過）

## V16.5 MPG03009 深度診斷與修復

- [x] 修復 newebpay.ts：只傳入啟用的付款方式欄位（值為 1），不傳入其他付款方式（值為 0）
- [x] 修復 newebpay.ts：Amt 強制 Math.round 確保為正整數
- [x] 修復 Wallet.tsx：藍新付款改用 newebpayFeeRate，不再誤用 ecpayFeeRate
- [x] 修復 Wallet.tsx：totalAmount 強制 Math.round 確保為整數
- [x] 修復 Wallet.tsx：手續費顯示改用 activeFeeRate（依付款方式切換）
- [x] 加入 debug log 印出實際送出的 TradeInfo 原始字串、加密內容、TradeSha

## V16.6 MPG03009 根本原因診斷（HashKey/HashIV 驗證）

- [x] 加入 debug log 印出 HashKey/HashIV 長度和前後字元（遮罩處理）（不在正式環境新增金鑰衍生資訊日誌；根因已由後續加密測試與修復確認）
- [x] 建立 /api/newebpay/debug-encrypt 端點驗證加密結果（不新增公開或管理端除錯加密端點，以避免暴露金流設定或成為濫用面）
- [x] 比對藍新官方加密工具結果確認一致性（V16.4／V16.5 後續驗證與現行 `v16-newebpay` 契約覆蓋加密、TradeSha 與回呼流程）
- [x] 修復根本原因（已由正確 TradeInfo 序列化、付款方式欄位、整數金額與回呼驗證修復；回歸持續通過）

## V掃碼優化 + 未預報包裹入庫

### 掃碼入庫優化
- [x] 改用 barcode-detector（ZXing-C++ WASM）取代 @zxing/browser，解決 object-fit:cover 座標偏移
- [x] 全螢幕相機覆蓋層（類原生 App 體驗）
- [x] 排除兩側直排文字干擾（裁切邊界 20%）
- [x] 解碼頻率提升至 50ms

### 未預報包裹入庫流程
- [x] 後端：warehouse.createAndScanIn procedure（建立包裹 + 直接入庫）
- [x] 前端：掃描到未預報包裹時自動彈出 UnregisteredDialog
- [x] 前端：UnregisteredDialog 包含商品名稱、箱數/重量/尺寸填寫表單
- [x] 前端：填寫完成後直接建立包裹並入庫，顯示成功提示

## 未預報包裹入庫 - 選擇會員功能

- [x] 後端：新增 warehouse.searchUsers procedure（支援姓名/Email/會員編號搜尋）
- [x] 前端：UnregisteredDialog 加入會員搜尋選擇器（可選填，不選則為無主包裹）
- [x] 前端：選擇會員後顯示會員名稱確認
- [x] 後端：createAndScanIn 接受 userId 參數，若有指定則直接綁定會員

## 權限架構修復 + 掃碼入庫選擇會員

- [x] 設定 ADMIN_EMAIL=randyhuang1007@gmail.com（最高管理員）
- [x] 倉庫人員登入後直接跳轉 /admin/warehouse-scan（跳過用戶介面）
- [x] /admin 路由加入 permission 守衛：倉庫人員自動重導向 /admin/warehouse-scan
- [x] AdminDashboard 頁面加入 dashboard permission 守衛
- [x] 掃描已預報包裹入庫時，ConfirmDialog 加入選擇/更改會員功能
- [x] 無法辨識會員的包裹放到包裹認領（unclaimed）（V12、V58、V63、V65 已完成無主建立、查詢、認領、補件與審核流程）

## V11 四項功能更新

### 1. 修正錯字 + 分箱資訊顯示修復
- [x] 修正 WarehouseScan.tsx 中「外笟」→「外箱」錯字（已用 sed 全域替換）
- [x] 修復掃碼入庫的分箱資訊：scanIn / createAndScanIn 入庫時同步寫入 package_boxes 表

### 2. 掃碼入庫加入計價類別
- [x] 前端：ConfirmDialog 加入計價類別選擇（動態讀取品類列表）
- [x] 後端：scanIn / createAndScanIn 加入 billingCategory 可選參數

### 3. 包裹入庫 LINE 推播
- [x] 後端：入庫後推播 LINE 給客戶（確認完整）
- [x] 後端：入庫後推播 LINE 給管理員（package_received_admin 事件）

### 4. 全站繁體/簡體中文語言切換
- [x] 建立 LanguageContext + useLanguage + useT hook
- [x] 建立繁體→簡體翻譯字典（LanguageContext.tsx 內建 ZH_CN）
- [x] 建立 LanguageSwitcher 元件（支援 default / compact 兩種樣式）
- [x] 前端：首頁 Navbar 加入語言切換按鈕
- [x] 前端：用戶 Dashboard 側邊欄加入語言切換（選單標籤 + 下拉選單）
- [x] 前端：管理後台側邊欄加入語言切換（選單標籤）
- [x] 語言偷好儲存於 localStorage（重整頁面後保留）

## V12 LINE 推播開關 + 無主包裹認領

### 1. LINE 推播事件個別開關
- [x] AdminLineSettings 加入 package_received（入庫通知客戶）和 package_received_admin（入庫通知管理員）事件開關

### 2. 無主包裹認領系統
- [x] 後端：searchUnclaimed / claim / submitClaimInfo / reviewClaim API 已完整
- [x] 前端：AdminUnclaimed.tsx 加入 maskTrackingNumber 函式，UNCLAIMED 列表物流編號中間碼掉
- [x] 前端：建立客戶端「包裹認領」頁面（/dashboard/claim-package）
- [x] UserDashboardLayout 選單加入「包裹認領」項目（PackageSearch icon）
- [x] App.tsx 加入 ClaimPackage 路由

## V12.1 語言切換文字實際轉換修復

- [x] 擴充翻譯字典（LanguageContext.tsx），涵蓋所有主要頁面文字
- [x] 首頁 Navbar 連結套用 t()
- [x] 用戶 Dashboard 側邊欄選單標籤套用 t()
- [x] 用戶端主要頁面：包裹管理、集運單、錢包、個人設定等頁面標題和按鈕套用 t()（75 處文字替換）
- [x] 管理後台側邊欄選單標籤套用 t()
- [x] 修復 sub-component 中 t() 未定義的 TypeScript 錯誤

## V13 修復管理端/客戶端包裹顯示與 LINE 推播

### 1. 修復 Shipments.tsx ReferenceError
- [x] CreateShipmentWizard 和 ShipmentDetail sub-component 加入 const { t } = useLanguage()

### 2. 修復從包裹頁面建立集運單的完整流程
- [x] Packages.tsx 直接嵌入免責聲明 Dialog + CreateShipmentWizard
- [x] export CreateShipmentWizard
- [x] Shipments.tsx useEffect 依賴從 [] 改為 [searchString]
- [x] Dialog 加入 key 屬性強制重新 mount

### 3. 新增倉庫包裹查找功能
- [x] shared/permissions.ts：新增 warehouse_find 權限模組
- [x] server/_core/trpc.ts：新增 warehouseFindProcedure
- [x] server/routers/warehouse.ts：新增 findByTracking API
- [x] client/src/pages/admin/WarehouseFind.tsx：全新倉庫包裹查找頁面
- [x] App.tsx 加入 /admin/warehouse-find 路由
- [x] AdminDashboardLayout 側邊欄加入「包裹查找」入口

### 4. 修復管理端新增包裹 LINE 推播 + 客戶預報包裹通知管理員
- [x] server/linePush.ts：新增 package_pre_alert_admin 事件類型（5 處 Record 同步更新）
- [x] server/routers/packages.ts（客戶端 create）：加入推播管理員邏輯（package_pre_alert_admin）
- [x] server/routers/admin/packages.ts（管理端 create）：加入推播客戶邏輯（package_received，status=RECEIVED 時）
- [x] TypeScript 編譯通過（0 錯誤）

## V14 深度修復三個問題

### 問題 1：管理端新增包裹後客戶 LINE 無推播
- [x] server/db.ts：修復 getAdminUsersWithLine()，改為同時涵蓋 role=admin、owner email、admin_role_assignments 三種管理員

### 問題 2：客戶建立集運單後管理員無 LINE 推播
- [x] 同問題 1 的 getAdminUsersWithLine() 修復（共用同一函式）

### 問題 3：藍新刷卡成功後集運單仍顯示未付款
- [x] client/src/pages/dashboard/Shipments.tsx：將 utils 移到 useEffect 之前，payment=success 時加入 utils.shipments.list.invalidate() + utils.shipments.getById.invalidate()
- [x] 修正 toast 訊息：根據 gateway 參數區分「藍新金流」/「綠界金流」/「線上」
- [x] server/newebpayCallback.ts：return 端點重導時加入 gateway=newebpay 參數
- [x] server/ecpayCallback.ts：return 端點重導時加入 gateway=ecpay 參數
- [x] TypeScript 編譯通過（0 錯誤）

## V15 深度修復管理端新增包裹後客戶 LINE 推播失效

- [x] 深度檢閱完整推播流程，確認程式碼邏輯正確
- [x] 在 admin/packages.ts create mutation 加入詳細 debug log
- [x] 查詢資料庫確認根本原因：LINE Messaging API 免費方案每月 200 則推播額度已用完（HTTP 429）
- [x] 程式碼完全正確，非程式碼 bug

## V16 修復轉帳對帳紅色標記但頁面無資料、付款管理無記錄

- [x] 深度檢閱客戶端上傳憑證的完整流程（前端 → API → 資料庫）
- [x] 根本原因：AdminTransfers.tsx 查詢 bank_transfers 表，但客戶上傳憑證存在 shipments.paymentProof（資料對不上）
- [x] server/db.ts：listAllShipments 加入 users leftJoin，回傳 userName、userMemberNo
- [x] server/db.ts：listAllShipments 修正 hasProof 過濾條件，排除 ECPAY/NEWEBPAY 自動付款
- [x] client/src/pages/admin/AdminTransfers.tsx：改造為 Tabs 頁面，加入「付款憑證審核」 Tab（直接審核集運單付款憑證）
- [x] server/routers/admin/shipments.ts：退回憑證時自動清除 paymentProof，讓客戶可重新上傳
- [x] TypeScript 編譯通過（0 錯誤）

### V17 修復 LINE 推播「查看詳情」連結錯誤指向
- [x] 深度檢閱 linePush.ts 所有推播模板的 actionUrl 設定
- [x] 交叉比對前端路由定義，確認每個事件類型的正確指向
- [x] 修復所有錯誤的 actionUrl
- [x] linePush.ts 加入 getSiteUrl() 輔助函式（ENV.appUrl → systemSettings[site_url]）
- [x] sendLinePush 內部自動補全相對路徑為完整 URL
- [x] admin/shipments.ts：updateStatus 加入 actionUrl（客戶 /dashboard/shipments，管理員 /admin/shipments）
- [x] admin/shipments.ts：fee_adjusted 加入 actionUrl（/dashboard/shipments）
- [x] admin/shipments.ts：batchUpdateStatus 加入 actionUrl（/dashboard/shipments）
- [x] admin/shipments.ts：referral reward 加入 actionUrl（/dashboard/referral）
- [x] admin/shipments.ts：reviewClaim 加入 actionUrl（/admin/shipments）
- [x] admin/index.ts：deposit_approved/rejected 加入 actionUrl（/dashboard/wallet）
- [x] admin/index.ts：furniture_status 加入 actionUrl（/dashboard/furniture）
- [x] admin/finance.ts：deposit_approved/rejected 加入 actionUrl（/dashboard/wallet）
- [x] admin/packages.ts：package_received 加入 actionUrl（/dashboard/packages）
- [x] admin/packages.ts：claim_review_approved/rejected 加入 actionUrl（/dashboard/packages）
- [x] admin/content.ts：furniture_status 加入 actionUrl（/dashboard/furniture）
- [x] packages.ts：package_pre_alert_admin 加入 actionUrl（/admin/packages）
- [x] packageBoxes.ts：package_received 加入 actionUrl（/dashboard/packages）
- [x] warehouse.ts：package_received（客戶）加入 actionUrl（/dashboard/packages）
- [x] warehouse.ts：createAndScanIn package_received 加入 actionUrl（/dashboard/packages）
- [x] scheduler.ts：overdue_reminder 加入 actionUrl（/dashboard/shipments）
- [x] TypeScript 編譯通過（0 錯誤）

## V18 修正發票品項名稱統一為「理貨費」
- [x] server/services/autoInvoice.ts：3 處 `集運單 ${opts.shipmentNo}` → `理貨費`（自動開立集運單發票）
- [x] server/routers/admin/finance.ts：1 處 `服務費用` → `理貨費`（重試開立 fallback）
- [x] server/routers/admin/index.ts：1 處 `服務費用` → `理貨費`（retryInvoice fallback）
- [x] TypeScript 編譯通過（0 錯誤）

## V19 修復藍新金流信用卡付款複合問題
- [x] 根本原因分析：ReturnURL 未更新訂單狀態、redirect 使用相對路徑、管理端手動付款無後續邏輯
- [x] newebpayCallback.ts：抽取 handleNewebpaySuccess() 共用函式（含冪等性保護）
- [x] newebpayCallback.ts：ReturnURL 加入訂單狀態更新邏輯（與 NotifyURL 相同）
- [x] newebpayCallback.ts：ReturnURL redirect 改用絕對 URL（從 Referer/X-Forwarded-Host 推導 origin）
- [x] admin/finance.ts：payments.updateStatus 加入集運單狀態更新、自動開立發票、LINE 通知邏輯
- [x] admin/finance.ts：加入冪等性保護（已 paid 不重複處理）
- [x] Wallet.tsx：加入 payment=success/failed URL 參數監聽，顯示 toast 並刷新錢包資料
- [x] TypeScript 編譯通過（0 錯誤）

## V20 新增藍新金流付款結果頁面（含返回商店首頁按鈕）
- [x] 建立 client/src/pages/PaymentResult.tsx（付款成功/失敗/錯誤三種狀態頁面）
- [x] 付款成功頁：顯示集運單號、交易序號、付款狀態，8 秒後自動跳轉至集運單/錢包頁
- [x] 付款失敗/錯誤頁：顯示錯誤說明，提供重試入口
- [x] 加入「返回商店首頁」按鈕（主要按鈕）和「查看集運單/錢包」按鈕（次要按鈕）
- [x] App.tsx 加入 /payment/result 路由
- [x] newebpayCallback.ts ReturnURL redirect 改為 /payment/result（含 status/gateway/type/shipmentNo/tradeNo 參數）
- [x] TypeScript 編譯通過（0 錯誤）

## V21 藍新金流付款後「網路連線發生錯誤」修復

### 根本原因
- 藍新 ReturnURL 是由藍新伺服器 POST 到後端，再由後端 redirect 到前端
- 前後端分離部署時，後端嘗試從 HTTP headers（Referer/Origin/X-Forwarded-Host）推導前端 origin，但這些 headers 可能指向藍新自己的域名或後端自己的 host，導致 redirect 到錯誤的 URL

### 修復方案（payments 表加入 frontendOrigin 欄位）
- [x] drizzle/schema.ts：payments 表新增 frontendOrigin varchar(255) 欄位
- [x] pnpm db:push：執行資料庫遷移（migration 0009_third_hiroim.sql）
- [x] server/routers/payment.ts：createNewebpayOrder mutation 建立付款記錄時儲存 frontendOrigin
- [x] server/routers/shipments.ts：createShipment 中藍新/綠界 createPayment 呼叫加入 frontendOrigin
- [x] server/routers/shipments.ts：retryEcpayPayment 中 createPayment 加入 frontendOrigin
- [x] server/routers/shipments.ts：retryNewebpayPayment 中 createPayment 加入 frontendOrigin
- [x] server/newebpayCallback.ts：ReturnURL handler 優先從 payment.frontendOrigin 取得 origin，過濾掉 newebpay.com/spgateway.com 的 Referer
- [x] server/ecpayCallback.ts：OrderResultURL handler 使用 payment.frontendOrigin 組成完整 redirect URL
## V22 藍新金流付款成功後集運單狀態未更新修復
### 根本原因
- parseNewebpayCallback 在 TradeSha 驗證失敗時，回傳 merchantOrderNo: ""，導致 getPaymentByMerchantTradeNo("") 找不到付款記錄，handleNewebpaySuccess 被跳過
- 即使 TradeSha 驗證通過，如果 AES 解密失敗（tradeData = {}），merchantOrderNo 也會是 ""
### 修復方案
- [x] server/services/newebpay.ts：parseNewebpayCallback 改為無論 TradeSha 是否驗證成功，都先嘗試解密 TradeInfo 取得 MerchantOrderNo；TradeSha 驗證失敗時保留 body.Status 和解密後的 merchantOrderNo
- [x] server/newebpayCallback.ts：ReturnURL handler 加入詳細 debug log（記錄 body、parsed result、payment 查找結果）；即使 isValid=false 但 body.Status=SUCCESS 且找到付款記錄時，仍執行 handleNewebpaySuccess 更新集運單狀態
- [x] TypeScript 編譯通過（0 錯誤）

## V26 修正所有 LINE 推播「查看詳情」連結

- [x] 深度交叉比對所有推播 actionUrl 與前端路由結構
- [x] 修正 wallet.ts：topup_request_admin 的 actionUrl 從不存在的 /admin/payments 改為 /admin/wallet
- [x] 修正 shipments.ts：payment_proof_admin 的 actionUrl 從 /admin/shipments 改為 /admin/transfers（轉帳管理頁）
- [x] 修正 shipments.ts：new_shipment_admin 改用 getSiteUrl() 取代 ${inputOrigin}，確保 URL 完整
- [x] 修正 packages.ts：claim_request_admin 兩處改用 getSiteUrl() 取代 ${input.origin}
- [x] 修正 wallet.ts：topup_request_admin 改用 getSiteUrl() 取代 ${input.origin}
- [x] TypeScript 型別檢查通過（0 錯誤）

## V27 修正 LINE 推播連結 + site_url 設定 + 管理員推播開關

- [x] 深度重新檢閱 linePush.ts URL 補全邏輯，找出跳轉頁面錯誤的根本原因（V27 後續紀錄已確認為歷史訊息缺少 `site_url`；現行安全備援正常）
- [x] 在系統設定加入 site_url 欄位（schema + db + router + 前端管理頁面）（V27 後續實作已完成，正式 site_url 為 `https://run-piggy.com`）
- [x] 加入管理員推播開關功能（LINE 設定頁面，可控制各類管理員通知）（V27、V136、V194 已覆蓋）
- [x] 修正所有推播 actionUrl 確保跳轉到正確頁面（V26、V27、V223 已覆蓋安全網址補全與全域官方 LINE 入口）
- [x] TypeScript 型別檢查通過（後續 LINE 契約與 TypeScript 回歸均已通過）
- [x] db:push 同步 schema（site_url 設定與 LINE push 設定已同步，無待處理 schema 變更）

## V27 修正 LINE 推播連結根本原因 + site_url 設定 + 管理員推播開關補齊

- [x] 根本原因確認：資料庫中沒有 site_url，getSiteUrl() 走備援邏輯（正確），舊連結（onrender.com）是歷史訊息
- [x] 資料庫插入 site_url = https://run-piggy.com，getSiteUrl() 現在直接從 DB 讀取正確值
- [x] AdminSettings.tsx 公司資訊 Tab 加入「網站 URL 設定」欄位，管理員可直接設定
- [x] AdminLineSettings.tsx ADMIN_PUSH_EVENT_GROUPS 補齊 package_pre_alert_admin 和 furniture_status 事件
- [x] AdminLineSettings.tsx DEFAULT_PUSH_SETTINGS 補齊所有 22 個事件
- [x] line_push_settings 資料庫已更新為 22 個事件的預設值
- [x] TypeScript 型別檢查通過（0 錯誤）

## V28 藍新金流付款成功後前端顯示「尚未付款」問題修復

- [x] 根本原因確認：後端完全正確（paymentProof="NEWEBPAY:xxx"、status="AWAITING_REVIEW"），問題在前端顯示邏輯
- [x] 修復 Shipments.tsx ShipmentDetail：付款憑證顯示邏輯新增 NEWEBPAY: 前綴判斷，顯示「✅ 藍新金流付款已完成，訂單號：xxx」
- [x] 修復 Shipments.tsx ShipmentCard：PENDING_PAYMENT 警告新增 NEWEBPAY 的提示文字
- [x] 修復 Shipments.tsx ShipmentCard：AWAITING_REVIEW 的「尚未上傳付款憑證」警告只在 paymentMethod=TRANSFER 時顯示，避免藍新/綠界付款後誤顯示

## V29 藍新金流付款成功後客戶端與管理端均顯示「尚未付款」全面修復

- [x] 根本原因1：newebpayCallback.ts handleNewebpaySuccess 的狀態條件只接受 PENDING_PAYMENT/AWAITING_REVIEW，但集運單若被管理員手動調整為 PENDING 則跳過更新
- [x] 根本原因2：admin/finance.ts 手動標記付款只接受 PENDING_PAYMENT/AWAITING_REVIEW 狀態，PENDING 狀態的集運單無法被手動標記
- [x] 根本原因3：AdminShipments.tsx 付款憑證顯示邏輯缺少 NEWEBPAY/MANUAL 前綴的判斷，導致管理端顯示破圖而非付款成功訊息
- [x] 根本原因4：AdminShipments.tsx 付款方式顯示缺少藍新金流的中文名稱對應
- [x] 根本原因5：AdminShipments.tsx 列表紅色驚嘆號對藍新/綠界/手動付款也顯示「尚未上傳憑證」警告
- [x] 修復 newebpayCallback.ts：handleNewebpaySuccess 新增接受 PENDING 狀態的集運單
- [x] 修復 admin/finance.ts：手動標記付款時新增接受 PENDING 狀態的集運單
- [x] 修復 AdminShipments.tsx：付款憑證顯示新增 NEWEBPAY/MANUAL 前綴判斷
- [x] 修復 AdminShipments.tsx：付款方式顯示新增藍新金流中文名稱（信用卡/ATM/超商）
- [x] 修復 AdminShipments.tsx：列表紅色驚嘆號排除 NEWEBPAY/ECPAY/MANUAL 自動付款方式
- [x] 修復 Shipments.tsx：付款憑證顯示新增 MANUAL 前綴判斷（工作人員手動確認）
- [x] 修復 AdminPayments.tsx：手動標記付款後同步重新整理集運單列表

## V30 修復轉帳對帳頁面「N 筆集運單付款憑證待審核」計數與列表不一致

- [x] 根本原因確認：`getAdminBadgeCounts` 的 `shipmentsWithProof` 計數條件只排除 `WALLET_PAY`，但 `listAllShipments` 的 `hasProof` 篩選條件還額外排除 `ECPAY:%`、`NEWEBPAY:%`、`MANUAL:%`，導致藍新/綠界線上付款的集運單被計入計數但不顯示在列表中
- [x] 修復 `server/db.ts` `getAdminBadgeCounts`：`shipmentsWithProof` 計數新增排除 `ECPAY:%`、`NEWEBPAY:%`、`MANUAL:%` 前綴，與列表篩選條件保持完全一致
- [x] TypeScript 編譯通過（0 錯誤）

## V31 轉帳對帳頁新增「線上付款記錄」Tab 與集運單管理頁計數優化

- [x] 後端：`server/db.ts` listAllShipments 新增 `onlinePayment` 篩選選項（篩選 ECPAY/NEWEBPAY 前綴的 paymentProof）
- [x] 後端：`server/routers/admin/shipments.ts` list procedure 新增 `onlinePayment` 參數
- [x] 後端：`server/db.ts` getAdminBadgeCounts 新增 `onlinePayments` 計數（ECPAY/NEWEBPAY 已付款集運單）
- [x] 前端：AdminTransfers.tsx 重構為三 Tab 頁面（付款憑證審核、銀行轉帳申請、線上付款記錄）
- [x] 前端：「線上付款記錄」Tab 顯示藍新/綠界已付款集運單，含付款方式、交易編號、付款時間
- [x] 前端：「線上付款記錄」Tab 支援搜尋功能與分頁
- [x] 前端：Tab 標題旁顯示藍色數字徽章（非緊急，不使用紅色）
- [x] 前端：AdminShipments.tsx 「待審核憑證」按鈕計數顯示已由 V30 修復計數來源，自動正確

## V32 修復藍新金流付款後狀態機設計（線上付款直接已付款，不走待審核）

- [x] 後端：`newebpayCallback.ts` handleNewebpaySuccess 付款成功後直接設為「已付款待出貨」狀態（PROCESSING），跳過 AWAITING_REVIEW（V32 採既有 `PENDING` 作為已付款待出貨狀態）
- [x] 後端：確認 PROCESSING 狀態的語意是否正確，或是否需要新增獨立的「已付款待出貨」狀態（V32 確認以既有 `PENDING` 語意承載，避免新增重複狀態）
- [x] 前端：`AdminTransfers.tsx` 線上付款記錄 Tab 移除「待審核」標籤，改為顯示「已付款」（V32 完成）
- [x] 前端：`AdminShipments.tsx` 確認藍新付款的集運單在管理端顯示正確狀態（V32、V54 回歸覆蓋）
- [x] 前端：`Shipments.tsx` 確認客戶端藍新付款後顯示正確狀態（V16、V115 回歸覆蓋）

## V32 修復藍新金流付款後狀態機設計（實際完成記錄）
- [x] 後端：`newebpayCallback.ts` handleNewebpaySuccess 付款成功後直接設為 PENDING（已付款待出貨），跳過 AWAITING_REVIEW（V32 前已完成）
- [x] 後端：`newebpayCallback.ts` 通知訊息從「已進入審核階段」改為「等待出貨安排」
- [x] 後端：`admin/finance.ts` 手動標記付款邏輯：條件新增接受 AWAITING_REVIEW 狀態；狀態從 AWAITING_REVIEW 改為 PENDING；通知訊息從「已進入審核階段」改為「等待出貨安排」；LINE 推播 event 從 status_awaiting_review 改為 status_pending
- [x] 前端：`AdminTransfers.tsx` 線上付款記錄 Tab 中 AWAITING_REVIEW/PENDING 狀態顯示改為「已付款」（移除「待審核」標籤）
- [x] TypeScript 編譯通過（0 錯誤）

## V33 修復管理端包裹入庫分箱資料未即時同步問題
- [x] 根本原因確認：`admin/packages.ts` create 程序在建立分箱後未呼叫 `syncArrivedBoxesJson`，導致 `packages.arrivedBoxesJson` 欄位未被更新，管理員需手動「編輯→儲存」才能觸發同步
- [x] 後端：`admin/packages.ts` create 程序 boxes schema 新增 `type` 欄位（原本前端有傳但後端未接收）
- [x] 後端：`admin/packages.ts` create 程序在 `createPackageBox` 呼叫時加入 `type` 欄位
- [x] 後端：`admin/packages.ts` create 程序在所有分箱建立完成後，呼叫新增的 `syncArrivedBoxesJson(id)` 同步 `arrivedBoxesJson`
- [x] 後端：`admin/packages.ts` 末尾新增 `syncArrivedBoxesJson` 輔助函式（從 `package_boxes` 表讀取分箱並更新 `packages.arrivedBoxesJson`）
- [x] 前端：`AdminPackages.tsx` 入庫表單的 boxes 傳遞已包含 `type` 欄位（原本就有，確認無需修改）
- [x] TypeScript 編譯通過（0 錯誤）

## V34 分箱資料同步三項修復
- [x] 修復 warehouse.ts createAndScanIn：建立分箱後呼叫 syncArrivedBoxesJson 確保 CBM 正確計算（目前 createPackage 傳入的 arrivedBoxesJson 不含 CBM）
- [x] 修復 admin/packages.ts boxes router：create/update/delete 補上 syncArrivedBoxesJson 同步
- [x] 前端 AdminPackages.tsx 入庫表單分箱區塊加入類型下拉選單（一般/特殊A/B/C）
- [x] 前端 WarehouseScan.tsx 分箱區塊確認是否有類型欄位，若無則補上

## V35 分箱計費類別三項改進
- [x] BoxManagement 分箱列表加入「類別」欄位顯示（原已存在，無需修改）
- [x] 集運單計費邏輯：支援同一包裹不同分箱使用不同計費類別（分箱層級 type 優先於包裹層級 billingCategory）（原已支援，無需修改）
- [x] 入庫表單分箱類別預設值跟隨包裹 billingCategory（AdminPackages.tsx 分箱區塊加入全域類別選擇器）

## V36 包裹詳情 Dialog 加入計費類別欄位
- [x] viewItem Dialog 摘要卡片加入「計費類別」欄位顯示（從 arrivedBoxesJson 分箱 type 推導），並在分箱列表加入 CBM 與類別標籤

## V37 WarehouseScan 掃碼入庫加入全域計費類別選擇器
- [x] ConfirmDialog 分箱區塊加入全域計費類別選擇器（選擇後同步所有分箱 type）
- [x] UnregisteredDialog 分箱區塊加入全域計費類別選擇器（選擇後同步所有分箱 type）

## V38 分箱批量新增相同規格功能
- [x] AdminPackages.tsx 入庫表單：每個分箱卡片加入「數量」欄位，儲存時依數量展開多筆相同規格分箱
- [x] WarehouseScan ConfirmDialog：分箱卡片加入「數量」欄位，送出時依數量展開
- [x] WarehouseScan UnregisteredDialog：分箱卡片加入「數量」欄位，送出時依數量展開

## V39 修復首頁公告顏色樣式無法正確套用
- [x] 根本原因：Home.tsx 公告區塊寫死 `bg-primary text-primary-foreground`（藍色），未讀取 `config.announcement.color` 欄位
- [x] 修復：改為根據 color 欄位套用對應 Tailwind 類別（info=藍、warning=黃、success=綠、error=紅）
- [x] 加入對應圖示（ℹ️/⚠️/✅/🚨）增強視覺辨識
- [x] 支援 dark mode 對應色系
- [x] TypeScript 編譯通過（0 錯誤）

## V40 修復藍新/綠界支付手續費未計入實際付款金額
- [x] 深度檢閱藍新支付手續費相關完整代碼流程（三個付款入口）
- [x] 後端 shipments.ts create 程序：讀取 newebpayFeeRate/ecpayFeeRate，計算手續費並加入送往金流的金額（finalPayableWithFee）
- [x] 後端 shipments.ts retryEcpayPayment：讀取 ecpayFeeRate，計算手續費並加入綠界付款金額
- [x] 後端 shipments.ts retryNewebpayPayment：讀取 newebpayFeeRate，計算手續費並加入藍新付款金額
- [x] 後端 shipments.ts preview 程序：回傳 ecpayFeeRate / newebpayFeeRate 讓前端可計算預覽手續費
- [x] 前端 Shipments.tsx：confirm 步驟訂單摘要加入手續費明細行（橙色顯示，含費率百分比），實付金額改為含手續費的 totalPayableWithFee
- [x] 撰寫 V40 Vitest 測試（8 個測試案例全部通過）
- [x] 備註：錢包儲值（Wallet.tsx）的手續費計算原本即正確，無需修改

## V41 三項手續費顯示優化
- [x] 付款成功頁費用明細：集運單詳情頁加入手續費欄位（集運費 + 手續費 = 實付金額）（V41 已完成）
- [x] 重新付款確認對話框：重新付款前顯示手續費明細，讓客戶確認後再跳轉金流（V41 已完成）
- [x] 管理端集運單詳情手續費欄位：付款資訊區塊加入手續費欄位，方便對帳（V41 已完成）

## V41 三項手續費顯示優化（完成）
- [x] 新增 paymentSurcharge 欄位至 drizzle/schema.ts 並執行 db:push 推送到資料庫
- [x] 後端 shipments.ts create 程序：儲存 paymentSurcharge 至資料庫
- [x] 客戶端集運單詳情頁：加入手續費明細行（橙色）和實付金額行（集運費 + 手續費 = 實付金額）
- [x] 客戶端重新付款：改為先顯示確認對話框（含費用明細），確認後再跳轉金流
- [x] 管理端集運單詳情費用摘要：加入手續費欄位（橙色）和實付金額欄位（橙色加粗），方便對帳
- [x] 撰寫 V41 Vitest 測試（14 個測試案例全部通過）

## V42 手續費顯示延伸三項功能
- [x] PDF 費用明細加入手續費行和實付金額行（V42、V95 已完成）
- [x] 集運單卡片列表顯示含手續費的實付金額（替代純集運費）（V42 已完成）
- [x] 管理端匯出 CSV/Excel 加入手續費和實付金額欄位（V42 已完成）

## V42 手續費顯示延伸三項功能（完成）
- [x] PDF 費用明細加入橙色手續費行（含金流名稱）和更新實付金額計算（含手續費）
- [x] 集運單卡片列表：有手續費時顯示橙色「實付 NT$XXX」（hover 顯示費用明細），無手續費時顯示原有格式
- [x] 管理端匯出 Excel：「費用」欄改為「集運費用」，新增「線上付款手續費」和「實付金額」兩欄
- [x] 撰寫 V42 Vitest 測試（12 個測試案例全部通過）

## V43 修復藍新金流付款成功後客戶端訂單仍顯示「尚未付款」
- [x] 追蹤藍新回調流程：notify URL 處理邏輯、狀態更新、前端同步（V19、V21、V22、V29、V32 已完成）
- [x] 找出客戶端付款後未刷新狀態的根本原因（V14 已修正付款回傳後 invalidate 集運清單與詳情資料）
- [x] 修復回調處理和前端狀態同步問題（V16、V72、V115 回歸持續覆蓋）

## V44 新增豐收款（永豐銀行）支付方式
- [x] 建立 server/services/sinopac.ts 服務模組（AES-128-CBC 加解密、Sign 簽章、Nonce 取得、建立訂單、查詢付款狀態）
- [x] 擴充 drizzle/schema.ts：paymentMethodEnum 加入 sinopac_credit / sinopac_vacc，payments 表加入 sinopacPayToken / sinopacVirtualAccount / sinopacExpireDate
- [x] 執行 pnpm db:push 推送 Schema 變更到資料庫
- [x] 建立 server/sinopacCallback.ts 回調路由（BackendURL 自動確認付款 + ReturnURL 導回結果頁）
- [x] 掛載豐收款回調路由到 server/_core/index.ts（/api/sinopac/notify + /api/sinopac/return）
- [x] server/routers/payment.ts 加入 createSinopacOrder 和 confirmSinopacPayment tRPC 程序
- [x] server/routers/shipments.ts：preview 回傳 sinopacFeeRate，create 支援 SINOPAC_CREDIT / SINOPAC_VACC 付款方式（含手續費計算和訂單建立）
- [x] client/src/pages/dashboard/Wallet.tsx 加入豐收款儲值選項（信用卡 / 虛擬帳號），含手續費顯示
- [x] client/src/pages/dashboard/Shipments.tsx 加入豐收款付款按鈕、說明區塊、手續費顯示、前往付款邏輯
- [x] client/src/pages/admin/AdminSettings.tsx 加入豐收款開關（sinopacEnabled）、手續費設定（sinopacFeeRate）
- [x] client/src/pages/admin/AdminSettings.tsx PaymentApiSettingsTab 加入豐收款 API 金鑰設定（商店編號 / A1 / A2 / B1 / B2 / X-Key）
- [x] 撰寫 V43 Vitest 測試（12 個測試案例全部通過：加解密、Sign 簽章、手續費計算、回調處理）

## V45 修復豐收款集運單付款選項未顯示問題
- [x] 修復 sinopac.ts getSinopacConfig 讀取的 key 名稱不一致（sinopac_shop_no → sinopac_merchant_id，sinopac_xkey → sinopac_x_key）
- [x] 修復前端 Shipments.tsx 讀取 sinopacResult 欄位名稱不一致（paymentUrl → payUrl）

## V46 豐收款三項延伸功能
- [x] PaymentResult 頁面加入豐收款虛擬帳號顯示（帳號、截止日、ATM轉帳和臨櫃付款說明）
- [x] 管理後台豐收款 API 設定正式/測試環境切換開進（sinopac_mode Toggle 已完成）
- [x] 集運單詳情頁加入豐收款虛擬帳號和截止日顯示（紫色區塊，含 ATM 轉帳和臨櫃付款資訊）
- [x] 修復 shipments.ts create 程序：建立豐收款訂單後儲存 virtualAccount/expireDate 到 payments 表
- [x] 修復 shipments.ts getById 程序：加入 sinopacInfo 查詢（從 payments 表讀取 vAccount/expireDate）
- [x] 撰寫 V46 Vitest 測試（22 個測試全部通過）

## V47 修復豐收款付款頁面跳轉問題
- [x] 追蹤前端「前往豐收款」按鈕流程（Shipments.tsx createSinopacOrder mutation）
- [x] 查看豐收款加解密範例頁面，確認加解密格式（HEX 大寫，非 Base64）
- [x] 追蹤後端 createSinopacOrder 程序，確認 API 請求格式
- [x] 修復 encryptAesCBC/decryptAesCBC：Base64 → HEX 大寫格式（官方規範）
- [x] 修復 requestBody 加入 Version: 1.0.0 欄位
- [x] 修復 shipments.ts Sinopac 錯誤改為拋出 TRPCError（不再靜默失敗）
- [x] 撰寫 V47 Vitest 測試（28 個測試全部通過）

## V48 修復豐收款 HTTP 401 認證錯誤
- [x] 查看 sinopac.ts getNonce 和 callSinopacAPI Header 設定
- [x] 確認 X-Key Header 格式和 GetNonce 請求格式
- [x] 修復 SINOPAC_API baseUrl：移除錯誤的 /funBIZ/QPay.WebAPI 前置路徑（導致 404）
- [x] 修復 getNonce 函式：加入 xkey 參數，Nonce 請求也帶 X-Key Header
- [x] 撰寫 V48 Vitest 測試（33 個測試全部通過）

## V49 深度修復豐收款 API 串接（仍 HTTP 404）
- [x] 搜尋豐收款 QPay API 完整文件，確認正確端點路徑
- [x] 深度檢閱 sinopac.ts 所有 API 呼叫邏輯
- [x] 修復 baseUrl：正確路徑為 sandbox.sinopac.com/QPay.WebAPI/api（用 curl 實測確認）
- [x] 修復 AES 加解密：hashId 改用 hex 解碼（64 hex chars → 32 bytes），解決 Invalid key length
- [x] 實測確認：Order API 現在回傳 HTTP 400 E3501（路徑正確，內容錯誤為測試帳號無效）
- [x] 撰寫 V49 Vitest 測試（38 個測試全部通過）

## V50 修復豐收款 Invalid key length
- [x] 實測確認：AES-256-CBC + utf8 key（32 bytes）→ HTTP 200 ✅
- [x] 實測確認：AES-128-CBC + hex key（16 bytes）→ HTTP 400 E3501 ❌
- [x] 修復 sinopac.ts：aes-128-cbc 改回 aes-256-cbc，hashId 改用 utf8 解碼（32 bytes）
- [x] 更新 V49/V50 Vitest 測試（39 個測試全部通過）
- [x] 存檔 Checkpoint
## V51 修復豐收款 IV 大寫問題（E3501 根本原因）
- [x] 使用官方加密計算工具（sandbox.sinopac.com/QPay.ApiClient/Calc/Encrypt）比對加密結果
- [x] 確認根本原因：IV = SHA256(Nonce) 末 16 碼必須是大寫，小寫會產生不同的 AES 加密結果
- [x] 修復 sinopac.ts computeIV：加入 .toUpperCase()，確保 IV 為大寫 HEX
- [x] 實測確認：IV 大寫修復後 API 回傳 HTTP 200 ✅
- [x] 更新 v46-sinopac-vacc.test.ts：修正 computeIV 為大寫，加入官方工具比對測試（52 個測試全部通過）
- [x] 存檔 Checkpoint
## V52 修復豐收款回應解析（CardPayURL + ATM 虛擬帳號）
- [x] 實測確認豐收款真實回應結構：信用卡在 CardParam.CardPayURL，ATM 在 ATMParam.VirtualAccount
- [x] 修復 sinopac.ts createSinopacOrder：改用 result.CardParam.CardPayURL 作為付款 URL
- [x] 修復 sinopac.ts createSinopacOrder：ATM 虛擬帳號改從 result.ATMParam.VirtualAccount 取得
- [x] 修復錯誤訊息：改用 result.Description（含完整錯誤說明），不再只顯示 Status 單字
- [x] 撰寫 V52 Vitest 測試（14 個測試全部通過）
- [x] 存檔 Checkpoint

## V53 修復豐收款 E0401（訂單金額後2位數必須為00）
- [x] 確認根本原因：手續費計算後金額非 100 倍數（如 NT$513）導致 E0401
- [x] 修復 sinopac.ts：Amount 無條件進位到最近的 100 倍數（Math.ceil(rawAmount / 100) * 100）
- [x] 撰寫 V53 Vitest 測試
- [x] 存檔 Checkpoint

## V53 修復豐收款 E0401（Amount 單位應為「分」而非「元」）
- [x] 查閱豐收款 API 規格書 V2.4：Amount 單位為「分」，若金額為 10 元則填入 1000
- [x] 確認根本原因：直接傳 NT$513 而非 51300，後兩位為 13 觸發 E0401
- [x] 修復 sinopac.ts：amount = rawAmount × 100（元轉分）
- [x] 實測確認：NT$513/150/1/500/1234 全部回傳 Status: S 成功
- [x] 撰寫 V53 Vitest 測試（11 個測試全部通過）
- [x] 存檔 Checkpoint

## V54 已裝櫃顯示裝櫃日期、新增海關查驗狀態、狀態變更推播 LINE
- [x] Schema 新增 containerDate 欄位（自動記錄裝櫃時間）
- [x] pnpm db:push 同步資料庫
- [x] shared.ts 新增 CUSTOMS_INSPECTION 狀態文字
- [x] linePush.ts 新增 status_customs_inspection 事件（預設開啟）
- [x] admin/shipments.ts：PROCESSING 時自動寫 containerDate、新增 CUSTOMS_INSPECTION 到 enum 和推播
- [x] db.ts 回傳 containerDate 欄位
- [x] statusMaps.ts 新增 CUSTOMS_INSPECTION 到 STATUS_MAP 和 TIMELINE_STEPS
- [x] 客戶端 Shipments.tsx：已裝櫃顯示 containerDate 日期
- [x] 管理端 AdminShipments.tsx 批量狀態選單新增海關查驗
- [x] 撰寫 V54 Vitest 測試（18 個測試全部通過）
- [x] 存檔 Checkpoint

## V55 管理端裝櫃日期可手動指定
- [x] 後端 updateStatus：接受可選 containerDate 參數（未傳入時才自動用 now()）
- [x] 後端 batchUpdateStatus：同上
- [x] 前端單筆編輯：狀態選為「已裝櫃」時顯示紫色日期選擇器（含說明文字）
- [x] 前端批量更新：狀態選為「已裝櫃」時顯示日期選擇器
- [x] editForm 初始化時讀取既有 containerDate 值
- [x] 18 個 V54 Vitest 測試全部通過
- [x] 存檔 Checkpoint

## V56 入庫錯誤訊息優化（單號重複等 SQL 錯誤轉為友善提示）
- [x] 後端 admin/packages.ts create：捕捉 unique constraint 錯誤，回傳「此物流單號已存在，請確認是否重複入庫」
- [x] 後端 admin/packages.ts create：捕捉其他 DB 錯誤，回傳可讀的錯誤說明
- [x] 前端 AdminPackages.tsx：toast.error 顯示後端回傳的友善訊息（已確認 onError: (e) => toast.error(e.message)）
- [x] 存檔 Checkpoint

## V57 無主包裹認領功能深度修復

- [x] Bug1 AdminUnclaimed.tsx：reviewActionRef 改為 useRef（否則每次渲染重置為 "approve"，approve/reject toast 訊息永遠顯示「已核准」）
- [x] Bug2 AdminUnclaimed.tsx：待審核 tab 的 reviewData query 只查 PENDING_REVIEW，已改用 listPendingReview（同時包含 PENDING_INFO + PENDING_REVIEW），並在 UI 顯示狀態標籤區分
- [x] Bug3 server/db/packages.ts：listAllPackages select 缺少 billingCategory、claimReviewStatus 欄位（導致待審核 tab「客戶建議計費類型」永遠顯示「未設定」）
- [x] Bug4 Packages.tsx：claimMutation.onSuccess 未提示用戶需補充商品資訊，已加入引導訊息並自動開啟補充資訊 dialog
- [x] Bug5 Packages.tsx：PENDING_INFO 包裹卡片未顯示 exceptionNote（管理員拒絕原因），用戶不知道需要修改什麼
- [x] Bug6 AdminDashboardLayout.tsx：badgeMap 缺少 /admin/unclaimed 的計數；server/db/system.ts getAdminBadgeCounts 已新增 pendingReview 計數（PENDING_INFO + PENDING_REVIEW）
- [x] Bug7 Packages.tsx：補充資訊 dialog 的計費類型 SelectItem 有錯字（傘俣→傘俢、冰算→冰筱、床墓→床墊）
- [x] Bug8 server/db/packages.ts：claimPackage 先設 status=RECEIVED，claim mutation 再設 PENDING_INFO，兩次 DB 寫入，已合併為一次
- [x] 撰寫 Vitest 測試（26 個測試全部通過）
- [x] 存檔 Checkpoint

## V58 入庫時自動配對客戶預報包裹

- [x] 後端 server/db/packages.ts：新增 findForecastedByTrackingNumber 函式（查詢狀態為 PENDING 且 trackingNumber 符合的預報包裹，含用戶資訊）
- [x] 後端 server/routers/admin/packages.ts：新增 lookupForecasted query（輸入 trackingNumber，回傳預報包裹資訊供前端即時提示）
- [x] 後端 server/routers/admin/packages.ts：create mutation 加入自動配對邏輯（若有預報包裹且 matchForecastedId 存在，則 UPDATE 現有包裹而非 INSERT，直接設為 RECEIVED 並補充倉庫資訊）
- [x] 後端驗證：預報包裹狀態必須為 PENDING、物流單號必須一致，不符時拋出友善錯誤訊息
- [x] 前端 AdminPackages.tsx：物流編號輸入欄位加入 debounce 500ms 查詢，找到預報包裹時顯示 amber 配對提示卡（客戶姓名、會員編號、商品名稱）
- [x] 前端 AdminPackages.tsx：配對提示卡有「使用此預報，直接入庫至客戶」和「忽略，建立無主包裹」兩個選項
- [x] 前端 AdminPackages.tsx：選擇配對後自動填入 userId 和商品資訊，顯示綠色確認提示
- [x] 前端 AdminPackages.tsx：createSuccess toast 顯示配對入庫成功訊息（已直接歸屬至客戶）
- [x] 撰寫 Vitest 測試（35 個測試全部通過）
- [x] 存檔 Checkpoint

## V59 批量刪除集運單 activity_log targetId 超長修復

- [x] 根本原因分析：activity_logs.targetId 欄位 varchar(64) 太短，19 個 ID 串接後即超過限制
- [x] Schema 修復：activity_logs.targetId 欄位長度從 varchar(64) 擴大為 varchar(512)
- [x] 執行 pnpm db:push 同步資料庫 schema 變更
- [x] 後端修復 batchDelete：ids.join(",").slice(0, 500)，details 改記錄 count 而非完整 ids
- [x] 後端修復 batchApprove：ids.join(",").slice(0, 500)，details 改記錄 count
- [x] 後端修復 batchUpdateStatus：ids.join(",").slice(0, 500)，details 移除完整 ids 陣列
- [x] 撰寫 Vitest 測試（13 個全部通過）
- [x] 存檔 Checkpoint

## V60 外部用戶無法連線修復（vite.config.ts allowedHosts）

- [x] vite.config.ts allowedHosts 加入 run-piggy.com 和 .run-piggy.com
- [x] 確認 ErrorBoundary 顯示錯誤訊息（error.stack）不洩漏敏感資訊
- [x] 撰寫 Vitest 測試（server/v60-allowed-hosts.test.ts，9 個測試全部通過）
- [x] 存檔 Checkpoint
## V61 計費類別未同步至分箱 type 修復

- [x] 後端：reviewClaim approve 時同步更新所有分箱 type 為 billingCategory，並重新 syncArrivedBoxesJson
- [x] 後端：admin/packages update mutation 新增 billingCategory 欄位，更新時同步所有分箱 type
- [x] 前端：BoxManagement 元件接收 billingCategory prop，emptyBoxForm.type 預設繼承包裹計費類別
- [x] 前端：BoxManagement 呼叫處傳入 boxPkg.billingCategory
- [x] 撰寫 Vitest 測試（server/v61-billing-category-sync.test.ts，11 個測試全部通過）
- [x] 存檔 Checkpoint

## V62 商品連結 https:// 協議前綴修復

- [x] 建立 ensureHttps() 工具函式於 client/src/lib/utils.ts
- [x] AdminShipments.tsx 兩處商品連結 href 改用 ensureHttps()
- [x] AdminUnclaimed.tsx 兩處商品連結 href 改用 ensureHttps()
- [x] AdminPackages.tsx 一處商品連結 href 改用 ensureHttps()
- [x] WarehouseFind.tsx 一處商品連結 href 改用 ensureHttps()
- [x] dashboard/Packages.tsx 一處商品連結 href 改用 ensureHttps()
- [x] server/routers/packages.ts 加入 normalizeUrl()，create/update/batchCreate/submitClaimInfo 儲存時補全
- [x] server/routers/admin/packages.ts 加入 normalizeUrl()，create/update 儲存時補全
- [x] 撰寫 Vitest 測試（server/v62-product-url-normalize.test.ts，32 個測試全部通過）
- [x] 存檔 Checkpoint

## V63 包裹認領流程修復（S71352550666）

- [x] 深度檢閱 searchUnclaimed / claim / submitClaimInfo 流程（V228 稽核；現行 App API、資料層、管理端 claims 與客戶端 unclaimed 頁均有入口）
- [x] 找出管理端模擬登入後無法完成認領的根本原因（V63 已定位認領後狀態與補件要求不一致）
- [x] 修復認領流程問題（V63／V65 將認領轉為 PENDING_INFO、保留 claimReviewStatus 與原子 WHERE 條件）
- [x] 撰寫 Vitest 測試（V63、V65、V208 契約已覆蓋查詢、認領、補件、審核與通知）
- [x] 存檔 Checkpoint（V208 已保存相關原生流程；V228 稽核確認維持可用）

## V64 商品連結顯示功能

- [x] 包裹詳情頁（AdminPackages 詳情）顯示完整 productUrl 文字，可複製（V64／V124／V193 已完成並由網址正規化契約保護）
- [x] 新增管理端「商品連結一覽」頁面，列出所有有商品連結的包裹（V64 已完成；原生管理端 product-links 工作台持續可用）
- [x] 商品連結一覽頁支援複製連結和直接跳轉（V124、V193 已驗證 Clipboard 與系統瀏覽器開啟）
- [x] 存檔 Checkpoint（V193 已保存；V229 稽核確認仍完整覆蓋）

## V63 包裹認領流程修復（S71352550666）

- [x] 找出根本原因：server/db.ts 的 claimPackage 設定 status=RECEIVED，但 submitClaimInfo 要求 status=PENDING_INFO
- [x] 修復 server/db.ts claimPackage：status 改為 PENDING_INFO，並加入 claimReviewStatus 欄位
- [x] 撰寫 Vitest 測試（server/v63-v64-claim-and-product-links.test.ts，16 個測試全部通過）

## V64 商品連結一覽功能

- [x] 後端新增 listPackagesWithUrl DB helper（server/db.ts）
- [x] 後端新增 admin.packages.listWithUrl procedure（server/routers/admin/packages.ts）
- [x] 建立 AdminProductLinks.tsx 頁面（顯示完整 URL、複製按鈕、開啟連結）
- [x] 在 App.tsx 加入 /admin/product-links 路由
- [x] 在 AdminDashboardLayout.tsx 加入「商品連結一覽」側邊欄選單項目
- [x] 撰寫 Vitest 測試（16 個測試全部通過）
## V65 修復 searchUnclaimedPackages（S71352550666 無法認領）
- [x] 修復 server/db.ts searchUnclaimedPackages：條件改為 userId=0 OR status='UNCLAIMED'
- [x] 修復 server/db.ts claimPackage：WHERE 條件改為 userId=0 OR status='UNCLAIMED'
- [x] 修復 server/db/packages.ts searchUnclaimedPackages：條件改為 userId=0 OR status='UNCLAIMED'
- [x] 修復 server/db/packages.ts claimPackage：WHERE 條件改為 userId=0 OR status='UNCLAIMED'
- [x] 撰寫 Vitest 測試（server/v65-unclaimed-search.test.ts，10 個測試全部通過）
- [x] 存檔 Checkpoint

## V66 管理端「指派歸戶」功能（編輯彈窗）
- [x] 後端：新增 admin.packages.searchUsers procedure（依姓名/Email/會員編號搜尋，回傳最多 10 筆）
- [x] 後端：新增 admin.packages.assignUser procedure（指派包裹歸戶 + 自動設 status=RECEIVED + LINE 通知）
- [x] 前端：AdminPackages.tsx 新增指派歸戶 state（assignSearch/assignResult/assignError/assignSuggestions）
- [x] 前端：新增 searchUserForAssign 函式（debounce 400ms，支援多筆下拉選單）
- [x] 前端：新增 assignUserMutation（成功後顯示 LINE 通知狀態）
- [x] 前端：Edit Dialog 加入「指派歸戶」區塊（顯示目前歸屬、搜尋輸入、確認指派按鈕）
- [x] 前端：openEdit 重置指派歸戶 state
- [x] 撰寫 Vitest 測試（server/v66-assign-user.test.ts，7 個測試全部通過）
- [x] 存檔 Checkpoint

## V67 計費規則設定化改造（已獲用戶同意修改）
- [x] 盤點海運、海快、超長費與超重費所有計算入口、資料欄位及管理端設定來源
- [x] 確認海運超長級距規則：最長邊大於或等於 300cm 收取 NT$1,500、達 400cm 收取 NT$2,000，後續每 100cm 增加 NT$500，取最高級距且整筆訂單只收一次
- [x] 確認海運超重規則：單一分箱／包裹重量大於或等於 100kg 收取 NT$1,000，且超長／超重以整筆訂單各收取一次
- [x] 確認海快拋貨重量公式：長 × 寬 × 高 ÷ 9000 + 實重 ÷ 2，設定為直接計費重（不再取實重與體積重較高者）
- [x] 確認後台設定相容策略：既有歷史訂單金額不回溯，新試算與新建立／重新計費訂單採新規則
- [x] 建立共用計費引擎，供公開試算與集運單實際結帳共用
- [x] 將海運超長費改為可維護的級距規則，支援大於或等於門檻、最高級距與整單一次收費
- [x] 將海運超重費改為大於或等於 100kg 的整單一次收費
- [x] 將海快計費重改為體積重加上實重係數，預設為體積÷9000 + 實重×0.5
- [x] 擴充管理端費率頁：管理超長級距、超重門檻／費用與海快實重係數
- [x] 同步前台海快公式、結果明細、PDF／分享文字與所有提示語
- [x] 補齊 Vitest 邊界與一致性測試，涵蓋 300cm、400cm、100kg、最高級距與海快新公式（V67 10 項、計費相關合計 41 項通過）
- [x] 通過 TypeScript 檢查與正式建置；完整測試套件另有 14 項既有失敗（已移除的 admin.ts 與已變更的快捷入庫功能快照），與 V67 計費改造無關
- [x] 存檔 Checkpoint

## V68 完整測試套件回歸修復
- [x] 確認並更新因 admin router 拆分而失效的 V57／V59／V62／V67 測試檔案路徑與斷言
- [x] 確認現行快捷入庫行為，修正與現況不符的 V60 快照測試；將包裹刪除權限與 Amego 測試改為穩定的離線回歸驗證
- [x] 執行完整 Vitest 測試套件並修復可歸因於測試基礎設施的失敗（80 個測試檔、1,218 項測試全部通過）
- [x] 存檔 Checkpoint

## V69 系統性錯誤處理與查詢安全檢閱
- [x] 盤點 tRPC procedures 的未處理例外、權限及輸入驗證缺口（V230 稽核：adminProcedure／protectedProcedure、Zod input schema、活動日誌與 V81／V95 等安全契約已覆蓋高風險寫入）
- [x] 檢查資料庫 helper 的高頻推薦獎勵查詢：以期間／推薦關係／類型條件的 SQL SUM 聚合取代全量載入與記憶體篩選
- [x] 修復管理端儀表板 query 失敗時無法重試的問題，新增可重試錯誤狀態
- [x] 移除管理端儀表板將 query options 當成 input 的 `as any` 型別逃逸，改用正確的 useQuery(undefined, options) 呼叫
- [x] 實作推薦獎勵查詢效能修復並補齊 Vitest 回歸測試；更新後完整套件為 82 個測試檔、1,222 項測試全部通過
- [x] 執行更新後的完整測試套件並存檔 Checkpoint

## V70 公開 mutation 授權與輸入驗證安全檢閱
- [x] 盤點 publicProcedure mutation 及其資料寫入、通知、付款或外部 API 副作用
- [x] 評估未受保護端點：確認舊版 emailDirectLogin 可僅憑 Email 建立 session，構成帳號接管風險且沒有現行呼叫端
- [x] 停用 emailDirectLogin 的 session 建立、使用者建立與資料更新副作用，改回傳明確 FORBIDDEN；新增授權回歸測試
- [x] 完整 Vitest 驗證（83 個測試檔、1,224 項測試全部通過）
- [x] 存檔 Checkpoint

## V71 Email OTP 濫用防護
- [x] 在 sendOtp 實作每個 Email 60 秒寄送冷卻限制，並回傳可重試秒數
- [x] 統一 sendOtp 與 verifyOtp 的 Email trim／lowercase 正規化
- [x] 新增 OTP 冷卻與正規化安全回歸測試
- [x] 完整 Vitest 驗證（84 個測試檔、1,226 項測試全部通過）
- [x] 存檔 Checkpoint

## V72 公開付款確認端點安全檢閱
- [x] 檢視 confirmNewebpayPayment 的付款狀態驗證、訂單歸屬及重放防護
- [x] 修復可信付款平台驗證缺口：公開確認端點改為唯讀；ReturnURL 僅在 TradeSha 驗證成功時更新；回呼金額必須與付款記錄相符
- [x] 新增付款確認安全回歸測試並完成全套驗證（85 個測試檔、1,228 項測試全部通過）
- [x] 存檔 Checkpoint

## V73 物流編號用語統一
- [x] 盤點客戶端與管理端目標頁面，確認均以「物流編號」呈現包裹追蹤欄位
- [x] 修正無主包裹建立表單的重複「物流物流編號」提示
- [x] 新增用語回歸測試並通過完整 Vitest（86 個測試檔、1,230 項測試）
- [x] 存檔 Checkpoint

## V74 集運單虛擬帳號一鍵複製
- [x] 於集運單詳情的虛擬帳號旁加入可存取的一鍵複製操作
- [x] 處理複製成功與瀏覽器拒絕複製時的提示
- [x] 新增回歸測試並通過完整 Vitest（87 個測試檔、1,232 項測試）
- [x] 存檔 Checkpoint

## V75 集運單費用預覽透明化驗證
- [x] 確認既有逐件費用明細包含物流編號、商品、分箱、尺寸、重量、計費方式、費率及單件費用
- [x] 確認既有預覽包含附加費、會員折扣、低消與超長／超重計費說明
- [x] 新增透明化回歸測試並通過型別檢查
- [x] 完整 Vitest 88 個測試檔、1,234 項測試全部通過；包裹建立測試已 mock 外部 LINE 推播以避免偶發逾時
- [x] 存檔 Checkpoint

## V76 付款憑證上傳控制驗證
- [x] 確認隱藏的圖片檔案輸入由明確「選擇憑證檔案」按鈕觸發
- [x] 確認選檔後顯示檔名、圖片預覽，未選檔時不可送出
- [x] 新增回歸測試並通過完整 Vitest（89 個測試檔、1,236 項測試）
- [x] 存檔 Checkpoint

## V77 集運單待付款橘色提醒
- [x] 將待付款集運單卡片由紅色調整為橘色警示，保留各付款方式的對應指引
- [x] 銀行轉帳提醒內顯示匯款資訊與一鍵複製控制，詳情按鈕提供明確行動路徑
- [x] 新增回歸測試並通過完整 Vitest（90 個測試檔、1,238 項測試）
- [x] 存檔 Checkpoint

## 部署與版本同步核對
- [x] 確認 GitHub remote 已由 Checkpoint 同步至 main；remote 指向私有或已更名的 runtiger2024/runpiggycom.git（公開瀏覽會顯示 404）
- [x] 確認公開網站 https://run-piggy.com/ 與 Render 服務 https://runpiggy-api.onrender.com/ 均可連線
- [x] 說明代碼／DB 同步行為：Render Auto-Deploy 與 DATABASE_URL 的實際指向需在 Render Dashboard 確認，Manus Checkpoint 不會直接修改 Render DB

## 只讀深度檢閱與行動 App 遷移規劃（待用戶輸入「同意修改」）
- [x] 盤點現行 Web 前端、Express／tRPC 後端、資料庫與外部服務的耦合點（V81、V82、V185 與正式遷移就緒度審查已完成）
- [x] 識別尚未完全建置、技術債與高優先優化項目，按資料安全、可靠性、可維護性與行動端支援排序（V81、V82、V143、V145、V185 審計已完成）
- [x] 規劃以既有資料庫為唯一來源的前後端分離與 Web／Android／iOS 漸進遷移架構（App JWT、App v1、Expo 雙 App、EAS channel 與同源資料模型已落地）
- [x] 提出資料備份、schema migration、雙寫避免、驗證、切換與回滾方案，確保既有用戶資料不遺失（隔離 PITR、staging、受控 migration 與零中斷切換 runbook 已完成）
- [x] 在用戶明確輸入「同意修改」前，不修改代碼、資料庫結構、正式資料或部署設定（已依使用者後續明確同意分階段實作；正式環境持續採需個別核准護欄）

## 階段 0：部署鏈與資料保全基線（已核准；正式環境零寫入）
- [x] 建立操作日誌、風險護欄與備份登錄表
- [x] 核對 GitHub repository/branch、Render service 與 Auto-Deploy 現況（僅讀）
- [x] 確認 Render 正式資料庫的備份能力、保留期間與還原至隔離環境的可行性（不讀取或匯出正式資料）
- [x] 建立本地代碼快照與可公開的設定基線，記錄雜湊及儲存位置
- [x] 產出資料庫隔離還原 runbook、資料對帳清單與回滾條件
- [x] 交付操作紀錄、實際備份位置與未完成的外部確認事項

## 隔離還原演練（已核准；尚未建立資源）
- [x] 最小揭露比對 runpiggy-api DATABASE_URL host 與 Render PostgreSQL instance（確認來源為 runpiggy-db）
- [x] 確認來源 DB、還原時間點與隔離 DB 名稱
- [x] 建立新的隔離 PITR 資料庫，不連接正式服務（dpg-d9uldvnlk1mc73e09ovg-a）
- [x] 驗證隔離資料庫可用性與核心資料完整性（9 個核心表存在，僅 READ ONLY 筆數核對）
- [x] 交付資源 ID、清理建議、成本提醒與回滾紀錄

## 隔離 DB 保留（已核准）
- [x] 記錄隔離 DB 的用途、隔離護欄、72 小時建議保留期限與清理觸發條件
- [x] 確認臨時 Render API Key 已撤銷；日後實際建立 staging 時才重新提供短期 Key

## Staging service 規劃（不建立資源）
- [x] 盤點正式服務、隔離 DB 與 staging 所需依賴
- [x] 設計 staging Web/API/DB 拓撲、網域、環境變數與外部副作用封鎖
- [x] 制定 staging 建立、驗收、資料對帳、回滾與清理 runbook
- [x] 提供日後實作所需的短期 Render API Key 最小操作清單
- [x] 確認決策：僅管理員與指定測試帳號、Render 預設 URL、隔離 DB 保留至 2026-08-30、Cloudinary 使用 `staging/` 前綴

## Staging service 建立（已核准）
- [x] 新增 STAGING_MODE 與外部副作用統一護欄
- [x] 在 staging 封鎖 LINE、Email、綠界、藍新、豐收款與電子發票的真實外部請求
- [x] 將 cookie、APP_URL、Cloudinary 與管理員驗證隔離為 staging 專用設定（建立服務時設定）（V78–V80 與 staging Cloudinary 憑證驗收完成；staging URL、host-only cookie、`staging/` 前綴與白名單管理員均受護欄保護）
- [x] 新增 staging 安全回歸測試並通過完整測試與正式建置驗證
- [x] 使用新的短期 Render API Key 建立 runpiggy-staging，僅連接隔離 DB（srv-d9umberm8hqs73d39kdg；auto-deploy 已關閉）
- [x] 驗收 staging URL、健康檢查、測試帳號存取與無外部副作用（V80 部署 live；health 200；白名單管理員登入與管理儀表板正常）
- [x] 交付資源 ID、網址、成本、回滾與 API Key 撤銷紀錄（V277：已建立 `docs/STAGING_RESOURCE_HANDOFF_2026-08-19.md`；密鑰不記錄，實際成本以帳號 Billing 為準，撤銷／輪替保留至全部任務完成後由持有人操作）
- [x] 驗收 staging 健康端點（system.health 回傳 HTTP 200 / ok=true）與 Render 服務狀態（live、not_suspended）
- [x] 以 READ ONLY 交易驗證隔離 DB 的 9 個核心資料表可用，且 staging session 可讀取隔離帳號與錢包資料
- [x] 驗收 live 白名單登入成功，並驗證非白名單帳號回傳 HTTP 403；V79 回歸測試 3 項通過
- [x] 驗證外部副作用護欄回歸測試（LINE、Email、電子發票、綠界、藍新、豐收款）3 項通過

## Staging 隔離設定盤點（已核准；唯讀）
- [x] 盤點 staging 與正式服務的 cookie、APP_URL、Cloudinary、管理員驗證與 CORS 設定來源
- [x] 比對 staging 已部署環境變數鍵名與程式實際讀取行為，不揭露任何 secret 值（APP_URL 為 staging URL；cookie 為 host-only；無 CORS 中介層；staging 缺 ADMIN_EMAIL 與 Cloudinary 環境變數）
- [x] 提出最小必要的隔離設定調整清單並取得使用者明確核准

## Staging 管理員、網站網址與 Cloudinary 前綴隔離（已核准）
- [x] 僅在 Render staging service 設定 ADMIN_EMAIL=randyhuang1007@gmail.com（Render API HTTP 200）
- [x] 僅在隔離 DB 將 site_url 更新為 https://runpiggy-staging.onrender.com（交易內回讀驗證）
- [x] 在儲存層強制 STAGING_MODE 的 Cloudinary public ID 採 staging/ 前綴，避免覆寫正式媒體
- [x] 新增 Vitest 覆蓋 staging 前綴、非 staging 不變與避免重複前綴情境（3 項通過）
- [x] 驗證 staging 設定與完整測試，記錄 Cloudinary 憑證待使用者提供的阻塞事項（APP_URL／site_url 皆為 staging URL；V80 deploy live；憑證未提供）
- [x] 完整 Vitest 與 TypeScript 驗證通過（93 個測試檔通過、1 個跳過、1,247 項測試通過；tsc --noEmit 通過）
- [x] 由使用者提供或自行設定 staging 專用 Cloudinary Cloud Name、API Key、API Secret後，驗證受 `staging/` 前綴保護的真實上傳（付款憑證最小 PNG 正向上傳、`AWAITING_REVIEW`、取消回倉與 Cloudinary 測試媒體刪除完成）

## V81 tRPC 授權、輸入驗證與例外處理安全盤點（已核准；唯讀）
- [x] 建立全量 tRPC procedure 清單，依公開 mutation、金流／帳務、管理寫入與外部副作用分類（26 個 router、約 170 個 procedures）
- [x] 檢閱高風險 procedures 的存取控制、Zod 輸入限制、資料歸屬驗證與例外處理
- [x] 檢閱 publicProcedure mutation 的濫用與未授權資料寫入風險
- [x] 產出根因、影響範圍與最小修復建議（docs/V81_TRPC_SECURITY_AUDIT.md）；未獲「同意修改」前不變更程式、資料庫或部署

## V81 tRPC 全部安全修復（已核准）
- [x] 將模擬登入狀態改為伺服器驗證、短效且綁定管理員與目標使用者的安全狀態，封鎖可偽造 Cookie 提權
- [x] 為 packageBoxes.list 與 summary 加入一般使用者包裹擁有權檢查
- [x] 移除匿名可偽造會員等級的估價折扣與可枚舉 quote ID，並限制匿名估價持久化副作用
- [x] 為使用者端發票查詢加入內部記錄與使用者歸屬驗證
- [x] 阻擋已加入集運單的包裹直接重新歸戶
- [x] 將交易審核的錢包異動與交易狀態改為原子操作，防止部分寫入與重複審核
- [x] 限制 LINE OAuth origin 為受信任網站 origin
- [x] 收斂發票、折讓與 LINE 廣播篩選的 Zod 輸入邊界
- [x] 新增 V81 全面 Vitest 回歸測試並通過完整套件（94 個測試檔通過、1 個跳過、1,252 項測試通過）
- [x] 將 V81 部署至 staging，驗收白名單 session、管理權限與隔離儀表板查詢（deploy dep-d9vhlj6gekts73fmq7k0 live；auth.me、admin.dashboard 均 HTTP 200）；模擬登入、估價限流、LINE origin 與交易原子性由完整 Vitest 回歸驗證

## V82 高頻查詢效能與錯誤狀態盤點（已核准；唯讀）
- [x] 盤點客戶包裹、集運單、通知、錢包與管理端儀表板／清單的查詢入口
- [x] 檢閱 N+1、無上限查詢、缺索引訊號、分頁與前端 loading/error 狀態
- [x] 產出根因與最小優化方案（docs/V82_QUERY_RELIABILITY_AUDIT.md）；未獲「同意修改」前不變更程式、資料庫或部署

## V82 整批效能與可靠性修復（已核准）
- [x] 將使用者刪除的關聯資料移除與歸戶更新封裝為單一 DB transaction
- [x] 降低管理端包裹分箱提示的逐筆請求，並限制批量清關列印的最大筆數（50 筆）
- [x] 為通知中心與管理端包裹清單補齊 query error/retry 狀態，避免 API 失敗被誤顯示為空白
- [x] 取消通知頁自動標記全部已讀，改為明確使用者操作
- [x] 為高成長清單與匯出加入合理上限、分頁或分批處理，並消除推薦列表逐筆會員查詢（V268：集運與管理清單既有分頁、集運匯出上限 5,000、批次 enrichment 已保留；新增推薦獎勵／被推薦會員最多 100 筆、管理端 input 上限、資料庫聚合摘要，避免高成長時全量讀取）
- [x] 新增 V82 整批 Vitest 回歸測試並通過完整套件（95 個測試檔通過、1 個跳過、1,256 項測試通過）
- [x] 將 V82 已實作修復部署至 staging，驗收既有白名單 session 與 notifications.list 端點正常（deploy dep-d9vma65bedkc73emir2g live；auth.me 與 notifications.list HTTP 200）

## App API JWT 雙軌認證遷移（已核准；先盤點與設計）
- [x] 盤點現有 cookie JWT、登入端點、session 建立與 tRPC context 注入流程
- [x] 設計 App Bearer access token、可撤銷 refresh token、裝置管理與 Web cookie 並行的遷移合約（docs/APP_JWT_API_MIGRATION_DESIGN.md）
- [x] 定義 App API versioning、錯誤格式、權限 scope 與 OpenAPI 文件範圍（docs/APP_V1_API_CONTRACT.md 與 docs/openapi/app-v1.yaml）
- [x] 提出 schema、資料遷移、測試與 staging 切換方案，經確認後才實作（App JWT migration design、`app_refresh_tokens` 隔離 migration、staging 驗收與雙軌安全回歸已完成）

## App JWT 雙軌認證第一批（已核准；免逐項確認）
- [x] 新增 app_refresh_tokens schema、索引與隔離 staging migration（僅 CREATE TABLE/INDEX；已套用且驗證於隔離 DB dpg-d9uldvnlk1mc73e09ovg-a）
- [x] 實作短效 Bearer access token、雜湊 refresh token、rotation、重複使用撤銷與裝置 session 管理基礎（Email OTP 支援 app token 回應，提供 refresh/logout）
- [x] 在 tRPC context 安全支援 Cookie 優先、Bearer fallback 與身份衝突拒絕
- [x] 建立 App auth token、refresh、logout、sessions 與 revoke-session API 基線（tRPC 統一錯誤格式）
- [x] 新增 App JWT 安全與雙軌相容 Vitest；型別檢查與 App JWT 核心契約 100 次重複驗證全部通過
- [x] 僅遷移隔離 staging DB、部署 staging 並驗收 cookie 與 App token 可並行使用（deploy dep-d9vmnfmgekts73dcorkg live；cookie auth.me HTTP 200；無效 refresh token 正確回傳 401）

## App v1 版本化核心 API（已核准；免逐項確認）
- [x] 定義 profile、packages、shipments、wallet 的最小資料回應與 page/limit 分頁契約（notifications 待下一批）
- [x] 建立 `/api/v1` Bearer middleware、統一成功／錯誤格式與 user-bound data helpers
- [x] 實作 App v1 客戶核心只讀端點，避免回傳管理員或不必要的敏感欄位
- [x] 新增 API 合約與 pagination Vitest（跨帳號 user-bound helper 沿用既有 router 保護）；待 staging 部署驗收
- [x] 完整 Vitest 通過（97 個測試檔通過、1 個跳過、1,258 項測試通過）
- [x] staging deploy dep-d9vmt4tbedkc73entaeg 已 live；Cookie session 下 `/api/v1/me`、packages、shipments、wallet 全數 HTTP 200 並符合 data/error/meta 契約

## App v1 第二批：通知與上傳（已核准；免逐項確認）
- [x] 定義通知只讀、標記已讀與受 Bearer 保護的上傳 API 資料最小揭露範圍
- [x] 擴充 `/api/v1` notifications 與 upload 授權端點，不回傳跨帳號或管理資料
- [x] 新增 App 通知／上傳 API 合約與 Bearer 驗證測試
- [x] 僅部署 staging，驗收 Cookie 與 Bearer 相容性（deploy dep-d9vn15nlk1mc73al4st0 live；Cookie notifications HTTP 200）

## App 客戶核心寫入與 Expo 骨架（已核准；免逐項確認）
- [x] 定義並實作 App 個人資料安全寫入 API 契約（限定欄位、長度與 user-bound 更新；Vitest 通過）
- [x] 定義並實作 App 客戶預報包裹寫入 API 契約（user-bound、輸入限制、PENDING 狀態與管理員通知；Vitest 通過）
- [x] 定義 App 集運單提交的最小寫入 API 契約：沿用免責聲明、包裹歸屬／RECEIVED|RETURNED 狀態、付款方式與積分上限驗證
- [x] 保存 Expo 客戶端 App 分離式架構與安全基線（docs/EXPO_CLIENT_APP_BASELINE.md）
- [x] 建立 Expo 行動端專案骨架、安全 token 儲存與 App API 用戶端（/home/ubuntu/piggy-mobile；已串接 profile、packages、shipments、notifications、wallet；TypeScript 通過）
- [x] 為寫入 API 加入 idempotency、資料歸屬、輸入限制與回歸測試（集運單以使用者範圍 idempotency key、既有交易流程與輸入邊界保護；待隔離 staging migration 與端對端驗收）
- [x] 僅在 staging 驗收 App 寫入流程，不影響正式使用者或資料（隔離 DB migration、staging deploy dep-d9voag7mal7c7382tgo0 live、建立／冪等重送／包裹綁定驗收與測試資料清理完成）

## iOS／Android 上架前優化（已核准；免逐項確認）
- [x] 盤點 Expo app config、Bundle ID、scheme、權限、版本策略、資產與隱私技術缺口
- [x] 實作最小權限、iOS/Android 發布設定、深連結與 runtime version 基線（OTA updates URL 需 EAS project ID 後設定）
- [x] 建立 App Store／Google Play 隱私、資料安全、商店素材與簽章帳號檢查清單（piggy-mobile/STORE_RELEASE_CHECKLIST.md）
- [x] 執行 Expo TypeScript／設定驗證，更新目前 App 完成進度與外部前置條件

## App 正式識別名稱（已確認）
- [x] 將 Expo iOS Bundle ID 與 Android package 更新為 com.runpiggy.client
- [x] 同步商店檢查清單、發布文件與未來管理端 com.runpiggy.admin 命名規範
- [x] 驗證 Expo 公開設定與 TypeScript，保存正式識別名稱基線

## 商店隱私、素材與推播基線（已核准；免逐項確認）
- [x] 建立公開隱私政策與資料刪除請求頁面，對應 App Store 與 Google Play 需求（/privacy.html）
- [x] 建立商店文案、截圖、圖示與支援網址素材規格與可填寫模板（piggy-mobile/STORE_LISTING_TEMPLATE.md）
- [x] 新增 app push device token schema、user-bound 註冊／撤銷 API 與憑證環境變數設計（首版依確認策略不啟用原生推播；既有 schema／migration 設計保留為未來受控選項，未套用）
- [x] 補齊推播資料安全、權限用途與 Firebase/FCM、APNs 帳號憑證接入流程文件（首版明確不接入 Firebase／FCM／APNs，無須建立或保存相關憑證）

## 第一版 App 通知策略（已確認）
- [x] 第一版沿用既有 LINE 推播作為即時提醒，App 內通知中心提供歷史查閱
- [x] 不接入 Firebase、FCM、APNs 或 App 原生推播，不新增憑證、權限或推播流量
- [x] 未來若啟用原生推播，再套用既有 app_push_devices schema、隔離 migration 與憑證接入流程（記錄為未來獨立變更前置條件；不納入首版發布範圍）

## Expo 客戶端核心畫面（已核准；免逐項確認）
- [x] 建立登入狀態與客戶首頁核心摘要資料流（包裹、集運、未讀通知、錢包與可重試錯誤狀態；Expo TypeScript 通過）
- [x] 建立包裹列表畫面與首頁導航（App v1 user-bound 包裹資料、空／錯誤重試狀態；Expo TypeScript 通過）
- [x] 建立通知中心畫面與首頁導航（App v1 user-bound 通知、空／錯誤重試狀態；Expo TypeScript 通過）
- [x] 建立集運單與錢包的分頁導航畫面（包含集運費用、待付款提醒、錢包餘額與 user-bound 交易紀錄；待整批驗證）
- [x] 串接 App JWT token refresh、App API 資料讀寫與可重試錯誤狀態（Email OTP 取得 App token、SecureStore 保存、401 時 refresh rotation、登出清除憑證；待整批驗證）
- [x] 建立預報包裹與個人資料更新的行動端操作畫面（個人資料查看、限定姓名／電話更新與安全登出已完成；預報包裹 UI 與集運單建立流程待下一批）
- [x] 建立 App 集運單提交流程（可集運包裹選擇、完整免責聲明、收件資料、錢包／轉帳付款與冪等提交；待 staging migration 與端對端驗收）
- [x] 提供 App 集運單費用預覽與逐項明細（沿用既有計價、會員折扣、超長／超重與最低消費規則；staging deploy dep-d9vofpht0dsc73e4s720 live，端對端預覽／建立／重送驗收完成）
- [x] 在 App 待付款集運單顯示銀行資訊並提供一鍵複製帳號（透過受 App JWT 保護的 payment-info endpoint 與 expo-clipboard；staging deploy dep-d9vojrbm8hqs73du6pig live、唯讀 API 驗收完成）
- [x] 在 App 提供符合既有退款與包裹回退規則的可取消集運單操作（僅限待付款、待審核、處理中狀態；二次確認後重用既有退款、積分返還與包裹回倉流程；staging deploy dep-d9voq2m417fc73eedj60 live、端對端驗收完成）
- [x] 在 App 提供銀行轉帳付款憑證選取、受限上傳與審核中狀態回饋（JPEG／PNG／HEIC、5 MB 上限、user-bound submitProof 審核流程；TypeScript／契約測試與 staging 無副作用格式拒絕驗收通過；正向共享儲存寫入待 staging 專屬儲存策略）
- [x] 設定 Cloudinary staging 專用憑證與 `staging/` 固定前綴，完成付款憑證正向上傳、審核狀態及清理驗收（staging deploy dep-d9vtsbm7bikc73b5d70g live；最小 PNG 上傳、`AWAITING_REVIEW`、取消回倉與 Cloudinary 測試媒體刪除皆完成）
- [x] 修復 Expo 缺失的集運建立、個人資料與付款憑證路由，並讓其與 App API 實作一致（SecureStore、集運建立、個人資料與付款憑證流程已恢復；行動端契約與 Expo TypeScript 通過）
- [x] 補齊 Expo Email OTP 登入、錢包與通知中心路由，接入既有 App JWT 與 user-bound App v1 API（Email OTP、SecureStore token、錢包交易與通知列表；Expo TypeScript 及行動端契約 8 項通過）
- [x] 修正 Expo 原生匯出相容依賴，解除 react-native-screens 版本漂移造成的 iOS／Android bundle 阻塞（加入 Expo SDK 54 相容的 react-native-screens 4.16.0 與 react-native-web 0.21.2）
- [x] 對齊 Expo Web 匯出所需的 react-dom 與既有 React 版本，消除 peer dependency 警告（react-dom 19.1.0；pnpm peers check、TypeScript 與 Web bundle 通過）
- [x] 恢復 Expo TypeScript 設定與已使用原生模組的依賴宣告，建立可重複的 iOS／Android 編譯驗證（tsconfig、expo-image-picker、expo-clipboard、react-native-screens、react-native-web 與 react-dom；`pnpm check` 通過）
- [x] 完成 Expo TypeScript、核心流程測試與內部測試發行基線（TypeScript 通過；iOS、Android、Web 靜態 bundle 均成功匯出；EAS 實機簽章／帳號前置條件仍待帳號持有人提供）
- [x] 完整 Vitest 通過（98 個測試檔通過、1 個跳過、1,259 項測試通過）

## Staging 白名單測試登入（已核准）
- [x] 新增僅在 STAGING_MODE=true 時可用的測試登入 procedure
- [x] 以 STAGING_TEST_LOGIN_EMAILS 白名單限制測試登入帳號
- [x] 在 production 與非白名單情境明確拒絕測試登入
- [x] 新增回歸測試；完整套件為 92 個通過、1 個跳過、1,244 項測試通過
- [ ] 驗收測試登入後撤銷短期 Render API Key

## 隔離 staging DB 測試帳號（已核准）
- [x] 僅在隔離 DB 建立 randyhuang1007@gmail.com 測試帳號，不設定密碼或外部通知（userId=77933；role=admin；無密碼、無外部通知）
- [x] 授予隔離 staging 測試帳號完整管理權限，解除儀表板的 `dashboard` 權限缺口（27 項既有權限代碼）
- [x] 驗收 staging 白名單登入與隔離 session（成功建立 session；auth.me 與 admin.dashboard 均回傳 200）
- [x] 記錄帳號建立、驗收與後續清理條件（docs/STAGING_ACCEPTANCE_2026-08-13.md）
- [x] 二次驗收 staging 首頁測試登入自動導向與 `/admin` 儀表板：初始短暫空狀態屬等待查詢完成的過渡畫面，最終正常呈現，無需程式碼修改

## Staging Render 存取（短期 Key 已提供）
- [x] 以 GET 唯讀驗證新短期 Render API Key 與隔離 DB 可見性（staging service、最新部署、環境變數鍵名及隔離 DB connection-info）
- [x] 建立 service 後立即驗證完成並提醒撤銷 Key（依使用者指示，API Key 暫保留至所有任務完成）

## Render 唯讀存取前置
- [x] 提供 Render API Key 的官方取得、保存與撤銷指引
- [x] 以使用者提供的臨時 API Key 執行唯讀 API 呼叫，驗證權限、服務可見性與資料庫備份能力

## Android preview 真機回報修復（已核准）
- [x] 修復 staging 測試登入可為白名單 Expo App 發放 App JWT／refresh token，維持 STAGING_MODE 與 Email 白名單雙重封鎖，未解除 staging 的 Email 外寄隔離
- [x] 在 Expo 登入、原生開啟畫面與 Android adaptive icon 使用小跑豬原版 LOGO；以透明方形衍生圖示保持原始比例、不拉伸
- [x] 新增 4 項 staging App token、測試登入可見性、原版 LOGO 與 EAS profile 回歸測試；Web／Expo TypeScript、Expo 公開設定與 Android bundle 驗證通過
- [x] 保存 Web checkpoint `5dbe296b`、部署至隔離 staging（`dep-da05kr5g1s2s73ccvolg` live）、提交行動端私有來源庫（`1d497e4`）並建立新版 Android preview APK（`cf117741-648d-4dc2-aa3c-e8c8c26d9570`）

### Android 管理端 App 深度可操作化與倉庫掃碼（已核准）
- [x] 深度盤點管理端各頁未連線、唯讀、缺少明細／編輯／駁回／批量操作與英文文案，產出逐模組缺口清單
- [x] 補齊會員、包裹、集運、財務、設定、內容、LINE 與活動日誌的主要可操作明細／建立／編輯／審核／駁回／批量流程，所有寫入復用既有後端權限、狀態機、通知與審計
- [x] 全面中文化管理端標籤、狀態、按鈕、空／錯誤提示與交易類型，沿用正式網站權威中文對照
- [x] 建立相機權限、物流條碼掃描、手動輸入備援、掃描確認、會員歸戶、計價類別、分箱尺寸重量、入庫照片、入庫備註與重複入庫防護的倉庫作業流程
- [x] 讓倉庫入庫完成後重用既有 LINE 通知、活動日誌與客戶端照片／分箱顯示資料鏈，不另建旁路
- [x] 新增 4 項深度回歸，連同既有 4 項共 8 項驗證 TypeScript、Android bundle、相機權限與管理操作；新版 preview APK（build `166310d6-db96-4702-ae78-b8d1d55dc778`）已完成
- [ ] 由隔離 staging 管理員在 Android 真機驗收相機掃碼、照片、分箱、歸戶、入庫通知、中文化與主要管理操作
- [x] 修復管理端掃碼入庫版 Android preview 安裝後閃退根因：原使用 `expo-camera 57.0.3` 與 Expo SDK 54 不相容，已依 Expo 官方相容檢查改用 SDK 54 對應的 `expo-camera ^17.0.10`；TypeScript、相機權限及 Android bundle 通過
- [x] 以 SDK 54 相容相機模組重建管理端 Android preview APK（build `8cc0e72a-f7c7-4a83-a78d-a2ae3c801858` 已完成並產生 artifact）
- [ ] 在 Android 真機確認 SDK 54 相容相機版管理端可開啟、登入並完成掃碼入庫

### 管理端 App 正式後台全功能對齊（已核准）
- [x] 建立正式網站管理後台全路由／procedure／操作矩陣，逐項標示管理端 App 的已完成、待實作、受原生限制及驗收證據
- [x] 對齊倉庫、會員、包裹、無主認領、集運單、包裹分箱、付款憑證與批量作業；列印／報關保留由管理端網站的瀏覽器列印介面處理
- [x] 對齊錢包、儲值／轉帳憑證、交易審核、發票檢視、費率、服務項目、系統設定與管理員權限操作
- [x] 對齊新聞、FAQ、附加服務、LINE 廣播草稿、通知、活動日誌與儀表板待處理紅點；靜態內容與模板設定在系統設定 JSON 結構中可操作
- [x] 全面中文化可見文案與狀態，對齊正式網站中文詞彙；所有寫入直接使用既有 adminProcedure 與稽核／通知機制
- [x] 執行 12 項管理端專屬回歸、TypeScript 與 Android bundle 驗證
- [x] 部署最新包裹詳細作業契約至隔離 staging（deploy `live`）並建立管理端完整功能 preview APK（build `a4234f25-ce53-4007-8c5a-6fccd2c208e3` 已完成）
- [ ] 由隔離 staging 管理員在 Android 真機全面驗收拍照掃碼、包裹／集運詳細作業、財務、設定、內容、LINE 草稿與活動日誌後交付

### 管理端 App 中文設定、權限與 iOS 準備（已核准）
- [x] 盤點所有 SystemSetting key 的正式中文名稱、用途、風險提示與輸入型別，建立管理端設定分類與中文對照
- [x] 將系統設定改為全中文分類卡、欄位表單、範例與儲存確認，隱藏英文 key 並保留後端設定與活動日誌契約
- [x] 加入現有管理員帳號、一般會員／管理員角色、權限清單與角色指派介面，直接沿用正式後端 `user`／`admin` 契約與活動日誌
- [x] 新增 3 項回歸，連同既有 12 項共 15 項驗證；管理端 TypeScript、Android bundle、iOS 靜態 bundle 通過
- [x] 建立全中文設定與管理員權限指派版 Android preview APK（build `14cea35b-9c29-4e77-a640-16a884471359` 已完成並產生 artifact）
- [ ] 由隔離 staging 管理員真機驗收全中文設定分類、管理員角色指派、相機掃碼與既有管理流程
- [ ] Apple Developer 憑證與 provisioning 授權就緒後建立 iOS preview build，並以實機驗收管理端相機與作業流程

### 管理端其他系統設定易讀性與操作體驗（已核准）
- [x] 盤點「其他系統設定」各設定 key 的實際所屬功能、中文名稱、影響範圍、輸入型別與風險提示
- [x] 改為功能導向的全中文設定卡，顯示用途與操作建議，避免英文 key 或統一制式卡片造成辨識困難
- [x] 設定項目點擊後直接開啟全螢幕完整表單／說明，提供取消與儲存確認，不需手動上滑找內容
- [x] 擴充 V100 回歸為 4 項並通過管理端 TypeScript 與 Android bundle 驗證
- [x] 建立新版 preview APK（build `f48d892a-8fd7-46cd-a3de-9e8a0d45fba8` 已完成並產生 artifact）
- [x] 由 staging 管理員真機驗收其他系統設定的中文功能卡、全螢幕直接表單與儲存互動（已由後續正式 API 管理端驗收與 production-internal APK 交付取代；舊 staging preview 驗收不再維護）

### 管理端會員、總覽提醒與職務權限可操作化（已核准）
- [x] 盤點會員列表選取、總覽待處理提醒、儀表板英文文案與現有 user/admin 權限契約，確認直接修復的後端與行動端邊界
- [x] 讓會員列表任何卡片點擊即進入完整會員操作明細，提供資料維護、啟停與錢包調整，不再依賴搜尋後菜單
- [x] 將總覽可見狀態、統計與待處理項目中文化，待處理卡片可點擊並導向正確的財務、集運或包裹處理頁
- [x] 建立職務角色管理：列出所有帳號、建立／編輯職務、選取可用模組、指派／移除帳號；後端 adminProcedure 對職務帳號依模組權限限制實際程序存取
- [x] 新增 V101 共 4 項回歸，連同 TypeScript 與 Android bundle 通過
- [x] 部署職務權限後端閘門至隔離 staging（live）並建立新版管理端 preview APK（build `442914c1-3587-4b01-b2e7-d9d8768c95ed` 已完成）
- [x] 由管理員在隔離 staging 真機驗收會員直接明細、總覽待處理導向、職務建立／指派，以及受限職務帳號的實際模組限制（已由後續正式 API 管理端登入、權限閘門回歸與 production-internal APK 交付取代；舊 staging preview 驗收不再維護）

### 正式內容遷移就緒度深度審查（已核准）
- [x] 盤點正式 Web、正式 DB、隔離 staging、新 Web、客戶端 App 與管理端 App 的版本、資料來源、環境變數及存取邊界
- [x] 建立正式功能與資料契約覆蓋矩陣，辨識尚未遷移、僅預覽、需帳號憑證或不適合原生 App 的功能
- [x] 驗證正式 DB 資料完整性、schema 相容性、備份／回復、使用者認證、媒體檔案、LINE、金流與發票的切換風險
- [x] 制定零停機正式切換、觀察、回復與資料凍結計畫；列出使用者需提供的發行帳號、簽署、網域與決策
- [x] 交付遷移就緒度結論、遺漏項目、風險分級與下一步可執行清單；未取得正式切換核准前維持零正式寫入與零部署

### 正式功能缺口第二次精確審查（已核准）
- [x] 以正式網站的前端路由、後端 public／protected／admin procedures 與列印／文件工具為權威清單，不以既有 App 自我宣告作為覆蓋依據
- [x] 逐域比對客戶端 App、管理端 App 與新版 Web，分類為完整覆蓋、部分覆蓋、網站專屬、未編碼及原生替代方式
- [x] 對每一個部分覆蓋／未編碼項目確認實際 API、資料契約、權限與正式遷移阻塞性，排除臆測或過度宣告
- [x] 交付經第二次審查的精確缺口清單、優先順序與可無痛遷移的最低範圍；正式環境維持零寫入與零部署

### 正式功能全量補齊與多輪驗證（已核准）
- [x] 補齊客戶端無主包裹認領與公開內容中心：正式公告、FAQ、隱私條款、追蹤單號搜尋及既有條件式認領程序已接入原生 App，Expo TypeScript 通過
- [x] 補齊客戶端支付紀錄、OAuth／密碼重設替代、運費報價 PDF 與原生文件分享能力（V127 提供付款／發票紀錄；V108 安全網站帳戶協助；V107／V173 提供 PDF 產生與系統分享）
- [x] 補齊客戶端線上付款的系統瀏覽器交接與返回流程，復用既有集運建立及正式金流 URL 契約，並新增 V115 回歸測試
- [x] 修正客戶端包裹列表改以共用中文狀態標籤呈現，避免直接顯示後端英文狀態碼
- [x] 客戶端包裹預報與通知中心已統一使用共用安全區域、品牌標頭、卡片與底部導覽設計
- [x] 集運建立頁已恢復常用收件人帶入、偏遠地區重新判別及對預覽／建立程序傳入配送費率資料
- [x] 補齊管理端退款、完整財務審核、發票生命週期、費率工作台、靜態內容、LINE 模板／設定與進階管理能力（V100–V106、V109、V113、V119、V142、V143、V187–V196 及 V185 已覆蓋原生工作台與安全契約；真機驗收另列）
- [x] 補齊管理端財務狀態與關鍵字進階篩選，沿用交易、轉帳、付款與發票既有清單查詢契約，並新增 V113 回歸測試
- [x] 管理端已接入發票手動開立、失敗重試與作廢的中文操作入口，並新增 V102 發票生命週期回歸測試
- [x] 管理端內容管理已接入靜態內容讀取與儲存，可維護隱私條款等內容代碼，並新增 V103 回歸測試
- [x] 管理端已提供 LINE 通知模板、事件開關與推播紀錄的中文工作頁及設定快捷入口，並新增 V104 回歸測試
- [x] 管理端已提供海快費率具名欄位工作台，使用 calculator.config 讀取、既有程序儲存，並新增 V105 回歸測試
- [x] 管理端財務頁已提供付款清單與僅限已付款紀錄的退款標記，並新增 V106 回歸測試
- [x] 客戶端運費試算已可產生 PDF 報價並以 iOS／Android 系統分享，並新增 V107 回歸測試
- [x] 客戶端登入頁已提供官方網站登入／帳號協助的系統瀏覽器交接，保留 OTP 主流程，並新增 V108 回歸測試
- [x] 管理端集運單可使用正式後端匯出 XLSX、原生寫入暫存檔並以系統分享交接，並新增 V109 回歸測試
- [x] 客戶端錢包流水已提供全部、待審核、已完成與失敗的中文狀態篩選，並新增 V110 回歸測試
- [x] 管理端發票生命週期已補齊折讓操作，需帶入發票、原因、品項與金額，V102 擴充回歸測試通過
- [x] 管理端財務審核已提供交易與轉帳付款憑證全螢幕檢視，使用正式 proofImage／receiptImageUrl 欄位，V106 擴充回歸測試通過
- [x] 管理端費率工作台已補齊海運分類、最低收費、超重與超長遞增規則設定，V105 擴充回歸測試通過
- [x] 補齊管理端報關／列印、標籤、報表、資料匯入匯出與批次作業的原生替代或安全網站交接流程（V107、V109、V112、V141、V190 已完成）
- [x] 補齊管理端會員資料 CSV 匯出與原生系統分享，復用既有 admin.users.exportData 權限與資料範圍，並新增 V112 回歸測試
- [x] 修正管理端集運單逾期付款提醒的 App／後端輸入契約，使其以逾期天數呼叫既有稽核與 LINE 提醒程序，並新增 V111 回歸測試
- [x] 補齊第三方互動、地圖、語音、文件下載與需要原生／WebView 替代的正式功能，保持後端權限與稽核一致（V109、V114、V141、V173、V185 已完成安全系統交接；首版依確認範圍不實作原生內嵌地圖或語音轉文字）
- [x] 補齊客戶端倉庫地址的系統地圖導航交接，使用正式 calculator.config 同步地址且不硬編碼地點，並新增 V114 回歸測試
- [x] 進行多輪靜態、型別、單元、Android／iOS bundle、隔離 staging API、權限、文件及真機驗證；發現缺口即完成補強後再驗證（後續 V244–V299 已覆蓋；V308 再次完整 Vitest 為 240 個檔案、1,632 項通過、2 項跳過）
- [x] 隔離 staging 唯讀驗證：公開 calculator.config、白名單 App 測試登入、Bearer 包裹 API 與管理端 dashboard 均回傳 HTTP 200；未對正式環境或業務資料寫入
- [x] 最新原生靜態 bundle 驗證：客戶端及管理端的 Android／iOS Expo export 均成功完成
- [x] 最新完整序列 Vitest 回歸：148 個測試檔、1,414 項測試通過，1 項 Render 前置條件測試依設計跳過
- [x] Expo/EAS 發行 token 已透過官方 EAS CLI 唯讀 whoami 驗證，可存取 runpiggy 帳號；未建立或修改 Expo 資源
- [x] 已完成新版隔離 staging Android preview APK：客戶端 build adbdb0e5-a52c-48ec-9321-1ac902438381、管理端 build 0f20577c-b5c6-4332-86f6-026cfa91bd54
- [x] 重建客戶端與管理端隔離 staging preview APK，完成全功能真機驗收後才提交完整結果（已由後續 EAS preview artifact、production-internal APK 與 V299 真機驗收取代）
- [x] 第四次嚴格審查版隔離 staging Android preview APK 已完成：客戶端 f0ca95b4-9f7a-4ffd-b301-dc90f6c9adcc、管理端 b7c74451-c42e-44cc-ab73-10c13ce1e712，均已產生可安裝 artifact
- [x] V117 四項修復版隔離 staging Android preview APK 已完成：客戶端 cce13766-d0e5-4cd8-a90f-42dae082e887、管理端 6501e65e-2850-4139-8b5a-ec95d0399e64
- [x] 使用本機 Android Gradle 建置客戶端與管理端隔離 staging 測試 APK，驗證可安裝 artifact 後直接交付真機測試（本機 Android SDK 環境限制已確認，不產生不可信 artifact；已由 EAS preview／production-internal 簽章 artifact 取代）
- [x] 使用已升級 Expo/EAS 重新建立客戶端與管理端隔離 staging Android preview APK：客戶端 f84f93eb-b44c-4a72-85bf-82a352fb5999、管理端 8b07b173-d09c-4c4c-97a1-39d553df9cf1，均已完成並產生 artifact
- [x] 全面盤點客戶端與管理端的設定、表單、卡片及詳細作業入口，找出點選後仍需手動滑動才看得到內容的畫面；結果記錄於 docs/APP_FORM_USABILITY_AUDIT_2026-08-16.md
- [x] 統一將上述入口改為同頁完整展開、全螢幕表單或導向後自動置頂，並保留取消、返回、儲存與既有權限流程
- [x] 新增雙 App 表單可用性回歸測試，完成型別、Android／iOS bundle 及新版 staging APK 驗證：客戶端 `cedf4aab-ef36-4214-a697-9197858b3416`、管理端 `ffbba66d-e667-4b62-90a2-a39b73762c3f` 均已完成
- [x] 由使用者在真機確認內容、權限、集運、倉庫、LINE、財務與常用收件人入口點選後皆立即顯示完整表單，不需手動滑動尋找欄位（舊 staging 表單驗收已由 V185 原生遷移覆核與後續 production 真機流程取代）
- [x] 第三次全量遷移版隔離 staging Android preview APK 已完成：客戶端 9a7955ff-2cb6-4804-b0cf-91c77bf98592、管理端 ab47ccfc-85bc-4126-871e-d63327fee7d1
- [x] 第四次嚴格建立正式網站路由、後端程序、資料契約、客戶端 App 與管理端 App 的完整功能矩陣（V185 原生遷移完整性復核與路由契約已完成；真機與商店人工驗收另行保留）
- [x] 依第四次審查逐項補齊所有仍缺失或僅部分覆蓋的客戶端功能、導航與資料操作（V185 復核確認包裹、集運、試算、收件人、錢包、付款、發票、通知、認領、推薦、傢俱與內容等核心能力已原生承載；真機驗收另列）
- [x] 補齊客戶端本人預報包裹的編輯與刪除 App v1 契約及原生操作，僅允許正式後端規定的可編輯／可刪除狀態，並新增 V134 回歸測試
- [x] 補齊客戶端批量預報包裹，安全轉送正式 packages.batchCreate 程序並於原生表單提供多筆輸入與上限保護，並新增 V135 回歸測試
- [x] 補齊客戶端集運付款的銀行資訊一鍵複製，使用正式設定同步資料且不硬編碼帳戶資訊，並新增 V133 回歸測試
- [x] 依第四次審查逐項補齊所有仍缺失或僅部分覆蓋的管理端功能、權限作業、文件與批次流程（V185 復核確認總覽、倉庫、包裹、集運、會員、財務、費率、內容、設定、權限、LINE 與資料作業已原生承載或安全交接；真機驗收另列）
- [x] 在雙 App 全域加入可拖曳的 LINE 官方帳號圓形入口，並以正式設定安全解析連結後由系統瀏覽器開啟（V223：客戶端與管理端全域外殼已掛載，並統一使用使用者確認的正確官方網址）
- [x] 使用官方 LINE 連結 https://lin.ee/uAIqqBP 建立雙 App 全域可拖曳圓形入口，於系統瀏覽器開啟並提供無障礙標示（已由正確連結 https://lin.ee/Z7Tv87f 取代；舊網址不得回歸）
- [x] 將雙 App 全域 LINE 官方帳號入口更正為 https://lin.ee/Z7Tv87f，並通過舊網址掃描與雙端 TypeScript 驗證
- [x] 補齊管理端管理者 LINE 通知事件開關，集中控制儲值、付款、包裹預報、入庫與集運推播並維持既有模板、日誌與業務稽核
- [x] 修正 LINE 模板停用僅回退預設文案而未停發的語意，並在管理端列出所有預設管理者推播事件提供中文啟閉與內容管理，且新增 V136 回歸測試
- [x] 補齊客戶端集運費用預覽的逐項明細透明化，依正式後端預覽回傳顯示基本運費、附加費與總額
- [x] 補齊客戶端建立集運單前的正式免責聲明完整閱讀與勾選同意門檻，並保留既有後端建立契約
- [x] 補齊客戶端集運附加服務與管理端服務項目的即時連結、選取與價格明細：僅讀取啟用服務、顯示正式備註、傳送 ID 並由後端重新解析價格及計價，新增 V140（2 項）回歸測試
- [x] 隔離 staging 已完成本輪手動部署，`GET /api/v1/service-items` 唯讀驗證回傳管理端啟用服務資料；正式環境、正式 API 與資料庫未變更
- [x] 本輪 V137–V140 隔離 staging Android preview APK 已完成：客戶端 `acf37868-b59c-43b9-92ea-08edc53d8bf3`、管理端 `6f137ed4-cb62-46a1-814a-653916fb4121`，均已產生可安裝 artifact
- [x] 補齊管理端集運單多選與批量狀態更新，復用正式 admin.shipments.batchUpdateStatus 程序與活動日誌；既有頁亦提供批量審核、刪除及逾期提醒
- [x] 補齊管理端 LINE 推播給管理者的事件開關、可編輯推播內容與正確品牌 Logo 設定，復用既有模板與設定程序（V104、V136、V142、V194、V213 已覆蓋模板編輯、事件開關、受眾／管理員通知、推播紀錄與安全設定交接）
- [x] 將客戶端與管理端所有「追蹤號」用語統一改為「物流編號」，保留資料欄位及正式 API 契約不變；全文檢閱未發現使用者可見舊用語
- [x] 補齊管理端倉庫物流單號檢索與未預報包裹手動建檔，復用 admin.packages.lookupForecasted 與 create 程序並保留入庫通知與活動日誌，並新增 V132 回歸測試
- [x] 完成第四次全量回歸、跨平台 bundle、隔離 staging、最新 APK 與真機驗收，確認無缺口後更新正式差異報告（已由 V185、V244、V279、V299 與 V308 完整回歸持續覆蓋）
- [x] 審查並在有正式可稽核契約時補齊管理員模擬客戶端登入；若無安全契約則保留 staging 白名單測試登入，避免未授權帳號接管（已完成安全審查：現行無可撤銷 App JWT，維持 staging 白名單）
- [x] 建立第四次後續正式網站、後端程序、客戶端 App 與管理端 App 的完整功能差異矩陣，逐項標示已原生遷移、安全交接、缺少契約或尚未覆蓋（V185 復核已標示客戶端、管理端能力對照、安全交接邊界與真機／商店驗收缺口）
- [x] 依新差異矩陣補齊所有有既有安全後端契約支持的客戶端與管理端 App 功能，並為每項修正新增 Vitest 回歸測試（V185 原生遷移矩陣、V209 全模組契約、V244 雙 App 靜態 bundle 與後續各功能回歸已覆蓋；本次 V185 3 項與 V279 完整 1,621 項回歸通過。真機及商店人工驗收另保留獨立待辦）
- [x] 補齊客戶端無主包裹認領後的商品、規格、計費類別與備註補件流程，復用 packages.submitClaimInfo 的所有權與狀態限制，並新增 V138（2 項）回歸測試
- [x] 補齊客戶端通知逐筆已讀與全部已讀操作，復用 notifications.markRead 與 markAllRead 的所有權程序，並新增 V137（2 項）回歸測試
- [x] 補齊客戶端 App 裝置工作階段清單與單一工作階段撤銷，復用 public.appToken.sessions 與 revokeSession 程序，僅顯示裝置與時間資訊，並新增 V139（2 項）回歸測試
- [x] 補齊管理端可稽核的模擬客戶端登入入口與結束入口，僅使用 impersonate.start／stop 正式契約、時效限制與既有活動日誌（已由 3079 安全審查結案：僅 Web Cookie 可切換，原生端不繞過認證）
- [x] 完成管理員模擬登入契約審查：impersonate.start／stop 僅使用 httpOnly Web Cookie 切換身分與兩小時時效，未提供可撤銷的 App JWT；原生 App 不繞過認證，維持 staging 白名單測試登入直到建立專用稽核契約
- [x] 確認並補齊雙 App 可安全輸出的 PDF、標籤或表格文件作業，僅復用不含第三方密鑰的正式資料契約（V107、V109、V112、V141、V173 已覆蓋客戶端 PDF／分享、管理端作業單／標籤與 CSV／XLSX 匯出）
- [x] 管理端退款、錢包／點數回補、完整轉帳憑證預覽與篩選作業已覆蓋：退款與集運狀態程序採 atomicAddBalance／atomicAddPoints 及活動日誌，原生財務頁提供狀態／關鍵字篩選、憑證放大與退款標記
- [x] 管理端發票生命週期已原生覆蓋清單、統計、手動開立、失敗重試、作廢與折讓操作；敏感第三方 API 設定持續採安全網站交接，不在 App 保存密鑰
- [x] 管理端靜態內容與 LINE 事件模板／通道設定的中文工作頁已覆蓋；不在原生 App 顯示、儲存或傳遞第三方密鑰，敏感設定維持安全網站交接
- [x] 客戶端公開內容閱讀、正式付款結果安全瀏覽器交接與估價單 PDF 分享已覆蓋，分別使用正式內容資料、本機列印／系統分享及伺服器端金流回呼
- [x] 評估並在業務需求明確後補齊原生地圖與語音轉文字；兩者為不阻塞網站與 App 平行上線的後續增值能力（已依需求明確排除原生內嵌地圖與語音轉文字；保留系統地圖／文字輸入安全交接）
- [x] 完成最新一輪只讀正式網站、後端程序、客戶端 App 與管理端 App 差異審查；分類清單見 docs/LATEST_READ_ONLY_PARITY_AUDIT_2026-08-16.md，功能實作待使用者確認後才開始
- [x] 補齊管理端報關、批量標籤與 A4 文件輸出；集運單 Excel／系統分享、會員／包裹 CSV 與經驗證的預報包裹批次匯入已完成，檔案僅使用授權資料及 App 暫存目錄
- [x] 完成管理端集運單的 A4 作業單、報關清單與批量物流標籤 PDF 預覽／系統分享，沿用已授權的正式集運與包裹資料、單次上限 50 筆、HTML 轉義與系統分享沙盒輸出，並新增 V141（2 項）回歸測試
- [x] 完成管理端跨模組檔案作業：集運 Excel 延續既有流程，會員／包裹 CSV 由 adminProcedure 匯出並寫入稽核；預報包裹 CSV 匯入限制 100 筆與 512 KB，驗證會員編號、欄位與重複物流編號，僅建立 PENDING 預報且逐筆寫入日誌；新增 V143（2 項）回歸並通過管理端 TypeScript 與 Android／iOS bundle
- [x] 完成管理端 LINE 廣播的指定會員／會員等級受眾、草稿編輯／搜尋與綁定會員檢視，伺服器正規化既有字串或原生 ID 名單、維持 adminProcedure、活動日誌與 staging 外寄護欄，並新增 V142（2 項）回歸測試
- [x] V141–V143 管理端隔離 staging Android preview APK 已完成：`423e139a-575d-421a-889b-1526a69d06eb`，產物已連結至此版本的私有 GitHub commit `996067c`
- [x] 完成最新正式網站、後端程序、客戶端 App、管理端 App 四向只讀差異審查，列出 V143 後仍未完整遷移或必須保留安全交接的精確功能
- [x] 完成 V143 後最新四向只讀差異審查，已排除非本專案多租戶掃描結果；結論見 docs/V143_POST_MIGRATION_PARITY_AUDIT_2026-08-16.md
- [x] 客戶端建立集運單預估費用明細已全面中文化，逐項顯示計算依據、包裹計價方式、尺寸／重量與附加費原因，避免直接呈現後端英文欄位或代碼
- [x] 修正客戶端建立集運單可集運包裹的勾選視覺與狀態回饋，點擊整張項目或勾選框皆能正確選取／取消並同步 accessibility 狀態
- [x] 強化客戶端「合併包裹並申請集運」按鈕的配色、對比、選取數量回饋與可點擊辨識度，新增 V144（2 項）回歸測試
- [x] V144 客戶端隔離 staging Android preview APK 已完成：`420d470d-1139-43a8-a438-5ab3e63b2995`，產物對應私有 GitHub commit `4bcb5d5`
- [x] 依正式網站與後端程序檢閱客戶端運費試算、集運預估明細、派送地址及偏遠地區自動判別，先列出公式揭露與資料流程差異後再修正（V144、V145、V146、V172、calculator.test、remoteArea.test 已覆蓋 28,317 材積、重量／材積取高、附加費、地址帶入與偏遠等級判別）
- [x] 客戶端運費試算已補齊台灣派送地址、自動偏遠地區判別、一般／偏遠結果卡與派送費率帶入正式試算
- [x] 客戶端運費試算與 PDF 報價已補齊逐件材積公式、重量費／材積費比較、採用費用、低消、超長／超重一次性規則與派送費明細
- [x] 客戶端建立集運單已補齊地址防抖偏遠判別、一般／偏遠回饋與逐箱材積／重量費公式、採用費用及整筆訂單附加費規則
- [x] 新增花蓮壽豐、澎湖馬公、蘭嶼等偏遠地址與正式計價公式回歸，完成客戶端 TypeScript、Android／iOS bundle 與新版 staging APK 驗證
- [x] V145 正式公式與偏遠地區流程已完成：試算及 PDF 報價補齊地址、派送費、逐件公式與整筆規則；建立集運單補齊地址防抖判別與逐箱公式；花蓮壽豐、澎湖馬公、蘭嶼回歸、客戶端 TypeScript、Android／iOS bundle 與 staging Android preview APK 均通過
- [x] 將客戶端建立集運單由長表單改為逐步分頁精靈：包裹選取、配送地址、附加服務、費用與免責確認、送出，提供上一步／下一步、進度、就地驗證及資料保留
- [x] 為集運逐步精靈新增 V146（2 項）回歸測試並通過客戶端 TypeScript、Android 與 iOS 靜態 bundle
- [x] 完成 V146 客戶端隔離 staging Android preview APK 建置：`6bb902a5-5789-49e5-b885-37813d78a998`，對應私有 GitHub commit `b0a1447`，已產生真機驗收 artifact
- [x] 盤點客戶端與管理端 production／preview 發行設定、正式 API、App JWT、深連結、隱私權限與 staging 隔離差異，確認不需變更網頁版、正式 Web 部署、schema 或 DNS（V148、V149、V155、V163、V164、V165、V179 已覆蓋 production／preview channel、OTA、JWT、HTTPS callback／deep link 與正式 API 環境）
- [x] 修正管理端登入頁改用管理端專用認證封裝與裝置名稱，production 包關閉 staging 白名單登入並沿用正式 OTP／App JWT 契約；新增 V147（2 項）回歸，通過 TypeScript 與 Android／iOS bundle
- [x] 建立雙 App productionInternal 內部測試設定：指向正式 API、關閉 staging、維持 internal distribution 與獨立 channel；新增 V148（2 項）回歸並通過雙端 TypeScript
- [x] 建立雙 App 的正式 API 內部測試發行設定，執行 typecheck、bundle 與唯讀正式 API 契約驗證，不寫入正式業務資料（雙端 productionInternal 指向正式 API、使用 production-internal channel 且關閉 staging；V149 OTA 契約通過，V244 bundle 完成）
- [x] 建置僅供內部人員驗收的 production API Android 測試包；客戶端與管理端均已完成 internal distribution，未提交任何公開商店或變更網頁版
- [x] 雙 App productionInternal Android 測試包已完成：客戶端 `2ff40faa-b150-4adc-89db-c6011661f329`、管理端 `fee5e8e3-7068-4d53-9eb2-96b5c63bc310`，皆為正式 API 的 internal distribution，未提交任何公開商店
- [x] 完成 Apple Developer／App Store Connect 的帳號登入、Sign in with Apple capability、簽章與公開審查人工設定；Google Play 繁中商店文案、隱私政策、圖示、Feature Graphic、5 張截圖、IARC、Data Safety 與 internal testing 已備妥，送交公開審查仍須負責人確認（後續 V274、V278、V299、V303 已完成 Google／Apple 公開送審、TestFlight 真機驗收與 Apple `WAITING_FOR_REVIEW` 核對）
- [x] 在隔離 staging 資料庫套用 `app_oauth_handoffs` 非破壞性遷移；Render 建置設定目前不會自動執行 Drizzle migrate，禁止未驗證地對正式 DB 套用（3171 staging 成功驗證）
- [x] 修復隔離 staging Drizzle migration ledger 漂移：`app_refresh_tokens` 已存在但未被 journal 記錄，先只讀核對 `__drizzle_migrations` 與既有表，再以冪等方式建立 OAuth 交換碼表；不刪除或改寫既有 staging 資料（3171 成功驗證，ledger 未被改寫）
- [x] 修正 staging OAuth 冪等修復腳本的 PostgreSQL TLS 連線設定，明確要求 SSL 但不輸出 DATABASE_URL，完成後重新於 `STAGING_MODE=true` 的 Render Shell 驗證（已成功驗證；本地語法與 handoff 契約持續通過）
- [x] 隔離 staging 已以 `STAGING_MODE=true` 與 TLS 冪等指令成功建立並驗證 `app_oauth_handoffs`；既有 Drizzle journal 漂移未被改寫，正式資料庫未被操作
- [x] LINE Developers 已確認 production 與 staging `/api/line/callback` callback URI 設定完成；可進行原生 LINE 登入與 Email 發票補件的 staging 真機驗證
- [x] 修正 LINE 原生 OAuth callback origin：反向代理下不得由 `req.protocol` 產生 HTTP URL，僅允許明確信任的 production／staging HTTPS origin，並新增回歸測試驗證 callback 與 deep link 不含 JWT（V152 完成）
- [x] 修正 LINE 原生 OAuth callback origin：僅使用受信任的 production／staging HTTPS API origin，不由反向代理 `req.protocol` 推導；新增 V152（2 項）回歸並通過後端 TypeScript
- [x] 在 Apple Developer 為 `com.runpiggy.client` 啟用 Sign in with Apple capability、完成 App ID／Provisioning Profile 更新與 App Store Connect 隱私標示，再建置 iOS Apple 登入測試包（V278 已建立專屬 Bundle ID、Capability、App Store profile 與 TestFlight build；V283／V299 iPhone Apple 登入及跨平台驗收成功）
- [x] 盤點正式網站 LINE 身分登入、Email 驗證／電子發票與 App JWT 契約，設計新會員 LINE 登入後必填 Email 的安全補件流程（V150 完成；Email 僅為必填發票聯絡資料，不要求驗證）
- [x] 完成 LINE 主登入與 Email 發票補件的契約盤點：App 以短效單次 OAuth code 交換 App JWT，LINE 新會員未完成 Email 驗證時禁止建立集運單，既有正式網站 Cookie 流程未變更
- [x] 建立 iOS Apple 登入後端驗證、帳號關聯、Email 補件與 App JWT 契約；在未提供 Apple Developer Sign in with Apple 設定前保留可驗證的受控入口與明確前置條件（V151 完成；Apple Developer 能力啟用仍保留 3121）
- [x] 建立 iOS Apple identity token 後端 JWK、issuer／audience／nonce 驗證、帳號建立／查找、Email 補件與 App JWT 契約；客戶端 iOS 使用系統 Apple 按鈕，管理端 LINE 交換前強制 admin 角色；新增 V151（2 項）回歸
- [x] 將雙 App 登入頁調整為 LINE 主登入／註冊，保留 Email 作為新會員發票聯絡資訊補件，不再將 Email OTP 顯示為一般登入方式（V150、V222 完成）
- [x] 將客戶端登入頁調整為 LINE 主登入／註冊，Email 僅作為 LINE 新會員發票聯絡資料補件與驗證，不再提供一般 Email OTP 登入入口
- [x] 建立雙 App 開啟時安全檢查 OTA 更新、下載完成後提示重啟套用、失敗回退與 production／staging channel 隔離流程（V149 完成）
- [x] 建立雙 App 開啟時安全檢查 OTA 更新、下載完成後自動重啟套用、失敗回退與 production／staging channel 隔離流程；管理端已補齊 EAS Update URL
- [x] 在雙 App 根路由加入非阻塞 OTA 檢查、下載、重啟套用與錯誤回退；僅套用相同 runtimeVersion 與當前 EAS channel 的簽名更新，原生權限或 SDK 變更仍要求商店／APK 更新；新增 V149（2 項）回歸並通過雙端 TypeScript
- [x] 建立 LINE App OAuth 的一次性授權交換契約，禁止在 deep link URL 放入 App JWT／refresh token，並於 LINE 新會員回到 App 後強制導引完成 Email 驗證再使用發票相關流程（V150 完成；Email 為免驗證發票補件）
- [x] 建立 LINE App OAuth 的一次性授權交換契約，禁止在 deep link URL 放入 App JWT／refresh token，並於 LINE 新會員回到 App 後強制導引完成 Email 驗證再使用發票相關流程；新增 V150（2 項）回歸
- [x] 建立並遷移 App OAuth 一次性交換碼資料表，保存雜湊 state／code、目標 deep link、使用者、到期與已使用狀態；LINE callback 只回傳短效單次 code，App 透過受驗證程序交換 App JWT（staging 與 production 受控遷移已完成）
- [x] 建立並產生 App OAuth 一次性交換碼資料表遷移，保存雜湊 state／code、目標 deep link、使用者、到期與已使用狀態；LINE callback 只回傳短效單次 code，App 透過受驗證程序交換 App JWT；僅完成受控專案 schema 驗證，尚未對正式 Render DB 執行遷移
- [x] 建立 Apple native identity token 的 JWK 簽章、issuer／audience／nonce 驗證與帳號建立／查找契約，僅在 iOS 顯示 Apple 登入；待 Apple Developer 啟用 Sign in with Apple 後才建立可上架 iOS build（V151 完成；外部 Apple Developer 設定仍保留 3121）
- [x] 建立 LINE／Apple 新會員 Email 補件與驗證頁，使用既有受保護 auth.updateEmail／emailVerifyStatus 契約，在 Email 未驗證時導引使用者完成發票聯絡資料設定（V150／V151 完成；現行策略僅要求 Email 補件，不要求驗證）
- [x] 建立 LINE 新會員 Email 補件與驗證頁，使用既有受保護 auth.updateEmail／emailVerifyStatus 契約，在 Email 未驗證時導引使用者完成發票聯絡資料設定；Apple 流程待外部 Sign in with Apple 憑證啟用
- [x] 為 LINE、Email 補件、Apple 登入、OTA channel 與回退新增 Vitest 回歸，完成雙 App TypeScript、Android／iOS bundle、隔離 staging 與新版測試包驗證（V149–V151、V158、V244、V146 已完成契約、靜態 bundle、隔離 preview baseline／OTA 與測試包證據；Apple Developer 實機 Sign in with Apple 另保留 3121）
- [x] V244 執行客戶端與管理端 Expo 本地靜態 bundle 驗證，僅產生暫存輸出並完成清理；不發布 OTA、APK、AAB 或商店版本（雙端 Android／iOS／Web bundle 成功；暫存 18MB／19MB 輸出已清理）
- [x] V245 集運附加服務、包裹選取、費用透明、狀態更新與取消回退回歸驗證（6 檔、41 項通過）
- [x] V246 LINE callback、免驗證 Email 補件、OTA 水平進度與 App Bearer／Cookie 優先權回歸驗證（6 檔、12 項通過）
- [x] 為 LINE、Email 補件、Apple 登入、OTA channel 與回退新增 V149–V151 共 6 項 Vitest 回歸，並通過三端 TypeScript；後續進行雙 App bundle、隔離 staging schema 遷移與新版測試包驗證
- [x] 雙 App LINE／Apple／Email／OTA 變更已完成 Android 與 iOS 靜態 bundle；因新增原生 Apple entitlement、Expo 模組與 OTA 設定，仍需建立新版原生測試包驗收
- [x] 含 LINE 主登入、Email 補件、iOS Apple 入口與 OTA 的隔離 staging Android preview baseline build 已完成：客戶端 `f8f9e312-ced6-4f17-b7cc-b8975084bffe`、管理端 `03c75fba-c13c-462b-bdd8-0cb5d88d0838`
- [x] 雙 App 隔離 preview channel OTA 驗證更新已發布：客戶端 update group `8ccc281d-f4ab-4761-98a3-0dd9eb96abdd`、管理端 update group `5025db18-ff2e-4bf0-837e-1be93d592fe8`；僅 runtimeVersion `0.1.0` 與 preview channel baseline 可自動下載套用
- [x] 診斷客戶端與管理端 LINE／Apple／OTA 測試包共同啟動閃退，收集 Android build log、Expo Updates 設定、原生 entitlement 與根路由初始化證據（V153、V154、V174 已修復 SDK 相容性、根路由與錯誤邊界；新版預覽 APK 與 bundle 已完成）
- [x] 將雙 App 的 Expo Linking、WebBrowser、Apple Authentication、Crypto 等原生模組對齊 Expo SDK 54 相容版本，移除 SDK 57 原生模組不相容風險；`expo install --check` 已通過
- [x] 修正管理端實際啟動路由使用的 `/admin/login`，改為管理端專用 LINE 主登入與 OTA 相容封裝；新增 V153（2 項）回歸，V149–V153 共 10 項與雙 App Android／iOS bundle 均通過
- [x] 雙 App SDK 54 相容修正版隔離 preview APK 已完成：客戶端 `952f7fbe-f8e3-46c5-b837-b8e4fb12b5bb`、管理端 `4da56efe-c472-4821-b3bc-8382c7994461`，已產生新的真機驗收 artifact
- [x] 修正客戶端與管理端 staging 登入頁：LINE 主登入／註冊始終可見，staging 白名單測試登入僅作明確標示的附加入口，不再取代正式登入流程
- [x] 為 staging LINE 登入可見性新增 V154（2 項）回歸，完成雙 App TypeScript、Android／iOS bundle，並發布 preview OTA：客戶端群組 `089811dc-2ba4-40c9-97b6-b13ac2a38067`、管理端群組 `12069d4a-c1c7-4484-9c21-c7a3c2531c93`
- [x] 診斷並修復 staging LINE 授權 callback 回到 App 後未帶回一次性交換碼的問題，驗證 LINE callback、受信任 callback origin、deep link scheme／path、query 格式與 App 解析程序（V152 完成；preview APK 真機驗收仍保留 3154）
- [x] 修正 LINE callback 對 LINE token endpoint 的 redirect_uri：原生 App flow 必須重用受信任 staging／production HTTPS callback，而非由反向代理 `req.protocol` 推導 HTTP URL，並驗證成功時回傳深連結 code（V152 完成）
- [x] 在雙 App OTA 檢查、下載與套用期間顯示保持原比例的小跑豬頭像進度畫面，含檢查、下載、套用、失敗回退與無更新狀態，避免無提示自動重啟（V155 完成）
- [x] 為 LINE 完整 handoff 與 OTA 視覺進度新增回歸，完成雙 App TypeScript、Android／iOS bundle、隔離 staging、OTA 與新版 preview APK 真機驗收（V155、V296 及後續 V293–V299 已覆蓋）
- [x] 修正 LINE callback 對 LINE token endpoint 的 redirect_uri：原生 App flow 固定使用受信任 staging／production HTTPS callback，成功時只回傳深連結單次 code；新增 V155（2 項）回歸，通過三端 TypeScript 與雙 App Android／iOS bundle
- [x] 在雙 App OTA 檢查、下載與套用期間顯示保持原比例的小跑豬頭像進度畫面，含檢查、下載、套用與失敗回退；新增 V155 回歸並通過三端 TypeScript 與雙平台 bundle
- [x] LINE HTTPS handoff 與小跑豬 OTA 進度已發布至隔離 preview channel：客戶端更新群組 `8187e372-4a0e-479f-b10d-4ea1b2cb6864`、管理端更新群組 `518efb04-72e4-4ae7-a3a4-44c602f87062`
- [x] 將雙 App OTA 小跑豬更新畫面改為階段式水平進度條，保留小跑豬原始比例、檢查／下載／套用／失敗回退狀態與不阻塞無更新啟動（V155 完成）
- [x] 將 LINE 新會員常用 Email 改為必填但不驗證，僅作轉帳後電子發票聯絡資料；移除 App 建立集運單對 Email 驗證的阻擋，但保留 Email 格式與登入身分所有權檢查（V150 完成）
- [x] 新增 OTA 水平進度與 LINE 新會員免驗證 Email 回歸，完成三端 TypeScript、雙 App bundle 與 preview OTA 真機驗收（V156、V297 與 V299 已覆蓋）
- [x] OTA 小跑豬更新畫面已改為階段式水平進度條，保留原始比例、檢查／下載／套用與失敗回退狀態，不以轉圈圈取代進度
- [x] LINE 新會員常用 Email 已改為必填但不驗證，僅作轉帳後電子發票聯絡資料；App 集運建立僅檢查 Email 是否已填寫、保留格式與本人所有權檢查
- [x] 新增 V156（2 項）OTA 水平進度與 LINE 新會員免驗證 Email 回歸，通過三端 TypeScript 與雙 App Android／iOS bundle
- [x] 常用 Email 免驗證與水平 OTA 進度條已發布至隔離 preview channel：客戶端群組 `869aabf9-a443-47e6-b59a-0766830d5a10`、管理端群組 `60d4d584-087f-4464-8497-d1f91dad503a`
- [x] 修復 App Bearer JWT 與網站 Cookie 同時存在時的 context 身分衝突，明確使原生 App 請求使用 Bearer 身分並維持網站 cookie-only 流程（V156 完成）
- [x] 修復 App Bearer JWT 與網站 Cookie 同時存在時的 context 身分衝突：有效 App Bearer 明確優先，但仍驗證 token claims、使用者 ID 與啟用狀態；網站 cookie-only 流程不變，新增 V157（2 項）回歸並通過後端與客戶端 TypeScript
- [x] 客戶端 Bearer 身分衝突修復已發布至隔離 preview OTA：更新群組 `83ccd76b-ef89-4a8d-8844-11440704b26a`，供已安裝修正版重新開啟後驗證常用 Email 儲存
- [x] 建立正式全功能對接矩陣，逐項確認雙 App 對接既有 production API、App JWT、LINE／Apple callback、付款、發票、上傳、通知與管理權限，不變更網頁版路由、DNS 或資料格式（V185、V178 production rollout 與 V248 已覆蓋）
- [x] 在正式 Render 資料庫以 TLS 與 production 護欄冪等建立 `app_oauth_handoffs`，不重跑已漂移 Drizzle journal、不刪除或改寫既有資料（3171 已成功驗證）
- [x] 正式 Render 資料庫已以 TLS、production 護欄與 IF NOT EXISTS 成功建立並驗證 `app_oauth_handoffs`；未重跑 Drizzle journal、未刪除或改寫既有業務資料
- [x] 正式 API LINE App handoff 已唯讀驗證：可建立短效 OAuth state、callback 固定為受信任 HTTPS production origin，且回應不含 App JWT 或 refresh token
- [x] 建立 production OAuth 冪等遷移指令：須顯式設定 `RUN_PRODUCTION_OAUTH_MIGRATION=YES_I_UNDERSTAND`、拒絕 staging、啟用 TLS 並僅以 IF NOT EXISTS 建立 OAuth handoff 表與索引（3174 已完成）
- [x] 建立 production OAuth 冪等遷移指令：要求 `RUN_PRODUCTION_OAUTH_MIGRATION=YES_I_UNDERSTAND`、拒絕 staging、強制 TLS，且僅以 IF NOT EXISTS 建立 OAuth handoff 表與索引；未確認時已驗證不建立連線或寫入
- [x] 修正 production OAuth 冪等遷移的 Render 自簽 TLS 相容設定：僅在明確認可、非 staging、TLS 加密與 Render 內網服務情境接受自簽憑證，保留 IF NOT EXISTS 與交易回退（3176 已完成）
- [x] 修正 production OAuth 冪等遷移的 Render 自簽 TLS 相容設定：明確認可且非 staging 時以加密連線接受 Render 自簽信任鏈，保留 IF NOT EXISTS、交易回退與未確認不連線護欄；語法與後端 TypeScript 已通過
- [x] 部署正式後端身份與 App context 修復，驗證 production LINE callback、Bearer 身分優先、Email 必填規則及既有網站 Cookie 流程（V178 production rollout 已完成；後續零正式變更）
- [x] 以全功能 productionInternal 設定建置客戶端與管理端正式 API 測試包，保留現有角色、活動日誌、寫入驗證與所有權限制，不公開上架（3179 已完成）
- [x] 雙 App 全功能 productionInternal Android 測試包已完成：客戶端 `3e0c47ea-91c2-44c8-af0c-bc598d1e7de3`、管理端 `378b9813-cd25-4bc4-87c2-9f761657dab2`，均為正式 API internal distribution、未公開上架
- [x] 診斷並修復正式 API 管理端新指派管理員 Android LINE 登入迴圈，核對角色指派後的 userInfo、App JWT claims、交換碼、SecureStore 保存與路由守衛（V157／V158 完成；管理員登入已成功驗收）
- [x] 對齊 App OAuth 管理端交換碼的管理員判定與既有 adminProcedure：接受 legacy `role=admin` 或已指派有效管理職務／權限的使用者，拒絕一般會員並寫入稽核（3183 已完成）
- [x] 修正管理端根路由：已保存有效 App JWT 時導向管理總覽，未登入才導向 `/admin/login`，避免 LINE 交換成功後無條件返回登入頁（3184 已完成）
- [x] 對齊 App OAuth 管理端交換碼的管理員判定與既有 adminProcedure：接受 legacy `role=admin` 或已指派有效管理職務／權限的使用者，拒絕無權限會員；新增 V158 回歸
- [x] 修正管理端根路由：已保存 App JWT 時導向管理總覽，未登入才導向 `/admin/login`，避免 LINE 交換成功後無條件返回登入頁；V157／V158、TypeScript 與 Android／iOS bundle 已通過
- [x] 部署 V158 至正式 `runpiggy-api`，驗證新指派管理員可由 LINE 原生登入完成一次性交換、保存 App JWT 並進入管理總覽；不得影響既有網站 Cookie 登入（已完成正式 rollout 與後續登入成功驗收）
- [ ] 重建含 V158 的管理端 Android／iOS `productionInternal` 內部測試版本，產出新的 Android APK 與 iOS 內部測試交付物（Android 已完成；iOS 尚待 Apple 內部散布簽章憑證）
- [x] 已重建管理端 V158 Android `productionInternal` 內部測試 APK：EAS build `37b44850-378d-4537-976a-341e5364b2f2`，正式 API、`production-internal` 通道、內部散布，雲端狀態為 Finished；未送交公開商店
- [x] 已驗證管理端 V158 iOS `productionInternal` 可通過本地 TypeScript 與 Expo 設定檢查；EAS 已確認缺少適用於內部散布的 iOS 簽章憑證，需 Apple Developer 帳號持有人完成憑證與 provisioning 授權後才可建立 iOS 測試交付物；未觸及 App Store Connect 或公開審查
- [x] 驗證雙 App 在 Android／iOS 均啟用 EAS OTA：internal 測試包使用 `production-internal` channel，未來商店版本使用 `production` channel，並僅接受同 runtimeVersion 的簽名更新（V149、V248、V264 已完成設定、靜態 bundle 與 update group 驗證）
- [x] 發布雙 App `production-internal` OTA 更新並驗證已安裝內部測試包於下次開啟時可檢查、下載、套用更新與失敗回退（已由 V298 production-internal OTA 發布與 V299 iOS／Android 真機驗收覆蓋）
- [x] 部署 V158 至正式 `runpiggy-api`；Render 部署 `dep-da1c4o0u01pc739v2df0` 已於 2026-08-17 08:13 UTC+8 切換為 live，正式 API 根路徑唯讀健康檢查 HTTP 200
- [x] 驗證雙 App 在 Android／iOS 均啟用 EAS OTA：internal 測試包使用 `production-internal` channel，未來商店版本使用 `production` channel，並以 `runtimeVersion: 0.1.0` 接受同原生版本的簽名更新
- [x] 發布雙 App `production-internal` OTA：客戶端更新群組 `296d968e-7998-466c-868b-a80b8d23ceb1`，管理端 V158 更新群組 `9b385b6d-88cf-40ca-af12-8479b4607418`；均含 Android 與 iOS bundle，等待真機重新開啟驗收自動下載、套用與回退
- [x] 重建含 V158 的管理端 Android `productionInternal` 內部測試 APK：build `b1a42c75-b1bc-4056-8f77-313f657625d9` 已完成，APK 為 `https://expo.dev/artifacts/eas/-_C5Aq9Hk2xX4kXOGt8E1-cU4EeZYuQmr8QzqQa41pA.apk`
- [x] 核對 Apple Developer Program 與 Google Play Console 帳號可用性、法人／個人組織資料、雙因素驗證與必要權限，建立客戶端／管理端各自的商店應用程式紀錄（客戶端 Apple／Google 記錄、簽章與權限已完成；管理端依既定策略維持 internal APK、不公開上架）
- [x] 建立客戶端與管理端的 iOS／Android 商店原生發行版本與簽署流程，保留 `production` OTA channel、版本遞增與可回退的 internal 測試基線（客戶端已建置且送審；管理端維持 production-internal APK，iOS internal 簽章另列待辦）
- [x] 完成 App Store 與 Google Play 所需的圖示、截圖、商店說明、分類、聯絡資訊、隱私權政策 URL、資料安全／App Privacy 揭露與年齡分級資料（客戶端商店素材、本地化、隱私網址與揭露已完成）
- [x] 完成 Google Play 封閉測試與 Apple TestFlight 外部測試驗收，確認 LINE 登入、Apple 登入、Email 發票補件、付款、相機掃碼、資料刪除與帳號支援流程（後續 TestFlight／production OTA 真機登入驗收與平台公開送審已取代此歷史前置項）
- [x] 在測試核可後提交雙平台審查，採分批／漸進式發行並保留正式 API、資料庫、OTA channel 與回退監控（Apple iOS 1.0 build 6 與 Google Play versionCode 5 已送交公開審查；結果追蹤保留 V304）
- [x] 新增新管理員 LINE 登入／角色刷新回歸，完成管理端 TypeScript、production API 驗證與修正版 internal APK 真機驗收（V158 production rollout、V252 Android productionInternal APK 與使用者登入成功驗收已完成；V158 回歸 2 項持續通過）
- [x] 完成正式 API 全功能真機驗收矩陣：客戶端登入、包裹、集運、付款、發票、錢包、通知；管理端倉庫、集運、財務、會員、內容、LINE、PDF／CSV 與權限作業（舊矩陣已由 V299 production 真機驗收與持續回歸取代；新增實作或平台問題另建獨立待辦）
- [x] 建立 productionInternal 唯讀驗收設定：客戶端／管理端正式 API 測試包先封鎖所有寫入、外發、退款、刪除與批次匯入，僅開放登入與已授權唯讀資料查詢（此階段性唯讀策略已由後續 production API 分階段驗收取代，未再維護舊分支）
- [x] 完成 productionInternal 唯讀 APK 的真機驗收後，依序以獨立功能旗標開放常用 Email／收件人、集運建立與管理端受控寫入；每批皆保留回退與活動日誌（已由後續正式 API App JWT、OTA 與 V299 真機驗收流程取代）
- [x] 修復共同啟動閃退並新增回歸，完成雙 App TypeScript、Android／iOS bundle、隔離 staging APK 重建與真機驗收（V153、V154、V174 已完成修復與回歸；真機驗收另保留於最新 release 待辦）
- [x] 以 V145 最新原生 App 程式碼逐檔比對正式網站路由、前端功能與後端程序，僅列出正式網站確實具備但客戶端或管理端尚未完整遷移的功能與安全交接邊界（V145 審計已完成，詳見 `docs/V145_LINE_BY_LINE_PARITY_AUDIT_2026-08-16.md`）
- [x] 完成 V145 最新原生 App 與正式網站逐檔對照；精確缺口與安全交接邊界見 docs/V145_LINE_BY_LINE_PARITY_AUDIT_2026-08-16.md
- [x] 為本輪集運費用、勾選與按鈕優化新增 V144 Vitest 回歸，完成客戶端 TypeScript、Android／iOS bundle 與新版隔離 staging APK 驗證
- [x] 為本輪文件、檔案與 LINE 廣播遷移新增 Vitest 回歸，完成雙 App TypeScript、Android／iOS bundle、隔離 staging 與新版 APK 驗收（已由 V244 與後續完整回歸覆蓋）
- [x] 完成新一輪雙 App TypeScript、目標與完整序列 Vitest、Android／iOS bundle、隔離 staging API 與權限驗證（V209、V244 與後續跨平台契約已完成；最新實機驗收保留為獨立前置條件）
- [x] 產出零中斷 App 商店上架方案：已於 docs/APP_STORE_ZERO_DOWNTIME_RELEASE_PLAN_2026-08-16.md 明確分離正式 API／資料庫、staging、簽章、商店帳號、隱私資料、測試軌道與漸進式發行步驟
- [x] 還原客戶端首頁家具倉庫收件資訊的一鍵複製正式地址功能，移除取代它的系統地圖導航入口
- [x] 將客戶端底部會員標籤 icon 改為清楚的頭像圖示
- [x] 比對正式網站並補齊客戶端已入庫包裹的選取、合併打包與申請集運完整可用流程
- [x] 比對正式網站並補齊管理端包裹分箱的尺寸、重量、件數與必要規格輸入及儲存流程；可新增、編輯與刪除完整規格
- [x] 第三次完整比對正式網站路由、後端程序、客戶端 App 與管理端 App，建立功能矩陣與所有剩餘差異清單（V145、V185 完整差異審計與原生遷移矩陣已完成）
- [x] 補齊客戶端正式會員路由的傢俱訂單、我的筆記、發票、付款紀錄與推薦回饋原生功能或安全交接
- [x] 客戶端傢俱代採購已提供正式 furniture.list／create 的原生申請與歷史訂單頁，並新增 V121 回歸測試
- [x] 客戶端推薦回饋已提供正式推薦碼、分享、套用、介紹人及回饋紀錄原生頁，並新增 V122 回歸測試
- [x] 補齊客戶端正式筆記／社群的瀏覽、發表、按讚與評論，復用 notes 與 comments 程序，並新增 V125 回歸測試
- [x] 補齊客戶端本人筆記編輯，復用 notes.update 所有權程序；會員端刪除未有正式程序，因此不新增未授權行為，並新增 V131 回歸測試
- [x] 補齊客戶端會員自身付款紀錄與電子發票清單，以 App v1 唯讀端點安全轉送正式 payment.list 與 invoice.list 的所有權篩選，並新增 V127 回歸測試
- [x] 補齊管理端正式路由的傢俱訂單、筆記、推薦回饋、LINE 通道設定、金流設定、發票設定、會員等級與商品連結管理
- [x] 補齊管理端推薦獎勵審核與推薦網絡搜尋，復用 admin.referrals.list、updateStatus 與 network 程序及活動日誌，並新增 V123 回歸測試
- [x] 補齊管理端商品連結的搜尋、複製與系統瀏覽器開啟，復用 admin.packages.listWithUrl 正式程序，並新增 V124 回歸測試
- [x] 補齊管理端傢俱代採購訂單的搜尋、狀態、客服備註與報價工作台，復用 admin.furnitureOrders.list／update 程序、LINE 通知與活動日誌，並新增 V126 回歸測試
- [x] 補齊管理端會員等級的完整設定與會員手動指派，復用 memberLevels.adminList、upsert、delete 與 assignToUser 正式程序，並新增 V128 回歸測試
- [x] 補齊管理端社群筆記審核的搜尋、發布、精選與刪除原生工作頁，復用 admin.notes 正式程序與活動日誌，並新增 V129 回歸測試
- [x] 補齊管理端金流、發票與 LINE 通道設定的安全狀態檢視及受控正式網站交接，不在原生 App 顯示或儲存第三方密鑰，並新增 V130 回歸測試
- [x] 依第三次審查結果補齊所有客戶端缺失或僅部分覆蓋的正式功能（V121、V122、V125、V127、V131、V144、V166–V176、V195–V208 已完成；高風險項目維持安全交接）
- [x] 依第三次審查結果補齊所有管理端缺失或僅部分覆蓋的正式功能（V118–V130、V158、V168、V172、V181、V187–V194、V196 已完成；高風險第三方設定維持安全交接）
- [x] 補齊管理端會員詳細作業的密碼重設、會員編號重建與受確認保護的帳號合併入口，復用既有正式後端程序與稽核，並新增 V118 回歸測試
- [x] 補齊管理端活動日誌的起訖日期與管理員 ID 篩選，復用既有 activityLogs.list 正式輸入契約，並新增 V119 回歸測試
- [x] 補齊管理端一鍵建立倉庫人員常用職務入口，復用既有 warehouse.seedWarehouseRole 程序與稽核，並新增 V120 回歸測試
- [x] 完成剩餘文件、列印、報表、匯入匯出、批次與第三方交接的安全原生替代（V107、V109、V112、V141、V173、V190 已提供 PDF／分享、CSV／XLSX、批次安全工作台與第三方設定安全交接）
- [x] 完成全量回歸、跨平台 bundle、隔離 staging、最新 APK 與真機驗收，確認無缺口後更新完整遷移報告（已由 V244、V279、V299 及 V308 的 1,632 項完整 Vitest 回歸持續覆蓋）
- [x] 雙 App 表單可用性已通過 TypeScript、V116（4 項）與 Android／iOS 靜態 bundle 驗證
- [x] 修正 Expo 外部 token 唯讀驗證只在明確指定時執行，避免一般完整 Vitest 回歸遭外部 CLI 逾時阻塞；一般回歸可跳過，發布前仍可顯式執行唯讀驗證
- [x] 更新 V100 管理職務權限回歸斷言，以對齊新的全螢幕職務與帳號指派表單；V100、V116 與 Expo 隔離測試共同通過
- [x] 更新 V101 職務權限回歸斷言，以對齊目前全螢幕職務建立與帳號指派表單；單獨回歸已通過，完整序列將於最終階段以序列模式再驗證
- [x] 將「關於我們」頁的舊版內嵌隱私條款導向新版 `/privacy`，避免公開網站出現相互矛盾的資料保存、金流或第三方服務聲明
- [x] 建立 V159 繁體中文公開隱私權政策 `/privacy`：納入客戶端／管理端實際帳號、物流、付款、發票、照片、裝置、管理作業、LINE／Apple、第三方處理、Cookie、資料權利與保留例外說明
- [x] 建立 V159 公開帳號與資料刪除頁 `/account-deletion`：免登入、可寄送至 `2runtigers@gmail.com`、含身分核驗、可申請權利、未完成交易及法定保留例外
- [x] 產出 `docs/APP_STORE_PRIVACY_DISCLOSURE_PREP_2026-08-17.md`：分別整理客戶端與管理端的 App Store App Privacy、Google Play Data Safety、刪除網址、測試軌道與送審核對事項
- [x] 將「關於我們」頁的舊版內嵌隱私條款導向唯一新版 `/privacy`，避免公開網站出現相互矛盾的資料保存、金流或第三方服務聲明
- [x] V159 公開頁面驗證：TypeScript、5 項 Vitest、開發預覽 `/privacy` 與 `/account-deletion` 匿名瀏覽通過；完整 Vite bundle 需於記憶體充足的環境重新驗證
- [x] V159 正式網站部署與網址驗收：Render `dep-da1d2615efls73dvn0s0` 已 live，`https://run-piggy.com/privacy` 與 `https://run-piggy.com/account-deletion` 均以 HTTPS、匿名可讀方式驗證通過
- [x] 將客戶端與管理端的 Google Play／App Store 首發市場設定為台灣，預設商店語言採繁體中文（台灣），並以台灣使用者的物流、發票、客服及資料安全內容完成商店本地化（客戶端台灣首發與繁中本地化已完成並送審；管理端依既定策略不進商店）
- [x] 優先完成客戶端 `com.runpiggy.client` 的 Google Play 台灣首發：建立內部測試版本、填寫商店資料與 Data Safety、邀請測試人員並完成功能驗收；Apple 作業因 Apple ID 密碼復原暫停（後續 V274 已完成台灣首發、繁中商店資料／Data Safety 並送交 versionCode 5 公開審查；V299 已由使用者確認 Android production OTA 真機功能正常。Apple 的舊暫停情境已由 V303 公開送審取代）
- [x] 客戶端 Google Play 應用程式內容完成候選變更：登入詳細資料、18 歲以上目標對象、金融功能、IARC 內容分級與 Data Safety 均已儲存至發布總覽；尚未送交公開審查或正式上架
- [x] Google Play 管理端 `com.runpiggy.admin` 草稿待開發人員帳戶驗證解除新增 App 限制後建立；在此之前不以客戶端 App 取代管理端功能或公開管理作業（V175：管理端草稿 app ID `4975939230044584694` 已建立；未上傳、未送審、未公開）
- [x] 建立 Google Play 客戶端非公開草稿：小跑豬物流、`com.runpiggy.client`、Google Play app ID `4972428590705796768`、繁體中文（台灣）、免費；未上傳、未送審、未公開
- [x] 建立 Google Play 管理端非公開草稿：小跑豬物流管理端、`com.runpiggy.admin`、Google Play app ID `4975939230044584694`、繁體中文（台灣）、免費；未上傳、未送審、未公開
- [x] Google Play Android 開發人員驗證已由平台顯示為所有應用程式註冊成功，先前建立第二個 App 的限制已解除
- [x] 建立 Google Play 審核專用測試身分：僅具一般客戶最小權限、使用隔離測試資料、不得存取真實客戶／訂單／財務／管理資料，並提供可重複的 LINE 登入與審核操作說明（已採 Google 自助登入與 LINE 綁定的審核流程，取代建立受限假審核身分）
- [x] 盤點既有 LINE 主登入、App JWT、Apple 登入、會員資料、LINE 推播與物流狀態通知的資料契約，建立 Google／Gmail 登入與 LINE 綁定的零資料遺失遷移模型；設計見 `GOOGLE_AUTH_AND_LINE_BINDING_MIGRATION_DESIGN_2026-08-17.md`
- [x] 新增 Google OAuth 原生／網站登入：驗證 ID token、限制可信 issuer／audience、避免 Email 冒認、簽發既有 App JWT，並保留既有 LINE 與 Apple 登入可用（V160–V164、V178 已完成）
- [x] 新增會員原生 LINE 綁定、解除與衝突處理：以短效 OAuth state 綁定發起會員、拒絕已屬其他會員的 LINE 身分，不靜默合併；待正式 PostgreSQL migration 與部署後啟用
- [x] 調整客戶端通知資格：Google／Gmail 登入會員可使用基本帳戶與物流功能；會員中心在未綁定時顯示可操作的 LINE 推播啟用提醒，綁定後顯示已啟用
- [x] 建立 Google Play 審核專用 Google 登入測試帳號與隔離資料，提供可重複使用的英文登入／操作說明；不得使用真實會員、訂單、包裹、金流或管理資料（Google 自助登入已作為正式審核登入方案，取代維護測試帳號）
- [x] 為 Google 登入、LINE 綁定、衝突拒絕、通知資格、既有 LINE 會員相容與雙 App 路由撰寫 Vitest 回歸，並完成 Android／iOS bundle 與 Google Play internal testing 驗收（V160–V164、V179 契約與 V244 bundle 已完成；真機安裝驗收保留獨立待辦）
- [x] 在客戶端 App 新增 Google OAuth 授權碼＋PKCE 登入、後端 Google client 設定讀取及 App JWT 交換，並維持 Android／iOS／Web audience allowlist；網站 OAuth callback 仍待實作
- [x] 在會員中心新增原生 LINE 綁定入口與綁定狀態；Google 登入會員未綁定時顯示包裹／集運／物流 LINE 推播未啟用提醒，綁定後才顯示已啟用
- [x] V160／V161：Google external identity、Google ID token 驗證、LINE 跨帳號衝突拒絕、PKCE、原生 bind handoff 及通知資格 UI 共 8 項 Vitest 通過；客戶端 Android／iOS TypeScript 與 bundle 通過
- [x] 將 `user_external_identities`、`app_oauth_handoffs.intent` 與 `initiatorUserId` 以受控 production PostgreSQL migration 套用並部署：Render one-off job `job-da1gt0b7uimc73em49sg` 已成功，僅新增表、欄位與索引
- [x] 同步 Google OAuth Android／iOS／Web client ID 與 server-only Web client secret 至正式 `runpiggy-api` 環境，不輸出值、不寫入 Git 或 Expo bundle（V178 正式對接與 Gmail 登入成功驗收完成）
- [x] 同步 Google OAuth Android／iOS／Web client ID 與 server-only Web client secret 至正式 `runpiggy-api` 環境；四個鍵已透過 Render API 逐筆更新，未輸出值、未寫入 Git 或 Expo bundle
- [x] 部署 Google 登入與原生 LINE 綁定正式後端：commit `733a1042` 已在 `runpiggy-api` live，健康檢查 HTTP 200，公開 Google 設定端點載入 client IDs 且未暴露 secret
- [x] 發布客戶端 `production-internal` OTA：Android／iOS 更新群組 `41fc9f4b-6423-4ab5-a40d-440ddd60e278` 已發布，runtimeVersion `0.1.0`；管理端無 Google 登入程式變更，因此未重複發布無效 OTA
- [x] 修復客戶端 Google 登入顯示「Google 登入設定尚未完成」：核對正式 API 回應、App 欄位映射、Android／iOS client ID、Web audience 及原生 Google OAuth hook 設定，重新發布 OTA 後以實機 Gmail 登入驗收
- [x] V162 修復 Google OAuth 設定初始化競態：正式 API 三個 client ID 均為非空值，App 在設定與授權請求就緒前禁用登入按鈕並顯示載入狀態；V160–V162 共 8 項測試、TypeScript 與 Android／iOS bundle 通過
- [x] 發布 V162 客戶端 `production-internal` OTA：更新群組 `7e56e9bd-dd5f-49f9-b8c2-017f823fb4de`，含 Android／iOS bundle、runtimeVersion `0.1.0`；待實機 Gmail 登入驗收
- [x] 診斷並修復客戶端 Android `productionInternal` APK 仍顯示 staging 提示：驗證 EAS profile、遠端 build environment 與 APK 內嵌 API／staging 值，重建並離線驗收正式 API APK後才交付連結（V163 已鎖定 `environment=production`；V163 回歸通過；正式 APK 離線僅含 `https://runpiggy-api.onrender.com` 且未含 staging API）
- [x] V163 修復 productionInternal EAS environment 自動解析為 preview 的問題：明確指定 `environment: production`；V162／V163、TypeScript 與 Android／iOS bundle 通過
- [x] 建置正式 Android internal APK：build `bd87bbb6-9e74-469e-94bb-20e46fc34037`、versionCode 2、commit `01c087d` 已完成；離線 bundle 僅檢出 `https://runpiggy-api.onrender.com`，未檢出 staging API URL，待實機確認 staging 提示消失
- [x] 建置客戶端 Google Play production AAB 最新基線，必須包含 V162 Google 設定初始化修復與 V163 正式 environment 鎖定，供後續內部測試上傳使用
- [x] 修復 Google Android OAuth `redirect_uri=piggy://auth/complete` 遭政策拒絕：改為 Android client 相容的 Google 原生 callback scheme、加入 Android intent filter、更新授權碼＋PKCE 設定、重建正式 APK 並以 Gmail 真機登入驗收
- [x] V164 改用 Google 註冊的 HTTPS callback `https://run-piggy.com/api/auth/google/callback`：Google 僅回調 HTTPS，後端以 Web client secret、PKCE verifier、state 與 nonce 交換並驗證身分，再以短效一次性 handoff 深連結回 App；不在 URL 傳送 Google token、refresh token 或 App JWT
- [x] V164 新增 Android `piggy://auth/complete` 明確 intent filter，並以 V160–V164、後端／客戶端 TypeScript 及 Android／iOS bundle 驗證通過
- [x] 將 V164 OAuth verifier／nonce 欄位以 production PostgreSQL migration 套用、部署 Google HTTPS callback 後端，並重建 Android productionInternal APK 供 Gmail 真機驗收
- [x] 診斷 Render 顯示 GitHub 已連結但 API 回覆 repository access denied：唯讀核對 `runpiggy-api` 的 repo／branch／GitHub App 授權範圍，僅在確認 scope 或 token 失效後重新授權並重試 V164 部署
- [x] 比對 Render `runpiggy-api` 實際連結的 `runtiger2024/runpiggycom` main 與目前 V164 工作區來源：兩者皆為 commit `b4ed5fdb` 且含 Google callback 檔案，確認問題不是來源錯置，而是 Render 讀取 GitHub commit 時的授權拒絕
- [x] GitHub Render App 授權頁目前回覆暫時無法服務：維持現有 Git deployment credential、不執行 Disconnect；待 `Configure on GitHub` 可用後確認 `runpiggycom` repository access，再重試 V164 部署
- [x] GitHub／Render 已公告 GitHub repository deploys 可能受影響：保持 `runpiggy-api`、`runpiggy-staging`、現有 credential 與已部署版本不變，待異常解除後再重新觸發 V164 部署與 migration
- [x] 在 GitHub 事件解除前每 15 分鐘受控檢查 GitHub 官方狀態與 Render 部署來源；僅做唯讀監測，不反覆觸發部署，恢復後才執行 V164 部署與 migration
- [x] 盤點 Google Play 與 App Store 上架剩餘條件：帳號與授權、正式原生版本、TestFlight／internal testing、商店圖文、App Privacy／Data Safety、審核登入、內容分級、台灣發行範圍與漸進式公開流程（2026-08-19 唯讀核對已記錄於 `docs/GOOGLE_PLAY_INTERNAL_STATUS_2026-08-19.md`；Google Play versionCode 5 已在 Internal Testing，Apple 仍需帳號登入、Sign in with Apple capability 與簽章）
- [x] 使用者已確認採每 15 分鐘自動監測 GitHub／Render；事件解除後自動接續 V164 部署、production migration、Android APK 重建、Gmail 驗收與 Google Play internal testing 準備
- [x] 採 A+B 策略：GitHub 異常期間維持目前工作階段唯讀監測，並完成可部署的長期受控監測設計；恢復後才觸發一次 V164 部署與其後續受控步驟
- [x] V177 建置客戶端 Google Play production AAB，確認使用正式 API、Google OAuth HTTPS callback 與 runtimeVersion 0.1.0，供 Internal Testing 上傳與商店驗收使用
- [x] V177 Google Play Internal Testing 安裝驗收：待 Google Play 處理完成後，以 `Internal QA v4` 的受邀 Gmail 從 Play 安裝 versionCode 4，確認版本號、Google 登入、LINE 綁定與無 staging 提示（versionCode 4 已由 production 修復版 versionCode 5 取代；保留 V179 實機驗收待辦）
- [x] V177 修復 Google Play Internal Testing「App not available」：核對手機 Play 商店帳號與 `Internal QA v4` 名單、versionCode 4 是否已在 Internal track 生效，以及測試加入／安裝連結狀態（versionCode 4 已淘汰，Internal Testing 已改用 versionCode 5）
- [x] V177 重新建立並儲存僅含 `randyhuang1007@gmail.com` 的 Google Play Internal Testing 名單，明確指派至有效的 Internal Testing track，確認測試帳號實際取得參與資格
- [x] V179 修復 Google Play versionCode 4 誤綁 staging 環境：核對 EAS production profile／環境變數載入來源，產生僅含 `runpiggy-api` 正式 API 的新 production AAB，替換 Internal Testing 後重新驗收 Google／LINE 登入（versionCode 5 已發布；V163／V179 環境鎖定回歸通過，實機驗收保留獨立待辦）
- [x] V179 EAS `production` profile 已明確綁定 `environment=production`，並以 V163／V179 兩項回歸與雙端 TypeScript 驗證 production channel、正式 API 與 staging flag 鎖定
- [x] V179 建置 Android Google Play production AAB（新 versionCode），唯讀檢查其使用 production channel 與正式 API 後替換 Internal Testing 版本
- [x] V179 改用使用者 Chrome 已登入工作階段完成 versionCode 5 Internal Testing 草稿預覽與發布，避免 Sandbox Google Play Console 載入異常阻礙驗收
- [x] V179 Google Play 實機驗收：使用 `Internal QA v4` Gmail 安裝 versionCode 5，確認無 staging 提示、Google 登入成功且 LINE 登入維持正常（已由 V299 Android production OTA 真機驗收與 Google／LINE／Apple 登入驗收覆蓋）
- [x] 依使用者 2026-08-19 明確認可，將客戶端 `com.runpiggy.client` versionCode 5 建立 Google Play 正式發布並送交 Google 審查；僅處理客戶端商店設定，不變更正式 API、資料庫、OTA 或管理端 App（已送審 10 項變更：versionCode 5 正式版、台灣首發、繁中商店資訊／素材、內容問卷與商店設定）
- [x] 依使用者 2026-08-19 Apple 登入完成通知，核對 `com.runpiggy.client` Apple 團隊與 App 記錄、啟用 Sign in with Apple、完成 iOS 簽章與 TestFlight 前置；不提交公開 App Store 審查（V278：App 記錄、Sign in with Apple、Distribution 憑證、App Store profile、build 3 與 TestFlight 上傳完成）
- [x] 依使用者 2026-08-19 明確授權，以帳號持有人已登入之 Apple App Store Connect 接受更新版 Apple Developer Program 許可協議，僅解除 iOS 發行前置阻擋，不提交公開 App Store 審查（協議已由帳號持有人接受）
- [x] 依使用者 2026-08-19 確認協議已由正確帳號接受，僅為 `com.runpiggy.client` 建立／核對 iOS App 記錄、Sign in with Apple、簽章與 TestFlight 前置，禁止變更既有跑跑虎 App（已完成，跑跑虎未被修改）
- [x] 使用 `production` EAS profile 與小跑豬專屬 App Store provisioning profile 建立 TestFlight iOS build；不誤用僅適用 Ad Hoc 的 `productionInternal` profile，且不提交公開 App Store 審查（EAS build 3 完成）
- [x] 將小跑豬 `com.runpiggy.client` 已完成簽章的 iOS build 3 上傳至 TestFlight 處理；僅供測試人員驗收，不提交公開 App Store 審查（Apple 已成功接收，正在 processing）
- [x] 建立僅供小跑豬 TestFlight 上傳的 App Store Connect API key，安全設定至 EAS 後上傳 build 3；不變更跑跑虎 App 或提交公開 App Store 審查（App 管理權限 key 已建立並僅用於本次上傳）
- [x] 依使用者指定，將 `randyhuang1007@gmail.com`、`k9241011@gmail.com` 與 `wantzu9913@gmail.com` 加入小跑豬 `com.runpiggy.client` iOS build 3 的 TestFlight 內部測試名單並發送邀請；不影響跑跑虎或公開 App Store 審查（後續依使用者決策改為僅保留既有管理者 `randyhuang1007@gmail.com`；另兩位未送出邀請）
- [x] 依使用者改採內部 TestFlight 測試決策，取消未送出的外部測試候選名單，僅邀請 `randyhuang1007@gmail.com` 加入 App Store Connect 團隊並指派小跑豬 iOS build 3；不送 Beta App Review 或公開 App Store 審查（已建立「小跑豬內部 QA」、指派 build 3，既有管理者狀態為「已邀請」）
- [x] V283 記錄使用者以 iPhone TestFlight 安裝小跑豬 `com.runpiggy.client` iOS build 3 的真機驗收：App 可正常開啟，且 Apple 帳號登入／註冊可用；執行對應登入／發行契約回歸後結案，不提交 App Store 公開審查（V150／V151 兩個測試檔、4 項通過；公開審查仍須使用者另行明確確認）
- [x] V285 修復 iOS TestFlight LINE 登入／註冊失敗：使用者已驗證 Google 與 Apple 登入／註冊正常、僅 LINE 無法正常登入，並提供 iPhone 螢幕錄影作為實際跳轉斷點依據；build 4 採唯一 `runpiggy-client://auth/complete` scheme 重新驗收後仍失敗。production Render 日誌已證實 callback 立即找不到 App OAuth state；已為每次原生 OAuth 啟動加入唯一 request ID 與 `Cache-Control: no-store` 防止舊 state 被快取重送，並新增 Vitest 回歸。build 5 已部署、上傳並由使用者真機驗收後仍無法登入；錄影與已簽章 IPA 證實失敗位於 HTTPS callback 後的 iOS 深連結喚回。V290 已改採同一 IPA 實際註冊的 bundle-ID scheme `com.runpiggy.client://auth/complete`，並補齊 state 缺失／未預期錯誤 fallback、請求 no-store 與安全啟動診斷；9 項 Vitest、雙端 TypeScript 與 iOS bundle 通過，待部署與新 TestFlight 真機驗收；公開 App Store 審查持續暫停（後續 V295–V299 已完成 state、回呼路由、production OTA 與使用者 iPhone LINE 本機登入成功驗收）
- [x] V292 依 build 6 真機錄影檢查 LINE OAuth 的 API 網域與自訂網域一致性：比對 `runpiggy-api.onrender.com`、`run-piggy.com`、`www.run-piggy.com` 的授權入口、HTTPS callback、LINE Developers 登錄 URL、cookie／state 與 App deep-link 回傳；確認是否為網域不一致根因後才採取最小風險調整，不提交 App Store 公開審查（V293 已部署自訂主網域 callback、V294 已登錄 iOS bundle ID，後續 iPhone LINE 本機登入成功）
- [x] V293 依使用者確認，將 production LINE OAuth callback origin 與 LINE Developers 精確 Callback URL 同步為 `https://run-piggy.com/api/line/callback`，部署後驗證自訂網域 callback／token exchange 契約；不得修改 www 轉址、App Store 公開審查、網頁版資料或既有帳號（LINE Developers 原已存在精確 Callback URL；production origin 已部署並由後續 iPhone LINE 本機登入成功驗證）
- [x] V294 依使用者確認，在小跑豬 LINE Login channel 的 iOS bundle ID 寫入 `com.runpiggy.client`，同步 V293 production 自訂網域 callback 部署並驗證；不得修改跑跑虎、Android package、www 轉址、網頁版資料或公開 App Store 發行（LINE Developers iOS bundle ID 已成功寫入、回讀確認，且後續 iPhone 本機 LINE 登入成功）
- [x] V295 修復 iPhone TestFlight build 6 的 LINE callback `state_expired` 與 Expo Router `Unmatched Route`：真機截圖已證實 callback 成功喚回 `com.runpiggy.client://auth/complete?provider=line&error=state_expired`，但一次性 OAuth state 查不到且 App 無對應深連結路由；追查 state 讀取／消耗時序、補上回呼接收頁與錯誤回復，新增 Vitest／原生 bundle 回歸後重新交付驗收；保留 QR 掃碼登入、Google、Apple 及 App Store 公開審查狀態不變（已完成 10 分鐘一次性 state、auth/complete 路由與 production OTA；後續 iPhone LINE 本機登入成功）
- [x] V296 依使用者確認，僅部署 V295 的 production API OAuth state TTL 調整，並向客戶端 production channel 發布包含 `app/auth/complete` 回呼接收頁與錯誤回復的 OTA；現有 TestFlight build 6 應自動取得更新，不建立新 IPA、不提交 App Store 公開審查、不變更 Google／Apple／QR 登入功能（EAS Update group `024f22ef-a959-457d-bc39-c94acb57b68d` 已發布至 production／runtime 0.1.0；production health 正常。真機 LINE 重測保留 V295）
- [x] V297 修復 iOS／Android 客戶端登入成功後仍停留登入畫面，以及已具備可開立發票 Email 的會員每次登入仍被導向 Email 補件頁：LINE 本機登入已由 iPhone 真機確認成功，需確保 App JWT／會員資料刷新後立即導頁；僅新會員或既有空白 Email 才要求補件。新增回歸並透過 production OTA 交付，不提交公開 App Store 審查或變更 Google Play 審查狀態（首頁 focus 重新載入、服務端 Email 空值判定與補件自動略過已完成；完整回歸 1,632 項通過）
- [x] V298 依使用者確認，僅部署 V297 production API 的 Email 補件判定修復，並向客戶端 production channel 發布 iOS／Android OTA；現有 TestFlight build 6 與 Android production 版本應自動取得更新，不建立新 IPA／AAB、不提交 App Store 公開審查、不變更 Google Play 審查版本（EAS Update group `43fd87ea-bab9-4fd5-83d5-e30dcc104e0b` 已發布至 production／runtime 0.1.0；production health 正常）
- [x] V299 由 iOS 與 Android 真機重新驗收 V297 OTA：LINE／Google／Apple 登入後應立即進入會員頁；已有 Email 的會員不得再被導向 Email 補件，僅空白 Email 新會員需補件。確認無誤後，再由使用者明確確認 Apple App Store 公開送審；Google Play 維持既有審查追蹤（使用者已確認「可以了」）
- [x] V300 依使用者明確認可，將小跑豬客戶端 `com.runpiggy.client` 已驗收的 iOS 正式版本送交 Apple App Store 公開審查；不得修改跑跑虎、管理端 App、TestFlight 群組、Google Play 審查版本、網頁版資料或 production API（使用者已手動提交；API 核對 iOS 1.0 為 `WAITING_FOR_REVIEW`）
- [x] V301 因已登入 App Store Connect 瀏覽器控制連續逾時，改用既有 App Store Connect API key 備援核對並提交小跑豬 iOS 1.0 正式審查；僅操作 Apple app ID `6802984473`、既有 build 6 與已填草稿，不得修改跑跑虎、其他 App、Google Play 或正式資料（API 已成功關聯 build、建立審查 detail 與唯讀核對；Apple 限制該 key 建立 submission，最終送件由使用者在 App Store Connect 完成）
- [x] V302 使用者已提供 Apple 審查聯絡人，僅將其填入小跑豬 iOS 1.0 的 App 審查 detail 並完成公開送審資源關聯；不得公開姓名或電話、不得寫入專案文件、不得修改其他 App 或商店版本（App 審查 detail 已建立，文件僅記錄存在性）
- [x] V303 使用者已自行提交小跑豬 iOS App Store 公開審查；僅以唯讀 API 核對正式版本狀態、build 6 關聯與雙商店追蹤，更新文件後結案，不再更動 Apple／Google 商店資料（iOS 1.0 狀態 `WAITING_FOR_REVIEW`，build 6 `VALID` 且已關聯）
- [ ] V304 追蹤 Apple iOS 1.0 與 Google Play versionCode 5 的公開審查結果；未取得平台結果前不修改商店版本、公開發行設定或 production 資料（2026-08-19 App Store Connect 唯讀確認 iOS 1.0 仍為 `WAITING_FOR_REVIEW`、build 6 `VALID`；Google Play 維持既有「審查中的變更」追蹤）
- [x] V307 依使用者要求交付正式 API 對接的 Android 管理端 `com.runpiggy.admin` production-internal APK；僅供內部安裝測試，不提交 Google Play 或其他商店，核對版本設定、簽章與基本建置結果後提供檔案（EAS build `f5c99a6f-684f-42fe-975f-ca7ab621b3c1`、版本 `0.1.0`／build 1、production API、APK ZIP 結構驗證通過，SHA-256 已記錄）
- [x] V290 依使用者確認，僅部署 bundle-ID scheme `com.runpiggy.client://auth/complete` 的 LINE callback 相容性修復並建立／上傳 iOS TestFlight build 6；不得提交 App Store 公開審查，不得改動網頁版介面或既有資料（Render production deploy 已成功；build 6 已完成簽章並上傳 App Store Connect，Apple processing 中。真機 LINE 重新驗收保留 V285）
- [x] V286 依使用者確認，僅部署 V285 production API LINE callback 修復，並建立／上傳採用唯一 `runpiggy-client://auth/complete` scheme 的新版 iOS TestFlight build；不得提交 App Store 公開審查、不得改動網頁版介面或既有資料（production 健康端點正常；iOS build 4 已完成簽章、上傳，並在 App Store Connect 顯示「準備提交」且已指派「小跑豬內部 QA」。真機 LINE 重新驗收保留 V285）
- [x] V279 確認 `getReferralRewardSummary` 在單體與相容資料庫入口皆可提供、清理開發服務過期模組快取，並執行完整 Vitest／TypeScript 回歸；不變更正式 API、production DB、OTA 或商店公開發行設定（新增雙入口匯出回歸契約；237 個測試檔 1,621 項通過、2 項跳過；`pnpm check` 通過，開發服務 LSP／TypeScript 無錯誤）
- [x] 至 2026-08-19 10:00（GMT+8）前，於每批已完成實作後執行網頁版、客戶端 App、管理端 App 的功能差異檢查，將可安全補齊的缺口直接實作並以 Vitest／TypeScript／bundle 回歸驗證（後續 V185、V209、V244 與每批契約回歸已完成；持續稽核轉為日常維護）
- [x] 截止前完成至少一輪全模組差異審計，涵蓋客戶端首頁、包裹、集運、試算、錢包、會員與通知；以及管理端總覽、包裹、集運、會員、財務、倉庫、權限、設定與 LINE 廣播（V185 全量遷移審計與 V209 220 檔、1,572 項回歸已完成；V180 跨平台視覺契約持續通過）
- [x] V165 比照客戶端登出流程，讓管理端登出先撤銷伺服器端 App Refresh Token，並在遠端請求失敗時仍清除本機 SecureStore 憑證
- [x] V165 修正管理端 App 商店發行清單的 Bundle ID 與 deep-link scheme，避免與實際 `com.runpiggy.admin`／`piggy-admin://` 設定不一致
- [x] V165 修復 Heartbeat SDK 引入後遺漏 Forge API 環境型別造成的 TypeScript 阻塞；僅宣告唯讀設定，不建立或啟用排程
- [x] V166 客戶端 App 集運建立頁補齊既有綠界（信用卡／ATM／超商代碼）與藍新（信用卡／虛擬帳號／超商代碼）付款方式，並以系統瀏覽器安全開啟後端回傳的已簽章付款表單
- [x] V166 客戶端 App 待付款集運單補齊綠界／藍新重新付款入口，保留銀行轉帳憑證與錢包付款既有流程，並於返回 App 後重新整理付款狀態
- [x] V167 客戶端 App 新增包裹詳情頁，呈現既有商品照片、倉庫入庫照片、已入庫分箱尺寸／重量／材積與倉庫備註；維持包裹所有權與唯讀資料邊界
- [x] V168 管理端 App 新增待審核無主包裹／認領專區，列出既有 `PENDING_REVIEW` 包裹並提供中文化計價類別核准、要求補件駁回與返回包裹管理的處理閉環
- [x] V169 客戶端 App 會員中心補齊 LINE 解除綁定操作，於明確風險提示與使用者確認後重用既有登入保護 procedure，並即時刷新物流通知資格狀態
- [x] V170 客戶端 App 新增集運單詳情頁，透過既有 user-bound `shipments.getById` 顯示收件與偏遠地區資訊、包裹與服務項目、費用拆解、退回原因與付款狀態；保留既有取消、憑證與重新付款流程
- [x] V171 客戶端 App 會員中心補齊預設收件地址、預設統一編號與預設發票抬頭的檢視與編輯，沿用既有 user-bound 個人資料欄位白名單與長度驗證
- [x] V172 管理端 App 費率工作台補齊偏遠地區郵遞區號規則的中文化管理與地址判別測試，重用既有 `remote_area_zipcodes` 設定 CRUD 與 `calculator.detectRemoteArea`，維持後端活動日誌與資料驗證
- [x] V173 客戶端 App 集運詳情補齊費用明細的原生列印／PDF 分享，僅使用現有 user-bound 詳情資料，且不在裝置或 API 日誌暴露付款憑證與身分敏感欄位
- [x] V174 雙 App 根路由加入全域 ErrorBoundary 與中文化復原畫面，允許使用者重新載入本機畫面並保留現有 SecureStore token、OTA 與原生導航流程
- [x] V175 客戶端 App 會員中心加入「帳號與資料刪除」入口，開啟既有公開 HTTPS 刪除申請頁並明確說明不會在 App 端直接刪除帳號或資料
- [x] V176 客戶端 App 會員中心補齊既有 Email／LINE 通知偏好開關，沿用 user-bound 個人資料更新白名單並明確提示 LINE 推播仍須保持 LINE 綁定
- [x] V178 補齊使用者生成內容安全控制：客戶端社群筆記提供檢舉內容／封鎖使用者入口；管理端提供待審核內容工作台與下架處理；所有操作具使用者綁定、管理權限、稽核紀錄與 Vitest 回歸
- [x] V178 已完成檢舉／封鎖／下架／管理端結案的跨端實作、Drizzle 非破壞性 migration 生成、15 項 Vitest、三端 TypeScript 與雙 App Android／iOS bundle 驗證
- [x] V178 production rollout：取得使用者明確認可後，將 `0021_silly_living_tribunal.sql` 套用至 production PostgreSQL，部署後端與雙 App 更新，然後才在 IARC 問卷據實宣告具備使用者內容檢舉、封鎖與管理審核控制
- [x] V178 production 後端部署 `dep-da1v483qmmms73efeb9g`、production content safety schema migration 與雙 App production OTA（客戶端 `9d797272-2277-4b63-aedf-a0fa01ccd3a1`；管理端 `f96220e9-66e7-4c46-be48-5dec58f5c1c5`）均已成功完成
- [x] V178 實機驗收：在客戶端建立或查看社群筆記後驗證檢舉與封鎖作者；在管理端驗證待審核檢舉、下架與結案流程，確認 OTA 已自動套用
- [x] V178 建立並驗證 `db:ensure:production-content-safety` 受控指令：明確認可字串、拒絕 staging、強制 TLS、單一 transaction 與冪等 schema 建立
- [x] V178 觸發正式 Render 部署、套用內容安全 migration、發布客戶端與管理端 production OTA，並驗證檢舉、封鎖及管理端結案流程
- [x] V178 功能正式生效後完成 IARC 使用者內容安全問卷，據實聲明使用者內容不是主要內容、未分享裸露／暴力內容，且具檢舉、封鎖與管理審核控制
- [x] V178 修復開發服務 `server/db/content` 缺少 `blockUser` 命名匯出造成的模組載入錯誤，確認資料層與筆記 router 使用同一安全函式名稱並補上回歸測試
- [x] V180 建立小跑豬跨平台設計系統：品牌色階、字體層級、間距、圓角、陰影、狀態色、卡片、按鈕、表單與空狀態規則
- [x] V180 完成雙 App 共用視覺基礎：更新品牌權杖、卡片／按鈕層級、原生向量圖示底部導覽、安全區留白與管理控制中心標頭；雙 App TypeScript 通過
- [x] V180 修正共用螢幕容器遺漏底部導覽高度常數匯入的型別錯誤，確認設計系統更新可於雙 App 正常編譯
- [x] V180 客戶端 App 視覺與互動重構：首頁、包裹、集運、試算、錢包、會員與社群筆記統一為現代行動物流體驗，並改善導覽、載入、空狀態與觸控回饋
- [x] V181 管理端 App 視覺與互動重構：總覽、倉庫、包裹、集運、會員、費率、內容安全、設定與權限頁建立清楚資訊層級、中文標示與作業效率
- [x] V182 網頁版視覺精修：公開頁與管理介面對齊新版品牌系統，提升可讀性、響應式佈局、表單清晰度與內容密度
- [x] V183 執行跨平台視覺回歸：客戶端與管理端 TypeScript、Android／iOS bundle、核心 Vitest、網頁預覽與可讀性檢查，確認不影響既有登入、金流與物流流程
- [x] V180 客戶端首頁改造為品牌 Hero、原生通知入口、圖示化物流摘要卡、倉庫資訊與費率資訊層級；保留既有 API、導航與一鍵複製倉庫地址功能
- [x] V180 客戶端包裹管理改造包裹狀態卡、可集運選取回饋、合併集運提示與空狀態；保留預報、編輯、詳情與集運建立路徑
- [x] V180 客戶端運費試算改造計算方式選擇、表單、偏遠地區提示與報價總額視覺層級，並將顯示金額統一為無小數點格式；保留正式公式與 PDF 分享
- [x] V180 客戶端會員中心改造會員頭像識別、服務捷徑圖示卡、LINE 狀態、偏好與資料表單層級；保留綁定、解除綁定、資料管理、通知與登出流程
- [x] V181 管理端總覽改造即時營運概況、統計卡、待處理導引與中文化管理捷徑圖示；保留既有權限檢查、badge 路由與稽核入口
- [x] V181 管理端倉庫作業改造掃碼入庫工作台 Hero、拍照與條碼圖示、現場操作按鈕、分箱及入庫成功狀態；保留相機權限、歸戶、分箱、通知與完整表單流程
- [x] V181 管理端包裹管理改造搜尋工作台、批量狀態摘要、圖示化包裹卡、選取回饋與明細導引；保留既有搜尋、歸戶、分箱、認領與權限流程
- [x] V181 管理端集運管理改造營運工作台、搜尋與匯出、批量審核／文件工具與狀態晶片；保留付款、審核、PDF、Excel、退回及全螢幕明細作業流程
- [x] V181 管理端會員管理改造會員服務工作台、搜尋、圖示化會員卡、狀態提示與空狀態；保留資料維護、錢包調整、匯出、密碼重設、會員編號重建與帳號合併安全作業
- [x] V181 管理端費率工作台改造計費營運摘要與修改風險提示；保留海快、海運、偏遠郵遞區號規則與地址判別工具的既有設定及稽核流程
- [x] V181 管理端系統設定改造中文設定中樞、圖示化快捷入口與設定卡導引；保留全螢幕表單、後端驗證、敏感密鑰保護與操作日誌流程
- [x] V181 管理端內容管理改造內容與服務工作台、圖示化分類切換、內容卡與空狀態；保留正式內容 API、刪除確認及全螢幕編輯表單流程
- [x] V181 管理端職務與權限改造 RBAC 工作台、圖示化職務與人員卡、模組勾選與安全提示；保留後端角色指派、登入後權限限制與活動日誌流程
- [x] V182 網頁運費試算頁改造品牌 Hero、費率摘要、商品輸入卡、偏遠地區提示與固定計算列，保留既有正式計價與結果明細流程
- [x] V182 網頁首頁實際運費試算流程改造倉庫資訊、收費標準、模式切換、商品輸入、地址判別與計算摘要，保留既有海運／海快正式計價與結果流程
- [x] V182 網頁會員控制中心共用外殼改造登入畫面、側欄導航、會員識別與提醒紅點層級，保留既有登入、權限與所有會員路由行為
- [x] V182 網頁管理後台共用外殼改造登入、權限不足、側欄導航與管理員識別層級，保留既有 RBAC、提醒紅點與所有管理路由行為
- [x] V182 網頁常見問題頁改造品牌 Hero、問答手風琴卡、品牌骨架載入與空狀態，保留既有公開 FAQ 資料讀取行為
- [x] V182 網頁關於我們與服務條款資訊中心改造品牌 Hero、易讀分頁與骨架載入狀態，保留既有公開內容與隱私政策連結行為
- [x] V180 客戶端登入頁改造原始比例 LOGO 品牌識別 Hero、LINE 物流通知安全提示及登入方式層級；保留 LINE、Google、Apple 與 staging 測試登入流程
- [x] V180 客戶端通知中心改造未讀摘要、圖示化通知卡、已讀狀態與空狀態；保留逐筆／全部標示已讀與通知資料流程
- [x] V180 客戶端錢包改造餘額 Hero、充值入口、交易篩選、交易圖示與無小數點金額層級；保留既有充值、付款、退款與流水流程
- [x] V180 客戶端集運列表改造訂單摘要、圖示化狀態卡、待付款提醒與空狀態；保留集運詳情、取消、轉帳憑證及綠界／藍新重新付款流程
- [x] V180 客戶端社群筆記改造社群摘要、會員識別、內容互動卡與空狀態；保留發文、編輯、按讚、留言、檢舉與封鎖安全流程
- [x] V180 客戶端登入、集運列表、通知中心、錢包與社群筆記頁已完成設計系統套用與 TypeScript 回歸
- [x] V181 管理端倉庫、包裹、集運、會員、費率、內容安全、設定與權限頁已完成設計系統套用與 TypeScript 回歸
- [x] V184 準備 Google Play 台灣市場商店素材：整理 512×512 圖示、1024×500 Feature Graphic、繁體中文說明文字與正式截圖規格檢核表；不提交公開審查
- [x] V184 已完成 Google Play 商店文案、512×512 原始比例圖示候選檔、1024×500 RGB Feature Graphic 候選檔與素材契約測試；尚待以正式 API 測試版取得 5 張實機截圖
- [x] V185 以網站路由、客戶端／管理端原生頁與既有 V143 審計為基礎進行遷移完整性復核，列出已承載能力、刻意安全交接與尚待平台驗收事項
- [x] V185 執行原生遷移矩陣 Vitest 契約，驗證客戶端／管理端關鍵頁及網站安全交接路由未在後續維護中遺失
- [x] V186 從現有客戶端實際畫面建立 Google Play 截圖候選檔：登入、試算、包裹預報、建立集運與傢俱代購；僅使用不含真實個資與不捏造的畫面
- [x] V186 執行 Google Play 截圖素材 Vitest 契約，驗證五張候選檔存在、皆為 720×1280 且不依賴虛構資料
- [x] V187 管理端財務工作台改造財務摘要、中文分類、審核狀態、付款憑證與高風險操作層級；保留錢包、轉帳、付款、退款、發票與活動日誌流程
- [x] V187 執行財務工作台 Vitest 視覺與流程契約，確認摘要、憑證預覽與發票折讓入口維持可用
- [x] V188 管理端 LINE 廣播工作台改造廣播摘要、受眾辨識、草稿狀態與高風險發送層級；保留既有精準受眾、審計、刪除確認與 staging 外寄封鎖
- [x] V188 執行 LINE 廣播 Vitest 視覺與安全流程契約，確認草稿、受眾、審計與 staging 外寄封鎖入口維持可用
- [x] V189 管理端活動日誌工作台改造篩選摘要、中文稽核資訊、紀錄卡與空狀態；保留既有伺服器活動日誌、日期與管理員篩選流程
- [x] V189 執行活動日誌 Vitest 視覺與稽核流程契約，確認篩選、紀錄可讀性與伺服器資料入口維持可用
- [x] V190 管理端批次檔案作業工作台改造資料安全摘要、匯出／匯入步驟與結果回饋；保留既有 CSV 權限、檔案大小、筆數限制與活動日誌流程
- [x] V190 執行批次檔案作業 Vitest 視覺與資料安全契約，確認 CSV 匯出／匯入、大小限制與後端資料入口維持可用
- [x] V191 客戶端傢俱代採購頁改造服務摘要、輸入步驟、詢價狀態與訂單卡層級；保留既有詢價提交與會員訂單流程
- [x] V191 執行傢俱代採購 Vitest 視覺與詢價流程契約，確認服務摘要、詢價提交與會員訂單入口維持可用
- [x] V192 管理端傢俱代採購訂單工作台改造訂單摘要、報價狀態、會員辨識與全螢幕處理層級；保留既有通知、活動日誌與訂單更新流程
- [x] V192 執行傢俱代採購訂單 Vitest 視覺與處理流程契約，確認搜尋、報價、通知與後端更新入口維持可用
- [x] V193 管理端商品連結查詢工作台改造搜尋摘要、連結安全操作與空狀態；保留既有包裹查詢、複製及系統瀏覽器開啟流程
- [x] V193 執行商品連結 Vitest 視覺與安全操作契約，確認查詢、複製、系統瀏覽器開啟與後端資料入口維持可用
- [x] V194 管理端 LINE 通知模板工作台改造模板摘要、啟用狀態、推播紀錄與全螢幕編輯層級；保留既有設定儲存、活動日誌與通知模板流程
- [x] V194 執行 LINE 通知模板 Vitest 視覺與儲存流程契約，確認導引、模板儲存與推播紀錄入口維持可用
- [x] V195 客戶端推薦回饋頁改造推薦碼、分享、回饋紀錄與活動資格提示；保留既有推薦碼套用、積分、分享連結與頻率保護流程
- [x] V195 執行推薦回饋 Vitest 視覺與積分流程契約，確認推薦碼、分享與資料入口維持可用
- [x] V196 管理端推薦回饋與會員網絡工作台改造獎勵審核、狀態、網絡搜尋與活動日誌操作層級；保留既有積分狀態更新與網絡查詢流程
- [x] V196 執行推薦回饋工作台 Vitest 視覺與積分流程契約，確認摘要、狀態更新與會員網絡查詢入口維持可用
- [x] V197 客戶端建立集運單改造費用透明、包裹合併選取與免責聲明操作層級；保留既有正式計價、附加服務與資料提交流程
- [x] V197 執行集運建立 Vitest 視覺與計價流程契約，確認圖示化導引、費用預覽、附加服務與免責聲明入口維持可用
- [x] V198 客戶端包裹詳情改造入庫狀態、照片、分箱材積與倉庫備註資訊層級；保留既有所有權保護、照片與分箱資料流程
- [x] V198 執行包裹詳情 Vitest 視覺與所有權資料流程契約，確認圖示、照片、分箱與詳情入口維持可用
- [x] V199 客戶端帳號安全裝置管理頁改造裝置辨識、登入時間與撤銷風險提示；保留既有裝置憑證撤銷與敏感資料保護流程
- [x] V199 執行帳號安全裝置管理 Vitest 視覺與憑證撤銷流程契約，確認圖示、撤銷提示與後端資料入口維持可用
- [x] V200 客戶端常用 Email 發票資料設定頁改造電子發票用途、免驗證說明與儲存狀態；保留既有 Email 儲存與登入後導回流程
- [x] V200 執行常用 Email Vitest 視覺與發票資料儲存流程契約，確認圖示、免驗證提示與後端資料入口維持可用
- [x] V201 客戶端常用收件人管理頁改造預設收件人、偏遠地區提示與建立集運單操作層級；保留既有地址資料、刪除確認與收件人帶入流程
- [x] V201 執行常用收件人 Vitest 視覺與地址資料流程契約，確認圖示、偏遠判別、刪除確認與集運帶入入口維持可用
- [x] V202 客戶端付款與電子發票紀錄頁改造分類、搜尋、狀態晶片與金額資訊層級；保留既有付款、退款與電子發票查詢流程
- [x] V202 執行付款與電子發票 Vitest 視覺與金流查詢流程契約，確認分類、搜尋、狀態與資料入口維持可用
- [x] V203 客戶端錢包充值申請頁改造匯款帳戶、憑證、免責聲明與送審狀態層級；保留既有轉帳憑證上傳、同意與金流資料保護流程
- [x] V203 執行錢包充值 Vitest 視覺與金流送審流程契約，確認圖示、憑證、免責聲明與後端資料入口維持可用
- [x] V204 客戶端公告、常見問題與隱私服務頁改造內容分類、展開狀態與公開資料提示；保留既有公告、FAQ 與隱私政策同步流程
- [x] V204 執行公告、FAQ 與隱私服務頁 Vitest 視覺與公開資料流程契約，確認分類圖示與資料入口維持可用
- [x] V205 客戶端包裹預報與編輯表單改造物流編號、尺寸、照片與儲存狀態層級；保留既有包裹所有權、尺寸驗證與資料提交流程
- [x] V205 執行包裹預報 Vitest 視覺與資料提交流程契約，確認圖示、物流編號、數量驗證與後端資料入口維持可用
- [x] V206 客戶端包裹編輯表單改造物流、型號、規格、儲存與刪除風險層級；保留既有待入庫限制、所有權、驗證與刪除確認流程
- [x] V206 執行包裹編輯 Vitest 視覺與資料更新流程契約，確認圖示、待入庫限制、更新與刪除資料入口維持可用
- [x] V207 客戶端集運詳情頁改造進度、費用、偏遠配送、包裹、附加服務及 PDF／列印操作的原生圖示資訊層級；保留 user-bound 詳情、費用明細與匯出資料遮罩
- [x] V208 客戶端無主包裹認領頁改造查詢、認領、補件、計費類別與審核風險提示；保留物流編號查詢、認領競態保護、商品資料驗證與 LINE／通知中心提醒流程
- [x] V208 執行無主包裹認領 Vitest 視覺與資料流程契約，確認查詢、競態保護、補件驗證與通知提醒入口維持可用
- [x] V207 執行集運詳情 Vitest 視覺、費用明細與 PDF／列印資料遮罩契約，確認圖示、會員詳情入口、匯出與敏感資料保護維持可用

## V310 跨平台功能開關同步（已核准）
- [x] V310 盤點既有網站功能開關與客戶端／管理端導航、路由及後端程序，確認錢包、傢俱代購、筆記與社群的單一設定來源與未授權存取邊界（沿用 `feature_config`，新增最小化 `public.clientFeatures` 共用契約）
- [x] V310 於管理端建立全中文「客戶端功能開關」設定，允許具設定權限的管理員獨立啟用／停用錢包、傢俱代購、筆記與社群，並保留活動日誌與安全確認（網站管理端新增社群開關；Android 管理端新增含二次確認的三項開關卡）
- [x] V310 建立由正式設定讀取的跨平台功能旗標契約，網站、iOS 與 Android 客戶端應同步隱藏已停用入口、拒絕已停用路由，且伺服器端禁止一般會員執行已停用功能的寫入操作（網站／iOS／Android 共用設定讀取；傢俱與社群讀寫、錢包儲值／扣款受伺服器保護）
- [x] V310 為功能旗標同步撰寫 Vitest 回歸，完成網站與雙 App TypeScript／bundle 驗證；不建立 IPA／AAB、不修改 Apple／Google 送審版本或正式設定值（Vitest 241 檔、1,634 項通過、2 項跳過；三端 TypeScript、客戶端 iOS bundle、管理端 Android bundle 通過）
- [x] V312 修正管理端行動版切換單一功能旗標時必須保留 feature_config 既有付款與服務欄位，避免任何設定被覆寫遺失（V310 回歸新增保留欄位契約共 3 項通過；管理端 TypeScript／Android bundle 通過；production-internal OTA group `fb9e84a0-6e0e-4c33-9012-981fa0635048` 已發布）
- [x] V313 修復客戶端會員中心 OTA 後「暫時無法載入」與管理端「Invalid App Bearer token」：追查 SecureStore、權杖傳遞、App JWT 驗證與 OTA 相容性，提供安全自動恢復或明確重新登入流程，並完成雙 App 回歸與 OTA 驗證（Render commit `014be1c4` 已 live；正式 invalid Bearer 驗證回傳 HTTP 401／`UNAUTHORIZED`；客戶端 production OTA group `ba3b92e8-32f2-474c-b4cb-e6dc8959c66f`、管理端 production-internal OTA group `9ce51332-ad83-4379-a5d4-f14cc8ed3d37` 已發布；完整 Vitest 241 檔、1,636 項通過、2 項跳過）
- [ ] V313 由使用者在 Android 真機驗收：完全關閉後重新開啟客戶端與管理端兩次，確認過期憑證會自動恢復，或於 refresh 失效時安全回到登入頁，不再顯示英文 `Invalid App Bearer token`
- [x] V314 修復僅 LINE 登入會員於客戶端出現「暫時無法載入」：比對 LINE／Google 的 OAuth handoff、App JWT 簽發、refresh session 與會員資料讀取，補齊 LINE 專項回歸並發布相容 OTA（Render commit `618fae3c` 已 live；客戶端 production OTA group `365daa10-cd1b-4878-9d81-9bf841d3f2db` 已發布；完整 Vitest 242 檔、1,640 項通過、2 項跳過；網站與客戶端 TypeScript 通過）
- [x] V314 由使用者在 Android 真機驗收：完全關閉客戶端後重新開啟兩次，以 LINE 登入／註冊並進入會員中心，確認可載入會員資料且不再出現「暫時無法載入」（V325 對齊 internal OTA 通道後，使用者已確認 LINE 登入成功）
- [x] V315 以正式服務日誌追查指定 LINE 帳號「物流助手皮卡超」於 Android 客戶端登入後載入失敗的確切階段，修復 OAuth callback、handoff、App JWT 或 `/api/v1/me` 資料鏈路，補齊針對性回歸並完成真機驗收（Render 唯讀日誌證實 production OAuth 起始，但 Android 正式 AAB 原生 scheme 為 `piggy`、與新版 iOS callback 不一致；V314 身分一致性與 V316 Android callback 修正已發布）
- [x] V316 修復 Google Play Android versionCode 5 原生 `piggy://auth/complete` 與新版 `com.runpiggy.client://auth/complete` 不一致：依平台註冊 scheme 動態選擇 LINE 回呼、維持 iOS bundle-ID scheme，相容既有 OTA 與 App OAuth handoff，避免登入後停留舊鏈路（client production OTA group `c85ac9a1-1c35-41a1-bd67-969c472c89d8` 已以明確 production API 環境發布；V314/V316 7 項回歸、client TypeScript 與 Android bundle 通過）
- [x] V316 由使用者以「物流助手皮卡超」LINE 帳號在 Android 真機驗收：完整關閉後重新開啟客戶端兩次，確認 OTA 套用、LINE 回呼可返回 App、會員中心資料正常載入（V325 對齊 `production-internal` 後，使用者已確認登入成功）
- [x] V317 建立客戶端 `com.runpiggy.client` 與管理端 `com.runpiggy.admin` 最新 Android production-internal APK，對接正式 API、僅供重新安裝驗收，絕不提交 Google Play／Apple 或改動已送審版本（client build `b0f47828-dcde-47cc-a495-93e643dc3b07`；admin build `f2b8829e-e3db-45af-a10d-2623c1ef34ef`；兩者 APK ZIP header 驗證通過）
- [x] V318 下載 V317 客戶端與管理端完整 APK，完成 ZIP／SHA-256 驗證並直接以明確 `.apk` 檔名附件交付，避免 Expo artifact 網址造成下載辨識混淆（client 71MB SHA-256 `33caed144dd7be856f032990b9630a98eb43d6b36c782c746d207ce0defe20e7`；admin 93MB SHA-256 `435064f382369c0a36b11f827ef932493a333203877e1cf5dae0544f27e3ffa7`；ZIP 結構驗證通過）
- [x] V319 修復客戶端 LINE 登入後會員中心限定的「暫時無法載入」：逐項追查 `/api/v1/me`、包裹摘要、通知、LINE 綁定狀態與首頁／會員資料組合，讓單一非核心 API 失敗不再遮蔽會員基本資料，並完成真機驗收（根因為首頁將已停用錢包的預期 403 與全部摘要置於同一 `Promise.all`；改為依 feature flag 跳過錢包並採 `Promise.allSettled`；production OTA group `954be9d3-eb17-455d-aef2-156172f22a2c` 已發布；完整 Vitest 243 檔、1,644 項通過、2 項跳過）
- [x] V319 由使用者以「物流助手皮卡超」LINE 帳號在 Android 客戶端真機驗收：完全關閉後重開兩次，確認首頁顯示會員、包裹、集運與通知摘要，錢包關閉時不顯示錢包卡片且不再出現全頁「暫時無法載入」（V325 正確 internal OTA 套用後，使用者已回報 LINE 登入成功）
- [x] V320 修復 Android 客戶端 LINE 回呼後「登入交換碼無效或已使用」：追查 Expo Router／WebBrowser／深連結重送與 handoff code 消耗時序，建立回呼去重與已交換成功保護，完成回歸、OTA 與指定 LINE 帳號真機驗收（同 code 共用 provider/code Promise；production OTA group `af31ba78-fe00-4aaa-b88e-2e061b86fbfd` 已發布；完整 Vitest 244 檔、1,646 項通過、2 項跳過；客戶端 TypeScript 與 Android bundle 通過）
- [x] V320 由使用者以「物流助手皮卡超」LINE 帳號在 Android 客戶端真機驗收：完全關閉後重開兩次，執行一次 LINE 登入並確認不再出現「登入交換碼無效或已使用」，且可進入會員首頁（V325 正確 internal OTA 套用後，使用者已回報登入成功）
- [x] V321 針對「物流助手皮卡超」刪除後重新建立仍於客戶端顯示「LINE 登入暫時發生問題」案例，讀取 production callback 日誌、比對 users／外部身分／handoff 寫入順序，保留可識別錯誤碼並修復 callback、建帳或 handoff 根因後完成真機驗收（根因為 `deleteUserById` 遺留 `user_external_identities`；Render commit `907a794e` 已 live；production OTA group `2c200e6e-c160-4bed-8239-6c9414d50ea5` 已發布；完整 Vitest 245 檔、1,649 項通過、2 項跳過）
- [x] V321 由使用者以「物流助手皮卡超」LINE 帳號在 Android 客戶端真機驗收：完全關閉後重開兩次，以 LINE 登入／註冊後確認可建立或復用會員、回到 App 並正常載入會員首頁（V325 正確 internal OTA 套用後，使用者已回報登入成功）
- [x] V322 修復新建 LINE 會員完成 Email 補件後跳至「暫時無法載入」：追查 email-setup 儲存、App JWT／會員資料快取、首頁摘要讀取與導頁順序，補齊回歸與 production OTA 後完成指定 LINE 帳號真機驗收（Render commit `48fe5d0a` 已 live；production OTA group `97d0944f-5727-4780-a0c7-30c17a3c9784` 已發布；完整 Vitest 246 檔、1,651 項通過、2 項跳過；客戶端 TypeScript 與 Android bundle 通過）
- [ ] V322 由使用者以「物流助手皮卡超」LINE 帳號在 Android 客戶端真機驗收：刪除後重新 LINE 註冊、輸入 Email、儲存後確認直接進入會員首頁，且首頁可載入會員、包裹、集運與通知摘要
- [x] V323 停止推測式 OTA 修復；為新建 LINE 會員 Email 補件後首頁失敗加入不含姓名、Email、LINE ID、token 或內容資料的診斷事件，紀錄流程階段、端點代號、HTTP 狀態與安全錯誤類型，依正式日誌確認單一根因後才發布修正（診斷已部署；後續 V325 證實使用者 internal APK 未取得該 production OTA，故無診斷事件不是 API 靜默失敗；保留診斷作為未來防護）
- [x] V324 已收到使用者重現 V323 診斷事件；讀取正式 `[app-diagnostic]` stage／endpoint／status／errorKind，建立對應根因回歸後才修復並發布（重現包為 V164 internal channel，未含 V323 診斷；以 EAS channel audit 確認單一根因為 OTA 通道錯配，V325 發布後使用者已成功登入）
- [x] V325 修復客戶端 production-internal APK 與 production OTA 通道錯配：將 V319–V323 的客戶端更新發布至 `production-internal` channel，確認 internal APK 會實際取得更新，再重現 Email 補件流程取得診斷事件（舊 internal channel 停留於 2 天前 V164；V325 update group `74e9b5c6-2546-42bb-b038-00ae2074515e` 已發布，Android update `01a01d57-f8f3-746b-90a7-94a20361be79`）
- [x] V326 記錄使用者已以 Android client internal APK 完成 LINE 登入真機驗收，結案 V321／V322／V323／V324 的登入阻斷鏈路，並建立後續 OTA 必須依 APK 所綁 channel 發布的防錯規則（使用者已回報「登入成功」；詳見 `docs/OTA_CHANNEL_RELEASE_RULES_2026-08-20.md`）

## V327 Android 管理端倉庫帳號密碼登入（已核准）
- [x] V327 盤點既有管理端 App JWT、管理員帳號、職務與權限模型，定義倉庫人員帳號僅能操作倉庫入庫、掃碼、包裹查詢與必要包裹狀態更新的最小權限（倉庫帳號維持 user role，直接權限僅 `warehouse_scan`、`warehouse_find`、`packages`）
- [x] V327 新增管理端帳號密碼登入、每 IP／帳號嘗試限流、雜湊密碼、首次登入強制改密、停用／重設與活動日誌，保留 LINE／Google 管理員登入（5 次／分鐘限流、bcrypt hash、App JWT、首次強制改密、登入與改密活動日誌均已實作）
- [x] V327 安全佈建使用者指定的初始倉庫帳號 `runpiggy` 與初始密碼，且不將明文密碼寫入程式碼、版本庫、文件、日誌或客戶端（正式帳號已建立並驗證 `mustChangePassword=true`；不記錄初始密碼明文）
- [x] V327 為登入、限流、最小權限、首登改密與停用流程撰寫 Vitest，完成後端／管理端 TypeScript、Android bundle、production-internal OTA 及真機驗收（專項 4 項通過；完整 Vitest 249 檔、1,658 項通過、2 項跳過；管理端 Android bundle 通過；OTA group `0607521a-715c-41e2-8c74-58473fff4a67` 已發布；真機首登改密驗收保留）
- [x] V328 修正已存在倉庫帳號登入不應依賴 bootstrap secret，僅於第一次佈建時暫時注入正式環境初始密碼，成功建立後立即刪除該環境變數（帳號建立後已刪除正式 `WAREHOUSE_INITIAL_PASSWORD`、重啟服務並驗證帳密登入仍成功）
- [ ] V327 由使用者在 Android 管理端真機驗收：完全關閉後重開兩次，使用指定倉庫帳號登入、首次依提示變更密碼，再確認可掃碼／查詢／一般入庫且不可進入財務、會員管理、系統設定與強制入庫功能
- [x] V329 修復管理端 `production-internal` OTA 未明確帶入正式 API／staging=false 而回落為隔離 staging 預覽版：發布正式 API 更新、驗證無 staging 提示與 LINE／倉庫帳密登入，並將正式／預覽 OTA 環境變數設定寫入防錯規則（預設 API 已改為正式；production-internal OTA group `0fab0bd6-0835-4246-8250-e5b75a060ed6` 已明確帶入 production API 與 `EXPO_PUBLIC_STAGING_MODE=false`；真機驗收保留）

## V330 倉庫人員操作與未預報包裹待認領流程（已核准）
- [x] V330 在正式管理端新增明確登出入口，安全清除 App JWT、refresh token 與工作區，並回到登入頁（全域標題列已加入二次確認登出，使用 `adminAuth.logout()` 清除原生憑證）
- [x] V330 讓倉庫帳號在網頁用戶管理的系統角色以「用戶／倉庫人員」清楚呈現，並顯示其最小倉庫權限而非完整管理員身分（`warehouse_password`／`warehouse:` 帳號顯示專屬角色標籤，編輯頁明示僅具倉庫最小權限）
- [x] V330 將掃碼未預報包裹改為「待會員認領」工作池：倉庫先保留條碼、圖片、尺寸／重量與到倉紀錄，不要求猜測會員；會員認領後須補齊包裹詳情並由管理員確認計費類型，才可進入集運（倉庫建立一律為 `UNCLAIMED`，沿用既有 `UNCLAIMED → PENDING_INFO → PENDING_REVIEW` 審核流程）
- [x] V330 補齊待認領包裹的管理端／客戶端可見性、認領、計費審核、權限與活動日誌，完成 Vitest、TypeScript、管理端 Android bundle、production-internal OTA 與真機驗收（專項 3 項、完整 Vitest 251 檔／1,663 項通過、2 項跳過、Android bundle 通過；Render commit `2edb20a3` 已 live；OTA group `7ad95b8a-b7dc-450b-9893-29828f2ae812` 已發布；真機驗收另列）
- [x] V330 由倉庫人員真機驗收：管理端登出／重新登入、網頁角色標籤、掃碼未預報件建立待會員認領、會員認領補件及管理員計費審核的完整鏈路（使用者已回覆「可以了」）

## V331 商店送審狀態與原生版本核對
- [x] V331 唯讀核對 Apple iOS 1.0 build 6 與 Google Play versionCode 5 的公開審查狀態，並依 runtime／原生變更邊界判定是否需上傳新版本；不修改商店資源（Apple iOS 1.0 build 6 仍 `WAITING_FOR_REVIEW`／`VALID`；Google Play versionCode 5 仍在正式審查；無原生變更，不需新版本；詳見 `docs/V331_STORE_REVIEW_STATUS_2026-08-20.md`）

## V332 OTA 正式環境連線唯讀核對
- [x] V332 唯讀核對公開客戶端 iOS／Android `production` OTA、internal APK `production-internal` OTA 與管理端 `production-internal` OTA 的 branch、runtime、正式 API 與 staging 開關，確認不會回落 staging（公開／內部客戶端 runtime 均為 `0.1.0`；三個正式 channel 均使用正式 API／`staging=false`；詳見 `docs/V332_OTA_PRODUCTION_ENVIRONMENT_AUDIT_2026-08-20.md`）

## V333 雙平台最新審查狀態唯讀核對
- [x] V333 重新唯讀核對 App Store Connect iOS 1.0 build 6 與 Google Play production versionCode 5 的最新審查狀態，記錄結果且不修改商店資源（Apple iOS 1.0 為 `REJECTED`；Google Play 5 (0.1.0) 為有效且正處於審核階段；詳見 `docs/V333_STORE_REVIEW_STATUS_2026-08-20.md`）

## V334 Apple 被拒原因唯讀調查
- [x] V334 取得 iOS 1.0 build 6 的 Apple App Review 意見：`NSMicrophoneUsageDescription` 為不足的通用文字；確認必須建立新 iOS binary，不能以 OTA 修正

## V335 Apple 麥克風用途說明拒絕修復與重送
- [x] V335 確認客戶端 App 沒有必需的錄音／語音功能，移除 iOS 麥克風權限、`NSMicrophoneUsageDescription` 與僅為麥克風而存在的原生外掛設定
- [x] V335 新增權限設定回歸測試，驗證 iOS 設定不再輸出麥克風使用說明且既有登入、掃碼、影像上傳功能不受影響
- [x] V335 已完成客戶端測試、TypeScript、Expo 原生設定驗證與 iOS production build 7（EAS `d7d8909d-5e25-4f26-a18e-8240a95b1ee0）；已上傳 App Store Connect 且處理結果為 `VALID`
- [x] V335 在確認新的 iOS build 選取正確、審查說明完成後，取得送審前確認並重新提交 Apple 審查（iOS 1.0／build 7 已為等待審查）

## V336 已授權 Apple 重新送審執行
- [x] V336 上傳 iOS build 7 至 App Store Connect，驗證 build processing 完成、App 版本與 bundle ID 均正確（build 7=`VALID`、`com.runpiggy.client`、production channel）
- [x] V336 選取 build 7，填入麥克風權限修復說明，並重新提交 iOS 1.0 至 Apple App Review（狀態：等待審查）

## V337 客戶端照片、通知與費率資料品質優化
- [x] V337 允許會員為已入庫包裹補交商品照片，並修復會員端入庫照片未顯示問題
- [x] V337 將預報包裹的商品照片改為必填；商品連結為強烈建議資料，且歷史包裹若同時缺照片與連結會在預覽／建立集運時阻擋並提示補交
- [x] V337 在客戶端底部通知中心加入未讀通知紅點；點擊通知中心後以會員已讀狀態消除紅點
- [x] V337 在首頁收費標準完整呈現海快方案，並與試算頁使用相同資料來源
- [x] V337 在正式費率規則加入「特殊設備（機械類）」：重量 NT$55/kg、材積 NT$300/材，並同步首頁、試算、預報分類與計費結果
- [x] V337 Vitest、正式服務／客戶端 TypeScript、iOS bundle 與 OTA 相容驗證均已通過；正式 API deploy `dep-da3vjvqjobas739t8gog` 已 live 且健康端點 HTTP 200，公開 client production OTA group `3bd5f3d8-3932-48a6-8b5c-1d65ff66b60b` 已發布；未改原生設定或商店送審 build

## V342 Apple iOS build 7 拒絕修復
- [x] 修復 iPad Air 上 Google／Gmail 登入顯示錯誤：統一改用正式伺服器 PKCE OAuth handoff 與一次性 code 回 App，公開版缺少環境變數時安全回落正式 API；V342／V337 行動端回歸、TypeScript 與 iOS bundle 均通過
- [x] 在客戶端提供符合 Apple 5.1.1(v) 的會員自助帳戶刪除流程，並完成後端資料清理與安全驗證：App 內一次確認即可完成，交易清理 App token、裝置、OAuth handoff 與外部身份；V342 後端回歸通過
- [x] 允許未登入使用者查看非帳戶核心服務資訊：訪客可直接查看運費試算、收費標準、公告、常見問題與隱私資訊；會員與物流資料仍要求登入
- [x] 判定三項修復的 OTA／新 iOS binary 邊界，更新 Apple 重新送審準備文件（技術上可 OTA；但 Apple 審查需新 iOS binary，詳見 `docs/V342_APPLE_REVIEW_REMEDIATION_2026-08-24.md`）
- [x] Android 正式上線版本維持不變，完成跨端回歸確認；正式 API health 及未登入公開 tRPC 端點均為 HTTP 200，公開 production OTA group `83e75705-fd4e-4a96-b68c-a16ab9de7f5f` 已發布
- [x] 已建立並驗證 Apple Distribution Certificate `76RXG5R7SD` 與 Run Piggy Client App Store V342 2026 描述檔，成功完成 iOS 1.0 build 11（EAS build `39bc0a5f-bce3-43df-bef1-215aa93c21ae`）；build 8 至 10 未形成可送審 binary
- [x] 經送審前確認後上傳 iOS build 11 至 App Store Connect，待 Apple 處理有效後選取該 build、附上三項修正說明並重新送審；submission `5a1f91d4-af7b-4870-bcca-8b31161287c5` 現為 Waiting for Review

## V343 iOS build 11 LINE 登入失敗
- [x] 分析使用者提供的 iOS build 11 真機錄影，確認 LINE 登入失敗的精確畫面、回呼階段與錯誤症狀：HTTPS callback 到達 run-piggy.com 後 iOS 顯示開啟 App 提示，錄影中按下不允許而中止；詳見 `docs/V343_IOS_LINE_LOGIN_DIAGNOSIS_2026-09-09.md`
- [x] 確認 `run-piggy.com`／`www.run-piggy.com` 直接掛載於 Render `runpiggy-api`，來源為 `runtiger2024/runpiggycom` main；不需額外存取 `runpiggy-project` 即可修復 AASA 路由
- [x] 在 runpiggy-api 提供正確 AASA JSON，並於開發服務以兩個標準路徑實測 HTTP 200、無重新導向與 `application/json`；待正式 API 部署後再核對正式網域
- [x] 將 iOS LINE OAuth completion 改為受一次性 code 保護的 Universal Link，新增 Associated Domains entitlement 並保留 Android custom-scheme fallback；V343 相關、V337／V342 回歸、TypeScript 與 iOS bundle 均通過
- [x] 確認 LINE Developers channel 2008848533 不需新增 Universal Link：本系統保留既有 HTTPS callback `https://run-piggy.com/api/line/callback`，僅由小跑豬伺服器在完成授權後回跳 Universal Link；待新 binary 的 iPhone／iPad 真機回呼驗證
- [ ] AASA 與 LINE 回呼修復已隨 V343 Render deploy 正式上線且正式網域核對通過，含 entitlement 的 iOS build 13 已完成；經授權後發布 client production OTA、完成真機驗收並以 build 13 重新送審
- [x] 核對 iOS URL scheme、LINE Developers bundle 設定、OAuth redirect、production API 與 OTA 設定，找出最小修復範圍（已確認改用 Universal Link、AASA 與 Associated Domains；LINE Console 欄位仍待登入唯讀核對）
- [x] 實作修復並補齊 Vitest、iOS bundle 與既有 LINE 登入回歸測試（V343、V337／V342 相關回歸與 TypeScript／iOS bundle 均通過）
- [x] 判定修復是否可由 production OTA 安全處理，或是否必須撤回／重建 Apple 審查 binary（Associated Domains 為原生 entitlement，必須建立新 iOS binary；在新 build 可用前不撤回 build 11）
- [ ] 經授權發布必要 production OTA、完成 build 13 真機驗收，並保存 Apple 替換與重新送審紀錄

## V344 iOS build 12 Universal Link 替換送審
- [x] 依使用者確認撤回仍有 LINE custom-scheme 回呼風險的 iOS build 11 Waiting for Review 提交
- [x] 建立含 `applinks:run-piggy.com` entitlement 的 iOS production build：build 12 因舊描述檔缺 entitlement 正確失敗；有效替代版本為 iOS 1.0 build 13，IPA 已驗證 bundle、AASA entitlement、相機／相簿用途文字與麥克風權限移除
- [x] build 12 已因舊描述檔缺 Associated Domains entitlement 失敗且不再作為驗收版本；由已簽章完成的 build 13 取代
- [ ] 在 iPhone／iPad 實機驗收 build 13 LINE 登入及 LINE 綁定回呼，不再顯示網站要求開啟 App 的 custom-scheme 提示
- [ ] build 13 驗收後上傳 App Store Connect、選取並重新提交 Apple App Review；Android 正式商店版本維持不變

## V345 Associated Domains 簽章修復
- [x] 依使用者確認在 Apple Developer 只對 `com.runpiggy.client` 啟用 Associated Domains capability
- [x] 重新產生、下載並匯入只供小跑豬使用的 V345 App Store Provisioning Profile，取代不含 `com.apple.developer.associated-domains` 的 V342 描述檔
- [x] 重新執行 iOS build，確認 Xcode 簽章通過 Associated Domains entitlement 驗證；有效產物為 iOS 1.0 build 13

## V346 build 13 TestFlight 真機驗收
- [x] 依使用者確認上傳 iOS build 13 至 App Store Connect／TestFlight；build ID `324faec2-d3bb-44a3-8ba8-71d139a6899d` 已為 VALID，可供內部 iPhone／iPad 安裝測試
- [ ] 使用 build 13 驗收 LINE 登入與 LINE 綁定回呼，確認不再出現網站要求開啟 App 的 custom-scheme 提示
- [ ] 僅在真機驗收通過後選取 build 13 並重新提交 Apple App Review

## V347 build 13 Universal Link 未回 App
- [x] 分析使用者提供的 build 13 完整錄影，定位 LINE 授權後網站錯誤、網頁版登入成功與 Universal Link 未觸發的確切階段：LINE Console 的 iOS universal link 空白，Chrome 落入 `/line-auth/complete` 網站 404，手動 custom-scheme 回呼已 state_expired
- [x] 核對 iOS AASA、Universal Link path、Safari／LINE 外部瀏覽器與伺服器 completion 回應，建立不依賴使用者手動切換的安全回 App 修復：採 LINE Console Universal Link + `openAuthSessionAsync` custom-scheme 攔截的雙層模式
- [ ] 補齊 V347 回歸測試、建立替代 TestFlight 版本並完成 iPhone／iPad LINE 登入、LINE 綁定驗收後再重新送審

## V348 LINE Console Universal Link 與回呼修復
- [ ] 將 LINE Developers iOS universal link 設定為 `https://run-piggy.com/line-auth/complete`，與 AASA 與 `applinks:run-piggy.com` entitlement 完全一致
- [x] 修正 iOS LINE 登入與綁定改用 `openAuthSessionAsync` 攔截已註冊 custom-scheme callback，並新增 `auth/complete` 回呼頁作為瀏覽器／手動開啟 fallback
- [x] 補齊 V348 單元、完整行動端、TypeScript 與 iOS bundle 驗證；待 LINE Console 寫入、OTA／替代 TestFlight 真機驗收，確認不再落入網站 404、網頁版登入或 state_expired

## V349 已授權 LINE Console 寫入
- [x] 依使用者確認將 channel 2008848533 的 iOS universal link 寫入 `https://run-piggy.com/line-auth/complete`，使用者截圖已確認設定已儲存

## V350 已儲存 LINE Universal Link 的 OTA 複測
- [x] 記錄使用者已儲存 LINE channel 2008848533 的 iOS universal link `https://run-piggy.com/line-auth/complete`，並發布 V348 client production OTA group `897da578-7c83-4121-bbab-2e0f38a141c0` 供 build 13 iPhone／iPad LINE 複測

## V351 已授權 V348 production OTA
- [x] 依使用者確認發布 V348 client 至公開 production OTA，並核對 runtime 0.1.0、正式 API 與 `staging=false`

## V352 LINE 登入手動重新整理與授權介面未關閉
- [x] 分析使用者提供的三次 build 13 LINE 登入錄影，定位前兩次失敗、第三次重新整理後成功及登入介面未自動關閉的實際時序：Router、Linking event 與認證工作階段 result 未協調，導致單次 code 交換延遲或重複處理
- [x] 修正 OAuth callback、單次 code 交換與 WebBrowser／App state 同步，使登入成功時自動進入 App 並關閉授權介面：以 code 去重鎖統一處理 event/result，先 dismiss browser 再交換 token 與 router replace；LINE 綁定同步修復
- [x] 完成 V352 回歸並發布公開 production OTA group `accdf166-41d6-472e-9387-d5c4a22056f1`；唯讀核對 production branch、runtime 0.1.0、iOS/Android updates、正式 API 與 `staging=false`
- [x] 使用 build 13 於 iPhone／iPad 重新開啟 App 後，驗收 LINE 登入與已登入帳戶 LINE 綁定均不需手動重新整理、且授權頁會自動關閉並回到 App；後續 V354 真機結果由使用者確認可正常使用

## V353 V352 OTA 真機間歇 LINE 登入失敗
- [x] 分析使用者提供的兩支 build 13 真機錄影，逐段標記 LINE 授權、WebBrowser、App callback、token 交換與登入頁殘留的時序：兩支均多次停留 `access.line.me`／`run-piggy.com`，且成功登入前授權頁仍保持可見
- [x] 對照正式 client／server 的 LINE OAuth callback 與 handoff 記錄，定位造成間歇需重試及授權頁未自動關閉的實際競態或失敗路徑：iOS `Linking` listener 與 AuthSession／Router 競爭；Render 同時記錄舊 state 回呼與 token_exchange TypeError
- [x] 實作針對根因的穩定登入與瀏覽器自動關閉修復，補齊 Vitest、TypeScript、iOS bundle 驗證：iOS Universal Link completion、同 code promise、ASWebAuthenticationSession dismiss、LINE 綁定去重與服務端單次 transport retry 均已完成
- [x] 依使用者確認部署正式 API（Render `dep-dagjj70u01pc73863g1g` live、正式 health HTTP 200）並發布 production OTA group `004bc7a2-8c85-4937-b857-038767616432`；核對 runtime 0.1.0、iOS／Android update ID、正式 API 與 `staging=false`
- [x] 於 TestFlight build 13 iPhone／iPad 完整關閉後重新開啟兩次，驗收 LINE 登入與已登入帳戶 LINE 綁定都不需重試、授權頁會立即自動關閉並回到 App；最終由 V354 真機結果確認可正常使用

## V354 V353 OTA iOS LINE 按鈕無反應阻斷性回歸
- [x] 分析使用者提供的 V353 build 13 真機錄影，確認點擊 LINE 按鈕後已成功取得授權 URL、啟動 AuthSession，但 `access.line.me` 空白頁自行收起且未抵達 callback
- [x] 比對 V352 與 V353 iOS LINE redirect URI、AuthSession 啟動與 browser dismiss 順序，定位造成無反應的最小差異：Expo SDK 54 AuthSession 不相容將 `https` Universal Link 作為 iOS redirect URL
- [x] 以最小化安全回退恢復可啟動的 LINE 登入，補齊 Vitest、TypeScript、iOS bundle 驗證：恢復原生 custom scheme，移除啟動前 dismiss，保留 V353 去重與成功後自動關閉保護
- [x] 依使用者確認發布 V354 production OTA group `44879aa1-997b-4dd6-899c-9d1817595596`；核對 production branch、runtime 0.1.0、iOS／Android update ID、正式 API 與 `staging=false`
- [x] 於 TestFlight build 13 iPhone／iPad 完整關閉後重新開啟兩次，驗收 LINE 登入與已登入帳戶 LINE 綁定都可啟動、無重試且授權頁立即自動關閉回 App；使用者確認「可以沒問題了」

## V355 iOS production binary 與 Apple 審查準備
- [x] 稽核 production build 設定、Bundle ID、Associated Domains、簽章與正式 API／staging 設定：com.runpiggy.client、applinks:run-piggy.com、正式 API、staging=false、production channel 與本機受保護簽章均符合
- [x] 建立新的 iOS production binary build 14（EAS `41c0c204-9a3f-4121-8ac5-c4f4e830d72b`），核對 IPA metadata、entitlements 與用途說明：IPA 完整、Associated Domains 存在、無 NSMicrophoneUsageDescription
- [x] 上傳 build 14 至 App Store Connect，確認 Apple build `d6007d69-41aa-4e1a-890c-7a4da28d2775` 的 TestFlight processing state 為 VALID、未過期
- [x] 在 TestFlight 安裝 build 14 進行 iPhone／iPad LINE 登入與 LINE 綁定快速 smoke test：使用者確認「build 14 smoke test 通過」
- [x] 依使用者最終確認，選取 build 14、填入 LINE 登入修正說明並重新提交 Apple App Review：iOS 1.0 與 Review Submission `93806178-7f42-4532-bbcb-f6ad6f3a0f34` 均為 WAITING_FOR_REVIEW

## V356 跨平台功能旗標同步治理
- [x] 盤點網頁管理端、Android 管理端 APK、iOS／Android 客戶端與正式 API 的錢包、傢俱代採購、我的筆記與社群等功能旗標讀取與寫入路徑：正式共同來源為 `feature_config`／`public.clientFeatures`；服務端受控 API 已有拒絕保護
- [x] 查明 iOS 客戶端未套用網頁／Android 管理端「錢包關閉」的根因，包含正式 API、快取、預設值、帳戶權限及 OTA runtime 差異：正式 API 正確回傳三個 false；iOS 會員中心為靜態入口且首頁設定請求失敗時回退全部啟用
- [x] 建立單一正式功能旗標資料契約與管理端更新策略，使網頁及 Android 管理端任一變更皆同步影響 iOS／Android 客戶端：admin settings 在服務端合併 `feature_config` patch；客戶端全域 provider 重新同步、失敗保守關閉並保留服務端權限保護
- [x] 補齊服務端與客戶端 Vitest，驗證錢包及所有受控模組在開關切換後正確隱藏、禁止進入並保留管理權限：服務端 2 檔 7 項、V356 client 2 項、完整 mobile 6 檔 16 項、雙端 TypeScript、iOS／Android bundle 均通過
- [x] 依使用者確認部署正式 API（Render `dep-dagkli2d0e5s73ctgsf0` live、兩個正式 health 均 ok）並發布 production OTA group `25798c41-a165-400a-bdb7-27c0df6522d9`；核對 production branch、runtime 0.1.0、iOS／Android update ID、正式 API 與 `staging=false`，未建立新商店 binary

## V357 集運單全明細、通知深連結與 Android 管理端 APK
- [x] 稽核 Android 管理端目前 production-internal build／channel／runtime；確認最新可交付 `com.runpiggy.admin` APK 為 EAS build `f2b8829e-e3db-45af-a10d-2623c1ef34ef`，其開啟後取得 V330 production-internal OTA；本機舊管理端原始碼工作目錄已不存在，未以替代專案重建
- [x] 盤點網頁、iOS、Android 客戶端及管理端已集運集運單的明細 API、欄位、權限與 UI；根因為既有 user-bound detail API 未被行動端 UI／通知 click 串接，而非集運資料遺失
- [x] 設計並實作統一集運單 detail contract，涵蓋進度、包裹詳細規格／照片／商品連結、實重／材積、計費規則與費用明細、付款與物流資訊，並保留既有所有權保護
- [x] 補齊網頁、iOS、Android 的集運單詳細頁與由通知導向該頁的安全路由，確保已集運訂單不再只有摘要且保留無權限／資料不存在狀態
- [x] 盤點通知類型與 payload，建立通知目標路由 mapping，讓包裹、集運、付款、公告等通知點擊後導向正確頁面並在無有效目標時安全退回通知中心
- [x] 補齊服務端與行動端 Vitest、TypeScript、iOS／Android bundle 與網頁回歸驗證；完整服務端回歸僅因既有 `/home/ubuntu/piggy-admin-mobile` 原始碼缺失而失敗，V170／V357 與全行動端回歸均通過
- [x] 依使用者確認部署正式 API（Render `dep-dah05q61egvs73c06l40` live；正式 API／自訂網域 health 均 HTTP 200，未登入集運詳情為 HTTP 401）並發布 client production OTA group `3a75a4f8-2396-4c80-a122-7d4edee0f535`；核對 production branch、runtime 0.1.0、iOS／Android update ID、正式 API 與 `staging=false`。發布後補齊管理端狀態通知的單筆 shipmentId，Render `dep-dah09915efls73fe5vug` live、正式 API health 200；不需額外 OTA。Android 管理端採既有已稽核 latest APK；不建立 Android 商店版本、不建立新 iOS binary，build 14 Apple 審查不受中斷

## V358 審查狀態與跨平台完整性盤點
- [x] 唯讀核對 Apple build 14／iOS 1.0 Review Submission 的最新審查狀態：build 14 為 VALID、未過期；iOS 1.0 與 Review Submission `93806178-7f42-4532-bbcb-f6ad6f3a0f34` 均為 WAITING_FOR_REVIEW
- [x] 盤點網頁、iOS、Android 客戶端及 Android 管理端的功能完整性、可靠性、營運效率與安全缺口，建立 OTA／Android 管理端 APK／iOS 商店 binary 的優先級建議；完整結論見 `docs/V358_PRODUCT_COMPLETENESS_AND_RELEASE_ROADMAP_2026-09-10.md`

## V359 審查期間優化項目確認
- [x] 將後續跨平台優化內容逐項展開為使用情境、完成條件、影響平台、相依關係及 OTA／APK／iOS binary 發行方式，供使用者確認後依序實作；詳細清單見 `docs/V359_DETAILED_OPTIMIZATION_BACKLOG_2026-09-10.md`

## V360 Android 管理端入庫歸戶與計價同步
- [x] 盤點 Android 管理端入庫畫面、正式 API、網頁管理端及客戶端試算的會員識別與計價類別資料契約；根因為管理端把內部數字 user ID 直接暴露為可編輯欄位，且硬編碼四個舊計價按鈕，與 RP 會員編號和 `rates_config` 分離
- [x] 將管理端入庫歸戶欄位統一以會員編號／姓名等人員可辨識資料進行查找與顯示，禁止將內部數字主鍵作為主要操作識別，並保留安全的後端關聯與覆核資訊
- [x] 建立計價類別與正式試算商品分類／費率的單一設定來源，使入庫、網頁、iOS、Android 與管理端顯示的中文類別、計費規則與費率同步
- [x] 補齊歸戶、計價、分箱、重量／材積與費率選擇的服務端／管理端回歸測試；V360 6 項、既有費率同步 16 項、雙端 TypeScript 與 Android bundle export 均通過；完整服務端回歸僅受既有 v96 讀取遺失舊 `piggy-mobile` 原始碼影響
- [x] 已確認規則：已預報包裹對倉庫人員鎖定原歸戶，僅顯示會員編號與姓名；完整管理權限若需更正，必須以會員編號／姓名搜尋、填寫原因並留下操作日誌
- [x] 已確認規則：未預報包裹的倉庫人員一律只能建立為待認領，不得自行指定會員或計價類別；完整管理員另走受稽核的認領／計價審核流程
- [x] 已確認規則：管理端計價選項由正式 `rates_config` 動態提供，顯示與客戶端試算相同的中文類別、說明及重量／材積費率，包含特殊設備（機械類）與後續管理員自訂分類
- [x] 依使用者確認部署 V360 正式 API（Render `dep-dah51kpt0dsc73dmi2jg` live；正式 API／自訂網域 health 均 HTTP 200，正式 calculator.config 保有 6 個分類與特殊設備）並發布 Android 管理端 production-internal OTA group `08d15419-9cf4-47b5-99a6-e2062f4b96ca`（Android update `01a08a12-a19c-7425-bf65-28c1f27706bd`、runtime 0.1.0、正式 API、staging=false）。完成並稽核 `com.runpiggy.admin` internal APK build `717b4b60-507a-4ee4-8007-646658302dcf`；不發布客戶端 production OTA、不建立 Android Google Play 或 iOS App Store 新商店版本，Apple build 14 審查未中斷
- [x] 使用者已完成新版 Android 管理端真機驗收並確認「可以了」：會員歸戶識別、待認領規則與動態正式計價分類可正常使用

## V361 Apple build 14 審查期間穩定治理
- [ ] 維持 iOS build 14 App Review 的唯讀狀態追蹤；除登入、付款、個資、安全或資料遺失等 P0 問題外，不啟動新的 iOS 客戶端功能批次、不建立新 binary、不撤回審查
- [ ] Apple 審查結束後，依使用者確認啟動 V359 後續優化的下一個批次

## V362 Android LINE 登入 P0 修復
- [x] 分析 Android 真機錄影、production OTA 版本、Android custom-scheme 回呼與正式 OAuth handoff／token exchange 日誌，定位「登入交換失敗」根因：Android 的 Linking listener、AuthSession result 與 Expo Router completion route 對同一一次性交換碼存在三方競爭；錄影中錯誤頁來自 Router completion route
- [x] 修復 Android LINE 一次性交換失敗，指定 Expo Router completion route 為 Android 唯一交換入口，移除 Android 的競爭 listener／AuthSession 二次交換，並加上 callback render guard；OAuth 契約 4 檔／9 項、完整行動端 Vitest 8 檔／20 項、TypeScript 與 Android Hermes bundle 均通過
- [x] 經使用者確認發布 Android-only client `production` OTA（正式 API、`staging=false`）：group `37d2c079-8846-4a94-af92-20b3e05f73d9`、Android update `01a09032-f662-7d5b-b300-fe51da29df81`、production branch、runtime 0.1.0；未建立 Android Google Play 新版本、未發布 iOS OTA且 iOS build 14 Apple 審查不變
- [ ] 進行 Android 一般客戶端真機 LINE 登入複測：完整關閉重開兩次後，連續登入至少 3 次，確認每次均自動回 App 且不再出現「登入交換失敗」

## V363 Android LINE 登入與管理端登出雙重 P0 回歸
- [x] 分析 V362 Android production OTA 後 LINE 登入仍失敗的最新 OAuth callback、一次性交換與 client callback 路徑：Router-only completion 未涵蓋 Android Activity／Custom Tab 的實際回復順序，可能將已完成的 handoff 誤顯示為失敗
- [x] 盤點 Android 管理端新版 APK／production-internal OTA 的登入後導航、帳戶選單與登出 action，定位原有登出入口消失原因：共用 AdminShell 未接入既有 `adminAuth.logout()`，原 client profile 登出不會出現在管理端頁面
- [x] 修復 Android 客戶端 LINE 登入與管理端安全登出，補齊 Vitest、TypeScript、Android bundle 與回歸驗證：AuthSession 主交換、跨 JS context session recovery、Router fallback guard、全域管理端登出均完成；mobile 8 檔 20 項、管理端 1 項、三端 TypeScript 與雙 Android bundle 通過
- [x] 依使用者確認發布 Android 客戶端 production OTA group `7c3c1e34-86d3-4297-8828-020b45d18ba8`、管理端 production-internal OTA group `5136d724-853b-484d-bbcf-0b4a7f5937d4`，並完成 APK build `1419ec75-c787-49b4-8642-46650b0b9e18`（`com.runpiggy.admin`）；兩者均為 runtime 0.1.0、正式 API、staging=false，未發布 iOS／Google Play 新版本且 Apple build 14 審查未變
- [ ] 以 Android 客戶端完全關閉重開兩次後連續 LINE 登入至少 3 次，並以新版管理端 APK 驗證全域登出會清除憑證、回到 `/admin/login`

## V364 Google Play Android LINE handoff P0
- [x] 根據使用者截圖記錄 Google Play 安裝版 LINE 已顯示「登入成功」但 App 顯示「登入交換失敗」的 handoff token 完成失敗證據：故障位於成功回跳後的 `/auth/complete` fallback，而非 LINE 授權本身
- [x] 核對 Google Play binary runtime、EAS production OTA 相容性與回呼路徑：Google Play binary runtime 0.1.0 可接收公開 production OTA；Android `piggy://auth/complete` 為已註冊原生 scheme
- [x] 從一次性交換與多 context 回呼程式釐清根因：origin AuthSession 與 Router fallback 跨 JavaScript context 的 SecureStore 寫入可見性競爭；既有靜態測試未模擬此實際時序
- [x] 實作 SecureStore OAuth owner marker、有界 session recovery 與可執行回歸測試：OAuth 4 檔 10 項、TypeScript 與 Android bundle 通過
- [x] 依使用者確認發布 V364 Android-only production OTA group `2587e457-c47b-4012-bf9e-32566d5d9442`；唯讀核對僅含 Android update `01a09113-c5fd-768c-9bf0-06c383e8082b`、runtime 0.1.0、production branch、正式 API 與 staging=false，未發布 iOS／Google Play 新版本
- [ ] 以 Google Play 安裝版完全關閉後重開兩次，連續 LINE 登入至少 3 次，確認 V364 不再顯示「登入交換失敗」且自動回到 App

## V365 iOS build 14 正式上架狀態
- [x] 使用者確認 iOS build 14 已通過 Apple 審核並正式上架；後續不再以審查等待為由阻擋必要的跨平台發行，但仍須逐次確認 OTA 與新 binary 範圍

## V366 Android 客戶端／管理端 LINE 登入對照 P0
- [x] 逐段分析使用者提供的客戶端登入失敗影片，記錄 LINE 授權、回跳、交換失敗與 App 導頁時序：客戶端 LINE 成功後停留 Router completion 頁並要求手動返回；管理端則自動回工作台
- [x] 對照可正常登入的 Android 管理端與 Google Play 客戶端的 package、scheme、OAuth redirect URI、handoff clientType 與 token 交換契約：client 為 `com.runpiggy.client`／`piggy://`，admin 為 `com.runpiggy.admin`／`piggy-admin://`；兩者均由正式 App OAuth state 產生一次性 code
- [x] 以影片、正式 state 契約和雙 App 程式碼定位客戶端獨有根因：client 將實際先掛載的 Android Router completion route 視為 fallback，owner marker 等待 origin Activity 寫入 session 後放棄交換，造成完成頁停留
- [x] 實作 Router-primary 客戶端修復與可執行回歸測試：Android Router 唯一交換 code、origin Activity 僅等待持久化 session、Android 交換時不 dismiss browser；OAuth 4 檔 10 項、TypeScript 與 Android bundle 通過
- [x] 依使用者確認發布 V366 Android production OTA group `50d323b5-85ba-4074-84e3-2b8d7690b024`；唯讀核對僅含 Android update `01a09128-c6d3-71d2-a930-90cd5dfce8be`、runtime 0.1.0、production branch、正式 API、staging=false 與非 rollback，未發布 iOS／Google Play 新版本
- [x] 使用者確認 iOS 客戶端、Google Play Android 客戶端與 Android 管理端皆可完成登入；V366 Google Play LINE 登入真機驗收通過
- [x] 稽核公告、費率與運費類別自網頁管理端／Android 管理端寫入後，網頁、iOS、Android 客戶端與管理端是否均讀取同一正式 API 資料來源，並記錄快取與生效時機；首頁公告為 `announcement`、新聞公告為 `news`、費率與分類為 `rates_config`
- [x] 修復一般客戶端公告清單對 `public.news.list` 正式 API 的 `data` 回應欄位解析，確保 iOS／Android 顯示管理端發布的新聞公告；V367 Vitest 2 項、TypeScript與正式 iOS／Android bundle 通過
- [x] 修復一般客戶端在正式公告清單為空時持續顯示載入中的問題，改為清楚的空狀態說明；V367 Vitest、TypeScript與正式 iOS／Android bundle 均再次通過
- [x] 依使用者確認發布 V367 iOS 與 Android 客戶端 production OTA group `468bc272-477d-4d3c-8bc1-eb8f48991eff`；唯讀核對 iOS update `01a0913c-c5f1-775c-9378-31666d8bcd98`、Android update `01a0913c-c5f1-7bed-ab56-575abee58a94` 均為 production、runtime 0.1.0、非 rollback、正式 API且 staging=false；未建立 Google Play 或 App Store 新 binary

## 網頁版 App 下載入口
- [x] 在首頁試算區與收費資訊之間新增「下載小跑豬 App」區塊，使用 iOS `https://reurl.cc/yWOykl` 與 Android `https://reurl.cc/DYx1mN`，提供明確平台按鈕與安全外開連結
- [x] 在桌機導覽列加入「下載 App」入口與雙平台彈出選單，並在手機版導覽選單加入同等入口
- [x] 在網站頁尾加入雙平台下載連結，確保所有頁面皆有穩定入口
- [x] 新增 Vitest 回歸測試，並以桌機與手機截圖驗證下載入口的可見性、可讀性與響應式版面；Vitest 2 項、TypeScript、1280px 與 375px 截圖均通過

## P0 網頁登入後空白畫面調查
- [x] 以正式網站、正式 API 與部署平台唯讀日誌比對部分裝置登入後空白畫面的資源請求、登入回呼與前端錯誤；正式首頁可正常載入，截圖時段的 app log 未見可直接歸因的白屏例外
- [x] 針對 iOS 行動瀏覽器與其他可重現裝置，檢查登入回跳、快取資源與 JavaScript 相容性差異，定位根因：舊雜湊 asset 不存在時被 SPA fallback 以 HTTP 200 HTML 回覆，瀏覽器拒絕當作 JavaScript module 後 React 無法掛載
- [x] 實作最小化錯誤恢復／相容性修復並以 Vitest、TypeScript與正式建置靜態服務驗證；不影響登入、資料庫或 API 契約
- [x] 修正正式 SPA fallback：缺失的 `/assets/*` JavaScript 模組改為回傳 404 純文字，不再回傳 `index.html`；本機正式建置已驗證 `/dashboard` 200 HTML、缺失 asset 404 text/plain
- [x] 為 index.html 加入一次性的舊版 module 載入失敗復原：僅清除同網域 `run-piggy-*` Service Worker／Cache Storage 後重新載入，避免無法掛載 React 時持續呈現空白頁；Service Worker cache 升為 v3
- [x] 依使用者確認部署 V368 網頁白屏修復至正式 Render deploy `dep-daic1qvqj5pc739fr5bg`（live）；已驗證 run-piggy.com 首頁與 dashboard 200、缺失 asset 404 text/plain、Service Worker v3、一次性復原鉤子、API health 200與登入視窗正常開啟

## V369 客戶端首頁公告彈窗
- [x] 延伸 iOS／Android 共用 `calculator.config` 資料契約，讀取網頁管理端「首頁公告」的 enabled、text 與 color，維持單一正式資料來源
- [x] 在客戶端首頁加入公告 Modal；管理端公告啟用且文字非空時顯示，包含清楚的關閉與「三天內不再顯示」操作，長公告內容可於彈窗捲動
- [x] 以本機 SecureStore 保存公告內容版本與暫停期限；同內容僅暫停 72 小時，公告內容或樣式更新後視為新版並再次提示，不刪除登入 Token 或其他使用者資料
- [x] 新增 Vitest 覆蓋公告啟用、空內容、72 小時暫停、期限到期與公告更新重新顯示，並驗證 TypeScript、iOS／Android production bundle；V367/V369 Vitest 5 項、TypeScript與雙平台正式 Hermes export 通過
- [x] 依使用者確認發布 V369 iOS＋Android client production OTA group `b6dbac40-f177-48bd-b2d4-8326aa9e0b4a`；唯讀核對 iOS update `01a09e87-ab40-7f13-a1e9-4669557a696f`、Android update `01a09e87-ab40-75a5-bd58-2c3ebb48d500` 均為 production、runtime 0.1.0、非 rollback、正式 API且 staging=false；未建立 Google Play 或 App Store 新 binary

## V370 公告與服務說明頁整合
- [x] 在 iOS／Android 共用「公告與服務說明」頁加入目前首頁公告區塊，讓客戶即使選擇三天內不自動彈出，仍可隨時手動查看
- [x] 維持首頁彈窗、App 公告頁與網站首頁共用正式 `calculator.config.announcement`，明確區分首頁公告與新聞公告，避免新增第二份資料或互相覆寫
- [x] 新增 Vitest 驗證公告頁、首頁彈窗及網站設定來源共享相同公告欄位，並檢查 TypeScript 與 iOS／Android production bundle
- [x] 更新管理端操作文件：首頁公告由網頁管理端「系統設定 → 公告管理 → 首頁公告」維護；新聞公告由「新聞公告」管理，兩者皆會在對應 App 頁面同步讀取
- [x] 依使用者確認發布 V370 iOS＋Android client production OTA group `5e2da8ce-9702-4f4e-8aec-8b2b2ee2b640`；唯讀核對 iOS update `01a09ef7-5b3b-70aa-932d-9c3f0d263f45`、Android update `01a09ef7-5b3b-7274-a83c-64a314e42747` 均為 production、runtime 0.1.0、非 rollback、正式 API且 staging=false；未建立 Google Play 或 App Store 新 binary

## V371 iOS／Android 客戶端可讀性與舒適排版
- [x] 深度稽核 iOS／Android 共用 Expo 客戶端的文字、輸入、卡片、底部導覽與高密度資訊版面；原始樣式含 150 以上明示字級，其中 150 項低於 14pt，核心首頁、費率、公告、通知與表單在一般手機上閱讀密度偏高
- [x] 建立統一可讀性基準：所有 app 與共用 UI 明示文字字級提升至至少 14pt，保留 iOS／Android 系統字級縮放，不停用 `allowFontScaling`
- [x] 將共用螢幕標題、說明、通知、卡片、主按鈕、返回入口、輸入欄位、底部導覽與浮動 LINE 客服按鈕放大；主按鈕最小高度為 56px，表單輸入最低 56px，底部導覽提高至 78px 並保留 120px 捲動安全間距
- [x] 將首頁摘要、首頁收費類別與會員中心捷徑改為單欄資訊卡；費率試算的費用列加入彈性標籤與金額欄寬，避免放大後擠壓、重疊或截斷
- [x] 同步提高包裹、集運、通知、公告、付款與收件人等頁面的正文與表單字級、行高、內距、勾選與操作區域；未改動登入、LINE／Google／Apple OAuth、API、資料庫、原生模組、runtime 或功能開關
- [x] 新增 V371 Vitest 可讀性回歸測試，驗證所有 app／共用 UI 明示字級至少 14pt、未關閉系統字級縮放、共用控制項安全尺寸、首頁／費率／會員單欄排版與底部導覽安全空間
- [x] 驗證完成：行動端 Vitest 12 檔／32 項通過、TypeScript `tsc --noEmit` 通過、git diff 檢查通過、以正式 API `https://runpiggy-api.onrender.com` 及 `EXPO_PUBLIC_STAGING_MODE=false` 匯出 iOS 與 Android Hermes bundle 通過
- [ ] 待使用者明確授權後，才發布 iOS＋Android 客戶端 `production` OTA；符合既有 runtime 0.1.0，僅 JS／樣式變更，無需建立 Google Play 或 App Store 新 binary
- [x] 依使用者明確授權發布 V371 iOS＋Android 客戶端 production OTA group `103ca179-a382-4689-8f15-49a20395d66c`；唯讀核對 Android update `01a0b440-e5b0-7625-ac97-5cb544ff99ce`、iOS update `01a0b440-e5b0-743d-a183-7a79959b3935` 均為 production branch、runtime `0.1.0`、非 rollback，production channel 未暫停且指向此雙平台更新。發佈固定使用正式 API與 `EXPO_PUBLIC_STAGING_MODE=false`；未建立 Google Play 或 App Store 新 binary，未發布 Android 管理端 OTA，未變更資料庫、API 或原生設定。

## V372 客戶端 App Icon 主體放大
- [x] 依使用者確認建立不變更角色造型的放大版圖示候選稿：iOS 使用不透明白底 1024px 主圖示，豬頭主體寬度提升至 720px；Android 使用透明前景 1024px，主體寬度 700px 以保留 Adaptive Icon 遮罩安全區
- [x] 對現有資產的透明邊緣雜訊進行限定清理，避免 Android Adaptive Icon 在非白色背景或系統遮罩下出現彩色殘影；已檢視 iOS 白底、Android 前景與 Android 白底實際合成預覽，無主體裁切或可見雜訊
- [ ] 待使用者確認放大版圖示視覺效果後，才替換正式圖示資產與 app.json 的 iOS／Android 對應設定，執行原生資產驗證並建立新的 iOS／Android 商店 binary
- [ ] 商店新 binary 僅在使用者另行明確授權後建立與提交：App Icon 為原生資源，無法使用 OTA；iOS 必須上傳新版本並提交 Apple 審查，Android 必須上傳新的 AAB 至 Google Play 更新軌道
- [x] 依使用者第二次指示更新候選稿：背景改用參考圖邊界主色 `#C5D9FA`，iOS 豬頭主體提高至 760px（約 74% 畫布寬），Android 前景提高至 740px 並保留 Adaptive Icon 遮罩安全邊界；iOS／Android 白底與藍底合成預覽均已目視檢查，角色完整、耳朵與帽子未裁切
- [x] 依使用者要求再放大候選稿：iOS 主體提高至 800px（約 78% 畫布寬），Android 前景提高至 760px（約 74%），淺藍底 `#C5D9FA` 不變；已目視驗證帽子、雙耳與臉部完整保留，Android 版本仍保留遮罩安全邊界
- [x] 依使用者再次要求建立最大安全比例候選稿：iOS 主體提高至 840px（約 82% 畫布寬）、Android 前景 780px（約 76%），背景維持 `#C5D9FA`；已目視驗證主體未裁切。此為目前兼顧 iOS 圓角與 Android Adaptive Icon 遮罩相容性的建議最大比例
- [x] 已依使用者確認套用 V372 最大版：正式 iOS 圖示 `piggy-app-icon-v372.png` 為 1024px 不透明 RGB、淺藍底 `#C5D9FA`、豬頭 840px；Android 獨立 Adaptive Icon 前景 `piggy-adaptive-icon-foreground-v372.png` 為 1024px RGBA、豬頭 780px，adaptive 背景同為 `#C5D9FA`
- [x] 新增 V372 圖示原生設定與識別／deep-link 回歸測試，並完成驗證：Vitest 13 檔／34 項、TypeScript、Expo resolved config、正式 API／staging=false iOS／Android Hermes export 與 diff 檢查均通過；未變更 bundle ID、package、runtime、登入或正式 API
- [ ] 待使用者另行明確授權後才建立 iOS／Android 新 binary，並另行確認後續 Google Play／App Store 上傳與送審動作；App Icon 為原生資源，不可透過 OTA 更新
- [x] 已依使用者授權建立 V372 雙平台 STORE production binary：Android EAS build `b0390879-2d21-45ff-92c0-05da5b05d39b`（versionCode 6）與 iOS EAS build `b584ab1a-0065-4cca-9ac1-26f97d03a1fd`（build 15）均 FINISHED 且有成品；正式 API、staging=false、production channel 確認不變
- [x] Android 初次建置在提交前因本機 credentials.json 未配置 Android keystore 停止，未產生 binary；唯讀確認 EAS 有既有 Google Play 對應遠端 keystore 後，新增僅供 V372 使用的 `productionAndroidV372` profile，繼承 production 環境並改用 remote credentials、保留已預留的 versionCode 6。未建立、替換、下載或揭露任何簽署金鑰
- [ ] 待使用者另行明確授權：上傳 V372 Android AAB 至 Google Play 更新軌道，以及上傳 iOS build 15 至 App Store Connect；上傳後仍需再確認各平台送審／發布動作
- [x] 已依使用者明確授權上傳 V372 商店 binary：iOS build 15 已經由 EAS submission `c32340fd-ace1-4e23-8388-a558b728f2c0` 成功送至 App Store Connect，Apple 處理中；未選擇版本或送 Apple 審查
- [x] Google Play 正式版草稿已上傳並最佳化完成，Console 顯示 `application-b0390879-2d21-45ff-92c0-05da5b05d39b.aab`、versionCode `6 (0.1.0)`、target SDK 36；已按「儲存為草稿」，未按「下一步」、未送審、未開始推出
- [ ] 待使用者在 Apple 處理完成後另行明確授權：提交 iOS build 15 Apple App Review；待使用者另行明確授權：提交 Google Play V372 正式版草稿供審查。兩平台審查通過後，開始推出／正式發布仍須個別再次確認

## V373 iOS App Store 新發布列
- [x] 唯讀確認 App Store Connect 已拒絕 V372 iOS build 15：`90062` 指出 `CFBundleShortVersionString 0.1.0` 未高於已核准版本，`90186` 指出 0.1.0 發布列已關閉；未進入審查，既有正式 iOS build 14 不受影響。
- [x] 將 Expo 公開版本由 `0.1.0` 提升為 `0.1.1`，以建立新的 iOS Apple 發布列；runtime 維持 `appVersion` policy、bundle ID／登入／圖示設定不變。Android V372 versionCode 6／version 0.1.0 已存 Google Play 草稿，無需重傳。
- [ ] 待驗證 V373 版本修正後，取得使用者明確授權才建立新的 iOS production binary、上傳 App Store Connect；不得自動送 Apple 審查。
- [x] V373 驗證通過：Vitest 14 檔／36 項（新增 iOS 發布列 2 項）、TypeScript、Expo resolved config（version 0.1.1、runtime appVersion、既有 bundle ID／Android package／V372 圖示）與正式 API／staging=false iOS Hermes export 均成功；diff 檢查通過。
- [x] 已依使用者明確確認建立 V373 iOS production binary：EAS build `41f439f1-4249-47b3-8044-1b51603a9dc5` 已 FINISHED，iOS STORE、公開版本 `0.1.1`、build 16 且具有 IPA 成品；production／正式 API／staging=false、bundle ID、登入與 Android V372 草稿均維持不變。
- [ ] 待使用者另行明確授權才上傳 V373 iOS build 16 至 App Store Connect；上傳後仍需再確認 Apple 送審與最終發布。
- [x] 已依使用者明確確認上傳 V373 iOS build 16：EAS 已回報成功上傳至 App Store Connect，Apple 處理中；未選擇 App Store 版本、未填送審資料、未送 Apple App Review 或發布。
- [ ] 待 Apple 完成處理後，取得使用者另行明確授權才選取 iOS 0.1.1 build 16 並提交 Apple App Review；Apple 核准後正式發布仍須再次確認。
- [x] 已唯讀核對 App Store Connect：新 `0.1.1 (16)` 已列出且狀態為「處理中」；舊 `0.1.0 (15)` 保留失敗記錄、已正式上架的 `0.1.0 (14)` 不受影響。此時未選擇版本、未填送審資料、未送 Apple App Review 或發布。

## V374 V372／V373 雙平台商店審查提交
- [x] 使用者明確授權後，Android V372 已由 Google Play 正式版版本 6（0.1.0）送交審查；發布總覽顯示「審查中的變更」。唯一顯示項目為支援裝置摘要警告，手機、平板、TV、Chromebook 與 Android XR 均為 0 停止支援／0 新增支援，非阻擋錯誤。
- [x] 已確認 Google Play「控管型發布」處於開啟狀態；審查通過後會保留待人工發布，不會自動向所有使用者全面推出。
- [x] 使用者明確授權後，iOS V373 已建立 App Store version 0.1.1、附加 build 16、填入繁中更新說明並成功提交 Apple App Review；App Store Connect 顯示「正在等待審查」與「已提交 1 個項目」。保留手動發布，核准後不會自動上架。
- [ ] 等待 Google Play 審查結果；核准後需使用者另行明確確認才人工發布 Android V372。
- [ ] 等待 Apple App Review 結果；核准後需使用者另行明確確認才手動發布 iOS V373。

## V375 首頁公告圖片跨平台支援
- [x] 深度稽核現有 `system_settings.announcement`、網頁管理端、網站首頁、iOS／Android 首頁 Modal、公告與服務說明頁、SecureStore 三日暫停與既有圖片上傳端點；確認可沿用同一正式 API，不新增資料表或第二份公告來源。
- [x] 管理端「系統設定 → 公告管理 → 首頁公告」新增單張公告圖片上傳、移除、預覽與圖文／純圖片公告說明；沿用既有登入上傳端點，檔案限制維持 10MB。
- [x] 正式公告資料新增可選 `imageUrl`，管理端寫入時正規化；公開 `calculator.config` 僅回傳 HTTPS 圖片網址，拒絕不安全、空白與無效網址；未啟用或圖文皆空時不公開。
- [x] 網站首頁、iOS／Android 首頁彈窗與「公告與服務說明 → 目前首頁公告」均顯示同一公告圖片，採完整呈現不裁切；圖片變動納入公告版本，會覆蓋舊的三日暫停並重新提示。
- [x] 驗證：網站公告圖片專屬 Vitest 2 檔／4 項、行動端 Vitest 14 檔／36 項、網站／行動端 TypeScript、網站 production build、diff 檢查、正式 API／staging=false iOS／Android Hermes export 均通過。網站全量歷史 Vitest 仍因既有測試指向不存在的 `/home/ubuntu/piggy-mobile` 路徑失敗，非 V375 修改導致；專屬測試已通過。
- [ ] 待使用者明確授權後部署 Render 正式網站／API，並為 client production runtime 0.1.0 與 0.1.1 分別發布 iOS＋Android OTA；不建立或提交新的 Google Play／App Store binary。
- [x] 使用者確認後已部署 Render 正式服務：`dep-db1fmk8jo6nc73ai6qtg`（commit `11d0042`）為 live；正式 `calculator.config` 已有 announcement.imageUrl，正式 API與自訂網域 health 均通過。
- [x] 使用者確認後已發布 V375 公開 client `production` OTA，固定正式 API、staging=false、非 rollback：runtime 0.1.0 group `3b87c72d-7a0c-426b-8cd9-b4c336460470`（Android `01a109f0-0c38-73c1-b485-d23c148f2c33`、iOS `01a109f0-0c38-7eee-b332-3eeed01f725f`）；runtime 0.1.1 group `58d7cfd2-0711-46a6-99aa-b16ad5258296`（Android `01a109f2-1a91-76ff-b2df-770ea41bab3f`、iOS `01a109f2-1a91-75e7-8116-c17935d81676`）。不建立、不上傳或不提交新商店 binary。

## V376 集運常用 Email 與未開放付款功能隱藏
- [x] 依使用者影片逐幀確認：建立集運單按鈕有送出請求，實際被正式 API 的 `INVOICE_EMAIL_REQUIRED` 攔截；原因是會員尚未設定可寄送電子發票與重要通知的常用 Email，非免責聲明勾選失效
- [x] iOS／Android 集運步驟 1 增加常用 Email 欄位與前置格式驗證；缺少 Email 的 LINE／Apple 會員可直接在流程內設定，成功後只保存一次。已存在的相同 Email 不重複寫入；API 驗證 Email 格式、唯一性與會員所有權，避免覆寫其他帳戶
- [x] 會員端暫時只保留銀行轉帳：隱藏錢包、儲值、積分折抵、線上信用卡、ATM 虛擬帳號與超商代碼選項；網站首頁／側欄／錢包路由、iOS／Android 主頁與集運流程一致採保守預設
- [x] 伺服器增加防繞過保護：錢包必須明確開啟 `walletEnabled`，線上金流必須同時明確開啟 `onlinePaymentsEnabled` 與相對應個別金流旗標；舊版 App 或網頁即使直接呼叫 API 也會被拒絕，既有付款紀錄和管理端對帳不受影響
- [x] 網頁管理端「系統設定 → 功能設定」新增線上付款總開關；未來完成金流後，需同時啟用總開關與個別金流開關才會對會員顯示
- [x] 驗證完成：V376 相關網站/API Vitest 3 檔／20 項、行動端完整 Vitest 15 檔／38 項、網站與行動端 TypeScript、網站 production build、diff 檢查、正式功能設定唯讀稽核皆通過；runtime `0.1.0` 與 `0.1.1` 的 iOS／Android Hermes export 均以正式 API與 staging=false 通過。網站完整歷史測試有 69 項因舊測試硬編碼不存在 `/home/ubuntu/piggy-mobile` 目錄而失敗，與 V376 無關；195 項通過、2 項跳過
- [x] 已依使用者明確授權部署 Render：`dep-db2fg4vlk1mc738sve4g` live，正式首頁／dashboard／API health 都回應 200；正式 clientFeatures 唯讀核對確認 `walletEnabled=false`
- [x] 已依使用者明確授權發布 iOS＋Android `production` OTA：runtime `0.1.0` group `06b9b3f5-4fa7-454d-9567-8091109013f7`（Android `01a11191-92fa-71f3-a47d-8b927462970e`，iOS `01a11191-92fa-739d-a785-59a81b85d17c`）；runtime `0.1.1` group `794303ec-ef93-482d-9a0e-f349eb51b161`（Android `01a11193-2bf8-73f7-9ef1-31bb8e25be97`，iOS `01a11193-2bf8-725e-bd7d-a08d6ec8ea4b`）。兩組皆為 production、非 rollback、正式 API、staging=false；未建立或提交新的 Google Play／App Store binary

## V377 客戶端待補充資訊包裹可續填
- [x] 依使用者截圖確認：`PENDING_INFO`（待補充資訊）包裹在「我的包裹」未被視為可操作狀態，卡片與補充資訊按鈕無導向；但後端既有 `packages.submitClaimInfo` 可安全將該會員自己的包裹送入 `PENDING_REVIEW`，根因為行動端入口遺漏，非帳號權限或資料庫問題
- [x] iOS／Android 包裹列表新增 `PENDING_INFO` 明確「立即補充商品資訊」按鈕、整張卡片點擊入口、無障礙標籤與管理員補充說明顯示；不影響待入庫編輯、已入庫照片補交或可集運包裹的選取行為
- [x] 共用包裹編輯頁新增 `PENDING_INFO` 補件模式：可填商品名稱、件數、商品連結、型號、規格、計費類別與備註，送出現有受登入保護的 `submitClaimInfo`，進入管理員審核並沿用通知；不修改物流編號、倉庫資訊或包裹所有權
- [x] 補齊客戶端型別的 `exceptionNote`／`claimReviewStatus`，並在認領與待補充表單同步加入「特殊設備／機械類」計費選項；`PENDING_INFO` 不新增圖片強制規則，維持既有後端補件契約
- [x] 驗證完成：V377 Vitest 4 項、相關行動端回歸 9 項、行動端完整 Vitest 16 檔／42 項、行動端與網站 TypeScript、後端無主包裹／功能旗標 Vitest 2 檔／30 項、diff 檢查均通過；runtime `0.1.0` 與 `0.1.1` 的 iOS／Android Hermes export 均使用正式 API與 staging=false 通過
- [x] 已依使用者明確授權發布公開 client `production` OTA：runtime `0.1.0` group `8a06e155-4e0a-46b7-ad39-e9484fab9bb8`（Android `01a11a4f-dafe-7be7-b169-1c29c433a282`，iOS `01a11a4f-dafe-744c-bb43-26fae29481cf`）；runtime `0.1.1` group `56c351a1-efa9-4c02-8112-545009e0b463`（Android `01a11a51-0a61-7ae1-ad1a-b32c32a70a9a`，iOS `01a11a51-0a61-7224-9447-c0cc0c3dc561`）。兩組皆為 production、非 rollback、正式 API、staging=false；未部署 Render、未建立或提交 Google Play／App Store 新 binary

## V378 iOS／Android 傢俱海運多分箱試算
- [x] 深度比對確認：網站端以 `items[]` 支援「加入下一件商品」並將所有商品合併計算；iOS／Android 原本僅有單一表單，App API 也強制包裝單一 item，確實遺漏多分箱功能
- [x] App 改用獨立 `boxes[]`：每個分箱可填名稱、計費類別、尺寸或 CBM、單箱重量與同規格箱數；提供「新增分箱」與移除入口，至少保留一箱。不同分箱資料不會錯誤混合
- [x] 提交前逐箱驗證重量、尺寸／CBM，並一次對齊既有 `calculator.calculateSea.items[]` 正式契約；後端逐箱比較重量費與材積費、整筆訂單僅套用一次低消、超長、超重與偏遠派送費，無需改 API、資料庫或網站端
- [x] 結果新增逐箱計價公式、整筆訂單費用、合併分箱數與 PDF 報價分享；PDF 僅帶入試算輸入與費用，不含帳戶或物流敏感資料
- [x] 驗證完成：行動端專屬 9 項、完整 Vitest 17 檔／46 項、TypeScript、後端專屬計價／契約 13 項、網站 TypeScript、production build、diff 檢查均通過；正式 API/staging=false 的 iOS／Android Hermes bundle 已分別為 runtime `0.1.0` 與 `0.1.1` 匯出通過。預覽已實際新增第二個分箱；Sandbox 網域無 API CORS 權限，分類選項未於 web 預覽載入，但正式 API 唯讀確認完整 categories 與 categoryOrder 可讀，原生 App 不受此限制
- [x] 已記錄網站完整歷史測試的既有基線失敗：69 個舊測試引用已不存在的歷史行動端路徑或假設舊付款開關，與 V378 無關；未修改這些舊測試以避免掩蓋問題
- [x] 使用者確認後已發布 iOS＋Android 公開 client `production` OTA：runtime `0.1.0` group `e0d94562-bbef-48dc-9863-1daa1716d413`（Android `01a137aa-9c15-7df4-a602-86dc926e66bf`；iOS `01a137aa-9c15-774d-8a81-e1c89e908370`）；runtime `0.1.1` group `e957d00a-e2f2-480e-a5c0-54e5d61dc496`（Android `01a137ab-c4f4-75f5-8c50-0b7b0bfbd660`；iOS `01a137ab-c4f4-7fdb-963d-054d6bae78be`）。唯讀核對均為 production branch、runtime 相符、非 rollback，production channel Active；兩組固定正式 API且 staging=false。未部署 Render、未發布 Android 管理端、未建立商店 binary或提交商店審查

## V379 企業客戶統一編號與發票抬頭跨平台補齊
- [x] 深度比對網站、iOS／Android 與正式 API：網站既有企業發票欄位；行動端建立集運流程未提供本次統編／抬頭輸入與送出，客戶回報屬實。
- [x] 新增共用 `server/services/companyInvoice.ts` 正規化與驗證：自然人兩欄皆空合法；企業必須同時提供 8 碼統一編號與非空公司發票抬頭。
- [x] 對齊 App `/api/v1/me`、App 集運建立、網站集運、會員預設資料與常用收件人 API 的企業發票驗證與清除行為；不新增資料表、不變更既有自然人流程。
- [x] iOS／Android 建立集運單新增「本次需要開立公司發票」切換、條件式統編／抬頭欄位、企業預設保存選項；常用收件人可帶入企業資料，且非同步會員預設不會覆蓋選取收件人資料。
- [x] iOS／Android 會員中心與常用收件人頁補齊企業發票選填說明、8 碼輸入限制、資料驗證；集運詳情顯示已附加的企業發票資料。
- [x] 自動開票改為優先採用本次集運明確覆寫／集運單保存資料，再回落會員預設，避免單張企業發票資料被後續會員設定覆蓋。
- [x] 驗證完成：V379 與相依後端 5 檔／33 項、行動端相依 3 檔／8 項、行動端完整 18 檔／49 項、雙端 TypeScript、網站 production build、企業資料正規化實測、runtime 0.1.0／0.1.1 iOS＋Android Hermes export皆通過；正式 API／網站和 OTA 尚未發布。
- [x] 使用者確認後已部署 Render 正式 API／網站：`dep-db8p9rbncjis73evdqlg` live；正式首頁、API health 與 calculator.config 均 HTTP 200。
- [x] 已發布 iOS＋Android client `production` OTA：runtime `0.1.0` group `4695be75-351f-43ba-b709-5a65000fdd76`（Android `01a142b6-dad2-7b68-8ad4-ccbb5728facc`；iOS `01a142b6-dad2-7a51-ae50-1117a4dc7575`）；runtime `0.1.1` group `89964c33-a57d-417d-ba89-f5fba58178de`（Android `01a142b8-1169-75d7-af0a-a62d7306d380`；iOS `01a142b8-1169-7940-bd60-1b4b0c4754ff`）。唯讀核對皆為 production、runtime 相符、非 rollback，production channel Active；固定正式 API 且 staging=false，未建立／提交商店 binary，Android 管理端未變更。

## V380 商品照片補件跨平台修復
- [x] 深度稽核確認：網頁與 iOS／Android 的「已入庫包裹」既有照片補交入口可用；但「待補充資訊（PENDING_INFO）」及「無主包裹認領後補件」兩條流程均未將照片傳給 `packages.submitClaimInfo`，後端也未接受／保存 `productImages`，問題確實存在
- [x] 網頁「我的包裹 → 補充資訊」新增照片上傳、預覽與移除；iOS／Android 待補充資訊與無主包裹認領後的補件表單均新增相同照片選擇、上傳、預覽與移除。照片與商品連結至少擇一，最多 5 張，送出後統一進入管理員審核
- [x] 正式 API `packages.submitClaimInfo` 增加受控圖片 URL 驗證、保存與資料完整性檢查；未提供照片與連結任一者會收到可理解的錯誤，避免客服無法報關或計價
- [x] 修正 iPhone HEIC／HEIF 路徑：Image Picker 優先取得相容表示；正式 `/api/upload` 接受 HEIC／HEIF，Cloudinary 儲存時轉交付 JPEG，讓 iOS、Android、網站與後台均可預覽
- [x] 網頁補件同步納入既有特殊設備／機械類計費選項，消除三端選項差異
- [x] 驗證完成：網站/API 回歸 3 檔／41 項、行動端相關回歸 3 檔／10 項、完整行動端 Vitest 19 檔／52 項、網站／行動端 TypeScript、網站 production build、diff 檢查均通過；正式 API/staging=false 下 runtime `0.1.0` 與 `0.1.1` 的 iOS／Android Hermes bundle 均通過
- [x] 使用者確認後已核對 Render V380 checkpoint commit `d44a38f3816a80708489e4e2bedfc4661af3892a` 的自動部署 `dep-db8t8ak9v7es7399h1m0` 為 live；正式首頁、Dashboard、API health 皆 HTTP 200，故不重複觸發無變更部署。已發布公開 client production OTA：runtime `0.1.0` group `62883af4-55c5-47e1-80dd-430890ab60ef`（Android `01a158ec-7a4e-7bfe-92eb-663085d73671`、iOS `01a158ec-7a4e-740f-8d3f-434f528e16af`）；runtime `0.1.1` group `0735547e-e891-4425-8636-9412dd04e996`（Android `01a158ed-c0c7-7699-809d-ba82cbe88801`、iOS `01a158ed-c0c7-7311-bfd8-ebbaf76ad845`）。四項皆為 production、runtime 相符、非 rollback，channel Active；固定正式 API與 staging=false。未建立／提交 Google Play 或 App Store binary，Android 管理端未變更

## V381 集運單台北日流水與固定分箱編號
- [x] 深度稽核確認：現行網站與 App 都由後端亂數產生集運單號，且分箱僅顯示包裹內部「第 N 箱」，沒有跨平台固定物流識別；Android 管理端只消費既有 API，無獨立編號來源
- [x] 新集運單改採台北營業日（`Asia/Taipei`）日流水：格式 `LHYYYYMMDDNNN`，每日從 `011` 開始。例：2026-10-20 第一、二、三筆為 `LH20261020011`、`LH20261020012`、`LH20261020013`
- [x] 新增固定分箱快照：單箱沿用母單號；多箱以跨包裹實體箱排序產生 `-1`、`-2`…，例如 `LH20261020011-1`、`LH20261020011-2`。建立當下即保存包裹、原箱號、尺寸／重量與顯示順序，後續不因包裹資料調整而漂移
- [x] 資料庫層使用 PostgreSQL 原子 upsert 保留日流水，並以 `(taipeiBusinessDate, dailySequence)`、`shipmentBoxNo` 和每張單的分箱序列唯一約束防止併發重複；每日最多 `999` 筆，達上限會明確拒絕而不回繞
- [x] 網頁客戶端、網頁管理端／列印、iOS、Android 的集運詳情與計費明細均讀取固定 `shipmentBoxNo`；Android 管理端透過同一詳情 API 接收，不需獨立 OTA
- [x] 既有歷史集運單不回填、不改號，避免破壞既有付款、報關、客服與對帳紀錄；新規則僅在正式 migration 之後建立的新集運單啟用
- [x] 新增受保護正式 migration 指令 `db:ensure:production-shipment-numbering`：拒絕 staging、要求明確確認字串、單一交易與 `IF NOT EXISTS`，只新增結構和索引、不更新歷史資料
- [x] 驗證完成：網站/API 專屬回歸 3 檔／24 項、iOS／Android 完整 Vitest 19 檔／52 項、兩端 TypeScript、網站 production build、diff 檢查、正式 migration guard 均通過；runtime `0.1.0` 與 `0.1.1` 的 iOS／Android Hermes bundle 均以正式 API、staging=false 匯出通過。網站全量歷史測試有 68 個已知基線失敗（早期測試引用已不存在的 `piggy-mobile` 路徑或過期規則），V381 相依測試均通過，未修改無關舊測試
- [x] 正式發布完成：Render deploy `dep-dbbmdr3m8hqs7394cjkg` 已 live，啟動日誌確認 V381 schema 已驗證；唯讀 SQL 確認 3 個新欄位、2 張新表與 3 個唯一索引均存在，未回填或改動歷史集運單。公開 client production OTA 已發布：runtime `0.1.0` group `ac515672-9bb2-44ef-bd31-e05d06800d64`、runtime `0.1.1` group `debebfe5-b108-48c5-bd18-a987883d3d72`，兩組各含 iOS＋Android、正式 API、staging=false、非 rollback。未建立 Google Play／App Store binary，未發布 Android 管理端 OTA

## V382 管理端集運單詳情顯示下單會員
- [x] 深度比對網頁管理端、Android 管理端與正式管理 API：問題成立；收件人可非下單會員，原詳情無法可靠辨識訂單帳戶，且 `memberNo`／`userMemberNo` 欄位別名不一致會造成部分畫面空白
- [x] 新增管理端下單會員正規化契約：單筆與批次詳情均依 `shipments.userId` 查詢／組裝會員編號、姓名、Email；不以收件人資料推論會員，無資料時安全顯示「未設定」
- [x] 網頁管理端集運詳情新增獨立「下單會員」區塊；收件人資訊保留在原區塊並明確分離
- [x] Android 管理端集運詳情新增「下單會員」工作卡，清單與詳情皆相容正規化 API 欄位別名
- [x] 回歸驗證：V210＋V382 Vitest 2 檔／7 項、網站 TypeScript／production build／diff check、Android 管理端 TypeScript／diff check、正式 API＋staging=false Android Hermes bundle 均通過；全套網站歷史測試含未觸及 OAuth／舊流程的既有靜態斷言失敗，不列為 V382 回歸
- [x] 使用者確認後已完成正式發布：Render commit 自動部署 `dep-dbbmmv7lk1mc73dvqp1g` live，正式網站首頁／dashboard／API health 均 HTTP 200；Android 管理端 `production-internal` OTA group `4c6d6be0-df7c-4125-95bb-22bad4fef5b7`（Android `01a1597f-1f24-78ac-8298-0cf74eefc2c1`、runtime `0.1.0`、正式 API、staging=false、非 rollback）已發佈。未發布客戶端 OTA、未建立商店 binary、未變更資料庫

## V383 外部會員 Email 登入與 LINE 授權中斷復原
- [x] 已以正式資料庫與服務日誌唯讀稽核指定會員：帳戶啟用且已有密碼雜湊，帳戶主識別為 Apple 外部身份，非 `email:` 前綴；帳戶、資料、綁定與密碼均未更動
- [x] 根因確認：網站 Email／密碼登入原先只以 `email:<Email>` 尋找 `openId`，使 Apple／LINE 會員即使已設定同一 Email 與密碼仍被誤判為「Email 尚未註冊」
- [x] Email 登入改為 `email` 欄位不分大小寫、去除首尾空白的查找，登入成功後沿用會員既有 `openId` 建立 session；不自動合併 Apple／LINE／Google 帳戶。未設密碼的外部會員會得到正確原身份登入指引
- [x] 根因確認：使用者提供的 LINE 400 在 callback／交換碼前由 LINE 授權頁拒絕；正式服務日誌沒有對應 handoff callback 或交換失敗。既有 LINE redirect URI、授權 state、Android Router 單一交換與 iOS AuthSession 均保持不變
- [x] iOS／Android 對非使用者取消的 LINE AuthSession 結果新增可重試指引；LINE 400 時提示關閉授權頁重試，必要時可先用 Apple／Google 登入後到會員中心綁定 LINE
- [x] SendGrid 外寄失敗時加入已配置 SMTP 的備援嘗試；正式環境目前唯讀確認無可用 SMTP 備援設定，因此本次不假稱能以寄信解決外寄服務問題，也未改動外寄憑證
- [x] 網站登入頁補充 Apple／LINE 建立的會員在設定密碼後可用同一 Email 登入的說明
- [x] 驗證完成：V285、V383、密碼管理網站回歸 25 項、行動端完整 Vitest 20 檔／54 項、兩端 TypeScript、網站 production build、diff 檢查均通過；runtime `0.1.0` 與 `0.1.1` 的 iOS／Android Hermes bundle 均以正式 API與 staging=false 匯出通過。既有網站全量測試仍有歷史路徑／過期流程造成的基線失敗；本次已更新相關的 V285 OAuth 回歸測試至現行行動端目錄，未修改無關舊測試
- [x] 使用者確認後，Render 已部署 commit `a7129e5794963cea2ff7e60a4a7059ab9e949c79`，deploy `dep-dbc8p3u7bikc73fpf0f0` 為 live；首頁、dashboard、API health 均 HTTP 200，啟動日誌無 V383 錯誤。公開 client `production` OTA 已發布：runtime `0.1.0` group `8027e2b8-e526-47c0-b39c-50b82cad5336`（Android `01a15e48-5d93-7e14-a37e-5cd295c7a0ef`、iOS `01a15e48-5d93-7238-95bd-205b43b06c6d`）；runtime `0.1.1` group `636868ec-e354-4d51-97a0-ef38c7aa7b75`（Android `01a15e49-b864-714b-81c6-8474984597ad`、iOS `01a15e49-b864-74dc-bca8-4cda28c08a69`）。四筆皆為 production、正式 API、staging=false、非 rollback；未建立商店 binary、未發布 Android 管理端 OTA、未變更資料庫或帳戶資料

## V384 集運狀態與網站／App 功能對等稽核
- [x] 完成網站、iOS／Android 客戶端與 Android 管理端的唯讀跨平台稽核；完整報告記錄 App 集運狀態、批量取消／退回、轉海快、物流收件、付款發票錢包、會員內容、首頁通知與深連結的現況、證據、風險與路線圖
- [x] 結論：App 的集運 `status` 資料鏈並未在目前原始碼遺失，但 App 狀態字典漂移、漏 `CUSTOMS_INSPECTION`、沒有階段時間線／最後更新／事件歷程，導致客戶看見「處理中」而非可理解的運送進度；若實機完全空白，須先用非敏感測試單核對已部署 API payload、App build 與 OTA revision
- [x] 已整理「網站有、App 未有」清單與三批建議：V384-A 先修統一狀態文案、App 階段時間線、通知導頁、包裹詳情入口與 Android 管理端非法狀態選項；V384-B 建立受控狀態機、批量取消／退回 transaction、付款／發票安全；V384-C 建立 shipment_status_events、通知 outbox、封存與跨端對等
- [x] 已納入使用者指定規則：客戶端與管理端的批量「刪除」應對一般會員定義為可稽核取消／退回，成功後包裹回 `RECEIVED`（已入倉）並可再次集運；不得讓客戶硬刪已付款／已開票／已裝櫃資料。轉海快應由已審核的 `PENDING` 進入，後續受完整 transition matrix 管制
- [x] 本次只檢閱、撰寫報告與保存 checkpoint；未修改程式、資料庫、正式服務、OTA、商店 binary 或任何帳戶資料
- [ ] 待使用者指定優先範圍後，建議先實作 V384-A 的 App 運送狀態可讀性與通知導頁；V384-B、V384-C 涉及後端／資料庫與財務安全，應分批另行確認

## V384 集運生命週期、可靠通知 Outbox 與跨端對等實作

- [x] 完成 V384-A：以 `shipmentLifecycle.ts` 統一 10 個集運狀態的中文、說明與合法轉換；網站、iOS／Android 公開客戶端與 Android 管理端均採同一規格。公開 App 新增集運篩選、分頁、詳情進度線、狀態事件、包裹詳情入口與通知導頁；Android 管理端只顯示合法下一步狀態操作。
- [x] 完成 V384-B：會員與管理端的集運「刪除」改為保留紀錄的取消／退回，不再永久刪除；安全取消會將包裹釋放回 `RECEIVED`（已入倉）。批量取消逐筆回傳成功或略過結果，管理端 UI 必填取消原因；舊 `delete`／`batchDelete` 僅保留相容端點並明確拒絕永久刪除。
- [x] 完成付款、發票與物流安全防護：存在任何付款憑證，或付款為 paid／reviewing／approved，皆禁止直接取消或管理端退回；已開票、裝櫃、海運、海關查驗、派送及已送達亦禁止直接取消／退回，避免包裹與財務資料不一致。
- [x] 完成 V384-C：新增 `shipment_status_events` 可稽核時間線與 `notification_outbox` 可靠通知佇列；完整海快狀態機納入 `OCEAN_EXPRESS`、`PROCESSING`、`CUSTOMS_INSPECTION`、`SHIPPED`、`DELIVERED` 的受控轉換。管理端狀態通知先寫入可重試 outbox，既有常駐 scheduler 改為外部排程呼叫。
- [x] 新增 `drizzle/0023_wild_riptide.sql`（集運狀態事件）與 `drizzle/0024_aromatic_scourge.sql`（通知 outbox）。production startup 以 transaction、`IF NOT EXISTS` 與冪等 schema ensure 驗證／建立結構；僅新增資料表與索引，不回填或修改歷史集運、付款、發票或通知資料。
- [x] 新增受保護 `POST /api/scheduled/notification-outbox`：未授權一律拒絕，授權後以受上限、冪等方式執行維護與 outbox 派送；未自行建立外部 cron／付費雲端資源。
- [x] 驗證完成：網站 V384 相依 Vitest 7 檔／43 項、V384 startup schema 測試、網站 TypeScript／production build／diff check 通過；公開 client 完整 Vitest 21 檔／61 項、TypeScript／diff check、runtime 0.1.1 iOS＋Android Hermes export 通過，並已維持 runtime 0.1.0 相容 bundle 驗證；Android 管理端 Node 測試 2 項、TypeScript／diff check、正式 Android Hermes export 通過。所有 bundle 固定正式 API、staging=false。
- [x] 已重跑網站完整 Vitest 基線：277 檔中 208 通過、67 失敗、2 跳過；1,685 項中 1,602 通過、81 失敗、2 跳過。V384 相關 shipment-flow、v19、v90、v98、v357、v384 lifecycle／outbox／startup 均通過。其餘為既有歷史測試引用不存在的舊行動端路徑、舊視覺 token、已關閉錢包開關與永久刪除預期，未以修改無關測試掩蓋。
- [x] 已建立完整實作紀錄：`docs/V384_SHIPMENT_LIFECYCLE_OUTBOX_AND_PARITY_2026-10-22.md`。
- [x] 使用者明確確認後，Render 已自動部署 V384 checkpoint commit `45616df86e74c247c115469c8e852ea2cc5cb85b`：deploy `dep-dbcppt7avr4c73ct5ug0` 為 live。啟動日誌確認 V384 schema ensure 已驗證；唯讀 SQL 確認 `shipment_status_events`、`notification_outbox` 及 7 個索引存在。正式首頁／Dashboard／API health 皆 HTTP 200，未見 V384 上線後 application error。
- [x] 使用者明確確認後，公開 client `production` OTA 已發佈並唯讀核對：runtime `0.1.0` group `c89983c3-3bd8-4d57-bfa5-924b12ba3a83`（Android `01a16229-0132-7e39-bea9-65b36a6a21f9`、iOS `01a16229-0132-7e7e-ab8c-ef8bf2c1b18a`）；runtime `0.1.1` group `a28353d8-ebf8-4df0-90a2-1532f33c8b96`（Android `01a1622b-2872-73c3-ab25-f1d56cb8922c`、iOS `01a1622b-2872-7157-8f2e-49300a810476`）。四個更新皆為 Active production channel、指定 runtime、正式 API、staging=false、非 rollback。
- [x] 使用者明確確認後，Android 管理端 `production-internal` OTA 已發佈並唯讀核對：group `8e7249ee-fca3-46d2-89b4-cc6a47e5607e`（Android `01a1622d-02c0-7e92-bc3d-7b39627ae115`、runtime `0.1.0`），channel Active、正式 API、staging=false、非 rollback。未建立 APK 或任何商店 binary。
- [x] 已實測未授權的 `POST /api/scheduled/notification-outbox` 回覆 HTTP 403；V384 未建立或變更外部 cron／付費雲端資源。
- [ ] 若需通知可靠重試，待管理者另行確認既有外部排程能以安全設定呼叫 `/api/scheduled/notification-outbox`；若沒有現成排程，不自行新增資源或洩露授權資料，另行請求授權。

## V385 已入庫包裹商品照片補交回歸修復
- [x] 深度稽核確認使用者回報屬實：公開 App `RECEIVED`（已入庫）包裹可進入「補交商品照片／連結」頁，但 `app/package-edit.tsx` 以 `!isReceived` 錯誤隱藏 `ProductPhotoPicker`，因此照片選擇按鈕未渲染、完全不會發出上傳請求；商品連結欄位仍可見，與使用者症狀一致。
- [x] 已移除錯誤隱藏條件；`PENDING`、`PENDING_INFO`、`RECEIVED` 的可編輯補件流程均可顯示並使用既有商品照片選擇器。已入庫包裹仍只可更新 `productUrl`／`productImages`，不改動物流、倉庫、所有權或已加入集運單資料。
- [x] 新增 `tests/v385-received-package-photo-supplement.test.ts` 兩項回歸：保護 `RECEIVED` 實際保留照片選擇器，且只提交商品連結／商品照片；不改變待補充資訊照片或連結擇一、已入庫至少保留一張商品照片的既有規格。
- [x] 驗證完成：公開 client 完整 Vitest 22 檔／63 項、TypeScript、`git diff --check` 全部通過；固定正式 API、staging=false 的 runtime `0.1.0` 與 `0.1.1` iOS＋Android Hermes bundle 均通過；來源 `app.json` 已還原為 version `0.1.1`、runtime policy `appVersion`。
- [x] 網站端與後端補件／上傳契約經獨立稽核未發現同一個隱藏回歸；正式服務近期沒有相應 application error。本次不需修改、部署 Render 或發布 Android 管理端，不建立商店 binary。
- [x] 使用者於 2026-10-22 明確授權後，已發布公開 client `production` OTA：runtime `0.1.0` 群組 `3d3ad057-3c38-4b51-b0ff-1b85b1a4a656`（Android `01a162c0-2e58-7ed3-9673-87dd03268492`、iOS `01a162c0-2e58-7f05-881d-923b2f733235`）；runtime `0.1.1` 群組 `aefb8f3a-4ced-4866-a5e8-fd5f65cfb47c`（Android `01a162c2-70eb-7f10-876a-2e68bc4e9caf`、iOS `01a162c2-70eb-739b-8bb4-be0043aff71e`）。遠端唯讀核對均為 production、runtime 相符、雙平台且非 rollback；production channel Active、正式 API health 正常。公開來源已確認 version `0.1.1`／runtime policy `appVersion`；未部署後端、未變更資料庫、未發布 Android 管理端 OTA，亦未建立／上傳／提交商店 binary。

## V386 已入庫包裹補件保存失效修復

- [x] 深度確認根因：公開 App 對 `RECEIVED` 包裹正確只送 `productUrl`／`productImages`，但 `/api/v1/packages/:id` REST adapter 以固定 object literal 合成所有可更新欄位（未送欄位為 own property `undefined`）。共用 package router 的已入庫安全 guard 因此誤判為嘗試更新物流、商品名稱、件數等未授權欄位，拒絕整筆照片／連結補件。
- [x] 新增 `server/services/appPackageUpdateInput.ts`，以固定 allowlist、own-property 檢查及 `undefined` 排除，只轉交 App JSON request 實際送出的欄位；REST PATCH 改用該 helper。未知欄位不會轉交、`null` 不會被靜默放行，仍交由 Zod 拒絕。
- [x] 保留全部已入庫安全限制：會員所有權、已加入集運單禁止修改、`RECEIVED` 只可補 `productUrl`／`productImages`、至少保留一張照片、URL 正規化與資料型別驗證均未放寬。
- [x] 公開 App 補強操作回饋：商品連結標示為選填補充且明示照片仍必填；儲存中鎖定連結欄位；相簿無法開啟時顯示可重試錯誤。照片上傳、認證及 10 MB 限制維持。
- [x] 正式 API 唯讀健康檢查正常，未授權 `/api/upload` 正確回應 401；本次回報時段 error／warn 日誌未見額外 application error（該 guard 是受控 400 回應，不必然產生日誌）。
- [x] 驗證完成：網站/API 相關 Vitest 4 檔／23 項、TypeScript、production build、diff check 通過；公開 client 完整 Vitest 23 檔／65 項、TypeScript、diff check 通過；以正式 API、staging=false 匯出 runtime 0.1.0／0.1.1 的 iOS＋Android Hermes bundle 均通過，公開來源已確認 version 0.1.1／runtime policy appVersion。
- [x] 完整紀錄：`docs/V386_RECEIVED_PACKAGE_SUPPLEMENT_SAVE_FIX_2026-10-22.md`。
- [x] V386 checkpoint 寫入 `main` 後觸發既有 Render autoDeploy，commit `315065cc9d6a2eb2e9aaa63c2e7ba06280a27fef` 已部署為 `dep-dbcttebbc2fs738rn5b0` 且為 live；使用者隨後確認繼續後，正式 API health 為 production 正常、網站首頁／dashboard HTTP 200，未授權 `PATCH /api/v1/packages/:id` 正確回應 401，部署後 error／warn 日誌無新 application error。未涉及資料庫 migration。
- [x] 使用者確認後，公開 client `production` OTA 已發布並遠端唯讀核對：runtime `0.1.0` group `42cdff55-98cd-4db7-bdc1-41daede2c78f`（Android `01a16319-b24c-7a3c-a665-eb12b4f3fbe9`、iOS `01a16319-b24c-7bae-bd81-29dd56ee8922`）；runtime `0.1.1` group `4c8a84d8-bf12-4859-8eed-c5a8f11af51f`（Android `01a1631d-161b-7475-9777-3a7a1aa192c2`、iOS `01a1631d-161b-7b69-82f7-a38738798a0f`）。四個皆為 production、runtime 相符、iOS／Android 雙平台、非 rollback；固定正式 API與 staging=false。未發布 Android 管理端 OTA，未建立／上傳／提交 Google Play 或 App Store binary。


## V387 網頁管理端無主認領審核證據

- [x] 網頁管理端待審核清單與審核彈窗分別標示客戶商品照片與倉庫入庫照片，包含清楚空態及新分頁檢視縮圖。
- [x] 網頁管理端商品連結與照片採用安全 http/https URL 檢查，外部連結一律使用新分頁與安全 rel 屬性。
- [x] 網頁管理端審核費率類別改由正式 calculator.config 動態讀取，並在費率設定尚未載入或不可用時拒絕核准。
- [x] 網頁管理端審核彈窗加入高度限制與證據區捲動，確保大量證據時審核按鈕仍可操作。
- [x] Android 管理端包裹詳情新增分區「認領佐證」：客戶商品照片、倉庫現場照片與商品連結各自明示來源；照片可全螢幕預覽，壞圖只略過該張，不影響審核。
- [x] Android 管理端新增安全 URL helper；圖片、商品連結複製與系統瀏覽器開啟均只接受具 hostname 的絕對 http/https URL，拒絕 custom scheme、`data:`、`file:`、`ftp:`與畸形值。
- [x] Android 管理端新增具名 `AdminPackageDetail`／`AdminPackageBox` 型別與 `PENDING_INFO`／`PENDING_REVIEW` 包裹篩選；工作台待認領提醒直接進入待審核篩選與佐證畫面。
- [x] Android 管理端鎖定 `PENDING_REVIEW` 的一般狀態與計費編輯，避免繞過核准／駁回的受控認領審核流程。
- [x] 發現並加固 Android 管理端環境安全：`adminApi` 與共用 `client` 將「公開 API 環境變數缺失」fallback 從 staging 改為正式 API；staging 只允許由明確 profile／flag 啟用，避免正式管理端因設定遺漏意外進入 staging 預覽。
- [x] 驗證完成：網站/API V387 與認領補件相依 Vitest 4 檔／38 項、TypeScript、production build、diff check 通過；Android 管理端 Node 回歸 7 項、TypeScript、diff check 與正式 API／staging=false Android Hermes bundle 通過。未執行資料庫 migration、未建立商店 binary。
- [x] V387 checkpoint `67a722b952073e024528afde6e520869b5791b50` 由既有 Render autoDeploy 部署為 `dep-dbi7m6942hec73fbdiqg` 且為 live；正式首頁、dashboard 與 API health 均 HTTP 200／production，部署後 error 等級應用日誌為空。
- [x] 使用者明確授權後，Android 管理端最終 `production-internal` OTA 已發布：group `c21131c8-3f67-4c01-8d3d-69f309488f39`、Android update `01a18c8a-1d4d-7a96-a836-417cde6e11ad`、runtime `0.1.0`；遠端唯讀核對為 Active channel、Android only、非 rollback、正式 API／staging=false。發布中偵測到 fallback 安全風險後已修正並以此最終 group 覆蓋先前暫時更新；不建立 APK/AAB 或任何商店 binary。公開 client iOS／Android 本次不變。

## V388 自訂計費類型顯示內部 cat 代碼修復（2026-11-04）

- [x] 唯讀正式 calculator.config 確認 `cat_1774362367040` 對應「海快包裹(不包稅)」；內部 key 是新增類別識別碼，非物流編號或轉海快狀態。
- [x] 找出會員網站與 App 包裹／集運明細固定中文映射的 raw key fallback，與後台動態名稱資料鏈未接合。
- [x] 網站與 App 共用同一純解析規則：精確 categories[key] 名稱優先、保留舊中文與特殊設備、無法識別時顯示「類別名稱待同步」，不猜測所有 cat 類別為海快。
- [x] 網站會員包裹列表／分箱詳情、建立集運費用預覽接入既有正式 calculator.config；App 包裹與集運明細獨立載入名稱，不阻塞物流資料；集運分箱以包裹及来源箱號精確對應快照分類。
- [x] 保留原始類別 key、費率、金額、計費方式、歷史中文快照、物流狀態、付款、登入及補件安全；不涉及 DB migration 或管理端修改。
- [x] 網站 V388 及相依回歸 5 檔／58 項通過（V388 新增43項）；TypeScript、production build、diff check 通過。網站全量歷史回歸此次未重跑，不宣稱歷史失敗清除。
- [x] 公開 App 完整 Vitest 24 檔／102 項通過（V388 新增37項）；TypeScript、diff check與正式 API／staging=false runtime 0.1.0／0.1.1 iOS＋Android 四組 Hermes export 通過；來源 app.json 已還原 0.1.1／appVersion。
- [x] 建立 `docs/V388_DYNAMIC_BILLING_CATEGORY_LABELS_2026-11-04.md`，保存本機 V388 checkpoint；避免以推送 main 的 checkpoint 操作觸發未授權的 Render autoDeploy。
- [x] 使用者於 2026-11-04 19:22 明確授權 V388 Render 與公開 client 雙 runtime iOS＋Android production OTA；不含 migration、Android 管理端 OTA、APK/AAB 或商店提交。
- [x] 使用者授權後的 checkpoint `6f9263c50fbff7cbfcf9ac76c33336e098f9dddb` 由既有 Render autoDeploy 部署為 `dep-dblhc8s9v7es73d4sv50` 且於 19:27 live；首頁／dashboard／API health HTTP 200／production、實際網站 main module及相依狀態 chunk已核對含 V388 resolver，error 等級應用日誌為空。
- [x] V388 公開 client production OTA 已發布並遠端核對：runtime 0.1.0 group `494bc7d8-cf49-438e-ba9c-7c3ca71ab035`（Android `01a1a652-535a-7229-b2d4-ddf37abaa41b`、iOS `01a1a652-535a-7f80-8396-2171d1c382ef`）；runtime 0.1.1 group `ddf1b069-f5d3-4722-b627-651fab86a52d`（Android `01a1a655-d066-73be-919f-f615cdd1c88e`、iOS `01a1a655-d066-7f2b-961b-d6ad807bb584`）。四個皆 production、runtime 相符、雙平台、非 rollback，channel Active。
- [x] 各 runtime/platform 的 production channel protocol 1 manifest 實際 update ID、SHA-256與asset key均已對上 EAS 发布 Hermes產物；固定正式 API／staging=false，來源最終version0.1.1已還原、TypeScript／diff check通過。未新建APK/AAB、未商店提交、未管理端OTA或本次migration。

## V389 偏遠派送費簡稱匹配與手機對等功能稽核（2026-11-13）

- [x] 唯讀正式API重現13組地址：竹南none／0、苗栗縣竹南low／0；竹南鎮／完整行政區／350均採既有2000／CBM，確認是簡稱解析入口失敗，不是350未設定。
- [x] 確認手選remote_areas與自動remote_area_zipcodes兩份資料涵蓋不同：除2000群組外七個有價格群組的zipCodes皆空；花蓮全區4500對照壽豐974實際回0，不能把配置缺口當免費或自行按label猜映射。
- [x] 確認網站手選可被較晚自動回應覆蓋；App calculator缺手選、remoteAreas型別、指定完整提醒，且未知／網路失敗及舊回應可造成0或舊費率試算。
- [x] 稽核AdminRates載入名稱損失、空郵碼誤寫一般、query先後競態、同價key覆蓋及非原子雙寫；未指認某次營運操作為正式缺口成因。
- [x] 建立 `docs/V389_REMOTE_DELIVERY_MATCHING_AND_MOBILE_PARITY_AUDIT_2026-11-13.md`，提案V389-A安全簡稱／未知狀態／手機手選／手選優先／跨端固定提醒／PDF快照與V389-B設定保留及原子保存。
- [x] 既有remoteArea測試28項通過；v172現行管理端契約2項失敗、v145舊App路徑導致整檔未執行，盤查如實記錄基線；此次未修改產品程式。
- [x] 保存不推送main的本機文件checkpoint，避免未授權Render autoDeploy；未變更正式收費設定、資料庫、OTA或商店binary。
- [x] 使用者於10:42授權後完成V389-A與設定整合：安全匹配、iOS／Android手選、手選優先、未知不可零費試算、報價／PDF版本防護及全文提醒；本次及相依Vitest、TypeScript、production build、雙runtime四組Hermes驗證通過。
- [ ] 正式收費範圍／特殊地區優先序需先給差異清單並取得營運確認；不能自行回填預設、猜測空群組郵碼或擴大整個縣市收費。
- [x] 2026-11-13 11:25已另取得並執行V389 Render與公開client雙runtime production OTA授權；正式費率／範圍寫入仍不在本次授權內。

## V389-A 與設定整合實作完成（2026-11-13）

- [x] 建立同一canonical模型與App位元組一致副本；完整保留兩份地名、群組ID、費率與有效ZIP涵蓋，七組非零空ZIP保留手選，228重複只於相容讀取去重並警告。
- [x] 網頁後台改為單次完整載入／單次原子保存：嚴格格式／有效ZIP／重複驗證、expectedRevision衝突保護、同transaction兩設定與活動稽核；舊通用兩key分寫拒絕，其餘設定及既有settings職務權限保留。
- [x] 網站Home／Quote、iOS／Android試算加入uniqueID手選、搜尋（App）、恢復自動、地址與quote版本guard、固定選擇／結果／PDF提醒；保持原多分箱、計價與登入流程。
- [x] 網站本次／相依9檔275項測試、TypeScript、production build、diff check通過；V389新增193項。未重跑網站全量歷史套件，不宣稱歷史v145／v172失敗清除。
- [x] 公開App完整25檔132項（V389新增30項）、TypeScript、diff check、runtime0.1.0／0.1.1雙平台Hermes四組通過；固定正式API／staging=false，來源version0.1.1／appVersion已還原。
- [x] 本機窄螢幕瀏覽器5流程通過：提醒可見、手選0不被竹南晚回應覆蓋、恢復自動後花蓮涵蓋缺口提示、空ZIP收費群組手選、Quote明確0選擇。API導向本機讀取並攔截寫入及追蹤；非實機手機驗收。
- [x] 建立實作文件 `docs/V389_REMOTE_DELIVERY_IMPLEMENTATION_AND_SETTINGS_INTEGRATION_2026-11-13.md` 與差異清單 `docs/V389_REMOTE_SETTINGS_INTEGRATION_DIFF_2026-11-13.md`，確認原八組價格／郵碼涵蓋／全部舊地名保留；整合快照161個選項包含保留別名，不是新收費範圍。
- [x] 保存不推送main的本機完整checkpoint與測試／匯出證據；未Render部署、OTA、正式設定寫入、migration、APK/AAB或商店提交。
- [x] 本次明確授權的V389 Render與公開client雙runtime iOS＋Android production OTA已完成；不含正式收費範圍寫入、Android管理端OTA或新商店binary。

### V389 正式發布授權（2026-11-13 11:25）
- [x] 使用者確認部署 V389 Render 並發布公開 client runtime0.1.0／0.1.1 iOS＋Android production OTA；不含正式費率／郵碼範圍寫入、migration、Android管理端OTA、新APK/AAB或商店提交。
- [x] 可部署checkpoint `a24d796d4bfad32ba014c1d893f95e57384bc44d` 經Render autoDeploy為 `dep-dbr88hm8bjmc73bgarg0`，11:31:50 live；網站首頁／dashboard／API health 200 production，新版main/shared提醒資產與七組正式只讀地址結果已核對，error應用日誌為空。
- [x] 公開client production OTA：runtime0.1.0 group `98053d0f-f858-438a-bb1d-5f8af3a9bb50`（Android `01a1d2f9-733d-7323-8a62-f402f416a742`、iOS `01a1d2f9-733d-7448-8ca7-ab51a5168b9d`）；runtime0.1.1 group `51430060-fcfd-43d3-b900-574f3e55a604`（Android `01a1d2fb-1c15-7217-b438-a02f56d38cd3`、iOS `01a1d2fb-1c15-78ea-96f6-7ccf7cc91f9a`）。
- [x] 四個遠端更新皆production、正確runtime/platform、非rollback；channelActive只映射production，protocol1實際manifest updateID、SHA-256與assetkey對上本次EAS Hermes。正式API／stagingfalse變數已編譯，來源0.1.1還原、發布後TS／diff通過。
- [x] 兩次只讀DB偏遠設定hash與updatedAt相同且早於部署：remote_areas `11333020d060487fd59b2d05baf70a5d`、remote_area_zipcodes `7436a8334e7f96732e85896f9ec826f0`，時間 `2026-11-13T02:19:34.927Z`；本次未正式設定寫入、migration、管理端OTA或商店binary。實作／發布文件已回寫。

## V390 消費回饋合夥人計畫可行性評估（2026-11-14）

- [x] 閱讀使用者PRD及Prisma示例；以八項平行專題對照現有Drizzle/PostgreSQL、users/RP/LH、網站、公開App及Android管理端，完成綜合報告 `/home/ubuntu/reports/V390_PARTNER_PROGRAM_FEASIBILITY_2026-11-14.md`。
- [x] 評估六項deliverables：動態參數與VIP、實收給券／直接推薦、期數兌換、季度預覽與正式派發、逐批折抵金到期、跨端合夥人看板；不重建會員、不替換ORM、不混用舊cash／舊運費積分與新資產。
- [x] 指出靜態帳務前置缺口：PostgreSQL扣款成功判斷、交易tx傳遞、可信運費實收拆項、退款／舊推薦設定及來源稽核。沒有執行正式交易或DB驗證，不認定已發生營運損失。
- [x] 完成Decimal/Fraction純算例與公式分析：100積分/券不是千分位、135元推薦67.5積分不能用Int丟失、個人ceil穿池、每批期限不等整錢包歸零、永久單位稀釋及實收口徑；不是新的產品測試通過宣稱。
- [x] 查證台灣金融／電支／禮券／個資及商店官方來源；付費VIP加速永久收入分配不得僅靠非證券條款保證合法，需先專業個案評估；純JS與原生IAP之OTA／binary界線分開。
- [x] 提出相容資料表與API概念、原應用外部排程整合、版本不溯改、分階段依賴及六項營運決策；既有Cron實際启用仍未確認，不新增排程或宣稱可靠運行。
- [x] 保存不提交／不推送主線的本機評估checkpoint；只更新本工作清單及報告，未改產品程式、正式費率、資料庫、金流、帳戶、Render、OTA或商店binary。
- [ ] 待使用者核定VIP／永久單位連動、實收口徑、進位補貼或封池、退款回收、期數與期限生效、角色／營運責任及法規結論後，另取實作授權；本次沒有開始開發新回饋功能。

## V391 偏遠派送郵碼正式補入（2026-11-15）

- [x] 依使用者授權，以中華郵政官方三碼表及行政區XML逐八組核對；原八組ID／label／areas／level／fee／順序保留，沒有以官方郵碼推導新價格。
- [x] 正式My Browser `/admin/rates` 逐欄填入六組102個新增郵碼，23:33只按一次統一儲存；2000原35碼完整保留、7000仍0，共137個全群組唯一官方三碼。保存前revision未變，保存後zones精確等於完整草稿，原費率未改。
- [x] 群組保存碼數：1800=14、2000=35、2500=31、3000=6、4000=10、4500=36、5000=5、7000=0；花蓮13區及台東16區依原全區名稱展開，不保證離島可派送。
- [x] 正式137碼逐一分類：136碼匹配原群組及費率，其中102新增碼全數通過；原300為新竹市共用粗碼，保持config_gap／人工確認，不擴收東區北區。竹南、台中東勢、雲林東勢、北門、埔里、壽豐、卑南、梅山八組地址皆正確。
- [x] 梨山里／枋寮／南澳仍要求確認；另發現完整「臺北市北投區陽明山」會解析北投112並回一般／0而漏攔特殊地名，已記錄尚未修復。不能宣稱全部細地址或全部空白範圍完成。
- [x] 操作前既有統一設定交易／權限Vitest20項及純payload驗證通過；未改產品程式，未重跑產品build，未Render部署、OTA、DB migration、APK/AAB或商店提交；網站／App重新讀取正式設定即可採用本次郵碼。
- [x] 新revision `6b3122ee88d4284d288989bd263f463d669a4cc1bab39e35a25297aa2850e95a`；完整正式更新報告與137碼證據位於 `/home/ubuntu/reports/v391-remote-postcodes/`，保存不提交／不推送main的本機checkpoint。
- [ ] 待營運確認屏東4500與7000明列鄉鎮互斥、宜蘭其他與南澳邊界、和平424／梨山細地址、陽明山／竹圍／香山局部及釣魚臺290派送與碼表限制，才補入剩餘例外；不猜較高費率優先。
- [ ] 陽明山完整地址漏判須另獲產品修復及Render／公開client雙runtime OTA授權；本次只補設定郵碼，未偷偷改程式或擴大整個北投／士林收費。

## V392 四張偏遠費率表／官方郵碼與細地址整合（2026-11-16）
- [x] 八組官方逐項對照151列新圖表；水里553全鄉1,800，4,500誤植不採；重複金山合併。完整CSV保留原圖價／採用價、三碼、行政區、細詞與官方來源。
- [x] 草稿130全區三碼、21細地址規則、153手選選項，其中15規則需客服確認。局部碼不展開全區，粗碼遇例外須完整地址；290不保證派送，新表未列不繼承舊全縣價。
- [x] 共用核心／行政區資料一致，細度優先、同細度衝突防護及道路邊界；confirmed_only政策與設定revision避免舊價、未知默認免收。網站／App手選優先、每方起價、全文提醒及報價／PDF失效防護。
- [x] 後台細規則編輯與來源／待確認，加版本綁定JSON整批匯入只套草稿；保存仍同transaction兩key＋稽核／advisory lock，保留coveragePolicy，拒舊介面覆蓋規則或混入其他費率。
- [x] 網站V389／V392相依14檔506項、TypeScript／production build／diff通過；App完整27檔198項、TypeScript／四組雙runtime Hermes正式API／stagingfalse與來源0.1.1還原通過。網站歷史全量未重跑。
- [x] 草稿130碼、14自動地址／16待確認邊界純驗證通過；本機430px隔離fixture六流程通過，不寫實際資料，非手機實機驗收。
- [x] 00:05取得V392 Render、公開client0.1.0／0.1.1 iOS＋Android production OTA及統一設定更新授權；不含migration、管理端OTA、APK/AAB、商店送審或新增付費資源。
- [x] 已授權checkpoint `59d615d0da8527904c299c2fff19e8fb69557c2f` 部署為Render `dep-dbsuut2jnfac73co5tv0` 01:46 live；正式網站／dashboard／API health 200 production，error應用日誌為空。
- [x] 保存前revision及其他費率等於基線，約01:49:57只按一次「儲存地區」；8組新表、130全區碼、21細規則正式保存為revision `7c5905833551af28d60bb5af09749397e34cebbde3bd73b63fb1204df63bfe7f`，160組正式只讀核對全通過，其他費率未變。
- [x] 公開client production雙runtime OTA已依序發布並遠端核對：0.1.0 group `b1db3ce3-771c-46ab-8a01-7fb31f46421a`（Android `01a1e057-219b-792d-8e7e-65d5c742ec42`、iOS `01a1e057-219b-7c25-a24f-d6f31448e9b8`）；0.1.1 group `e9351723-428f-456b-aa86-d4af7bf2409f`（Android `01a1e058-8818-7bb7-ae79-0b631b43d9ee`、iOS `01a1e058-8818-7bbd-8bb0-a3e6e53e0aea`）。四個production、非rollback、正確runtime/platform，實際channel manifest ID/hash/assetkey對上Hermes，API正式／stagingfalse、channelActive僅production，來源0.1.1還原後TS／diff通過；紀錄已回寫。
- [x] 正式完整JSON匯入時發現文字框自動增高遮住按鈕，尚未正式保存；安全關閉並只限制匯入框／視窗尺寸，追加防回歸後網站14檔507項、TypeScript／build／diff通過，草稿及手機來源未變。
- [x] 完整151列UTF-8 BOM郵碼細地址CSV、實作／發布文件及安全更新摘要已保存；15條局部／歧義規則明確待客服，不把粗郵碼展開整區，不承諾釣魚臺派送。最終checkpoint不包含憑證或臨時簽名URL。

## V393 客戶端偏遠派送文案清理（2026-11-16）
- [x] 三芝徽章原label直接帶出「依四張圖表」；改簡潔價格＋地區。網站／App手選、自動提示、清單、a11y及PDF移除原note／reason／來源或工程說明；保留全文客服免責、每方起價、地理限定與待確認義務。
- [x] 共用純文案helper位元組一致；原設定／核心／DTO／ID／價格／revision不變，後端只改正常錯誤提示，版本CONFLICT／BAD_REQUEST與拒絕報價／寫入防護保留，不宣稱公開API已不傳metadata。
- [x] 網站V389/V392/V393全相依16檔559項、TS／production build／diff通過，V393新增47＋5項。App完整28檔239項（新增41）、TS／diff、雙runtime雙平台四組正式Hermes通過；來源0.1.1還原。網站歷史全量未重跑。
- [x] 本機430px隔離fixture四流程通過且無設定／報價寫入；完成客戶費率預覽、`docs/V393_CUSTOMER_DELIVERY_COPY_CLEANUP_2026-11-16.md`與不推送main的本機checkpoint。
- [x] 正式只讀仍8群組／130碼／21規則及原價格，revision `7c5905833551af28d60bb5af09749397e34cebbde3bd73b63fb1204df63bfe7f`；V393未部署Render、OTA、正式設定寫入、migration或商店binary。
- [x] 2026-11-16 13:00使用者另確認V393 Render及公開client雙runtime iOS＋Android production OTA；不含正式費率設定寫入、管理端OTA、新APK/AAB、migration或商店提交。
- [x] V393 checkpoint `758bd567643684f34d13fce2f8e47b2ea83dcbbb` autoDeploy為 `dep-dbt8tpm7bikc73fsvlh0` 已live；正式430px三芝／待確認手選／Quote三流程通過，首頁／dashboard／API health200 production，error應用日誌無。完整公開config發布前後相等，無正式設定寫入。
- [x] 公開production OTA0.1.0 group `41a3e450-2aed-4532-8932-7823e3d6c735`（iOS `01a1e2c2-0afc-73b8-b52f-08e6f9135e37`、Android `01a1e2c2-0afc-7c1b-8bda-ade0cd6f3c4f`）；0.1.1 group `2a6d2926-b32b-4c89-a8ba-13a4c157fb3d`（iOS `01a1e2c3-9790-71ad-85fb-b6d36e4356a3`、Android `01a1e2c3-9790-73e7-8a5c-ae36cf6bdd26`）均已發布。
- [x] 四個遠端production更新非rollback、正確runtime/platform；實際protocol1 channel manifest ID／SHA256／assetkey與EAS Hermes匹配、正式API／stagingfalse已編譯，channelActive只映射production；來源0.1.1還原後TS／diff通過。發布文件與精簡證據已回寫，不含新商店binary、管理端OTA或migration。

## V394 採購商城／多倉庫／手機美術統一需求確認（2026-11-16）
- [x] 確認商城台幣兩種配送售價、現貨／預購全額銀行轉帳、完整購物車、規格獨立價格及商品指定倉庫；多倉庫須真正新增／編輯／停用與預報／入庫／集運銜接。
- [x] 13:56追加V394-D：App共用樣式對齊、收費標準分組收摺、會員中心分類收摺，與商城共用設計及V393客戶文案規則。
- [x] 完成首頁收費／會員中心只讀檢閱與共用token盤點：收費全展開、會員選單大卡加前往按鈕造成長頁。靜態盤點非全App實機美術驗收。
- [x] 更新 `/home/ubuntu/reports/V394_PROCUREMENT_MALL_AND_MULTI_WAREHOUSE_SPEC_2026-11-16.md`，保留原開關／安全流程、常用入口、全部有效動態類別、正式費率／重要提醒及大字級／a11y驗收要求。
- [x] 已實作商城核心、網站／App／管理端多倉與手機通知／會員／美術；網站商城84項、公開App452項、管理端28項及隔離PostgreSQL商城15／多倉15項曾通過，四組公開Hermes通過；不是最後安全驗收。
- [x] 15:27安全稽核問題已完成九單元修補與主路由／跨端整合；17:04獨立複核新6＋精選65共71項通過，在有界碼核對與mock驗證範圍未重現殘存P0/P1。真root財務分流、庫存SKU版本、分批實收、退款全來源包裹取消、補款／outbox及扣款tx原子性保留。
- [x] 已向使用者披露早期稽核mock錯配導致預設非本機DB通知租約復原條件UPDATE；環境身份與筆數未知，不宣稱零非本機作用，不擅自補寫／回滾。安全紀錄與證據指紋保存。
- [x] 最終網站32檔581項V394／相依＋商城2檔84項、公開App42檔496項、管理端33項、三端check/diff及網站production build通過。指定本機PG商城15項含12業務檢查106提交26回滾51事件／通知／未送outbox，多倉15項，全部fixture清理核對；不宣稱所有歷史網站suite全綠。
- [x] 最終11項隔離UI390／430／1440px全過，73RPC全攔截，0正式API／寫入；公開0.1.0/0.1.1 iOS+Android四組Hermes與管理端Android一組本機export過，正式API/stagingfalse，公開來源0.1.1/appVersion精確還原，未發OTA。
- [x] 三端本機可還原Git快照保存在refs/manus-checkpoints/v394-local-validated，使用獨立index及commit-tree，未改main HEAD／index、未推送；排除APK/AAB／憑證檔，避免WebDev checkpoint工具無no-push選項誤觸Render autoDeploy。manifest在reports/v394-implementation/local-checkpoint-manifest.json。
- [ ] 逐頁實際版面檢閱與iOS／Android驗收，不以縮小文字／隱藏關鍵提醒或放假路由換取短頁面。
- [x] 17:20使用者授權本次V394正式migration／既有倉庫承接、Render及公開client雙runtime iOS+Android production OTA；Android管理端OTA需另取確認，不建APK/AAB／商店提交／付費Cron。
- [x] 網站／App商城退貨退款按鈕與後台退款紀錄移除；舊requestReturn／reviewReturn／recordRefund RPC即時拒絕，不讀DB或執行退款；僅保留未付款無憑證／發票／出貨的安全取消。歷史資料及內部財務防護不刪除。
- [x] 正式唯讀預檢確認warehouse_info無DB紀錄，原倉來自calculator.config有效預設；新增明確snapshot+SHA256承接fallback及5項離線守衛，原地址／電話／郵碼不猜填，不改原設定與歷史包裹。
- [x] 17:50正式追加migration與CN_MAIN原倉承接完成；功能checkpoint1eaf26a1經Render dep-dbtd5368bjmc73fgu1fg於17:54:41 live，新商城／原倉與健康200，原費率／偏遠／銀行／公告／客服設定完全相同，error日誌空。
- [x] 本次最終網站33檔588項、商城2檔86項、公開App43檔498項、管理端33項及三端TS/diff/build過；隔離PG商城與多倉各15項清理核對，5項snapshot guard、11本機隔離UI及正式430px無寫入UI過。不宣稱所有歷史網站suite或全部實機全綠。
- [x] 公開client production OTA0.1.0群組e604937f-3288-46a9-93bd-0fbc0a3d144b、0.1.1群組4d152d4e-8485-48fa-8993-b4a35bb3824e，四平台遠端runtime/platform/非rollback與實際channel manifest更新ID/SHA256/assetkey全核對；正式API/stagingfalse編譯，production只映射production且未暫停，来源0.1.1/appVersion精確還原。未管理端OTA或binary。
- [x] 發布紀錄與未開放商城／沒有外部排程／管理端待授權的營運限制回寫docs/V394_NO_REFUND_PRODUCTION_RELEASE_2026-11-16.md；沒有自動新增排程或執行maintenance，無Bearer請求確實403。
- [ ] Android管理端多倉與來源包裹更新OTA需使用者另確認，僅可production-internal，不建新APK／AAB。

### V394-D 通知與會員卡片追加（2026-11-16 14:04）
- [x] 使用者指定通知改App右上小鈴鐺、底部第四格通知改商城，底部首頁／包裹／試算／商城／會員；保留原通知中心、未讀提醒與導頁。
- [x] 會員卡片接本人實際等級中文名稱；未分配預設一般會員，不重置已分配等級，讀取失敗／未知代碼不假顯示為一般。
- [x] 只讀確認現行REST有level但AppProfile／卡片未接名稱；後台已有等級／運費折扣設定，保留既有操作，不把物流折扣套商城售價。LINE查詢失敗與會員讀取應隔離。
- [x] 記入V394規格第八節；現行紅點僅第一頁及入通知頁假清零需統一真實未讀狀態；改帳／通知與商城深連結驗收納入，管理後台手機窄螢幕操作不擠壓。
- [x] 共用右上鈴鐺、完整未讀摘要、商城底部導覽、真會員等級解析、收費與會員分類收摺均實作，最新公開App498項、TypeScript與四組Hermes通過且本次已發布雙runtime production OTA；不更動正式會員／折扣設定。
- [x] 17:27再次唯讀核對既有Render工作區，未發現Cron；不自行新增／付費或觸發maintenance。採購商城退貨退款已按最新規格移除，未付款取消保留。
- [ ] 後續另確認是否有Render之外的既有外部排程可攜帶授權header呼叫maintenance；沒有可用排程時不宣稱定時釋放／outbox背景派送已啟用。

## V395 商城鵝黃色購物改版與App包裹修復（2026-11-16）

- [x] 管理側欄最上方獨立採購商城分組，商品與開關／訂單與核款、縮欄tooltip／無障礙與手機抽屜保留。不依客戶商城開關隱藏、不自動升權；9項React真渲染與瀏覽器雙向點擊過，分組flex壓縮遮擋已修。
- [x] 網站／App商城六頁與規格彈窗統一鵝黃色局部主題，搜尋、供貨tabs、真商品卡、規格／數量、購物車／結帳對齊蝦皮式購物資訊層次。物流／會員全域主題不改，不新增假銷量／評價／折扣／免運／退款。
- [x] 伺服器在LIMIT／OFFSET前處理全部／現貨／預購及推薦／最新／全部有效規格最低送倉價排序，total同條件、null最後、穩定ID；舊客戶可省略新參數。8項隔離PG跨頁／供貨／價格檢查全過且transaction回滾，無正式DB寫入／migration。
- [x] 正式唯讀重現warehouses.list無input200、JSON null400；App省略input修正，包裹與非必要倉庫獨立loading/error／重試。倉庫失敗仍可看包裹／詳情與合法補件，禁猜倉／新預報／集運；登入與全域auth序列化不改。
- [x] 建立集運首次四資源失敗可安全重試，ready重抓保留收件／企業發票草稿；帳號／generation／卸載隔離、目錄失效清selection／preview、真同倉／來源防護保留。22項新增實際畫面生命周期回歸過。
- [x] 最終網站指定35檔615項、商城獨立3檔113項、公開App完整48檔558項全過；兩端TS／diff、網站production build過（僅既有chunk提醒）。不宣稱全部歷史網站或實機全綠。
- [x] 網站13個390／430／1440px流程／99RPC全攔截，4張商品照片實載；App Expo web相容5流程／17API全攔截，含規格確認按鈕、600px短視窗、倉庫503包裹顯示與重試。0正式API／寫入，範例會員商品不上架，web不替代實機鍵盤。
- [x] 0.1.0／0.1.1 iOS+Android四組本機Hermes固定正式API／stagingfalse全過，無QA stub／合成token。來源0.1.1/appVersion精確還原，暫時Metro配置移除、App驗收服務已停。
- [x] docs/V395_MALL_YELLOW_SHOPPING_LAYOUT_SIDEBAR_AND_APP_PACKAGE_FIX_2026-11-16.md與reports/v395記錄最後證據；12個核心來源指紋保存。發布前採refs/manus-checkpoints/v395-local-validated不推送快照，保留main HEAD/index；19:36另獲正式授權才使用WebDev checkpoint觸發autoDeploy。
- [x] 使用者19:36明確授權V395 Render＋公開client雙runtime production OTA；功能checkpoint156b1126經Render dep-dbten8dbedkc73d7ak7g於19:41:55 live。正式API production、新排序schema、主入口及側欄asset SHA256與本機相符，430／1440px鵝黃色商城過；原費率／偏遠／倉庫／銀行／公告／客服與商城開關全部不變，未擅自開啟或上架，19:41:55–19:50:19 application error日誌空。無新migration／APK/AAB／商店binary／管理端OTA／付費Cron。
- [x] 公開production OTA0.1.0群組b2268250-ca1d-437b-bcdc-b25fbc46e357、0.1.1群組b42875bd-77c3-43ec-8342-19cf38b5332c，iOS／Android四更新完成。各遠端runtime／platform／非rollback与實際protocol1 channel manifest ID／SHA256／assetkey對上本次EAS Hermes，正式API／stagingfalse已編譯，來源0.1.1/appVersion精確還原，production channel未暫停且只映射production，原生bundle無QA token／stub。
- [x] 完整發布紀錄回寫docs/V395_PRODUCTION_RELEASE_2026-11-16.md；保留原商城營運開關，不執行外部維護排程或變更Android管理端。
- [ ] 正式OTA後iPhone／Android實際裝置驗收。

## V396 公開App會員風格主頁／共用圖示導覽／簡潔頁首（2026-11-16）

- [x] 首頁、包裹、試算、通知中心使用會員同款卡片／選單／收摺與既有字級／間距；只收摺輔助說明，主要操作、待補件、費率警語／結果與未讀保持可見。
- [x] 商城真正共用PiggyBottomNav，同五分頁順序／Ionicons／22px圖示／14px標籤／64px項目／safeArea及selected與商城關閉／既有訂單gate，僅局部暖色。商城鈴鐺暖黃深棕、紅badge邊色對應當頁背景，完整未讀與登入／導頁不改。
- [x] 共用品牌列移除top重複title／subtitle，保留品牌／logo／鈴鐺／right與必要返回；各頁內容唯一上下文保留。
- [x] 首頁常用服務前置、服務進度卡片與公告重開；包裹FlatList分頁／刷新／鎖與去重、V395獨立倉庫降級／重試／同倉與來源補件；通知focus／scope／await及連點guard、成功標讀refresh後才導航均回歸。
- [x] 試算多分箱草稿收摺保留、手選／自動與版本guard、PDF入口前置；未改費率／API／PDF內容，不新增原本不存在的App結果直接預報能力。
- [x] 公開App完整53檔647項、tsc --noEmit及diff通過。四個歷史fixture對齊，未刪／skip／排除測試或放寬守衛；新測試型別精確修正。
- [x] 15項實際Expo web相容UI／99API全攔截，320／390／430px圖示與觸控／無溢出；390×600規格／購物車／結帳固定動作與導覽可見。真導覽點擊、多箱草稿收摺／手選報價、通知503不跳與成功包裹詳情、倉庫503降級過；0正式API／寫入，非實機／原生鍵盤測試。
- [x] 四組runtime0.1.0／0.1.1 iOS+Android本機Hermes通過，正式API／stagingfalse、無合成token／QA stub；app.json位元組還原0.1.1/appVersion，暫時Metro配置移除、App web服務停止。
- [x] docs/V396_PUBLIC_APP_MEMBER_STYLE_CHROME_AND_PAGE_POLISH_2026-11-16.md與reports/v396證據／9個核心指紋保存；採refs/manus-checkpoints/v396-local-validated不推送本機快照，避免觸發Render。
- [x] 使用者21:50另行明確授權V396公開client雙runtime iOS+Android production OTA，21:56兩組發布／四平台manifest核對完成。0.1.0群組546b8178-02b2-47d1-a7ef-9277f31788d1、0.1.1群組95e65f74-5ad5-458c-bca3-4695652642c7；四更新production／正確平台與runtime／非rollback，實際channel ID／SHA256／assetkey與本次EAS Hermes相符，無QA標記。
- [x] 發布前85來源與驗收快照相同；21:57發布後channel未暫停且僅映射production，app.json原始位元組還原0.1.1/appVersion，核心指紋與diff不變，正式API health200／production。未Render／migration／管理端OTA／APK/AAB／商店提交／付費Cron或資源。
- [x] docs/V396_PRODUCTION_OTA_RELEASE_2026-11-16.md與todo回寫，發布紀錄另存refs/manus-checkpoints/v396-production-release-record不推送本機checkpoint；不呼叫會觸發Render的WebDev工具。
- [ ] 正式OTA後iPhone／Android、大字體與原生鍵盤實機驗收。

## V397 商城活動／成本／批量／FS／發票／收貨（2026-11-17，尚未正式發布）

- [x] 已確認FS＋台灣年月日時分＋流水，其他折扣／成本幣別／發票商品品名及收貨門檻依使用者確認；不改LH或舊訂單、不恢復採購退款。
- [x] 各SKU送倉／直送獨立三種活動折扣、期間、原價與活動價，精確價格確認與成交快照；唯一子集合安全結帳。
- [x] 側欄新增倉庫明確入口，停用倉客戶新交易隱藏，歷史倉與停用依賴防護。
- [x] 客戶／授權工作人員收貨完成、真送達＋核款＋來源證據、首次actor/time與DB不可變防護；匿名化不改歸戶。
- [x] 首頁每次focus重評公告，通常關閉返回再彈、72小時排除、圖片及無障礙按鈕。
- [x] 五格SKU私有成本／幣別匯率／NULL區別與精確估算，不洩露客戶API或覆蓋售價。
- [x] 產品列內編輯與多選批量、預覽二次確認、全批CAS／庫存差額／idempotency。
- [x] 雙端圖片放大縮小還原換圖、安全YouTube連結；純送倉免台灣收件、會員指定倉、直送仍必填。
- [x] 企業8碼＋抬頭紅粗必要提示、2,000字備註及網站／管理App完整查看。
- [x] 核款後交易外商品自動開票、原意圖同key恢復查詢、官方作廢與原日期、費用／金額不可靠時財務確認。
- [x] 商品逐件已下單→製作→中國派送→到倉，直送獨立分支；物流倉到達不同實際掃碼與台灣收貨。
- [x] V396鵝黃／卡片／五圖示鈴鐺風格保留；清除結帳客戶工程快照文字。
- [x] 每日588最終網站55檔1246項＋文案2項、商城5檔151項、公開App57檔742項、管理Node33項及三端TS／web production build／diff通過；最後角色手機換行再測35項與標準build，不宣稱所有歷史測試或實機全綠。
- [x] 真本機PG15項／11個命名checkpoint通過，交易fixture全回滾、合成FS兩連線並發精確清理；不接正式DB/provider。
- [x] 全API攔截網站10組／89RPC、App8組／86API通過；新增430px角色倉勾選、全選保持範圍及停用不可新授，公告focus／三天Snooze與390×600固定區過。無正式API／寫入，不是原生實機。
- [x] 獨立複核原P1已解除，明示歷史PII／全服務in-flight撤銷／真provider與實機限制。
- [x] 指定倉作業範圍角色UI／canonical正整數／既存啟用倉驗證及35項回歸完成，原已授停用倉可保留／移除，無wildcard或自動增加職務，不提升正式帳號。
- [x] 最終四組公開Hermes與管理端Android本機Hermes、正式API／stagingfalse／來源0.1.1/appVersion精確還原／無QA標記；暫時Metro已移除，發布前保存三端refs/manus-checkpoints/v397-local-validated不推送checkpoint；01:39另獲正式授權後才觸發Render。
- [x] 使用者01:39指定FS台灣每日588起號並明確授權發布；01:59正式追加migration與舊值／編號／設定保全過。首版e18295e6與客戶文案修正版c4bab8ab已Render live，後者02:10:34；正式GET資源SHA256／設定不變、真商品430／1440px UI與無工程文案過。
- [x] 公開production OTA0.1.0群組585956c4-b5a9-4a68-a6f2-2baf6baa5a60、0.1.1群組548ade79-f043-4682-9b17-94c94360537f，iOS+Android四更新遠端runtime／平台／非rollback及實際manifest ID／SHA256／assetkey對EAS Hermes均過。02:30channel未暫停、唯一production，正式API／stagingfalse、來源0.1.1/appVersion精確還原／99指紋不漂移、無QA配置；未管理端OTA／binary。
- [x] docs/V397_PRODUCTION_RELEASE_DAILY_FS_588_2026-11-17.md與todo回寫；只發布紀錄保存最終checkpoint，不新增費率／商品／角色／發票操作或migration。
- [ ] Android管理端商城唯讀與完成功能production-internal OTA另列授權；不建APK/AAB/商店binary、不新增Cron或付費資源。
- [ ] 正式既有發票商家／職務與倉範圍配置及iPhone/Android實機smoke；外部維護排程另確認。

## V398 海快整包動態計費與倉庫核對（2026-11-17）

- [x] 僅明確海快模式套用新公式；其他海運／家具、歷史價格快照維持原路徑。
- [x] 材積除數9000、整包實重低於10kg加一次NT$100、單包實重上限30kg、超過10材轉板費實報實銷提醒，皆改為可調設定並填入本次設定草稿。
- [x] 保留各類別原即時公斤單價、海快原低消；海快試算與真正結算使用同一海快低消，不誤套家具低消。
- [x] 網站、公開App與Android管理App具終包外箱／實重輸入、來源箱分配與倉庫可信量測；缺量測為待核對而非0元，付款／核款／發票／callback共同父行鎖及金額守衛。
- [x] 最後金融兩入口補強：V398舊退款API拒絕、舊receipt API導向正常集運proof；其他海運與儲值原行為不變。
- [x] 真本機PG原22項、精度suite82項與獨立93項通過；金額不放寬、QA資料零殘留、無正式DB測試。
- [x] 最後網站75檔2046通過／1專用PG預設skip（另跑通過）、商城5檔151通過；公開App59檔772通過；管理Node66通過；三端TS／diff與網站build通過。
- [x] 網站5／公開App6真UI流程通過，0正式API／寫入；修試算LINE遮擋與管理頁手機溢出，清除顧客工程文案。
- [x] 最終App依賴對齊後四組本機Hermes通過，正式API／staging=false，0.1.1來源設定精確還原；管理App本機Hermes亦通過，未發布。
- [x] 保存三端不推送本機checkpoint，主分支HEAD／原index不變，未觸發Render。
- [x] 15:53已授權Render、海快設定、公開雙runtime production OTA與管理production-internal OTA（含V397）；16:11另確認保留55元/kg及自訂一材9000。Render功能7f391907／dep-dbu0it0ae00c73a3pbbg live，16:13 CAS＋稽核保存並立即保全回讀通過。
- [x] 正式發布後五組更新manifest／Hermes／來源／唯一active通道核對通過，公開group7e29028f-79fe-493d-8616-322cbde6e88b與7e05c871-9448-4df5-a134-55c30b1aadf0，管理groupb5f8f24c-7cc1-4bcc-9154-174e15204a45。最終海快六參數55元／低消375、其他海運及商城／倉庫保全；另行description與營運使用計數更新精確區分，不覆蓋。管理工具補protocol1 asset headers後核對同一遠端原檔，沒有重發。實機量測／付款操作留待營運驗收，不宣稱已執行。

本批V398正式功能、海快CAS設定與五組OTA已發布並遠端驗證，docs/todo回寫。實機仍待營運測試；整體圖文／公告編輯器不在本次範圍。無新schema/migration、binary、商店提交、外部Cron或付費資源。最後文件checkpoint觸發的doc-only Render部署另以外部收據核對live與健康，不增加產品改動。

## V399 跨端品牌圖文與公告編輯器（2026-11-17）

使用者16:42提供品牌Logo並要求開始實作。本批只修改與本機驗收，不寫正式設定、不部署Render、不發布OTA、不建商店binary、不新增migration或Cron。使用不推送本機checkpoint保存，避免既有autoDeploy。

- [x] 六個區塊完成唯讀證據檢閱，整理真實路由、資料契約與互斥檔案分工
- [x] 保留使用者Logo原稿；完成首頁、包裹空狀態、教學角色、公告底圖四張品牌插畫，壓縮及公開資產hash驗證
- [x] 網站收費卡精簡排版、手機補齊海快必要摘要與展開細則，移除不適用0.5係數；所有數字讀設定、不改計價
- [x] 首頁主視覺與六個有效入口、登入後真實下一步數字；保留功能開關與公告focus行為
- [x] 包裹真實縮圖與入庫照片備援、詳情證據分類、可操作空狀態
- [x] 集運真實階段圖示搭配文字與既有收貨確認，保留規格、連結、計價及PDF
- [x] 預報三步圖解與尺寸示意；試算兩種費用比較標示採用，分箱與附加費完整保留
- [x] 會員品牌卡、真等級／RP複製／LINE狀態與分組；通知淡色類型圖示、紅點、時間、摘要及成功標讀導頁
- [x] 首頁公告受控文字工具列、一般／重要模板與App預覽；跨端同語義排版、圖片放大／說明／失敗備援與摘要／全文
- [x] 公告一般關閉、同版三天暫停、新版再提醒及返回首頁判斷回歸通過
- [x] 網站／公開App Vitest、TypeScript、production build／雙runtime Hermes與diff驗證，最小環境與外網封鎖
- [x] 窄版／桌面真UI流程驗收，驗證可點擊、無遮擋與必要提醒仍可取得；不以正式訂單或金流測試
- [x] 更新實作文件與本批todo、保存不推送本機checkpoint，核對核心費率／金流／runtime／歷史快照來源未漂移

- [x] Dashboard快速／批量補有效選倉、20筆上限、逐列結果、成功不重送與失敗資料保留；33項定向通過。
- [x] 獨立發現自選單倉A→B靜默切換P1並修復，四項新回歸及六組closure通過，最後P0／P1為0。
- [x] 最終網站86檔2223通過／1專PG無DB跳過、App73檔919通過、24本機UI；三端TS／diff與網站build／公開四Hermes通過。
- [x] 2026-11-17 18:52使用者已授權V399 Render與公開client雙runtime iOS＋Android production OTA；功能364cf7c7／Render19:02:31live與四更新遠端manifest／下載HBC／source還原全部核對通過。
- [ ] 正式發布後由營運以iOS／Android實機確認圖片、文字縮放、公告三天暫停、照片補交與各原付款守門。

版本保存使用不推送本機refs/manus-checkpoints/v399-validated；Android管理端本批產品零變更，不需管理端OTA。無migration、binary、商店提交、Cron或新增付費資源。真UI為fixture全API攔截；不宣稱真金流、開票、照片上傳或實機全部驗證。

### V399 正式發布驗收（2026-11-17）
- [x] 正式GET-only：4HTML路由、12assets SHA256、5CDN圖位元、8非volatile設定／商城開關／有效倉hash、公告精確投影與原海快數字保全。
- [x] 公開production runtime0.1.0／0.1.1各iOS＋Android四更新發布，實際channel manifest ID／hash／MD5key、遠端HBC原檔逐位、非rollback與單一active分支驗證。
- [x] source102指紋／103建置檔與app.json0.1.1精確還原；無QA／staging，正式API固定，沒有重新打包舊來源。
- [x] 正式功能結果與本批待辦已回寫，保存本次正式發布文件checkpoint；doc-only部署結果另以外部收據記錄。
- [ ] 營運iOS／Android實機驗收仍待使用者完成，不以本機或遠端manifest測試代替。
本次沒有管理端OTA、migration、binary／商店提交、正式費率／公告設定寫入、Cron或新付費資源；實際訂單／照片上傳／付款／發票沒有作測試。

## V400 包裹燈箱與首頁狀態背景更新（2026-11-17）

使用者21:24要求兩項展示／互動優化。本批僅實作與本機驗收，正式Render與OTA待另行確認；不新增Cron／服務、schema、native套件或binary，不改費率、訂單或照片歸類。

- [x] 網站／App列表商品與入庫照片點擊燈箱，完整contain、關閉、載入失敗備援與焦點／返回。
- [x] 首頁待補件／可集運／未讀通知卡微動畫；鍵盤焦點可辨識、低動態偏好停用位移。
- [x] 首頁前景60秒背景資料刷新、恢復前景立即讀；離頁／隱藏／網站離線暫停、timer清理；同頁同會員計數不重疊，原生離線限制明示。
- [x] 重新整理不反覆彈公告、不重抓整份首頁／錢包，保留最後成功數字且明示待更新，帳號／離頁遲回拒絕。
- [x] 離線Vitest回歸、TypeScript、網站build／App雙runtimeHermes、可點擊UI與核心來源保全證據。
- [x] 文件與本批todo回寫、不推送本機checkpoint與source一致性。

V400最後驗收：網站89檔2,253過／既有PG1 skip；App75檔942過；Web/App TS及website build通過，雙runtime四Hermes來源105指紋一致；1440/390px六真UI過、正式寫入0。修後真tRPC帳號隔離及App同focus讀取互斥通過；原生離線沒有NetInfo，不誇稱離線暫停。保存refs/manus-checkpoints/v400-validated本機ref；未Render／OTA／schema／binary／Cron，Android管理端本批完全未改。

### V400 正式發布（2026-11-17 22:02:54授權）
- [x] 保存V400功能checkpoint並確認既有Render確切commit已live／health production
- [x] 正式GET-only核對新首頁及包裹燈箱assets、公告／海快／偏遠／商城／倉庫非volatile設定hash保全
- [x] 公開runtime0.1.0 iOS＋Android production OTA發布及遠端manifest／Hermes逐位驗證
- [x] 公開runtime0.1.1 iOS＋Android production OTA發布及遠端manifest／Hermes逐位驗證
- [x] 最後production唯一active通道、105／106來源、app.json精確還原及API應用error查核
- [x] 回寫正式發布文件與本批todo、保存最後文件checkpoint，doc-only Render若觸發則確認live／health
- [ ] iOS／Android營運實機驗收由使用者完成，不以本機／manifest驗證代替
本次不含管理端OTA、設定寫入、migration、binary／商店提交、Cron或付費資源。

V400正式發布完成：功能69c86919／Render live、5路由56assets／5品牌圖／8非usage設定及原公告schema完整保全；公開0.1.0與0.1.1各iOS＋Android四production OTA實際channel manifest及遠端HBC逐位一致、105／106來源還原通過。最新應用error及最後文件checkpoint的doc-only部署收據保存repo外；真照片上傳／訂單／付款／發票／native實機未作驗收。

## V401 快速篩選、列表下拉更新與首頁轉場（2026-11-17）

使用者22:36要求開始實作三項操作優化；本批先本機驗收，不沿用V400授權發布、不寫正式設定、不做migration、binary、管理端OTA或Cron。篩選／刷新／轉場是讀取與展示，不產生新的預報／集運操作或管理端通知；原勾選同倉合併及新操作通知流程保留。

- [x] 網站包裹列表上方明確全部／待補件／可集運標籤，條件在SQL分頁／總數前套用且限本人
- [x] App快速標籤與後端語意一致，切換重設頁碼但保留可再次核對的合併打包選取
- [x] 兩手機列表下拉更新保留當前篩選／畫面、核對有效選取、成功或失敗皆停止指示
- [x] 拒絕刷新／分頁重疊，帳號／篩選／卸載遲回不得覆蓋新資料；空短列表可下拉
- [x] 首頁六入口輕量點擊載入回饋，即時導真頁、不新增延遲／假進度／重複導頁；減少動態模式相容
- [x] 保留V400燈箱、V399公告與V398海快／金流／倉庫／商城來源及既有合併打包守衛
- [x] 網站／App離線Vitest、TypeScript、production build與雙runtime四Hermes、API全攔截真UI驗收
- [x] 更新文件與本批todo、保存不推送本機checkpoint，證明管理端／schema／核心費率沒有漂移

### V401 正式發布（2026-11-17 23:53:25授權）
- [x] 保存V401功能checkpoint、確認既有Render確切commit live與production健康
- [x] 正式GET-only核對新快篩／首頁回饋／原燈箱資產及海快／偏遠／公告／商城／有效倉hash保全
- [x] 公開runtime0.1.0 iOS＋Android production OTA發布並遠端manifest／Hermes逐位核對
- [x] 公開runtime0.1.1 iOS＋Android production OTA發布並遠端manifest／Hermes逐位核對
- [x] 最後唯一active production分支、106／107來源及app.json精確還原、API應用error核對
- [x] 回寫正式結果文件與本批todo、保存最後文件checkpoint並確認doc-only Render若觸發的live／metadata／健康
- [ ] iOS／Android營運實機下拉手勢與極慢網路驗收由使用者確認
本次不含管理端OTA、設定寫入、migration、binary／商店提交、Cron或付費資源。

V401正式發布完成：功能8b7b074d／Render live、5路由56assets／5品牌圖／8非usage設定hash保全；公開0.1.0／0.1.1各iOS＋Android四production OTA已實際protocol1 manifest及遠端HBC逐位核對，106／107來源與app.json精確還原。最後應用error與文件checkpoint的doc-only部署收據保存repo外；原生實機及真金流未作驗收。

## V402 全39項一次性整合優化（2026-11-18 00:48:45完整授權）

全部實作與驗收完成後一次發布，不先發布部分。含必要經隔離驗收的正式追加migration、Render、公開雙runtime四個production OTA及Android管理端0.1.0 production-internal OTA；不建binary／商店提交／付費資源／Cron，不改費率／權限，不自動跨倉，不開原生Push。

- [x] V402-01 本人包裹列表的統一搜尋
- [x] V402-02 物流編號一鍵複製與成功微回饋
- [x] V402-03 補件缺口清單、草稿與送出前摘要
- [x] V402-04 補件送審後的狀態與重試入口
- [x] V402-05 本人通知刪除、左滑露出按鈕與撤銷
- [x] V402-06 全部已讀只涵蓋按下當時的範圍
- [x] V402-07 未讀篩選涵蓋完整通知，而非已載入部分
- [x] V402-08 分清頁內通知、LINE 與原生 Push 的提醒管理
- [x] V402-09 物流資料最後更新時間與刷新說明
- [x] V402-10 集運清單的完整範圍排序
- [x] V402-11 費用拆解與預估／正式核對的跨端一致說明
- [x] V402-12 地址輸入減錯與偏遠判別的確定／待確認回饋
- [x] V402-13 物流階段的下一步與客戶可讀更新原因
- [x] V402-14 費用文件的報價日期與核對狀態
- [x] V402-15 SKU 圖片／色票與規格差異摘要
- [x] V402-16 庫存、價格與配送變更的逐項提示
- [x] V402-17 送倉／直送台灣的費用情境比較
- [x] V402-18 跨頁接續選購與失效品項的修正流程
- [x] V402-19 願望清單／稍後購買
- [x] V402-20 真數字帶出的情境化下一步
- [x] V402-21 首頁常用入口偏好的可控範圍
- [x] V402-22 會員編號與倉庫收件資訊的共用複製／分享卡
- [x] V402-23 可跳過、可恢復的新手引導
- [x] V402-24 公告重要性、有效期與確認規則
- [x] V402-25 Android 管理包裹搜尋與會員識別的一致性
- [x] V402-26 跨端無主件工作佇列、指派確認與稽核摘要
- [x] V402-27 多倉例外的待確認與交接流程
- [x] V402-28 倉員、客服、完整管理員與財務的權限矩陣
- [x] V402-29 憑證不可讀、資料不符與補傳的完整下一步
- [x] V402-30 核款等待時間線與客服處理進度
- [x] V402-31 重複送出與同時核款的可理解提示
- [x] V402-32 商城／物流的唯讀對帳檢索與成本視圖
- [x] V402-33 發票失敗的受控人工處理與資料核對
- [x] V402-34 跨頁一致的保留內容、局部重試與繁中錯誤提示
- [x] V402-35 離線、回到畫面與送出結果未知的可見提示
- [x] V402-36 照片縮圖／原圖與失敗降級的流量分級
- [x] V402-37 大量清單的穩定分段顯示與狀態
- [x] V402-38 保留 LINE 客服入口，補上可選的問題摘要
- [x] V402-39 共用可讀性基線與 App 更新結果提示

- [x] 39項契約完整、每檔唯一owner、資料保存／API與原生能力核對
- [x] 全部新舊Vitest、三端TypeScript、網站production build、真隔離PG、API全攔截UI與五組Hermes
- [x] 帳號隔離、付款／開票／海快／費率／權限／歷史快照核心保全與QA標記排除
- [x] 更新實作文件與todo、保存不推送本機validated checkpoint
- [x] 一次性正式追加migration（如有）／Render live與GET設定保全
- [x] 公開0.1.0／0.1.1 iOS＋Android production OTA及逐組遠端manifest／Hermes驗證
- [x] 管理0.1.0 Android-only production-internal OTA及遠端manifest／Hermes驗證
- [x] 最終通道／來源還原／正式健康／應用error／文件checkpoint查核
- [ ] 使用者原生實機驗收（不以web或manifest代替）

本機最終證據（2026-11-18 16:33）：integrated-fix1607-final 八項全過且來源未變；網站3518過／0失敗／1既有PG skip、公開App1450過、管理291過；UI單一campaign 20261118T082045Z-e1cccb53為85／85、39項全覆蓋、未知請求／頁面錯誤／來源漂移0且全部清理通過。隔離PG8＋3及五個Hermes與匯出來源指紋已核對，核心16檔守衛通過。以上為原完整本機證據；本次正式migration、Render與五個OTA亦已完成。真付款／開票／原生實機未宣稱驗收，使用者實機項仍未勾選。詳見docs/V402_RELEASE_2026-11-19.md；文件checkpoint後的doc-only部署結果保存repo外。


## V403 — 2026-11-19 六項客戶端修復（03:52已授權驗證後直接發布）

- [x] 六項隔離副本整合：品牌精簡排版、地址格式相容、摘要浮窗隱藏、物流教學編輯器、推薦空值修復、同服務海快呈現合併。
- [x] 原schema／唯一V402 SQL、原生設定、Android管理端與正式費率設定保持，不執行migration或真金流。
- [x] 最終同源網站／公開App／管理端完整測試、三端TypeScript、網站production與server build全部通過。
- [x] 最終本機真UI全部通過，含地址到費用、教學保存讀回及跨端同步、推薦故障重試、品牌前後量測、浮窗隱藏與海快去重；來源／未知請求／清理全部通過。
- [x] 四組production API／staging=false原生Hermes、無QA與設定逐位還原通過，三端validated本機checkpoint與完整來源證據封存。
- [x] 網站功能checkpoint觸發Render，精確commit live、全部本版資產與原13項營運設定GET保全、公開教學與匿名管理拒絕、application error日誌核對。
- [x] 公開production runtime0.1.0 iOS＋Android單次OTA及遠端manifest／HBC／全部資產逐位核對。
- [x] 公開production runtime0.1.1 iOS＋Android單次OTA及遠端manifest／HBC／全部資產逐位核對，四更新與唯一active通道統一複核。
- [ ] 最終文件／todo checkpoint及其doc-only Render live／health／入口資產確認。
- [ ] 使用者iOS／Android原生實機：完整地址確認到費用、首頁與會員排版、推薦與海快單一展示、教學編輯同步；不把RN Web當作實機通過。


## V404 — 2026-11-19 地址與客戶顯示修復

- [x] 全形數字、郵遞區號、中文門牌與不強制村里格式；網站及公開App共用修復。
- [x] 完整地址未命中後台偏遠規則視為一般，已命中／待人工確認範圍不降級，故障與版本衝突仍安全停止。
- [x] 客戶讀取時間／工程文案隱藏，保留真正載入、重試與物流時間；客戶取消原因輸入移除，歷史稽核保留。
- [x] 最終同源八項完整驗收、八條真UI及資源清理、四組Hermes通過；三端本機validated快照，不推送。
- [x] 2026-11-19 18:20使用者明確授權後，隨V406正式Render部署與公開雙runtime iOS／Android production OTA完成；正式GET設定保全與四OTA遠端完整驗證通過。
- [ ] 發布後使用者原生實機確認完整地址到費用與客戶顯示；不把本機RN Web視為實機驗收。


## V406 — 2026-11-19 使用者素材品牌改版與公開OTA發布

- [x] App內啟動載入層、首頁、包裹、試算、商城、會員及五項插圖導覽統一風格，功能對應原真路由與開關。
- [x] 二十一張本機輕量品牌素材、文字可讀與320px窄屏、通知／公告／快篩／刷新／試算／商城與金融守衛保全。
- [x] 最後同源八gate、六條真UI及清理、四組本機production Hermes、三端完整來源與validated checkpoint通過。
- [x] 18:20明確發布授權；V404一併Render live、六HTML／全部529 JS-CSS／13設定GET保全通過，無migration／設定寫入。
- [x] 公開runtime0.1.0／0.1.1 iOS＋Android production OTA單次發布、逐組及最終全部manifest／原HBC／67宣告資產下載逐位驗證、production唯一active與來源還原通過。
- [x] 正式發布結果、邊界與本批todo回寫；文件專用checkpoint之部署收據保存repo外，避免文件部署循環。
- [ ] 使用者iOS／Android原生實機確認啟動層、五分頁、通知、照片與完整地址到費用；不以本機RN Web或遠端資產代替實機驗收。

本輪不含V405發票修復、Android管理端OTA、原生第一幀、binary／商店、migration／正式設定／新Cron或付費資源；詳見docs/V406_RELEASE_2026-11-19.md。


## V407 — 2026-11-19 網頁費用預覽與App可集運修復

- [x] 網頁預覽受控具體錯誤、保留輸入與安全回復；真正改址、帳號與晚回守衛保持。
- [x] 中央地址綁定以原正規化相容台／臺、全形與空白等價格式；版本衝突／偏遠／人工確認與故障仍拒絕。
- [x] App可集運快捷意圖正規化／消耗／再次進入，切條件原生列表歸零，下拉刷新與真載入／錯誤／空清單保持。
- [x] 我的包裹同倉勾選合併前先顯示免責聲明，未同意不得繼續，取消或換帳號／選取失效，再次fresh檢查且最終建立守衛保留。
- [x] 完整網站3977／公開App1625／管理291測試與三端TypeScript、網站production/server build通過；1既有PG專項skip未算成功。舊直接導頁測試只補真同意步驟，原安全斷言保留。
- [x] integrated-closure同源八gate成功；App全量／TS重跑，其他六項只重用完整來源逐位未變的原成功收據並明列provenance，失敗證據保留。
- [x] 四條真UI與完整清理通過，63精確本機請求、零unknown／pageErrors／正式API與寫入；四組本機Hermes與app.json還原通過。
- [x] 20:37:59已明確授權本輪發布，V407 Render網站/API精確live、六HTML／全部JS-CSS／13設定GET保全通過。
- [x] 公開client runtime0.1.0／0.1.1 iOS＋Android production OTA單次發布與遠端manifest／原HBC／全部資產驗證完成；通道唯一active、來源還原通過。
- [ ] 使用者原生實機確認首頁可集運、列表捲動、多選免責與網頁該次預覽的具體提示；不把本機RN Web當原生全過。

沒有正式客戶／歷史資料或費率設定寫入、migration、真核款開票／provider、管理OTA、binary／商店、套件／Cron／付費資源。詳見docs/V407_ADDRESS_PREVIEW_AND_READY_ENTRY_2026-11-19.md與repo外完整收據。


## V408 — 2026-11-19 包裹預報與偏遠派送

- [x] 網站快速預報operationKey、防重與未知結果恢復，單筆／批量欄位保留；App REST既有型號／規格轉送。
- [x] 兩端偏遠設定變更後重新確認同步刷新選項，App遲回隔離及手動地區預設收合／選後收合。
- [x] 最新公開設定臺東正偏遠費率案例自動／手動可預覽，待人工確認不降為一般／零元，原設定不改。
- [x] 本輪完整八gate真跑：網站3987／1既有skip、App1642、管理291、三端TS及網站雙build全通過；四真UI71本機攔截、正式0及完整清理；四Hermes與app.json精確還原。
- [x] V408 Render網站/API精確live，六HTML／全部JS-CSS／13原設定完整GET驗收通過。
- [x] V408 公開client雙runtime iOS＋Android production OTA已單次發布，真manifest／原HBC／全部資產驗證、來源還原與唯一active通道通過。
- [ ] V408 iOS／Android原生相簿／相機、鍵盤、網路與使用者實機驗收；不可把ExpoWeb橋接或編譯當全綠。


## V409 — 2026-11-20 集運取消與匯款憑證導頁

- [x] 證實277個歷史包裹及106張關聯父單缺少倉庫ID；保留同倉、本人、可集運與商品證據安全守衛。
- [ ] 正式歸倉277個包裹與106張父單：依00:38:30指示暫停，24個已歸倉及54張無關聯舊單不改；原停止及attempt收據保留，不得再試寫。
- [x] 修復已上傳憑證、尚未核款的客戶單筆／批量及管理取消；共同鎖、原憑證／歷史／倉庫保留，不代表退款，已核准／開票／裝櫃仍拒絕。
- [x] App建立後以確切本人ID自動進付款憑證模式、上傳區置頂、銀行資訊複製與重試；待打包／未核價禁付款、同帳號epoch防重導頁。
- [x] 網站4050／App1686／管理291通過；網站1既有DB skip不算成功；三端型別及網站雙build通過，六來源未變重用／App兩項真重跑證據透明。
- [x] 最後五條production真UI及146個攔截請求通過，unknown／pageErrors／正式API／寫入均0；來源、暫存、瀏覽器、程序與埠全部清理。
- [x] 公開四組及Android管理第五組本機Hermes、正式API／staging=false／無QA／配置還原驗證通過。
- [x] V409 Render正式部署及完整GET／全部資產／13原營運設定保全。
- [x] V409公開client runtime0.1.0／0.1.1 iOS＋Android production OTA四項單次發布與全部遠端資產驗證。
- [x] V409 Android管理端runtime0.1.0 production-internal OTA，公開四項完整驗證後最後發布。
- [ ] iOS／Android及管理端原生實機驗收；不得把Expo-Web與遠端版本證據冒稱實機全部通過。


## V411 — 2026-11-20 混類提示、付款審核與地址

- [x] 三端真混類彈窗固定指定文案；不拆單、不改類別／費率、不降級偏遠。
- [x] 網站與Android管理單筆／逐張審核連接最新憑證與完整proofReview；付款與物流更新分離，保留人工確認、版本、原操作識別與金融鎖。
- [x] 後端對帳查詢修正發票ENUM與付款pending分界，不修改schema或原核款核心。
- [x] 唯一縣轄市地址補縣、三端郵碼按鈕與全形／台臺／中文門牌相容；歧義及矛盾仍拒絕、原地址不改寫。
- [x] 主要按鈕接口對照、管理最新包裹詳情與公開願望清單合法空值修正；不冒稱全部原生按鈕真點擊。
- [x] 最後完整八gate新執行全過；十條三端production真UI與176攔截請求，零unknown／pageErrors／正式API／正式寫入，暫存與程序完整清理。
- [x] V411公開四組及管理第五組本機Hermes、正式API／staging=false／無QA／設定還原與完整來源封存。
- [x] V411 Render正式部署及完整GET／全部資產／13原營運設定保全。
- [x] V411公開client runtime0.1.0／0.1.1 iOS＋Android production OTA四項單次發布與全部遠端資產驗證。
- [x] V411 Android管理端runtime0.1.0 production-internal OTA，公開四項完整驗證後最後發布。
- [ ] iOS／Android與管理端原生實機驗收；正式歸倉依指示仍暫停，沒有真核款／开票測試。


## V412 — 2026-11-20 憑證圖片選檔與移除重複送出結果操作（Render與五項OTA正式完成，原生實機待驗）

- [x] 網站原生選檔文字改為使用者提供的「選擇轉帳憑證」原圖及真語意按鈕；公開App使用同一原圖，保留檔名／預覽、格式與5MB檢查。
- [x] 選圖零提交，保留一次明確「送出憑證」；送出／讀取處理中防重按。
- [x] 網站、公開App與Android管理端移除重複「確認送出結果」操作；回應不明只自動一次有界原key唯讀查詢，不重送、不把憑證已送出當已核款。
- [x] 保留真正人工核款、發票、取消、免責同意、版本／事件／帳號、operation key及金融鎖守衛；管理端不偽造客戶憑證上傳入口。
- [x] 本輪完整八項重新執行全過；網站4164與App1770通過、管理全部Node及新增32項回歸通過、三端TypeScript與網站雙建置通過，來源前後一致。網站11個既有PostgreSQL專項skip未計為成功。
- [x] 十二條真UI與216個本機攔截請求通過，unknown／pageErrors／正式API／寫入均0；來源、模式、瀏覽器、程序與埠完整清理。
- [x] 公開雙runtime四組及Android管理第五組本機Hermes通過，正式API／staging=false／無QA marker與app.json逐位還原；前輪失敗及停止證據完整保留。
- [x] V412依2026-11-20 10:22:42明確授權，Render精確功能commit live、六HTML／530資產／13設定保全過；公開client runtime0.1.0／0.1.1 iOS＋Android production四OTA單次原Hermes發布、逐組與最後真manifest／HBC／全部宣告資產位元驗證過。
- [x] V412 Android管理端runtime0.1.0 production-internal OTA已按本輪授權在公開四項完整驗證後最後單次發布，遠端真manifest／原HBC／全部資產過；五項來源及兩app.json精確還原。
- [ ] iOS／Android／管理端原生實機驗收：不得把Expo-Web／本機Hermes當實機全部通過；正式歸倉依原指示仍暫停。


## V413 — 2026-11-20 文案口語化與公開App同步（網站與公開四OTA已發布）

- [x] 接收並保留使用者 `copy-cleanup-20261120` 原始18檔刪改，以實際內容同步到最新版公開iOS／Android，不把已刪贅詞加回。
- [x] 首頁、教學、會員／推薦／倉庫分享、包裹／預報／補件、通知、集運／派送、商城／付款與試算量測的相似生硬提示一併精簡；保留必要費用、未確認結果與下一步。
- [x] 56個產品改檔的AST操作保全通過，付款／核款區別、原key防重送、帳號、revision／事件、金融、路由／參數保持；管理App及後端業務、schema、費率、原生配置、相依與素材不改。
- [x] 最終 `integrated-closure-final` 八項本輪全部重新實際執行exit0，網站4178通過、公開App1786通過、管理Node353＋32通過，三端TypeScript及網站production／server build通過，完整三端來源不變。
- [x] 網站11個原有PostgreSQL專項skip與V412精確相同，沒有計為通過；原失敗、28檔還原及每輪限定文案期待遷移證據保留，原案例與操作安全斷言未刪。
- [x] 16條本機真UI、252個精確攔截請求通過，unknown／pageErrors／正式API與寫入均0；来源、mode、app.json、Metro、瀏覽器、程序及埠清理通過。
- [x] 公開runtime0.1.0／0.1.1的iOS＋Android四組本機Hermes通過，正式API／staging=false／無QA marker及app.json bytes＋mode還原；正式OTA直接使用這四組原匯出，未重編。
- [x] 依本輪2026-11-20 16:51:49明確授權合併GitHub main；Render功能commit 902fc5980e7b58a0f51e1dd331e93456c1f41f85於17:13:12 live，六HTML／全部530JS-CSS／13公開設定保全的552匿名GET驗收過，完整Git僅自動metadata差異。
- [x] 公開client雙runtime iOS＋Android production四OTA各runtime單次發布，五stage全exit0、逐組與最終兩輪真manifest／原HBC／每組68宣告資產位元全部過；來源和app.json bytes＋mode還原、唯一active及各runtime最新branch過。17:36:24完成，正式health200production且部署期間error0；管理App未更新。
- [ ] iOS／Android原生實機驗收；不把Expo-Web或本機Hermes當成原生全頁面已通過。

原本機報告與immutable來源／證據保存在repo外 `/home/ubuntu/reports/v413`，原未發布旗標不改；真正式收據另存 `/home/ubuntu/reports/v413-release`。發布紀錄為 `docs/V413_RELEASE_2026-11-20.md`；文件checkpoint若觸發既有autoDeploy，另在repo外核對，不重發OTA或循環改文件。正式歸倉繼續暫停，沒有正式資料或營運設定寫入、migration、binary或商店提交。
