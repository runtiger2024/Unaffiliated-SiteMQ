# V337 客戶端照片、通知與費率資料品質優化

## 修復範圍

本版本針對客服測試回報的六項問題，將會員端與正式網站共用的包裹資料規則收斂為同一套保護機制。新預報包裹必須附上至少一張商品照片；商品連結為強烈建議的補充資料。對於歷史上已入庫但尚未加入集運單的包裹，會員可在 App 詳情頁進入補交畫面，新增或更換商品照片及商品連結。

| 問題 | V337 修復 | 防呆結果 |
|---|---|---|
| 已入庫商品照片無法補交 | 包裹詳情新增「商品資料補交」入口；`RECEIVED`／`RETURNED` 且未加入集運單的包裹可補交照片與連結。 | 已進集運單的包裹仍不可變更，避免影響已計價訂單。 |
| 入庫照片未顯示 | 詳情頁統一正規化 URL 陣列、JSON 字串與 URL 物件格式，並優先顯示正式入庫照片。 | 歷史資料格式差異不再造成空白照片區。 |
| 預報缺商品照片 | 網站、App 單筆與批量預報均要求每筆至少一張商品照片；照片透過既有受控上傳端點儲存。 | 預報時即提供報關與計價判斷依據。 |
| 歷史包裹直接集運 | 集運預覽及建立時，若包裹同時缺商品照片與商品連結則阻擋並導向補交。 | 可避免客服在包裹返台後才追收分類差額。 |
| 通知不明顯 | 底部通知圖示顯示未讀紅點；進入通知中心即標示目前通知為已讀並清除紅點。 | 不另外將付款或其他待辦混入通知紅點。 |
| 海快與機械類費率遺漏 | 首頁與試算頁共用費率設定並完整呈現海快；新增「特殊設備（機械類）」每公斤 NT$55、每材 NT$300。 | 舊 `rates_config` 會自動合併新增類別，不需資料庫遷移。 |

## 技術與相容性界線

本版本只變更伺服器 API 規則、React Native JavaScript 畫面、資料型別與既有費率設定合併邏輯。**沒有**新增或變更 iOS/Android 原生權限、原生模組、Expo SDK、runtime version、Bundle ID、Android package、EAS channel 或商店中繼資料。因此，在正式 API 部署完成後，公開 iOS／Android 客戶端可透過既有 `production` channel OTA 取得更新，**無須重新建立 IPA/AAB，也無須重新送審**。

由於商品圖片上傳與集運阻擋涉及正式 API，新 OTA 必須在正式後端部署完成後才發布。資料庫與商店送審版未因本次修復變更。

## 驗證結果

| 驗證項目 | 結果 |
|---|---|
| V337 後端單元／契約測試 | 3 項通過。 |
| V337 客戶端回歸測試 | 3 項通過。 |
| 正式服務完整 Vitest | 252 個測試檔、1,666 項通過、2 項跳過。 |
| 客戶端完整 Vitest | 2 個測試檔、5 項通過。 |
| 正式服務 TypeScript | `pnpm check` 通過。 |
| 客戶端 TypeScript 與 iOS bundle 匯出 | `pnpm check` 與 `expo export --platform ios` 通過。 |

> `webdev_check_status` 顯示的 TypeScript `SIGTERM` 是既有開發伺服器 watch 行程被終止的狀態快照；本次直接執行的正式服務與客戶端 TypeScript 檢查皆已通過。

## 正式發布結果

正式 Render API 已部署至 commit `fd963edc9a2d220182504b812ac14b9dd48449dd`，部署 ID `dep-da3vjvqjobas739t8gog` 狀態為 `live`。`https://runpiggy-api.onrender.com/health` 與 `/api/health` 均回傳 HTTP 200。

公開客戶端 production OTA 已發布至 branch `production`，更新群組為 `3bd5f3d8-3932-48a6-8b5c-1d65ff66b60b`，runtime version 為 `0.1.0`，涵蓋 iOS 與 Android。發布時明確使用正式 API `https://runpiggy-api.onrender.com` 與 `EXPO_PUBLIC_STAGING_MODE=false`。使用者重新開啟公開商店版 App 時會自動下載並於下次啟動套用更新；不需手動安裝新的 App，也不需重新送審。
