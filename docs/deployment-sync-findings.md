# 部署與同步核對紀錄

- 公開網站網域：`https://run-piggy.com/`，可正常載入小跑豬網站。
- Render 公開服務：`https://runpiggy-api.onrender.com/`，同樣可正常載入小跑豬網站，並由前端網路請求作為 tRPC API 來源。
- GitHub 專案識別：`runtiger2024/app-piggy`（目前本機的 `user_github` remote URL 名稱仍為 `runpiggycom.git`）。
- GitHub 與 Render 是否會在新提交後自動部署，須由 Render Dashboard 的 Auto-Deploy 設定或 deploy hook 進一步確認；此專案檔案並未保存 Render API token 或部署設定檔。
- Render 資料庫是否與 Manus 開發資料庫相同，無法僅從前端部署網址或 repository 設定判定；需比對 Render 的 `DATABASE_URL` 設定，且不得在公開輸出中揭露該連線字串。
