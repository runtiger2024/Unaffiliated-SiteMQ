# V378 iOS／Android 傢俱試算多分箱支援

**日期：**2026-10-14  
**範圍：**iOS／Android 客戶端傢俱海運試算  
**狀態：**已發布至公開 client production OTA

## 稽核結論

確認使用者回報屬實：網站首頁的傢俱海運試算持有可新增／移除的 `items` 陣列，能把每個分箱以獨立項目送至 `calculator.calculateSea`。iOS／Android 原先只有一個 `form` 物件，客戶端 API 也會把它強制包成單一元素陣列，因此 App 只能試算一個分箱。

後端正式 `calculator.calculateSea` 已原生支援 `items[]`：每個分箱分別比較重量費與材積費，再在整筆訂單層級計算低消、偏遠費、超長費及超重費；不需要變更資料庫、API 或網站端。

## V378 修復範圍

- 以獨立 `boxes` 陣列取代單一 App 試算表單。
- 每個分箱可分別填寫名稱、商品類型、尺寸或 CBM、重量與同規格箱數。
- 加入「新增分箱」與移除入口；至少保留一箱。
- 提交前逐箱檢查重量、尺寸或 CBM；一次將所有項目傳至既有正式 API。
- 結果逐箱顯示公式與費用，並明確標示已合併計算分箱數。
- PDF 報價單同步列出各分箱，而低消、偏遠、超長與超重費維持整筆訂單規則。

## 發布界線

這是純 JavaScript／TypeScript 客戶端功能，不改 Native module、權限、SDK、bundle ID、runtime 或後端契約。通過驗證後，可對仍相容的公開 runtime 發布 `production` OTA；不需 Render 部署或新的商店 binary。

## 驗證結果

- **行動端專屬回歸：**V378 多分箱、V371 可讀性與 V367 跨平台設定共 9 項通過。
- **行動端完整回歸：**17 檔、46 項通過；TypeScript 與 `git diff --check` 通過。
- **後端專屬回歸：**多分箱跨平台契約與 `calculator.calculateSea` 計價共 13 項通過；網站 TypeScript 與 production build 通過。
- **雙 runtime bundle：**使用正式 API 及 `EXPO_PUBLIC_STAGING_MODE=false` 匯出 runtime `0.1.0`、`0.1.1` 的 iOS 與 Android Hermes bundle 均通過；來源 `app.json` 已還原為 `0.1.1`。
- **互動預覽：**行動端 web 預覽成功從單一分箱新增為兩個獨立表單，並同步更新計算按鈕為「開始計算 2 個分箱運費」。Sandbox 預覽網域不在正式 API 的 CORS 白名單，故未載入正式分類選項與地址 API；以正式 API 唯讀核對確認 `rates.categories` 與 `categoryOrder` 均含完整分類。正式 iOS／Android 原生 App 不受瀏覽器 CORS 限制。
- **既有歷史測試：**網站完整測試套件仍有 69 個失敗，原因為舊測試引用已不存在的 `/home/ubuntu/piggy-mobile` 與舊付款功能預期，與 V378 無關；未以改動歷史測試掩蓋該基線問題。

## 正式發布紀錄

使用者於 2026-10-14 明確確認後，已發佈以下公開 client `production` OTA；兩組均使用正式 API `https://runpiggy-api.onrender.com`、`EXPO_PUBLIC_STAGING_MODE=false`，且非 rollback：

| 相容 runtime | EAS update group | Android update | iOS update |
|---|---|---|---|
| `0.1.0` | `e0d94562-bbef-48dc-9863-1daa1716d413` | `01a137aa-9c15-7df4-a602-86dc926e66bf` | `01a137aa-9c15-774d-8a81-e1c89e908370` |
| `0.1.1` | `e957d00a-e2f2-480e-a5c0-54e5d61dc496` | `01a137ab-c4f4-75f5-8c50-0b7b0bfbd660` | `01a137ab-c4f4-7fdb-963d-054d6bae78be` |

唯讀核對確認兩組皆為 `production` branch、production channel 狀態 Active、對應 runtime 正確且 `isRollBackToEmbedded=false`。來源設定已還原為 `0.1.1`、runtime policy `appVersion`；沒有部署 Render、發布 Android 管理端 OTA、建立新的商店 binary，或提交 Google Play／App Store 審查。
