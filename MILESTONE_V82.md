# 小跑豬家具專線 — 里程碑紀錄 V82（2026-03-25）

> **此版本為穩定基準點，可作為未來還原的參考版本。**
> Git commit: `71de2962`

---

## 系統概覽

| 項目 | 內容 |
|------|------|
| 專案名稱 | 小跑豬家具專線（piggy-code-review） |
| 技術棧 | React 19 + Tailwind 4 + Express 4 + tRPC 11 + Drizzle ORM + PostgreSQL |
| 認證方式 | Email/Password + LINE OAuth |
| 部署平台 | Render（後端 API + 資料庫） |
| 測試檔案數 | 59 個測試檔案 |
| TypeScript 錯誤 | 0 |
| 資料庫表格數 | 43 個資料表 |

---

## 主要功能模組

### 客戶端功能

| 功能 | 說明 |
|------|------|
| 會員系統 | Email/Password 登入、LINE 登入、忘記密碼、修改密碼、Email 驗證 |
| 包裹管理 | 預報包裹、查看包裹狀態、認領無主包裹、包裹照片查看 |
| 集運精靈 | 多步驟集運單建立（選包裹 → 填收件人 → 附加服務 → 確認） |
| 集運單管理 | 查看集運單、上傳付款憑證、費用明細列印/PDF 下載 |
| 電子發票 | 申請折讓、查看發票狀態 |
| 錢包系統 | 餘額查看、儲值申請（含統編/發票抬頭）、交易紀錄 |
| 推薦系統 | 推薦碼、推薦獎勵積分 |
| 通知中心 | 站內通知、LINE 推播 |
| 運費試算 | 傢俱海運試算、海快包裹試算（含偏遠地區加收提示） |
| 傢俱代採 | 代採申請表單 |

### 管理端功能

| 功能 | 說明 |
|------|------|
| 儀表板 | 本月營收、訂單量、新會員數、趨勢圖 |
| 包裹管理 | 入庫、分箱（新增/編輯/刪除）、照片上傳、快速入庫 |
| 集運單管理 | 審核、費用調整（含備註）、批量列印報關清單、列印 LOGO |
| 無主包裹 | 管理無主包裹、支援照片上傳與多分箱 |
| 用戶管理 | 查看/編輯用戶、重設密碼、刪除帳號、帳號合併、模擬登入 |
| 錢包管理 | 儲值審核、手動調整餘額、調整歷史稽核 |
| 電子發票 | 開立/作廢/折讓、重試失敗發票、Amego API 整合 |
| 附加服務 | 服務項目管理（含備註） |
| 系統設定 | 銀行轉帳資訊、CORS 白名單、Amego 設定、LINE 設定、費率設定 |
| LINE 管理 | 群發推播、推播範本管理 |
| 操作日誌 | 管理員操作記錄 |
| 待處理紅點 | 側欄紅色數字徽章（新付款憑證/新集運單申請） |

---

## 資料庫表格清單（43 個）

```
users                  — 用戶帳號（含 memberNo、role、lineUserId）
wallets                — 錢包餘額
transactions           — 交易紀錄（含 taxId/invoiceTitle）
packages               — 包裹（含 warehouseImages、status）
package_boxes          — 包裹分箱（長/寬/高/重量/CBM）
shipments              — 集運單（含 originalFee、adjustRemark）
shipment_service_items — 集運單附加服務
recipients             — 收件人資訊
payments               — 付款記錄
bank_transfers         — 銀行轉帳申請
invoices               — 電子發票
invoice_allowances     — 發票折讓
notifications          — 站內通知
activity_logs          — 操作日誌
system_settings        — 系統設定（KV 格式）
member_levels          — 會員等級
referral_rewards       — 推薦獎勵
calculation_quotes     — 運費試算紀錄
furniture_orders       — 傢俱代採訂單
line_broadcasts        — LINE 群發紀錄
line_push_logs         — LINE 推播日誌
line_push_templates    — LINE 推播範本
email_otps             — Email OTP（已停用，保留歷史）
static_contents        — 靜態內容（FAQ 等）
news                   — 最新消息
faqs                   — 常見問題
comments               — 留言
comment_likes          — 留言按讚
user_notes             — 用戶筆記
note_likes             — 筆記按讚
admin_roles            — 管理員角色
admin_role_assignments — 管理員角色指派
```

---

## 電子發票系統（Amego API）

**認證方式：** `application/x-www-form-urlencoded` + MD5 簽名
- POST fields: `invoice`（公司統編）、`data`（JSON）、`time`（Unix timestamp）、`sign`（MD5）

**CarrierType 對應表：**

| 內部代碼 | 說明 | Amego API 值 |
|---------|------|-------------|
| `"0"` | 不使用載具 | 不傳送 |
| `"1"` | 光茂會員載具 | `"amego"` |
| `"2"` | 自然人憑證 | `"CQ0001"` |
| `"3"` | 手機條碼 | `"3J0002"` |

**BuyerIdentifier：** 無統編時填 `"0000000000"`（Amego API 規格）

---

## 重要系統設定 Keys（system_settings）

| Key | 說明 |
|-----|------|
| `amego_company_ban` | 公司統一編號（Amego API 認證用） |
| `amego_api_key` | Amego APP Key |
| `amego_mode` | `test` / `prod` |
| `amego_default_carrier_type` | 預設載具類別（`0`/`1`/`2`/`3`） |
| `bank_info` | 銀行轉帳資訊（JSON 物件） |
| `cors_whitelist` | CORS 允許來源（逗號分隔） |
| `line_channel_access_token` | LINE Channel Access Token |
| `line_channel_secret` | LINE Channel Secret |
| `sea_freight_rate_*` | 傢俱海運費率 |
| `express_rate_*` | 海快包裹費率 |

---

## 已知限制與注意事項

1. **Vite watcher TS 錯誤**：Vite 的 TypeScript watcher 顯示 15 個錯誤（時間戳 7:05:01 AM），但這是**舊的快取**，`npx tsc --noEmit` 確認 0 錯誤，不影響實際運行
2. **資料庫雙軌**：資料庫中同時存在 Prisma 舊表（大寫 `Package`、`User` 等）和 Drizzle 新表（小寫 `packages`、`users` 等），系統已完全遷移至 Drizzle 新表
3. **Render 部署**：每次新增資料庫欄位後，需在 Render 執行 `pnpm db:push` 才能同步 schema

---

## 版本歷程摘要（V49 → V82）

| 版本 | 主要內容 |
|------|---------|
| V49 | 完整遷移至 Render + Email/Password 認證 |
| V50 | 密碼管理（重設/修改/忘記密碼）、登入 Rate Limiting |
| V51 | LINE 登入 Race Condition 修復、刪除帳號匯出 CSV |
| V52 | 代碼整合（側欄 25→19 項）、發票設定整合 |
| V53 | 批量列印報關清單、費用明細列印、儀表板趨勢圖 |
| V54 | 主頁美編升級、銀行轉帳資訊修復、附加服務費用預覽 |
| V55 | 儲值未付款提醒含匯款帳號、包裹搜尋支援會員編號+姓名 |
| V56 | generateMemberNo PostgreSQL 修復、錢包管理完善 |
| V57 | 新增包裹直接加入分箱規格 |
| V58 | 多分箱新增、快速入庫 inline 表單、全域 LINE 按鈕 |
| V59 | 包裹照片上傳、管理員建立包裹預設 RECEIVED |
| V60 | 快速入庫自動設為 RECEIVED、AdminUnclaimed 照片 |
| V61 | 模擬客戶身份修復、資料庫完整遷移（44 位會員） |
| V62 | 帳號合併功能、Email 搜尋支援 |
| V70 | 集運單管理改善（詳情滾動、列印 LOGO） |
| V71 | 側欄發票設定、費用調整備註必要性修復 |
| V79 | 自動開立發票（autoInvoice）功能 |
| V80 | 發票系統深度修復（Amego API 設定 key 修正） |
| V81 | 發票 email 載具邏輯、儲值申請加入統編/發票抬頭 |
| V82 | 海快包裹計費邏輯、偏遠地區提示、試算器切換模式 |
| 本版 | 發票 API 認證修復（form-urlencoded + MD5）、CarrierType 對應修復、分箱 inline 編輯功能 |

---

*紀錄建立時間：2026-03-25*
*Git commit hash：71de2962*
