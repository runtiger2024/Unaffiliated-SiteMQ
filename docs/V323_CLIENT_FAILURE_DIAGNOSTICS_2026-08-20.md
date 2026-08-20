# V323 客戶端失敗診斷設計

V323 的目的是停止依猜測持續修補登入流程。當新建 LINE 會員完成 Email 補件後再次無法載入首頁，正式日誌會記錄唯一必要的失敗階段，使後續修復可針對已證實的端點與狀態碼進行。

| 欄位 | 允許值／格式 | 用途 |
|---|---|---|
| `stage` | 固定流程代號，例如 `email_setup_profile`、`home_me`、`home_packages` | 辨識哪一個畫面流程失敗。 |
| `endpoint` | 固定端點別名，例如 `me`、`packages`、`wallet` | 辨識哪一個資料來源失敗。 |
| `status` | 整數 `0`–`599`；`0` 表示沒有 HTTP 回應 | 區分 HTTP 與網路層失敗。 |
| `errorKind` | `api`、`network`、`unknown` | 區分可解析的 API 錯誤與傳輸錯誤。 |

診斷事件**不會**傳送或寫入姓名、Email、LINE ID、會員編號、Bearer token、refresh token、請求內容、伺服器錯誤文字或會員資料。伺服器以白名單驗證每個欄位；任何不符格式的請求都直接以 `204` 丟棄。

## 驗證結果

| 項目 | 結果 |
|---|---|
| 隱私診斷契約 | V323 專項 3 項通過。 |
| 完整回歸 | Vitest 247 個檔案通過、1,654 項通過、2 項跳過。 |
| 行動端驗證 | 客戶端 TypeScript 與 Android bundle 通過。 |

> 收到實際 `stage`、`endpoint`、`status` 與 `errorKind` 前，不將 V323 視為產品修復，不再發布功能性推測修正。

## 正式診斷發布

Render production API commit `23214081` 已切換為 `live`。客戶端診斷 OTA 已發布至 `production` channel：update group `2fefb06e-bfab-4243-aa70-84b07bd63f44`，Android update `01a01d4f-6278-76e8-b9d5-4c02969c0745`，iOS update `01a01d4f-6278-79de-99e7-9cc2dbc86fb7`。此更新只增加受限診斷事件，未變更商店版本或帳務／會員資料。
