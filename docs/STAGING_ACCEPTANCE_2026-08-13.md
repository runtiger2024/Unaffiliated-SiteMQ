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

`STAGING_MODE=true` 的統一護欄會阻擋 LINE、Email、電子發票、綠界、藍新及豐收款的真實外部請求。`server/v78-staging-external-effects.test.ts` 的 3 項測試與 `server/v79-staging-test-login.test.ts` 的 3 項測試均通過；完整 Vitest 結果為 **92 個測試檔通過、1 個跳過、1,244 項測試通過**。

## 已知缺口：需另行核准的前端修復

登入與 session/API 驗收成功後，發現兩項前端狀態問題：首頁顯示「staging 測試登入成功」後沒有自動導向；`/admin` 已成功取得權限與 `admin.dashboard` 資料，但畫面仍顯示「無法載入儀表板資料」。這兩項問題未影響 session、權限或 API 資料隔離，但需要後續變更前端程式碼並新增 Vitest 回歸測試；依作業規則，尚待使用者明確核准。

## 清理與安全提醒

1. 隔離 DB 與 `randyhuang1007@gmail.com` 測試帳號僅用於 staging；2026-08-30 前需決定是否延長，否則依規劃刪除 staging service、隔離 DB 與該測試帳號。
2. Render API Key 僅用於本次 staging 建立與唯讀驗收；驗收完成後應由持有人在 Render Dashboard 立即撤銷或輪替。
3. 本次未確認 Render 方案費率或帳務金額。保留期間的實際費用應以 Render Dashboard 的 Billing 頁面為準。
4. `APP_URL`、cookie、Cloudinary `staging/` 前綴與管理員驗證隔離設定仍需在下一輪完成配置稽核；不得將 staging 設定複製至正式環境。
