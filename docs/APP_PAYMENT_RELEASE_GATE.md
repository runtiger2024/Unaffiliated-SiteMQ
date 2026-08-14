# App 待付款操作發布檢查點

本文件彙整 Expo 客戶端的待付款集運單操作狀態。其目的不是取代 Apple、Google 或支付服務商的審核文件，而是在任何正式發布前，清楚界定已驗證功能、隔離條件與尚未解除的風險。

| 功能 | 實作狀態 | 驗證結果 | 正式發布前條件 |
|---|---|---|---|
| 銀行資訊顯示與複製 | 完成 | 隔離 staging 的 `/api/v1/payment-info` 已以白名單 session 回傳受限 JSON。 | 管理後台 `bank_info` 應由授權人員確認為最新收款資料。 |
| 集運單費用預覽 | 完成 | 隔離 staging 已驗證自有包裹、逐項費用及建立流程。 | 以真實內部測試帳號確認不同重量、尺寸與會員等級組合。 |
| 集運單取消 | 完成 | 隔離 staging 已驗證取消、退款／積分回退與包裹回到 `RECEIVED`。 | 內部測試需覆蓋非錢包付款的退款通知。 |
| 付款憑證選取 | 完成 | Expo 公開設定與 TypeScript 已確認 `expo-image-picker` 插件及 iOS 用途文字可解析。 | App Store Privacy Details 與 Google Play Data Safety 必須揭露付款憑證用途。 |
| 付款憑證格式限制 | 完成 | 隔離 staging 已以不支援的 GIF 取得 HTTP 400，確認檔案在儲存前被拒絕。 | 保持 JPEG、PNG、HEIC 與 5 MB 上限一致。 |
| 付款憑證正向上傳 | 程式與契約完成 | user-bound `submitProof`、類型／大小限制與 App UI 已由 TypeScript 及契約測試保護。 | 必須先提供 staging 專屬或可自動清理的物件儲存，才可執行正向端對端寫入測試。 |

> 正式環境的 Render service、資料庫、DNS 及流量在此批工作中均未變更。任何正向付款憑證測試都不得在正式環境執行。

## 發布門檻

發布 preview 或 production 原生建置前，應由帳號持有人完成 Apple Developer、App Store Connect、Google Play Console 與相對應的隱私表單。測試人員應在 EAS preview、TestFlight 或 Google Play Internal Testing 中，完整走過登入、token refresh、建立集運單、銀行資訊複製、憑證選取、審核中狀態、取消及登出流程。

若 staging 專屬儲存尚未就緒，付款憑證功能可保留在內部測試範圍，但不應宣稱已完成正向檔案上傳的端對端驗收。啟用專屬儲存後，驗收腳本應上傳最小測試圖片、驗證集運單僅能由擁有者提交憑證、確認狀態轉為 `AWAITING_REVIEW`，並刪除測試資料與儲存物件。
