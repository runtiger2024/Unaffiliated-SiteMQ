# V364：Google Play Android LINE handoff P0 修復

## 最新真機證據

Google Play 安裝版截圖顯示 LINE 已在外部頁明確提示「登入成功」，但回到 App 後的 `/auth/complete` fallback 畫面顯示「登入交換失敗，請返回後重新嘗試」。因此問題不在 LINE 帳號授權、Google Play 安裝、網路基本連線或 Android 管理端；故障發生在 LINE 成功回跳後，App 對一次性 handoff code 的跨 Activity／跨 JavaScript context 完成流程。

## 根因與修復

Android Custom Tab 回跳可同時恢復發起 `openAuthSessionAsync` 的 Activity，以及掛載 `piggy://auth/complete` 的 Expo Router Activity。V363 雖使 AuthSession result 成為主交換入口，但 Router fallback 仍可能在 origin Activity 尚未完成 SecureStore token 寫入時先被掛載，讀不到 session 後便交換同一 code 或顯示失敗。

V364 新增 SecureStore 持久化的短時 OAuth owner marker。使用者開始 LINE 登入時，origin AuthSession 先標記自己為目前 owner。若 Android Router fallback 在此期間出現，會等待最多 3 秒讓 origin context 完成 token 交換與 SecureStore 寫入；讀到 session 即直接進 App，不再消費 handoff code。只有沒有 active owner 的獨立深連結才由 Router fallback 交換 code。owner marker 在 AuthSession 結束時必定清除，並有 30 秒自動失效，避免殘留狀態阻擋下一次登入。

> 此設計的關鍵不是擴大一次性 code 的可重複使用範圍，而是建立跨 Android JavaScript context 的「單一完成擁有者」，維持 handoff code 仍只可安全交換一次。

## 驗證結果與發行範圍

| 驗證 | 結果 |
|---|---|
| V364 persisted-session recovery 測試 | 3 項通過，覆蓋 sibling context 延遲寫入、失敗上限與較長 fallback grace window。 |
| 既有 iOS／Android OAuth 契約 | 3 檔 7 項通過。 |
| 本次 OAuth 測試總計 | 4 檔 10 項通過。 |
| TypeScript | 通過。 |
| Android JavaScript／Hermes bundle | 以正式 API、`staging=false` 匯出成功。 |

iOS build 14 已由使用者確認通過 Apple 審核並正式上架。V364 僅修改 Android JavaScript OAuth 完成協調，適合先發布 Android-only `production` OTA；不需 Google Play 新 binary、不需 iOS OTA，也不變更已上架 iOS 版本。

使用者授權後，V364 已發布至公開 `production` OTA group `2587e457-c47b-4012-bf9e-32566d5d9442`。唯讀核對確認只有 Android update `01a09113-c5fd-768c-9bf0-06c383e8082b`，runtime 為 `0.1.0`、branch 為 `production`，沒有 iOS update。發布命令明確帶入正式 API `https://runpiggy-api.onrender.com` 與 `EXPO_PUBLIC_STAGING_MODE=false`；沒有建立 Google Play 新版本，也沒有變更已上架 iOS App。
