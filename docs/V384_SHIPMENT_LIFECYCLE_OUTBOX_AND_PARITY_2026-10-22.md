# V384 集運生命週期、通知 Outbox 與跨端對等實作紀錄

**日期：** 2026-10-22  
**範圍：** 網站／API、iOS／Android 公開客戶端、Android 管理端  
**發布狀態：** 已完成正式部署與 OTA 發布；未建立或提交任何商店 binary。正式通知 outbox 的外部重試排程尚未由本次工作建立。

## 目標與邊界

V384 依既有跨端稽核與使用者授權，完成下列三個工作流：

- **V384-A：** 統一集運狀態中文、公開 App 進度線、通知導頁、包裹詳情入口、篩選與分頁，以及 Android 管理端受控的狀態操作。
- **V384-B：** 將集運單「刪除」重構為保留稽核紀錄的取消／退回；批量操作逐筆回傳結果；符合安全條件時才把包裹釋放回「已入倉」。
- **V384-C：** 建立集運狀態事件時間軸、可靠通知 outbox、完整海快狀態機與外部排程處理入口。

本次沒有變動 LINE、Google 或 Apple 登入；沒有建立新的 Google Play／App Store binary；也沒有主動建立任何雲端排程或付費資源。

## 統一狀態規格

後端 `server/services/shipmentLifecycle.ts` 成為 V384 的單一規格來源。集運單共有 10 個可顯示狀態：

| 代碼 | 統一中文 | 說明 |
| --- | --- | --- |
| `PENDING_PAYMENT` | 待付款 | 集運單已建立，等待付款 |
| `AWAITING_REVIEW` | 付款審核中 | 已收到付款憑證，等待核款 |
| `PENDING` | 已審核，待安排 | 審核通過，等待作業安排 |
| `OCEAN_EXPRESS` | 已轉海快，待裝櫃 | 已轉海快包裹作業，等待裝櫃 |
| `PROCESSING` | 已裝櫃，海運運輸中 | 已裝櫃並進入海運 |
| `CUSTOMS_INSPECTION` | 海關查驗中 | 海關查驗處理中 |
| `SHIPPED` | 台灣派送中 | 已進入台灣派送流程 |
| `DELIVERED` | 已送達 | 已完成配送 |
| `CANCELLED` | 已取消，包裹已退回入倉 | 取消成功，包裹可重新集運 |
| `RETURNED` | 審核退回，包裹已退回入倉 | 管理端退回成功，包裹可重新集運 |

合法轉換由後端強制管制：付款與審核階段進入已審核待安排；已審核後可轉海快或直接進入作業；海快後進入裝櫃／海運；海運與海關查驗只能往派送完成；已取消、已退回與已送達為終態。Android 管理端僅顯示後端允許的下一步操作，不再提供任意跳轉狀態的選項。

## V384-A：會員端與管理端可讀性

### 網站與公開 App

- 網站與公開 App 共用統一的中文狀態標籤、輔助說明和進度呈現。
- 公開 App 的集運清單新增狀態篩選、分頁與載入／空狀態處理。
- 公開 App 集運詳情新增階段進度線、目前狀態說明、狀態事件紀錄、包裹明細與包裹詳情入口。
- 通知中心依通知資料導向對應集運詳情或包裹詳情；沒有可用目標時維持安全的通知列表體驗。

### Android 管理端

- 管理端共用後端同一套 10 狀態中文與轉換矩陣。
- 集運詳情只提供合法下一步，避免人工操作跨越付款、海快、裝櫃、海關或派送的必要流程。
- 批量取消顯示每筆成功／略過結果，便於倉庫或客服追查。

## V384-B：安全取消、退回與批量操作

### 「刪除」改為稽核式取消

會員端與管理端不再把集運單永久刪除。原本的刪除語意改為：

1. 保存集運單與操作原因；
2. 寫入集運狀態事件；
3. 符合條件時把關聯包裹釋放為 `RECEIVED`（已入倉）；
4. 包裹重新出現在包裹管理，可再次加入新的集運單；
5. 回傳逐筆處理結果，而非在批量流程中靜默失敗。

為避免舊端點誤觸發資料遺失，管理端保留舊 `delete`／`batchDelete` API 名稱作相容處理，但會明確拒絕永久刪除。新 UI 改為使用必填原因的受控取消／批量取消。

### 直接取消／退回的阻擋規則

下列任一情況，系統拒絕直接取消或退回，並提示須由客服後續處理：

- 已裝櫃、海運中、海關查驗中、派送中或已送達；
- 已存在裝櫃／裝貨日期；
- 已開立發票或有發票折讓流程；
- 已付款、付款憑證已上傳，或付款正在／已完成審核。

此規則由同一個 `cancellationBlockReason` guard 同時套用於會員取消與管理端退回；避免「有付款憑證但狀態欄尚未更新」的競態漏洞。

## V384-C：事件稽核、Outbox 與海快工作流

### 集運狀態事件

新增 `shipment_status_events`，保存：集運單、會員、前一狀態、新狀態、來源、操作人、原因、必要中繼資料與建立時間。事件以集運單／時間及會員／時間建立索引，供會員時間線、管理端追查與日後客服稽核使用。

`buildShipmentTimeline` 會把既有事件與現況組合為可供 App 顯示的階段時間線；不會從使用者端輸入推測未發生事件。

### 可靠通知 Outbox

新增 `notification_outbox`，以通知 ID 作唯一去重，保存派送所需資料、可用時間、鎖定時間、嘗試次數、成功時間與最後錯誤。管理端狀態異動與系統通知會先寫入資料庫 outbox，再由派送器取得鎖定、發送、成功標記或安排重試；因此短暫外部通知失敗不會直接遺失應送的通知。

### 外部排程入口

`POST /api/scheduled/notification-outbox` 為外部排程專用端點。它以設定的授權資訊做常數時間比較，未授權一律拒絕；每次執行會進行既有維護及受上限控制的 outbox 派送。常駐 `setInterval` scheduler 已移除，避免多實例環境重複執行。

部署後若需要可靠重試，必須由已授權的外部排程以受保護方式呼叫該端點。V384 沒有自行新增雲端 cron 資源；若現有部署沒有排程機制，須由管理者另行決定並授權設定方式。

## 資料庫與正式部署影響

新增的 migration 為純新增、可重複驗證的結構：

- `drizzle/0023_wild_riptide.sql`：`shipment_status_events` 及兩個查詢索引。
- `drizzle/0024_aromatic_scourge.sql`：`notification_outbox`、派送／會員查詢索引與通知唯一索引。

`ensureProductionShipmentLifecycleSchema` 僅在正式、非 staging 服務啟動時執行；在單一交易內使用 `IF NOT EXISTS` 驗證或建立上述資料表與索引。它不回填、不改寫歷史集運狀態、付款、發票或通知資料；資料庫不可用或結構無法驗證時會停止服務啟動，而非帶著未知 schema 接流量。

因此，**Render 正式部署即會觸發此 additive schema ensure**。這是影響正式資料庫的不可逆動作，須先取得明確部署授權。

## 驗證結果

### 網站／API

- V384 相關與相依回歸：7 檔、43 項全數通過。
  - `shipment-flow`、`v19-shipment-batch`、`v90-ocean-express-status`、`v98-admin-mobile-warehouse-operability`、`v357-notification-deeplink`、`v384-shipment-lifecycle`、`v384-notification-outbox`。
- `v384-startup-schema` 通過，覆蓋 production schema ensure 的安全限制。
- TypeScript `tsc --noEmit`、production build 與 `git diff --check` 通過。
- 完整網站測試基線：277 個測試檔中 208 通過、67 失敗、2 跳過；1,685 項中 1,602 通過、81 失敗、2 跳過。所有 V384 相關測試均通過。失敗主因為既有測試仍引用已不存在的歷史行動端目錄、舊視覺 token、過期錢包開關或舊的永久刪除行為預期；本次沒有用掩蓋方式修改無關的歷史失敗。

### 公開 iOS／Android 客戶端

- 完整 Vitest：21 檔、61 項通過。
- TypeScript 與 `git diff --check` 通過。
- `app.json` 已確認為公開版本 `0.1.1`，runtime policy 為 `appVersion`。
- 以正式 API 與非 staging 設定匯出 runtime `0.1.1` 的 iOS／Android Hermes bundle 通過；先前相同 V384 程式來源也已完成 runtime `0.1.0` 的雙平台 bundle 驗證，以維護既有商店版相容性。

### Android 管理端

- Node 回歸：2 項通過。
- TypeScript 與 `git diff --check` 通過。
- `app.json` 已確認為版本 `0.1.0`，runtime policy 為 `appVersion`。
- 以正式 API 與非 staging 設定匯出 Android Hermes bundle 通過。

## 正式發布紀錄

使用者於 2026-10-22 明確確認後，V384 已完成下列正式動作：

1. **正式服務部署：** Render 自動部署 commit `45616df86e74c247c115469c8e852ea2cc5cb85b`，部署 `dep-dbcppt7avr4c73ct5ug0` 為 `live`。啟動日誌確認 V384 schema 已驗證；唯讀 SQL 確認 `shipment_status_events`、`notification_outbox` 兩張資料表及其 7 個索引均存在。正式網站首頁、Dashboard 和 API health 均回應 HTTP 200。
2. **公開 client production OTA（runtime 0.1.0）：** group `c89983c3-3bd8-4d57-bfa5-924b12ba3a83`，Android update `01a16229-0132-7e39-bea9-65b36a6a21f9`，iOS update `01a16229-0132-7e7e-ab8c-ef8bf2c1b18a`。
3. **公開 client production OTA（runtime 0.1.1）：** group `a28353d8-ebf8-4df0-90a2-1532f33c8b96`，Android update `01a1622b-2872-73c3-ab25-f1d56cb8922c`，iOS update `01a1622b-2872-7157-8f2e-49300a810476`。
4. **Android 管理端 production-internal OTA：** group `8e7249ee-fca3-46d2-89b4-cc6a47e5607e`，Android update `01a1622d-02c0-7e92-bc3d-7b39627ae115`，runtime `0.1.0`。

三組更新均經遠端唯讀核對為正確 channel／branch、正確 runtime、指定平台，且 `isRollBackToEmbedded=false`。所有 bundle 均以正式 API 及 `staging=false` 建立；公開 client 的 production channel 和管理端的 production-internal channel 都是 Active。沒有建立、上傳或提交新的 Google Play／App Store binary，也沒有變更登入資料或授權憑證。

未授權的 `POST /api/scheduled/notification-outbox` 已實測回覆 HTTP 403。V384 未自行建立或調整雲端 cron；若要讓短暫失敗的通知在無即時派送後持續自動重試，仍需由管理者另行確認既有外部排程的安全呼叫設定，或另行授權建立排程資源。
