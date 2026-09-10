# V360 倉庫入庫：會員歸戶與計價類別治理

## 現場問題與判定

使用者提供 Android 管理端入庫畫面：包裹摘要正確顯示會員編號 **RP0000001**，但「歸戶與計價」欄位卻顯示數字 **1**。兩者不是兩個會員；`1` 是資料庫內部 `users.id` 關聯鍵，`RP0000001` 才是倉庫與客服可辨識、可供客戶核對的會員編號。

原先 Android 管理端將內部 `userId` 直接帶入可編輯的數字輸入框；這會讓現場人員誤以為需輸入或更改「1」，並存在錯誤歸戶風險。原先計價按鈕亦硬編碼為四種舊分類，沒有讀取客戶端試算頁使用的正式 `rates_config`，因而遺漏特殊設備（機械類）與任何後續管理員新增的分類。

## 已確認作業規則

| 情境 | 已確認規則 | 系統保護 |
|---|---|---|
| 已預報包裹 | 顯示會員編號與姓名，倉庫人員不可直接變更歸戶 | 後端拒絕非完整管理員的歸戶更正；完整管理員需搜尋會員、填寫更正原因，並寫入活動日誌 |
| 未預報包裹 | 倉庫人員只建立待會員認領與待計價審核記錄 | 一律 `UNCLAIMED`、`userId=0`、不套用計價類別；分箱類型為 `pending_review` |
| 認領審核 | 完整管理員於會員認領後核准或駁回 | 核准前仍不能計價；核准時後端驗證選取類別存在於正式費率設定 |
| 計價類別 | 入庫、分箱、審核與客戶端試算均使用同一份正式設定 | 後端只接受 `rates_config` 中啟用的分類；拒絕已停用、過時或任意輸入的 key |

## V360 修復內容

### Android 管理端

1. 入庫畫面不再顯示或要求輸入內部會員 ID。已預報包裹顯示「`RP 會員編號 · 姓名`」。
2. 完整管理員若需更正歸戶，必須開啟專用區塊、以 **會員編號或姓名** 搜尋、選取會員並輸入更正原因；倉庫人員不能以數字直接覆寫會員。
3. 未預報包裹表單移除會員與計價按鈕，改為建立待認領／待計價審核工作項，保留商品、照片、備註及分箱證據。
4. 入庫及包裹詳細頁均改由 `calculator.config` 載入正式費率。每個選項顯示中文名稱、每公斤與每材積費率，並自動包含目前的特殊設備（機械類）及之後新增的自訂分類。
5. 包裹詳細頁也隱藏內部會員 ID；分箱、無主認領審核與計價更新均採用相同動態分類。

### 正式 API

1. `warehouse.scanLookup` 回傳既有包裹的 `billingCategory`，使管理端能顯示該筆現有正式分類。
2. `warehouse.scanIn` 僅允許完整管理員更正已預報歸戶，且要求 `ownerChangeReason`；活動日誌同時保存原會員、目標會員與原因。
3. `warehouse.createAndScanIn` 無論帳號類型，皆拒絕直接傳入會員或計價類別，確保未預報包裹先進待認領池。
4. `admin.packages.update`、新增／編輯分箱及 `reviewClaim` 都改用 `rates_config` 驗證分類；待認領／待審核包裹不可提早選擇或寫入正式分類。

## 驗證結果

| 檢查 | 結果 |
|---|---|
| V360 動態分類、歸戶與待認領治理 Vitest | 6 項通過 |
| 既有正式費率同步 Vitest | 16 項通過 |
| 正式 API TypeScript | 通過 |
| Android 管理端 TypeScript | 通過 |
| Android 管理端正式 API、`staging=false` JavaScript/Hermes bundle export | 通過 |
| 完整正式服務端 Vitest | 受既有 `v96-mobile-staging-login-brand` 失敗影響；該測試讀取已不存在的舊 `/home/ubuntu/piggy-mobile` 檔案，與 V360 修改無關。V360 與費率相關回歸皆通過。 |

## 發行範圍

V360 需要先部署正式 API，再發布 **Android 管理端 `production-internal` OTA**。為提供使用者可直接安裝且內含 V360 的「最新完整 APK」，需另外建立一個 `productionInternal` Android internal build；它不會建立 Google Play 商店版本。

本次沒有修改 iOS／Android 客戶端 app、Expo runtime、原生權限或 bundle identifier。它不需客戶端 production OTA、不需新的 iOS binary，且不會中斷目前 Apple build 14 的審查。

## 正式發布證據

Render 由 V360 checkpoint 自動觸發正式部署，`runpiggy-api` deploy `dep-dah51kpt0dsc73dmi2jg` 已為 live，commit 為 `7f308e08271d9099bb4ea7c851a2b26a116d5825`。`https://runpiggy-api.onrender.com/api/health` 與 `https://run-piggy.com/api/health` 均回傳 HTTP 200 與 `environment: production`。正式 `calculator.config` 回應中保有 6 個分類、`special_equipment` 為啟用，且 category order 與客戶端試算一致。

Android 管理端 V360 OTA 已發布至 **`production-internal`**（不是公開 client `production`）branch：group `08d15419-9cf4-47b5-99a6-e2062f4b96ca`、runtime `0.1.0`、Android update ID `01a08a12-a19c-7425-bf65-28c1f27706bd`。管理端 APK build `717b4b60-507a-4ee4-8007-646658302dcf` 已完成，profile 為 `productionInternal`、distribution 為 `INTERNAL`、package 為 `com.runpiggy.admin`、version `0.1.0 (1)`。APK 經完整下載與 `unzip -t` 封裝驗證，大小 `94,192,823` bytes、SHA-256 `5787c70246eaf8e044f9bfed962b144ad036841dec6e3ab50910c35af7690ccb`。

沒有建立 Google Play 新商店版本、沒有發布一般客戶端 OTA、沒有建立新的 iOS binary，且 Apple build 14 審查沒有被撤回或變更。

## 真機驗收

使用者已安裝新版 Android 管理端 APK 並完成現場測試，確認 V360 的會員歸戶識別、未預報待認領規則與動態正式計價分類均可正常使用。驗收結果為「可以了」。
