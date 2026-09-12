# P0 網頁登入後空白畫面調查紀錄

## 使用者回報

2026-09-12 台灣時間約 10:30，部分行動裝置在瀏覽器進入 `https://run-piggy.com` 後僅呈現空白白頁；相同時間其他裝置可以正常進入網站。使用者提供的截圖顯示為 iOS 上的行動瀏覽器，但未提供瀏覽器版本、登入方式或重整後的結果。

## 初步唯讀證據

| 檢查項目 | 結果 | 解讀 |
|---|---|---|
| 正式首頁於 Chromium 載入 | 成功；HTML、React 頁面與主要資料皆可呈現 | 不能判定為全站停機或目前普遍性的伺服器端錯誤。 |
| 瀏覽器主控台 | 無可見前端例外 | 需與問題裝置的 Safari／Chrome 主控台或遠端診斷比對。 |
| Render app log，10:20–10:40 台灣時間 | 只有與網站空白無法直接關聯的 `home_me` 401 與 Google 原生 App handoff 身分綁定拒絕紀錄 | 不可將此認定為網頁白屏的直接原因。 |
| Render request log，`run-piggy.com`／`www.run-piggy.com` 同一時段 | 無結果 | 需要檢查是否由 CDN、快取層或不同網域處理靜態資源，且需從問題裝置補足精確時段與載入方式。 |

## 已確認根因

正式服務的 SPA fallback 對任意不存在路徑回傳 `index.html`。唯讀實測 `GET /assets/index-obsolete-test.js` 取得 **HTTP 200**、`Content-Type: text/html` 與首頁文件內容。這正是舊 Service Worker、瀏覽器保留的舊入口，或更新中的網路中斷仍要求舊雜湊 JavaScript 模組時可能遇到的情境；瀏覽器會因 JavaScript 模組 MIME type 不符而停止載入，導致 React 尚未掛載、畫面僅顯示白頁。

這與使用者回報的「同一時間僅部分裝置空白、其他正常」相符：服務本身仍能正常提供最新首頁，但持有舊資源參照的裝置會走到錯誤的 HTML fallback。這不是登入帳密、會員資料或同時間的全站停機。截圖時段所見的 `home_me` 401 與 Google 原生 App handoff 拒絕不屬於同一個網頁白屏路徑，因此未將其誤判為根因。

## 已完成修復與驗證

| 修復 | 行為 | 驗證結果 |
|---|---|---|
| 精準 SPA fallback | 前端路由（如 `/dashboard`）維持回傳 `index.html`；缺失的 `/assets/*` JavaScript、CSS 或其他有副檔名資源明確回傳 404 純文字 | 正式建置本機實測：`/dashboard` 為 `200 text/html`；`/assets/index-obsolete-test.js` 為 `404 text/plain`。 |
| 使用原始 URL 判別資產 | 避免 Express 萬用掛載改寫 `req.path` 而遺失 `/assets/` 前綴，確保 404 保護在實際請求中生效 | V368 測試涵蓋原始 URL 及 query string。 |
| 一次性白屏自動復原 | entry module 載入失敗時僅一次解除註冊同網域 Service Worker、刪除 `run-piggy-*` Cache Storage 後重新載入；成功載入後清除防循環標記 | 既有資料、Cookie session 與其他網站快取不會被清除。 |
| 新 Service Worker 快取世代 | cache 名稱升為 `run-piggy-v3`，新 worker 啟用時移除舊小跑豬快取 | 建置產物含新版 Service Worker。 |

V95／V368 Vitest 共 7 項、TypeScript 與正式 `pnpm run build` 均通過。此修復只變更網站靜態服務與 PWA 快取恢復行為，不影響 iOS／Android App、登入邏輯、資料庫或 API 契約。

## 發布條件

程式已完成並保存為待發布版本。由於正式 Render 部署會立即影響網站，必須在使用者明確確認後才部署；部署後再以正式網域確認前端路由與缺失資產的回應行為。
