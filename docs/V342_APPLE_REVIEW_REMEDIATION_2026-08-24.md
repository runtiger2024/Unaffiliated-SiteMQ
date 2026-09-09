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

但是 **Apple 審查不能以 OTA 作為 build 7 缺漏功能的修正依據**。Google 登入、帳戶刪除與未登入資訊入口必須包含在 Apple 可下載審查的新 binary。因此完成正式 API 部署與公開 production OTA 後，仍需建立新的 iOS production binary，上傳、選取並重新送審。

## 發布與簽章進度

正式 API 已於 Render deploy `dep-dagbm73l550s73be3nrg` 上線；`/health` 與 `/api/health` 均回傳 HTTP 200。行動端實際使用的未登入 tRPC 端點 `calculator.config`、`public.faqs` 與 `public.news.list` 均回傳 HTTP 200，確認訪客可在不登入的情況下讀取試算與服務資訊。

公開 client `production` OTA 已發布至 group `83e75705-fd4e-4a96-b68c-a16ab9de7f5f`，runtimeVersion 為 `0.1.0`，同時涵蓋 Android 與 iOS；環境強制為正式 API 與 `staging=false`。Android 已上線商店版本無需重建 binary。

由於工作區恢復後遺失舊的本機 `credentials.json`，EAS 無法使用原本設定的 local signing。Apple Developer 已核對團隊 `V2NGGZ65S8` 中現存 Distribution Certificate（到期 2027-08-19）與 `Run Piggy Client App Store 2026` 描述檔（到期 2027-08-19）。為避免修改其他 App，已建立新的本機 CSR，並在 Apple Developer 選取 Apple Distribution 類型、上傳 CSR 後建立新的 Distribution Certificate `76RXG5R7SD`（到期 2027-09-09）；下載已觸發。已另建立 App Store profile `Run Piggy Client App Store V342 2026`（profile `Q5T4R5LRR3`、App ID `V2NGGZ65S8.com.runpiggy.client`、到期 2027-09-09），並觸發下載。此材料僅供小跑豬新 iOS build 使用，不會修改跑跑虎的 identifier、profile 或商店資源。

使用新建立的本機簽章材料，EAS iOS production build `39bc0a5f-bce3-43df-bef1-215aa93c21ae` 已於 2026-09-09 成功完成。成功 binary 為 **iOS 1.0 build 11**；build 8 至 10 僅因先前簽章環境嘗試而保留版本號，未形成可送審安裝檔。完成的 IPA 已唯讀稽核：Bundle ID 為 `com.runpiggy.client`、version 為 `0.1.0`、build 為 `11`，且主 `Info.plist` 不包含 `NSMicrophoneUsageDescription`。

## 尚待外部操作

既有 App Store Connect key `4PFK8BR4LP`（App Manager）的私密 `.p8` 檔已遺失，Apple 不支援重新下載既有 key。因此已取得建立替代 key 的明確授權；已建立 `Run Piggy Build 11 Upload`（key ID `5522GDM2W7`、App Manager），其一次性私密檔下載已觸發，待本機檔案驗證後才使用。新 key 將只用於上傳 build 11、選取送審版本及讀取審查狀態，私密檔僅會保存在受保護本機簽章目錄且不提交版本庫。

1. 建立並下載替代 App Store Connect API key，再上傳 iOS build 11。
2. 等待 Apple 處理為有效 build，選取 build 11，附上三項修正說明並重新送交 App Review。

build 11 已成功上傳並在 App Store Connect 處理為 `VALID`。iOS 1.0 已選取 build 11，且既有審查備註已追加 Google 登入、App 內自助帳戶刪除與未登入公開服務資訊三項修正說明。App Store Connect API 對此既有 submission 僅允許刪除、拒絕 `CREATE appStoreVersionSubmissions`，因此重新送審將使用既有 App Store Connect 網頁提交介面完成。

在既有網頁 submission 中，build 11 已顯示為提交項目，但「Resubmit to App Review」控制項目前被 App Store Connect 停用。下一步將只檢查 iOS 1.0 的必填審查資料與隱私聲明，確認是否有阻擋提交的缺項；不會修改資料以外的商店資源。

iOS 1.0 編輯頁的「Update Review」已啟動處理，正式將 build 11 與更新後審查說明同步到既有 submission；待 App Store Connect 處理完成後，將再次核對「Resubmit to App Review」是否解除停用。

App Store Connect 已於 2026-09-09 03:13 顯示 iOS 1.0 build 11 為 **Waiting for Review**。既有 submission `5a1f91d4-af7b-4870-bcca-8b31161287c5` 已重新送交 Apple；Apple 後續可能改為 In Review、Accepted／Ready for Distribution，或提出新的具體意見。此時不應撤回送審或更換 build。
