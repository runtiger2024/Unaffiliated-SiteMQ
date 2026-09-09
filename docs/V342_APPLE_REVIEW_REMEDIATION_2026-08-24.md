# V342 Apple iOS build 7 拒絕修復紀錄

## 審查意見與處置

Apple 於 2026-08-24 針對 iOS 1.0 build 7 提出三項意見。本版修復僅針對這三項；Android 已上線的商店版本不變。

| Apple 準則／問題 | 修復內容 | 使用者可見結果 |
|---|---|---|
| 2.1(a)：iPad 點擊 Google 登入出錯 | 移除裝置端直接以 Google OAuth client 交換授權碼的流程，統一改由既有正式伺服器處理 PKCE 與 OAuth callback，再透過一次性 code 回到 `com.runpiggy.client://auth/complete`。公開版環境變數遺漏時也固定回落正式 API；只有 `EXPO_PUBLIC_STAGING_MODE=true` 才會使用 staging。 | iPad、iPhone 與 Android 使用相同的 Google 登入 handoff，避免錯誤載入 staging 與已移除程序。 |
| 5.1.1(v)：無 App 內帳戶刪除 | 新增受現有 App Bearer／會員 session 保護的 `DELETE /api/v1/me`。使用者僅需一次明確確認，無須客服、Email、網站、密碼或建立其他帳戶。刪除交易同步清理原生 refresh token、推播裝置、OAuth handoff 與 LINE／Google／Apple 外部身份。 | 會員中心可直接選擇「永久刪除帳戶」；完成後立即失去登入權限並回到公開頁面。 |
| 5.1.1(v)：登入前無法取得非帳戶服務資訊 | 未登入首頁提供直接前往「運費試算與收費標準」及「公告、常見問題與隱私資訊」的入口；包裹、集運、錢包與會員資料仍需登入。 | 審查人員與一般訪客可不提交個人資料即查看服務內容與試算。 |

## 已入庫照片補件與 V337 回歸保護

完整行動端來源庫合併後，同步保留 V337 的資料品質規則：預報包裹每筆至少一張商品照片、特殊設備類別配色、首頁／試算海快方案、以及已入庫未集運包裹可在 App 補交商品照片與商品連結。後端限制已入庫狀態只能更新這兩個欄位，禁止改寫倉庫入庫資料、計價或已建立的集運單。

## 驗證結果

| 類別 | 結果 |
|---|---|
| V342 行動端 Apple 審查修復測試 | 4 項通過 |
| V337 行動端照片、通知與費率回歸 | 3 項通過 |
| 行動端完整 Vitest | 2 檔、7 項通過 |
| 行動端 TypeScript 檢查 | 通過 |
| iOS JavaScript bundle 匯出 | 通過；產出 `metadata.json` 與 iOS Hermes bundle |
| V342 後端帳戶刪除／入庫補件測試 | 3 項通過 |
| 後端 TypeScript 檢查 | 通過 |
| 後端核心包裹、集運與原生 API 回歸 | 4 檔、39 項通過 |

完整後端回歸在目前工作區回報 95 檔／97 項失敗，根因為 `/home/ubuntu/piggy-admin-mobile/` 缺失，導致舊版跨專案靜態契約測試讀取管理端檔案時出現 `ENOENT`；V342 所觸及的後端與行動端專項測試均通過，且該缺失非本次程式修改造成。

## OTA 與新原生版本界線

上述三項皆為 JavaScript 與 API 邏輯，技術上可透過 runtime `0.1.0` 的 production OTA 傳送給既有使用者；不涉及新 iOS 權限、URL scheme、SDK、Bundle ID 或 runtimeVersion。

但是 **Apple 審查不能以 OTA 作為 build 7 缺漏功能的修正依據**。Google 登入、帳戶刪除與未登入資訊入口必須包含在 Apple 可下載審查的新 binary。因此完成正式 API 部署與公開 production OTA 後，仍需建立新的 iOS production binary（預期 EAS remote build 8），上傳、選取並重新送審。

## 尚待外部操作

1. 經明確授權後部署正式 API，讓自助帳戶刪除與已入庫補件端點可用。
2. 健康檢查通過後，發布 client `production` OTA，讓已上線 Android 使用者取得同一份 JavaScript 修復。
3. 建立 iOS production build 8，完成 TestFlight／App Store Connect 處理、選取與 Apple 重新送審。

