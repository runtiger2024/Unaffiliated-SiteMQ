# V356：跨平台功能旗標同步治理

## 問題結論

正式 API 的 `public.clientFeatures` 已正確回傳 `walletEnabled=false`、`furnitureEnabled=false`、`communityEnabled=false`。因此管理端的正式設定來源並未失效；iOS 顯示「我的錢包」的直接根因在於會員中心將錢包、傢俱代採購與社群寫成靜態快捷入口，沒有讀取同一份 feature flags。首頁雖有讀取旗標，但在功能設定請求失敗時回退為「全部啟用」，使短暫網路或快取問題也可能再次顯示管理端已停用的服務。

> 功能旗標是營運存取控制，不是純視覺裝飾。當客戶端無法讀取正式設定時，必須採取**保守關閉**，而非預設開啟。

| 層級 | V356 前 | V356 後 |
|---|---|---|
| 正式 API | `feature_config` 已是錢包、代採購與社群的共同來源，服務端錢包／代採購／社群 API 已有拒絕保護。 | 維持單一來源，並保留服務端拒絕保護。 |
| 網頁與 Android 管理端 | 都透過 admin settings 寫入 `feature_config`；局部提交可能覆蓋同一 JSON 內其他付款或費率欄位。 | 對 `feature_config` 一律在服務端合併現有值與管理端 patch，任何管理入口皆保留未變更欄位。 |
| iOS／Android 客戶端入口 | 首頁有部分判斷，但會員中心為靜態入口；設定請求失敗時預設全部開啟。 | 全域 provider 讀取正式設定、失敗時全部關閉；會員中心依旗標隱藏入口。 |
| 直接路由 | 會員可由既有 deep link 或頁面內導向進入頁面，然後才收到服務端錯誤。 | 錢包、儲值、傢俱代採購、筆記社群皆有頁面級 gate，關閉時顯示服務暫停頁且不呼叫受控 API。 |

## 統一資料契約

管理端仍以 `admin.settings.upsert` 寫入 `feature_config`，但現在服務端在儲存前執行 `mergeClientFeatureConfig(existing, patch)`。此規則會合併新提交的欄位、保留未提交的既有付款／費率欄位，且拒絕把 `walletEnabled`、`furnitureEnabled` 或 `communityEnabled` 寫成非 boolean 值。網頁管理端與 Android 管理端只要呼叫既有正式 admin API，即會套用相同保護並留下 `UPDATE_SETTING` 操作日誌。

客戶端透過 `public.clientFeatures` 讀取設定。App 啟動、首頁重新取得焦點、會員中心重新取得焦點，以及每個受控頁面取得焦點時都會重新讀取正式值。設定讀取失敗時，三個受控服務均為 false；這可避免使用者看見與管理端不一致的功能。

## 驗證結果

| 驗證項目 | 結果 |
|---|---|
| 正式 `public.clientFeatures` 唯讀查詢 | 三個功能均為 `false`，與使用者關閉設定一致。 |
| V310／V356 服務端 Vitest | 2 檔、7 項通過。 |
| V356 客戶端 Vitest | 1 檔、2 項通過。 |
| 完整行動端 Vitest | 6 檔、16 項通過。 |
| 服務端與行動端 TypeScript | 均通過。 |
| iOS／Android JavaScript-Hermes bundle | 均匯出成功，屬純 JavaScript／服務端修復。 |

## 管理端操作規則

管理員可在網頁管理端或 Android 管理端 APK 關閉／開啟錢包、傢俱代採購與筆記社群。兩者皆應以現有 `feature_config` 為正式共同來源；切換後，客戶端在重新開啟 App、回到首頁／會員中心，或進入受控頁面時會重新同步。服務關閉後，iOS 與 Android 都應同時隱藏會員中心入口並拒絕直接路由；服務開啟後則重新顯示。

本修復不涉及資料庫 schema、iOS entitlement 或 Android 原生設定。正式 API 部署及 production OTA 發布仍需使用者明確確認；Android 不需建立新的商店 binary，iOS 是否需要新 binary 將在 OTA 真機驗收後依 Apple 審查節點評估。

使用者授權後，正式 Render deploy `dep-dagkli2d0e5s73ctgsf0` 已以 checkpoint commit `5c46799909ee29f22faebfc349464fe57f81367f` 完成並進入 `live`。`https://runpiggy-api.onrender.com/api/health` 與 `https://run-piggy.com/api/health` 均回傳 production／ok；正式 `public.clientFeatures` 仍確認三個受控功能皆為 false。V356 已發布至公開 `production` OTA group `25798c41-a165-400a-bdb7-27c0df6522d9`、runtime `0.1.0`，且非 rollback；iOS update ID 為 `01a08610-5041-7c2a-9af5-dfc8154cbe4b`，Android update ID 為 `01a08610-5041-7557-aa0a-15d69e47447e`。發布命令明確使用正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`，未建立 Android 新商店 binary、未建立新 iOS binary，亦未變更已處於 Apple `WAITING_FOR_REVIEW` 的 build 14 submission。
