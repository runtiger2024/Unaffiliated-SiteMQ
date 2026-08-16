# 小跑豬原生 App 零中斷商店上架方案

**文件版本：** 2026-08-16  
**適用範圍：** 客戶端 `com.runpiggy.client`、管理端 `com.runpiggy.admin` 及現有正式網站／API／資料庫。  
**決策原則：** 商店 App 為新的受控用戶端，不取代、不搬遷、不重建現有正式資料；正式網站與 App 使用同一組已驗證後端業務規則，但由版本化 App JWT API 及既有 tRPC 契約執行最小權限存取。

> **結論：** 可以在不影響既有正式網站與使用者資料的前提下，讓兩個 App 分階段上架。安全方式不是「切換網站到 App」，而是先以隔離 staging 測試、再以商店測試軌道、最後以小比例／受控人員發行。正式網站會全程保留為穩定的操作與敏感設定交接入口。

## 一、現況與可上架邊界

本輪差異審查已補上可安全沿用正式後端的客戶端缺口，包括通知已讀、無主包裹補件、App 工作階段管理及集運附加服務同步。附加服務只由 App 傳遞服務識別碼，正式後端會重新以管理端維護的啟用狀態與價格計算，不採信手機傳來的價格。雙 App 的 Android／iOS 靜態 bundle 已驗證，V132–V140 共 19 項目標回歸全部通過。

| 系統層 | 上架期間策略 | 不變更事項 |
|---|---|---|
| 正式網站 `run-piggy.com` | 維持既有網址、Cookie 工作階段與所有營運功能；保留敏感設定的安全交接 | 不改 DNS、不下線、不導轉 App |
| 正式 API／資料庫 | 由既有業務程序與權限規則持續服務 Web 與 App；App 僅透過 Bearer App JWT／版本化端點 | 不遷移資料、不建立平行正式資料庫、不做批次資料寫入 |
| 隔離 staging | 使用獨立 PITR 還原資料庫、`staging/` Cloudinary 前綴與測試帳號 | 不回寫正式資料、不對外部 LINE 發送測試推播 |
| 客戶端 App | 先 Android／iOS 測試軌道，之後才面向一般會員 | 不保存金流、LINE、Cloudinary 或發票第三方密鑰 |
| 管理端 App | 先限管理員／倉庫人員的封閉測試；正式發布採嚴格角色驗證 | 不提供 App JWT 模擬登入；保留網站 Cookie 模擬登入的既有安全邊界 |

## 二、分階段發行程序

### 階段 A：隔離驗收

每一個候選版本先建立 staging Android preview APK 與 iOS 測試 build，僅由白名單帳號登入。驗收必須涵蓋登入、權限、包裹、集運、付款瀏覽器交接、附加服務、倉庫掃碼、管理端批量作業與通知。任何測試資料不得寫入正式 API 或正式資料庫。

目前 Render 控制面與 staging 的 Shell TLS 連線發生暫時性連線中斷；瀏覽器仍能開啟現有 staging 網站。這個網路問題只阻擋本輪重新觸發部署與新端點驗收，**不代表正式服務故障，也沒有對正式環境進行任何操作**。控制面恢復後，先部署 staging、驗證 App v1 服務項目端點，再建置下一批候選 APK。

### 階段 B：商店內部／封閉測試

Android 首次上傳使用 Google Play Console 的內部測試軌道；其後可使用封閉測試群組。Expo EAS Submit 可上傳已簽署的 `.aab` 到指定軌道，但不處理商店文案、截圖或隱私資料表 [3]。iOS 上傳至 App Store Connect 後應先使用 TestFlight 邀請內部與外部測試者；TestFlight 僅供 beta 測試，並不會自動發佈到 App Store [1] [2]。

| 平台 | 第一個可控發行環節 | 發行對象 | 停止條件 |
|---|---|---|---|
| Android 客戶端 | Internal testing → Closed testing | 指定會員與團隊 | 登入、集運、付款交接或通知異常立即停止升級 |
| Android 管理端 | Internal／Closed testing | 管理員與倉庫人員 | 權限、掃碼、包裹歸戶、批量操作或稽核異常立即停止 |
| iOS 客戶端 | TestFlight internal → external | 指定測試會員 | 同步套用 Android 的業務驗收清單 |
| iOS 管理端 | TestFlight internal | 管理員與倉庫人員 | 僅在角色與工作流程真機驗收通過後擴大 |

### 階段 C：正式商店發布

Android 首次正式上市應先完成商店資料、隱私揭露與審核要求；Google Play 的 staged rollout 適用於**既有 App 的更新**，首次發行應先採測試軌道與保守生產發布。後續更新可用比例發行並監控當機與評價 [2]。iOS 則在 TestFlight 最終版本驗證、完成 App Store Connect 的中繼資料與截圖後，明確選擇 build 送 App Review；上傳至 TestFlight 不會自動進入正式 App Store [1] [3]。

任何正式送審、提交、發布、提高 Android rollout 百分比或變更商店可用國家，都需由帳號擁有人在平台介面確認後執行。這是商店帳戶、合約及發佈責任的必要控管，不應以背景自動化繞過。

## 三、上架前固定檢核表

| 類別 | 必要完成條件 | 責任邊界 |
|---|---|---|
| 簽章與識別 | 兩 App 固定 bundle／package ID、版本號與遞增 build number；使用各商店帳戶所屬簽章 | Apple Developer／Google Play Console 擁有人提供受控存取或在介面完成 |
| 隱私與商店資料 | 商店名稱、描述、分類、年齡分級、截圖、App icon、隱私政策 URL、支援網址與聯絡資訊 | 商店資料由業務擁有人確認；技術端準備素材與連結 |
| 後端相容性 | 正式 API 保持向後相容；新 App API 欄位只新增不破壞既有 Web 契約；所有業務金額由後端重算 | 工程端 |
| 觀測與回復 | 版本對應 Git／checkpoint／EAS build ID；錯誤收集、活動日誌與客服回報入口清楚 | 工程端＋營運端 |
| 真機驗收 | Android 與 iOS 均至少完成登入、包裹、集運、付款交接、會員、通知；管理端另含權限、入庫與財務 | 指定測試人員 |

## 四、資料與服務不中斷保障

原生 App 上線不需要把現有會員轉移或匯出。會員資料、包裹、集運單、錢包、付款與發票仍由現有正式 PostgreSQL 與既有業務程序保存。App 只是新增一個經過 App JWT 驗證的客戶端；它與網站並存，會員可繼續用瀏覽器或改用 App。金流付款保留系統瀏覽器受控交接，第三方憑證仍只存在伺服器端設定，不會包含於 APK。

管理員模擬登入是例外：正式網站既有流程以 httpOnly Cookie 切換身份與活動日誌稽核，但未提供適用 App 的可撤銷代入憑證。因此原生管理端不實作繞過登入的代入模式；測試維持 staging 白名單帳號，避免權限提升或帳號接管風險。

## 五、目前剩餘工作與發行前順序

1. 待 Render 控制面網路恢復後，將 checkpoint `333ff70e` 對應版本部署至隔離 staging，並以白名單帳號驗證新增服務項目清單與集運計價。
2. 建立含 V137–V140 的新版 Android preview APK；iOS 同步建立 TestFlight 候選 build，但不提交商店。
3. 完成使用者真機驗收後，收斂 App store metadata、隱私政策公開 URL、截圖與支援資料。
4. 在 Apple Developer 與 Google Play Console 帳號可用後，先上傳 TestFlight 與 Google Play Internal testing，不啟動正式生產發布。
5. 由帳號擁有人確認商店資料、測試結果及送審內容後，才提交 Apple App Review／Google Play 生產發行。

## 參考資料

[1] [Apple Developer：Distributing your app for beta testing and releases](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases)  
[2] [Google Play Console Help：Release app updates with staged rollouts](https://support.google.com/googleplay/android-developer/answer/6346149?hl=en)  
[3] [Expo：Submit to app stores](https://docs.expo.dev/deploy/submit-to-app-stores/)
