# V357 集運單完整明細、通知深連結與 Android 管理端 APK 稽核

## 使用者回報與根因

使用者回報網頁、iOS 與 Android 客戶端對「已經集運」的訂單缺少可完整查看的入口；現有通知點擊後只標示為已讀，不會前往相對應的包裹、集運或付款資料頁面。

本次檢閱確認，正式服務端的 `shipments.getById` 與 `/api/v1/shipments/:id` 已經具備使用者所有權檢查，並會回傳集運單、已歸屬包裹、付款資訊與計費拆解。網頁端亦已有相當完整的集運單 dialog，但通知中心只執行 `markRead`；行動端雖已有 `appData.shipmentDetail(id)`，卻沒有 `shipment-detail` 頁面，集運列表也沒有完整明細入口。因此問題不是資料遺失，而是三端 UI 導頁與資料展示沒有完整串接。

通知資料表既有 `type` 和 `link` 欄位，但部分通知生產端未帶入 `link`，而消費端亦未使用它。若直接信任持久化的 URL，會產生不必要的已登入頁面跳轉風險，因此需要後端與客戶端雙層限制。

## V357 實作範圍

| 範圍 | 實作結果 |
|---|---|
| 集運單資料契約 | 延用既有 user-bound `shipments.getById`；行動端型別補齊台灣物流編號、收件配送、加值服務、包裹品名／型號／規格／計價類別／商品連結／照片／入庫備註／分箱尺寸重量及費用拆解。無資料庫遷移。 |
| iOS／Android 客戶端 | 新增 `/shipment-detail?id=` 頁；列表每筆集運單提供「查看完整明細」。明細頁呈現目前進度、台灣物流、收件配送、總重量／材積／包裹數、計費與費用拆解、加值服務、每件包裹規格、商品連結、照片與倉庫備註。 |
| 網頁客戶端 | 通知中心現在會先標示已讀，再安全導向同站 dashboard 路徑；集運通知帶有 `shipmentId` 時會自動開啟該筆詳情 dialog。 |
| 通知安全性 | 新增 `resolveNotificationLink`：只接受 `/dashboard/` 同站路徑；外站或 protocol-relative URL 會回退至依通知類型判定的安全頁面。行動端再將 dashboard route 對應到已存在的 native route，並再次拒絕外站連結。 |
| 通知生產端 | 新建立的集運單及豐收款付款成功通知會帶入 `/dashboard/shipments?shipmentId=<id>`，讓網頁與 App 都能精準開啟該筆訂單；舊通知沒有 resource id 時仍會安全導向集運列表。 |

## Android 管理端 APK 稽核

| 項目 | 結果 |
|---|---|
| App package | `com.runpiggy.admin` |
| 最新可用 Android internal build | `f2b8829e-e3db-45af-a10d-2623c1ef34ef` |
| Build profile／channel | `productionInternal`／`production-internal` |
| App runtime | `0.1.0` |
| 最新管理端 OTA | V330 group `7ad95b8a-b7dc-450b-9893-29828f2ae812`，正式 API、`production-internal` branch |
| APK 下載來源 | `https://expo.dev/artifacts/eas/YeeHbRPHMokA9D9ZMSQQd29e0wnpkBRLNkXbBzbMzA.apk` |

本機目前沒有 `piggy-admin-mobile` 原始碼工作目錄，因而無法以未稽核的替代客戶端重建管理端 APK。上述 build 是 EAS 中可驗證的最新 `com.runpiggy.admin` internal artifact，且首次開啟會依 `production-internal` 取得已發布的最新管理端 OTA。它不會影響 Google Play 客戶端商店版。

## 驗證

| 檢查 | 結果 |
|---|---|
| V357 服務端通知安全 link Vitest | 3 項通過 |
| V170／V357 集運單 detail 與通知契約 Vitest | 5 項通過 |
| V357 行動端通知／詳情 Vitest | 2 項通過 |
| 行動端完整 Vitest | 7 檔、18 項通過 |
| 服務端／網頁 TypeScript 與 production build | 通過 |
| iOS／Android JavaScript bundle export | 通過 |

完整服務端回歸在目前工作區有既有失敗：93 個測試檔、95 項測試直接讀取不存在的 `/home/ubuntu/piggy-admin-mobile` 原始碼。本次新增與受影響的服務端／網頁／行動端測試均通過；此環境遺失不影響已驗證的 EAS 管理端 APK artifact。

## 發行判定

V357 沒有改動 iOS／Android 原生設定、bundle identifier、權限、runtime 或商店 metadata。正式 API 部署後，網頁立即生效，已安裝的 iOS／Android 客戶端可由 `production` OTA 取得集運明細與通知導頁。

目前 Apple 審查中的 iOS build 14 不包含 V357 的 UI 程式碼。V357 是純 JavaScript 與服務端資料展示更新，不需要為已安裝的 TestFlight build 14 另建 native binary；但若希望 Apple 本輪也審查這一批新增介面，則必須在 build 14 的審查結果出來後依情況建立新的 iOS binary，不能把 OTA 當成 Apple binary 的替代品。本輪不應自行撤回或中斷已送出的 build 14 審查。

## 正式發布證據

V357 已部署至 `runpiggy-api` 正式服務，Render deploy `dep-dah05q61egvs73c06l40` 為 live，且其 commit 為 `6f67f45961cc2c9f45ba24d519db750d0aa3957c`。`https://runpiggy-api.onrender.com/api/health` 與 `https://run-piggy.com/api/health` 皆回應 HTTP 200、`environment: production`；未登入請求 `/api/v1/shipments/1` 回應 HTTP 401，表示詳情仍受既有身份邊界保護。

公開 client production OTA group 為 `3a75a4f8-2396-4c80-a122-7d4edee0f535`，branch 為 `production`、runtime 為 `0.1.0`、明確使用正式 API 與 `staging=false`。Android update ID 為 `01a088de-bf4a-7447-8f9b-fd455c60e5b0`，iOS update ID 為 `01a088de-bf4a-78c6-88b5-5499db78e014`。本次沒有建立 Android 商店 binary、沒有建立新的 iOS binary，且沒有變更或中斷 Apple build 14 的審查狀態。

在發布後的通知生產端稽核中，補齊管理端批次集運狀態更新通知的 `shipmentId`；這讓狀態異動通知與建立／付款通知同樣直接開啟單筆詳情，而非只到集運列表。該服務端最小化修正已由 Render deploy `dep-dah09915efls73fe5vug` 發布為 live，並重新確認 `https://runpiggy-api.onrender.com/api/health` 為 HTTP 200。它只影響後續新建立的狀態通知，不需要再發布 client OTA 或新 binary。
