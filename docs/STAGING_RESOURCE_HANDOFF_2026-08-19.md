# Staging 資源交接與回滾紀錄

**更新日期：** 2026-08-19  
**用途：** 保存小跑豬 staging 環境的識別資料、隔離邊界、回滾方式與帳號持有人後續操作責任。本文不包含 Render、Cloudinary、Expo 或資料庫的任何密鑰、連線字串或可用憑證。

## 已確認資源

| 類別 | 識別資料 | 用途與保護狀態 |
|---|---|---|
| Staging service | `runpiggy-staging` / `srv-d9umberm8hqs73d39kdg` | Render staging 服務；驗收紀錄為 `live`、非自動部署。 |
| Staging URL | `https://runpiggy-staging.onrender.com` | 隔離驗收入口；健康檢查曾回傳 HTTP 200 與 `ok=true`。 |
| 隔離資料庫 | `runpiggy-stage0-restore-20260813-0532` / `dpg-d9uldvnlk1mc73e09ovg-a` | PITR 還原之隔離資料庫，不可接至正式服務。 |
| 媒體隔離 | Cloudinary `staging/` 前綴 | `STAGING_MODE=true` 時由程式強制使用，避免寫入正式媒體命名空間。 |
| 測試登入 | 白名單 staging 測試帳號 | 僅在 `STAGING_MODE=true` 與白名單流程可用；不得作為正式登入帳號。 |

## 隔離與回滾原則

Staging 的 `APP_URL` 指向 staging URL，session 採 host-only cookie，且 staging 的 `site_url` 與正式網站分離。`STAGING_MODE=true` 會封鎖 LINE、Email、電子發票、綠界、藍新及豐收款的真實外部副作用。若 staging 發生錯誤，應停止或重建 **staging service**，不得以 staging 資料庫、媒體或設定覆寫正式環境。

| 情況 | 安全處理方式 | 禁止事項 |
|---|---|---|
| Staging 部署失敗 | 由 Render 服務歷史版本回滾 staging service，並重新執行隔離健康檢查。 | 不得切換正式 DNS、流量或改寫 production DB。 |
| 隔離資料異常 | 重新建立隔離 PITR 還原資料庫或用既有驗收工具清理測試資料。 | 不得將隔離資料回灌到 production DB。 |
| 媒體測試殘留 | 限於 `staging/` 前綴內清除測試物件。 | 不得刪除或列舉正式媒體。 |
| 驗收完成 | 於保留期限前由帳號持有人決定延長或刪除 staging service、隔離 DB 與測試帳號。 | 不得自行撤銷仍在使用的服務憑證。 |

## 成本與憑證責任

Render、Cloudinary 與 Expo 的實際費率、使用量及帳務資料必須以帳號持有人在各平台 Billing 頁面為準；本專案不保存或推估金額。Render API Key 依既有指示暫時保留至所有任務完成；屆時應由**帳號持有人**在 Render Dashboard 進行撤銷或輪替，並更新所有仍需使用該憑證的部署設定。任何 Cloudinary、Render、Expo、Apple 或 Google 密鑰均不得寫入 Git、文件、App bundle 或聊天訊息。

## 來源

本文件彙整自 [`STAGING_ACCEPTANCE_2026-08-13.md`](./STAGING_ACCEPTANCE_2026-08-13.md) 的驗收、隔離與清理紀錄。
