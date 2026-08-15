# Amego 電子發票 API 整合依據

本文件記錄本專案 Amego 發票服務的官方整合規格，供發票 API 可靠性修復與後續維護使用。

## 官方來源

官方文件：<https://invoice.amego.tw/api_doc/>，於 2026-08-15 讀取。

## 共用認證規格

所有需簽名的 POST API 均使用 `application/x-www-form-urlencoded`。請求欄位為 `invoice`（公司統編）、`data`（JSON 字串）、`time`（Unix timestamp）與 `sign`；簽名規則為 `md5(data + time + App Key)`。官方文件要求 `time` 與 Amego 伺服器時間誤差不得超過正負 60 秒。

## 本次採用的端點

| 端點 | 方法 | 用途 | 專案實作 |
| --- | --- | --- | --- |
| `/json/f0401` | POST | 自動配號開立發票 | 既有 `issueInvoice` |
| `/json/invoice_list` | POST | 依發票／建立日期範圍查詢發票主檔 | `listAmegoInvoices`，管理端受限查詢 |
| `/json/time` | GET | 取得官方 Unix timestamp，無須 invoice、data、time 或 sign | `getAmegoServerTime`，五分鐘快取偏移 |

`/json/invoice_list` 的 `date_select` 只能為 `1`（發票日期）或 `2`（建立日期）；`date_start`、`date_end` 使用 `YYYYMMDD`；每頁 `limit` 為 20 至 500；`page` 從 1 起算。

> 本專案在 staging 模式不對 Amego 送出外部發票請求；伺服器時間讀取失敗時，服務會保留可用性並以本機時鐘作為簽名時間的回退。
