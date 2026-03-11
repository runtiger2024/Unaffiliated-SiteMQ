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
- [ ] auth - 認證路由（me、logout、profile update）
- [ ] packages - 包裹 CRUD
- [ ] shipments - 集運單 CRUD
- [ ] wallet - 錢包與交易
- [ ] recipients - 收件人管理
- [ ] notifications - 通知系統
- [ ] calculator/quotes - 運費試算與估價單
- [ ] furniture - 傢俱代購
- [ ] notes - 用戶筆記與社群
- [ ] settings - 系統設定
- [ ] news - 新聞公告
- [ ] faq - 常見問題
- [ ] about - 關於頁面內容
- [ ] admin.users - 管理員用戶管理
- [ ] admin.packages - 管理員包裹管理
- [ ] admin.shipments - 管理員集運單管理
- [ ] admin.finance - 管理員財務管理
- [ ] admin.settings - 管理員系統設定
- [ ] admin.logs - 管理員活動日誌

## 前端頁面 - 公開頁面
- [ ] 首頁（Landing Page）
- [ ] 運費試算頁
- [ ] 關於我們
- [ ] 常見問題
- [ ] 新聞公告

## 前端頁面 - 用戶端
- [ ] 用戶 Dashboard 佈局
- [ ] 包裹管理頁
- [ ] 集運單管理頁
- [ ] 錢包與交易紀錄頁
- [ ] 收件人管理頁
- [ ] 通知中心
- [ ] 個人資料設定
- [ ] 筆記/社群頁

## 前端頁面 - 管理端
- [ ] 管理員 Dashboard
- [ ] 會員管理
- [ ] 包裹管理
- [ ] 集運單管理
- [ ] 財務管理
- [ ] 系統設定
- [ ] 活動日誌
- [ ] 新聞管理
- [ ] 傢俱訂單管理

## 工程化
- [ ] Vitest 測試
- [ ] Checkpoint 儲存
