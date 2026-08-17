# V159 公開隱私與帳號刪除頁驗收紀錄

**驗收日期：** 2026-08-17  
**驗收環境：** 開發預覽網站（正式路由結構相同）

| 路徑 | 結果 | 已確認內容 |
|---|---|---|
| `/privacy` | 通過 | 免登入載入；顯示小跑豬物流、客戶端與管理端 App 識別、資料類別、第三方處理、保存與權利說明、`/account-deletion` 連結及 `2runtigers@gmail.com`。 |
| `/account-deletion` | 通過 | 免登入載入；顯示帳號／資料權利選項、Email 申請入口、身分核驗步驟、未完成物流／付款／發票與法律保留例外，以及隱私權政策互連。 |

## 補充驗證

V159 TypeScript 與 4 項 Vitest 路由／內容回歸已通過。完整 Vite production bundle 在壓縮輸出階段因沙盒記憶體壓力遭系統終止，並非 TypeScript 或測試錯誤；開發伺服器維持運行，LSP 與 TypeScript 健康檢查無錯誤。正式發行前仍需在記憶體充足的建置環境重新執行完整 production build。

## 正式網址驗證

2026-08-17 已由 Render live deployment `dep-da1d2615efls73dvn0s0` 部署相同 checkpoint commit。下列正式 HTTPS 網址均已在匿名瀏覽器環境確認可讀、無登入牆，且 Email 與內部交叉連結可見：

| 正式網址 | 結果 |
|---|---|
| `https://run-piggy.com/privacy` | 通過 |
| `https://run-piggy.com/account-deletion` | 通過 |
