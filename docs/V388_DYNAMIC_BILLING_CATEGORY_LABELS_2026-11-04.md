# V388：自訂計費類型顯示內部代碼的修復

日期：2026-11-04。狀態：使用者於 19:22 明確授權後，Render 部署與公開 client 雙 runtime iOS／Android production OTA 已完成並驗證。

## 結論與正式設定證據

使用者兩張截圖的差異不是物流編號異常，而是計費類別名稱顯示不一致。後台新增費率類別時，`AdminRates.tsx` 使用 `cat_${Date.now()}` 產生內部識別鍵。這個鍵供資料關聯與計價使用，不應直接顯示給客戶。

2026-11-04 唯讀取得正式 `calculator.config`，確認 `rates.categories.cat_1774362367040.name` 為 **海快包裹(不包稅)**。第一張截圖顯示的是設定名稱，第二張顯示的是內部鍵；此類別目前的正式名稱並非「轉海快包裹」。本次保留後台名稱，不擅自更名或改動其稅務說明。

計費類型與物流狀態是不同欄位：「海快包裹(不包稅)」是分類名稱；「已轉海快，待裝櫃」是集運狀態。不得用 `OCEAN_EXPRESS` 或 `cat_` 前綴推定品類，更不得把所有自訂類別當成海快。

## 根因

網站 `billingCategoryLabel()` 只有四種固定中文映射，未知值原樣回傳。會員包裹列表與詳情分箱、建立集運費用預覽未載入正式類別名稱。

公開 App 的包裹詳情及集運詳情也用固定字典，`billingCategory`／`box.type` 查不到名稱時直接回傳原始 ID。公開設定已包含動態名稱，但這些明細頁沒有使用它。

後端正常新建的費用明細可能已保存中文 `type`；修復必須保留這些已解析的中文文字，不把它們誤當未知代碼。此次未更改後端計價或保存流程。

## 修復內容

- 網站與公開 App 使用同一純函式規則：精確查找 `categories[完整鍵].name`，其次 `label`；無設定時使用含特殊設備的舊中文字典；已保存的中文明細名称予以保留；無法辨識的內部鍵顯示「類別名稱待同步」。空欄位顯示「未設定」。
- 解析只讀資料、不改原始 key，不藉由 ID 前綴猜測運送方式；名稱自身是內部鍵時也不直接顯示。只接受設定的 own property，防止原型欄位誤判。
- 網站會員包裹與建立集運預覽透過既有 tRPC `calculator.config` 讀取動態名稱。設定查詢失敗不會讓包裹內容整頁無法顯示。
- App 包裹與集運詳情獨立、最佳努力讀取 `appData.calculatorConfig()`，不阻塞明細請求；重新載入會更新名稱，卸載或新版請求後忽略舊設定回應。
- App 每箱以自己的分類解析，集運分箱按 `packageId + sourceBoxNumber` 精確配對，優先採集運箱快照的 `type`、其次原分箱 `type`。不按跨包裹陣列索引配對，也不以包裹級分類覆蓋不同箱別。

只修正名稱。費率、金額、稅務規則、歷史計費快照、物流狀態、包裹歸戶、付款、登入及照片補件均未修改；沒有資料庫 migration。

## 驗證

| 項目 | 結果 |
| --- | --- |
| 網站 V388／舊中文化／照片補件／認領審核／集運生命週期相依回歸 | 5 檔、58 項通過 |
| 網站 V388 新增測試 | 43 項；含純函式及 React SSR hook 實際執行 |
| 網站 TypeScript、production build、diff check | 通過；build 只有既有大型 chunk 提醒 |
| 公開 App 完整 Vitest | 24 檔、102 項通過，含 V388 37 項 |
| 公開 App TypeScript、diff check | 通過 |
| runtime 0.1.0、0.1.1，iOS／Android Hermes export | 四組全數通過，固定正式 API／staging=false |
| 公開 App 來源版本 | 已還原 version 0.1.1／runtime policy appVersion |

App hook 生命週期與畫面整合有原始碼回歸檢查；未宣稱已在客戶實機完成 UI 驗收。網站全量歷史測試此次未重跑，先前歷史失敗基線不應稱為已清除。

## 保存與發布界線

已更新 `todo.md` 並以本機檔案快照保存 V388 checkpoint，未使用會推送正式主線並觸發 Render autoDeploy 的 checkpoint 操作。

使用者於 2026-11-04 19:22 明確確認本次不可逆發布範圍後，才保存部署 checkpoint `6f9263c50fbff7cbfcf9ac76c33336e098f9dddb` 並觸發既有 Render autoDeploy。Android 管理端本次未修改。

已授權的發布範圍：V388 Render（只更新網站顯示，不含資料庫 migration），以及公開 client runtime 0.1.0／0.1.1 的 iOS＋Android `production` OTA。此修復是 JavaScript／顯示邏輯，無需變更原生權限、重新產出 APK 或提交商店版本。

## 正式發布結果

Render 部署 `dep-dblhc8s9v7es73d4sv50` 於 2026-11-04 19:27 完成為 `live`，對應上述 V388 checkpoint。正式網站首頁、dashboard 與 API health 均 HTTP 200／production；網站 main module 及其 `statusMaps-C3bmWuRY.js` 相依 chunk 已確認包含 V388 中文名稱解析規則，並再次確認正式海快類別名稱未被更改。部署後查詢 error 等級應用日誌為空。

| Runtime | Production OTA group | Android update | iOS update |
| --- | --- | --- | --- |
| 0.1.0 | `494bc7d8-cf49-438e-ba9c-7c3ca71ab035` | `01a1a652-535a-7229-b2d4-ddf37abaa41b` | `01a1a652-535a-7f80-8396-2171d1c382ef` |
| 0.1.1 | `ddf1b069-f5d3-4722-b627-651fab86a52d` | `01a1a655-d066-73be-919f-f615cdd1c88e` | `01a1a655-d066-7f2b-961b-d6ad807bb584` |

兩組均已透過 EAS 遠端唯讀核對：production branch、正確 runtime、iOS／Android 雙平台、非 rollback；production channel Active。更以 channel 的 protocol 1 manifest 確認實際提供的 update ID，逐平台比對 manifest SHA-256 hash 及 asset key，與 EAS 本機發布的 Hermes 產物完全一致。發布命令固定正式 API／staging=false，內容亦確認正式 API 及環境變數已編譯；此驗證不依賴列印暫時簽名下載網址。

公開來源在兩次發布結束後均已還原 version 0.1.1／appVersion，最終 TypeScript 與 diff check 通過。未新增或上傳 APK／AAB，未提交 App Store／Google Play，未發布 Android 管理端 OTA，未執行本次資料庫 migration。

驗收方式：網站重新整理後查看包裹分箱；App 保持連網開啟讓 OTA 下載，再完全關閉並重新開啟，查看包裹與集運詳情。預期顯示後台設定的「海快包裹(不包稅)」，而非 cat 內部 ID；未宣稱已在客戶實機代為完成驗收。
