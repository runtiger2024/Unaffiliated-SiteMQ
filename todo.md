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
