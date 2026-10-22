# V384 小跑豬系統出貨狀態與功能對等性整合稽核報告

- **稽核日期：**2026-10-22
- **稽核性質：**原始碼唯讀整合稽核
- **稽核範圍：**
  - 網站／後端：`/home/ubuntu/piggy-code-review`
  - 會員原生 App（同一 Expo 程式供 iOS／Android）：`/home/ubuntu/piggy-mobile-full`
  - Android 管理端：`/home/ubuntu/piggy-admin-mobile`
- **本次動作：**僅整合七份既有唯讀稽核結果與抽樣核對關鍵檔案；**未修改程式碼、未部署、未連線生產、未讀取或輸出任何秘密**。
- **判讀界線：**本報告以目前工作目錄原始碼為準，不等同已發布的 Render 服務、App Store／Google Play binary、Expo OTA revision 或生產資料庫內容。

---

## 1. 執行摘要

### 1.1 App「沒有顯示運送狀態」是否存在？

**以目前原始碼判定：不存在「狀態欄位在 API 資料鏈遺失」的問題；但存在足以讓使用者認為沒有運送進度的呈現與語意一致性問題。**

資料鏈已可追溯如下：

1. `server/db/shipments.ts:43-64` 的 `listShipmentsByUser` 使用 `db.select().from(shipments)`，沒有排除 `shipments.status`。
2. `server/appApiRoute.ts:212-216` 的 `GET /api/v1/shipments` 直接回傳該結果；`:218-227` 的詳情 bridge 呼叫 `shipmentsRouter.getById`。
3. 原生 App 的 `ShipmentSummary.status` 是必填 `string`，`normalizeAppPage` 只做 `{data}`／`items` 正規化，未移除 status：`piggy-mobile-full/src/api/client.ts:255-295`。
4. App 列表與詳情都以 `statusLabel[item.status] || item.status` 實際渲染：`app/shipments.tsx:11,27-29`、`app/shipment-detail.tsx:10,50-56`。

**最可能根因不是欄位消失，而是跨端狀態字典漂移與進度資訊不足：**

- App 對 `CUSTOMS_INSPECTION` 沒有中文映射，因此顯示內部英文碼。
- `PENDING` 在網站是「已審核」，App 卻顯示「處理中」，Android 管理端則顯示「待處理」。
- `PROCESSING` 在網站是「已裝櫃」，App／Android 管理端皆只顯示「處理中」。
- `SHIPPED` 在網站是「派送中」，App 顯示「已出貨」、Android 管理端顯示「已出庫」。
- App 只有單一狀態 pill 與「目前進度」文字，沒有網站的八階段進度列、最後更新時間或事件歷程；即使狀態存在，客戶也難以判斷目前所在節點與下一步。

> 若實機畫面是「完全空白」而不是中文文案不清／顯示英文碼，現有程式碼無法重現。首要查核應是同一筆非敏感測試資料的 `response.data.data[n].status`、已安裝 App build version 與 OTA revision，以及部署中 API payload；此類現象較符合部署版本或非預期 payload 不一致，而非本工作樹中的序列化問題。

### 1.2 整體結論

| 面向 | 結論 | 優先度 |
|---|---|---|
| 狀態資料鏈 | API list/detail、App 型別與 UI 均保有並渲染 `status`；不是欄位遺失。 | P0 驗證部署一致性；P1 修文案 |
| 狀態治理 | `shipments.status` 是自由 `varchar(32)`，管理端單筆 `updateStatus.status` 接受 `z.string()`；僅 OCEAN_EXPRESS 有局部 gate。可寫未知、跳階或倒退狀態。 | **P0** |
| 取消／退回與包裹回倉 | 客戶取消、客戶 Web 批量取消、管理端取消／退回／刪除大致會將包裹設為 `RECEIVED` 並清空 `shipmentId`；但退款、發票、硬刪除與併發安全性不足。 | **P0** |
| 轉海快包裹 | 網站已有 label、時間線位置與 `PENDING -> OCEAN_EXPRESS -> PROCESSING` 局部保護；完整狀態機、LINE 註冊、Android 管理端與 App 對等性未完成。 | **P0** |
| App 與網站功能差距 | App 物流主線已可用，但多金流支付閉環、批量取消、狀態時間線、包裹詳情日常入口、帳號密碼流程與通知偏好等仍有實際缺口。 | P0～P2 |
| 錢包 | `walletEnabled` 的 fail-closed gate 是刻意營運控制，不是單純漏做；不可直接硬開。 | 不宜立即變更 |

---

## 2. 證據、現況與已知測試界線

### 2.1 狀態與 API 資料鏈證據

- 網站共用集運狀態、八階段順序與 customer label 位於 `client/src/lib/statusMaps.ts:22-44`；其中含十個合法顯示狀態與 `CUSTOMS_INSPECTION`。
- 後端客戶訊息與標籤位於 `server/routers/admin/shared.ts:7-31`。`OCEAN_EXPRESS` 的既有文案為「您的集運單已轉入海快包裹作業，正在等待裝櫃安排」。
- 原生 App 列表與詳情各自硬編碼一份不完整 map：`piggy-mobile-full/app/shipments.tsx:11`、`app/shipment-detail.tsx:10`；`src/lib/statusLabels.ts` 沒有可共用的 shipment status map。
- Android 管理端 `src/admin/labels.ts:1-8` 以通用表維護，缺少 `CUSTOMS_INSPECTION`；`app/admin/shipments.tsx:13-15` 的可選狀態含後端非正式 `PAID`、`ARRIVED`，卻缺少 `CUSTOMS_INSPECTION`、`SHIPPED`、`RETURNED`。
- App list/detail API 路徑為 `GET /api/v1/shipments` 與 `GET /api/v1/shipments/:id`：`server/appApiRoute.ts:212-227`。`ShipmentSummary.status` 為必要欄位：`piggy-mobile-full/src/api/client.ts:261-295`。

### 2.2 取消／退回／包裹回倉證據

- 客戶單筆取消僅允許 `AWAITING_REVIEW`、`PENDING_PAYMENT`、`PENDING`，後續將 shipment 更新為 `CANCELLED`，並逐包裹更新為 `{ shipmentId: null, status: "RECEIVED" }`：`server/routers/shipments.ts:782-837`。
- 客戶 Web 已有最多 50 筆的 `batchCancel`；同樣釋放包裹，但只回傳跳過數量：`server/routers/shipments.ts:887-942`。
- App API 目前僅有單筆 `DELETE /api/v1/shipments/:id`，沒有 batch-cancel endpoint：`server/appApiRoute.ts:348-360`；App UI 亦只有逐卡取消：`piggy-mobile-full/app/shipments.tsx:20,27-29`。
- 管理端 `reject` 會寫入 `RETURNED`、原因、通知，並讓包裹回 `RECEIVED`：`server/routers/admin/shipments.ts:362-424`。
- 管理端 delete／batchDelete 會處理部分狀態、釋放包裹後 `deleteShipment`：`:427-563`。這與客戶端的「取消但保留紀錄」並不對稱。
- `shipment_boxes` 沒有外鍵；`deleteShipment` 僅刪 shipment row，硬刪可留下無一般詳情路徑可查的快照孤兒：`drizzle/schema.ts:280-303`、`server/db.ts:588-590`。

### 2.3 管理狀態更新與海快證據

- `updateStatus.status` 為 `z.string().optional()`：`server/routers/admin/shipments.ts:116-147`；目前只限制：進入 `OCEAN_EXPRESS` 前須為 `PENDING`，且 `OCEAN_EXPRESS` 後只能變為 `PROCESSING` 或 `CANCELLED`。
- 批量 status endpoint 的 enum 比單筆好，但依然只有上述兩個海快關卡，未驗證完整生命週期：`:695-758`。
- `PROCESSING` 會寫入 `containerDate`，但原生 App `ShipmentDetail` 尚未宣告／消費該欄位：`server/routers/admin/shipments.ts:136-139`、`piggy-mobile-full/src/api/client.ts:274-296`。
- 單筆狀態更新在 `updateShipment` 之前先建立站內通知、嘗試 LINE：`server/routers/admin/shipments.ts:156-182`。資料更新失敗時可能有假通知；相同狀態重新儲存也可能重複通知。
- `status_ocean_express` 沒有登錄於 `LinePushEvent`、預設設定、標籤、顏色／icon，而呼叫端以 `as any` 繞過型別；此為設定／可維護性缺口，不應以 `as any` 視為完成整合。

### 2.4 既有測試與不可靠測試

- 已提供的 targeted 結果顯示：`piggy-mobile-full` 的 `v357-shipment-detail-and-notification.test.ts`、`v376-shipment-email-and-payment-visibility.test.ts` 共 **4/4 通過**；`piggy-code-review` 的 `v54-shipment-status`、`v170-app-shipment-detail-contract` 通過。
- `server/shipment-flow.test.ts` 與 `server/v19-shipment-batch.test.ts` 共 **31 tests 通過**，證實既有取消／批量刪除／包裹回倉的部分行為。
- `mobile-client-contract` 有 **7 項**因硬編碼已不存在的 `/home/ubuntu/piggy-mobile` 路徑失敗，而實際 repo 為 `/home/ubuntu/piggy-mobile-full`；這不是產品功能失敗的證據，但表示 App 契約 CI 目前失效。
- `v90-ocean-express-status.test.ts` 亦讀取舊 `/home/ubuntu/piggy-mobile/app/shipments.tsx`，在 24 項中造成 1 項失敗。此測試為字串／檔案路徑型保護，不能取代 transition matrix、API contract、通知時序或原生端到端測試。

---

## 3. 現況狀態矩陣：跨端顯示、應有客戶語意與通知

> **說明：**「iOS／Android 客戶端」指 `piggy-mobile-full` 同一 Expo 程式碼現況；不代表已安裝 binary。網站欄位以 `client/src/lib/statusMaps.ts` 為準。Android 管理端欄位同時標註標籤與可否從目前 UI 選取。`CUSTOMS_INSPECTION`、取消與退回應被視為例外／終態規則的一部分，而不是任意可跳入的自由字串。

| 狀態 code | 網站目前 | iOS／Android 客戶端目前 | Android 管理端目前 | **應有客戶文案（統一）** | **應有通知（提交成功後才發送）** |
|---|---|---|---|---|---|
| `PENDING_PAYMENT` | 待付款 | 待付款 | 待付款，可選 | **待付款** | 集運單已建立，請於付款期限內完成付款；轉帳請上傳憑證。 |
| `AWAITING_REVIEW` | 待審核 | 等待審核 | 待審核，可選 | **待審核** | 已收到付款憑證／付款資料，正在審核；如需補件將另行通知。 |
| `PENDING` | 已審核 | **處理中**（漂移） | **待處理**（漂移） | **已審核** | 集運單已審核通過，正在安排後續作業。 |
| `OCEAN_EXPRESS` | 轉海快包裹 | 轉海快包裹 | **海快運輸中**（漂移），可選 | **轉海快包裹** | 已轉入海快包裹作業，正在等待裝櫃安排。不得暗示已在海上運輸。 |
| `PROCESSING` | 已裝櫃 | **處理中**（漂移） | **處理中**（漂移），可選 | **已裝櫃** | 已裝櫃，正在運輸中；詳情應顯示裝櫃日期（若有）。 |
| `CUSTOMS_INSPECTION` | 海關查驗 | **顯示 raw code**（缺 map） | **顯示 raw code 且 UI 不可選** | **海關查驗** | 目前正在進行海關查驗，請耐心等候；如需配合將主動聯絡。 |
| `SHIPPED` | 派送中 | **已出貨**（漂移） | map 為**已出庫**且 UI 不可選 | **派送中** | 已出貨，正在派送中；若有台灣物流編號應一併顯示。 |
| `DELIVERED` | 已送達 | 已送達 | 已送達，可選 | **已送達** | 已送達，請確認收貨。 |
| `CANCELLED` | 已取消 | 已取消 | 已取消，可選 | **已取消** | 已取消；退款／積分／包裹回倉的實際處理結果須依支付與倉務規則另行明示。 |
| `RETURNED` | 已退回 | 已退回 | 有 label、**UI 不可選** | **已退回** | 已退回，詳情顯示原因與可採取的下一步；不得泛稱已退款，除非退款已成功完成。 |

### 3.1 立即可採的顯示規範

1. 在 `piggy-mobile-full/src/lib/statusLabels.ts` 建立唯一的 `SHIPMENT_STATUS_LABELS` 與 `shipmentStatusLabel()`，讓 `app/shipments.tsx`、`app/shipment-detail.tsx` 都引用它。
2. 十態均需有中文 label；未知 code 不可直接當客戶文案顯示。建議顯示「**狀態更新中**」，並只在受控診斷畫面／錯誤回報保留原始 code。
3. 正式 customer label 採上表粗體文案；後端 `SHIPMENT_STATUS_LABELS` 的 `AWAITING_REVIEW: "審核中"` 可統一為「待審核」或另列作後台用語，但跨端不可混用「等待／待／審核中」而沒有規格。
4. 將既有 `CUSTOMS_INSPECTION` 訊息中的「請耕心等候」校正為「請**耐**心等候」；這是文案修正，非資料修復。

---

## 4. 可實施的狀態機、權限與「取消／退回後已入倉」規則

### 4.1 建議的受控狀態機

```text
建立付款
PENDING_PAYMENT
  ├─（轉帳憑證送出）→ AWAITING_REVIEW
  ├─（客戶取消／受控管理取消）→ CANCELLED
  └─（線上付款確認或錢包扣款完成；需留事件）→ PENDING

AWAITING_REVIEW
  ├─（授權審核通過）→ PENDING
  ├─（付款憑證駁回；清除憑證）→ PENDING_PAYMENT
  ├─（管理退回，原因必填）→ RETURNED
  └─（客戶取消）→ CANCELLED

PENDING（已審核）
  ├─（授權倉務）→ OCEAN_EXPRESS
  ├─（受規則限制的客戶／管理取消）→ CANCELLED
  └─（管理退回，原因必填且尚未進入海快）→ RETURNED

OCEAN_EXPRESS（轉海快包裹，等待裝櫃）
  ├─（倉務記錄裝櫃日期）→ PROCESSING
  └─（僅授權管理者、理由必填、尚未裝櫃）→ CANCELLED／受控例外處理

PROCESSING（已裝櫃）
  ├─（需要查驗）→ CUSTOMS_INSPECTION
  ├─（無查驗／查驗後放行）→ SHIPPED
  └─（不得直接回 RECEIVED；改走異常／退運／退款核准流程）

CUSTOMS_INSPECTION（海關查驗）
  └─（放行）→ SHIPPED

SHIPPED（派送中） → DELIVERED（已送達）

CANCELLED、RETURNED、DELIVERED = 終態
```

**補充規則：**

- 線上付款「直接進 `PENDING`」可以是合法捷徑，但必須寫入 status event，明確記錄 payment callback／system source 與「跳過人工憑證審核」的理由；不可因缺事件而讓客服猜測。
- `PROCESSING -> SHIPPED` 可代表未經海關查驗的正常路徑；如進入 `CUSTOMS_INSPECTION`，只能在放行後前進至 `SHIPPED`。
- 一律拒絕未知 code、同一狀態無意義重送、逆向跳轉及未表列跳階；只有明確規格中的付款憑證駁回可回 `PENDING_PAYMENT`。
- `status` 不應再以任意 `z.string()` 作權威輸入。應先建立後端 domain union／enum、`assertAllowedTransition(from, to, context)` 與角色授權表，再讓 REST、tRPC、Web、Android 管理端共用。

### 4.2 權限與包裹釋放規則

| 操作 | 可執行者 | 可起始狀態 | 結果狀態 | 包裹處理 | 財務／審計必要條件 |
|---|---|---|---|---|---|
| 上傳轉帳憑證 | 本人客戶 | `PENDING_PAYMENT` 且 `TRANSFER` | `AWAITING_REVIEW` | 保持綁定 | 檔案驗證、時間、來源與提交事件。 |
| 審核通過 | 授權管理者／系統付款 callback | `AWAITING_REVIEW`（或付款確認捷徑） | `PENDING` | 保持綁定 | 記錄 actor/source；開票應走受控財務流程。 |
| 客戶取消 | 本人客戶 | `PENDING_PAYMENT`、`AWAITING_REVIEW`、`PENDING` | `CANCELLED` | 成功 reversal 後同一交易內：`shipmentId=null`、`status=RECEIVED` | 依已實際付款與付款方式退款；不得只以 `paymentProof` 或 `totalCost` 推定。 |
| 審核退回 | 授權管理者 | 建議 `AWAITING_REVIEW`；`PENDING` 僅於尚未進海快且具明確政策 | `RETURNED` | 同上，回 `RECEIVED` | 原因必填；通知載明原因；每筆留 event。 |
| 海快前作業取消 | 具倉務權限管理者 | `OCEAN_EXPRESS` 且未裝櫃 | `CANCELLED` | 視退款核准結果再回 `RECEIVED` | 理由必填、雙人／角色授權可考慮。 |
| 裝櫃後異常／退運 | 專責作業與財務核准 | `PROCESSING`、`CUSTOMS_INSPECTION`、`SHIPPED` | 另建例外／退運流程，不直接改終態 | **不得直接釋放為 `RECEIVED`** | 物流證據、退款／發票作廢或折讓、人工核准。 |
| 客戶批量取消 | 本人客戶 | 同客戶單筆取消 | 各筆獨立 `CANCELLED` | 每筆成功者回 `RECEIVED` | 1..50 ids 去重；回 `cancelled[]`、`skipped[{id, code, reason}]`。 |
| 管理端批量取消／退回 | 授權管理者 | 先預檢資格 | 各筆受控終態 | 同上 | 支援 partial mode 時必回逐筆結果；不可借用無副作用的通用 batch status 更新。 |
| 硬刪除／purge | 受控後台清除工作 | 僅無付款、無發票、未進倉務、無需保留快照的草稿／待付款資料 | 非一般流程 | 依 archive／FK 策略 | 一般客戶**永不**硬刪；需明確審計與保留政策。 |

### 4.3 將現有分散邏輯收斂成 `reverseShipment`

現況的取消、退回、管理端更新成 `CANCELLED`、delete／batchDelete 分別處理錢包、積分與包裹，且未以單一交易保障。建議建立單一 service，例如 `reverseShipment`：

1. 以 shipment id、身分、允許的 from-status、操作原因與 idempotency key 做**條件式狀態轉換**；只有一個呼叫者可取得 reversal 權利。
2. 在同一 DB transaction 內鎖定 shipment／payment／packages，寫 status event 與不可重複的 reversal ledger，處理積分、包裹釋放及 archive metadata。
3. 以 payment record 的 `paid/refunded`、付款方式與 provider refund 結果決定實際退款；不能以 `PENDING_PAYMENT`、`paymentProof` truthiness 或 `totalCost` 猜測。
4. 發票已開立時，先依財務規則作廢／折讓；外部金流退款失敗時保留「待退款／不可釋放」或明確的核准例外，而不是把所有金額直接加到錢包。
5. commit 成功後再由 outbox 發送站內／LINE 通知；通知使用 event id 去重。

這可消除下列目前高風險：

- `updateStatus(CANCELLED)` 對任何原狀態都釋放包裹並無條件退 `totalCost`、積分：`server/routers/admin/shipments.ts:218-256`。
- delete／batchDelete 對本義為未付款的 `PENDING_PAYMENT` 也可能退錢：`:427-563`。
- 線上金流取消／退回／刪除沒有原路退款、`payment.refunded` 更新或 `paymentSurcharge` 協調。
- 取消、退回、刪除與 batch 操作非單一 transaction，雙擊或競態可造成重複退款或半完成資料。
- `batchUpdateStatus(CANCELLED)` 只改 shipment status／通知，不釋放包裹或退款：`:695-758`。

---

## 5. 網站有、App 未有：實際功能缺口與交付分類

> **判讀原則：**「有 API client 方法」不等於「會員可操作的 App 功能」。下表是以目前 UI／路由為交付判定。**OTA** 指不新增 native SDK、scheme、entitlement 或 store 設定時可透過既有 Expo OTA 發布；實際仍受已上架 runtime version／channel 管理限制。**Store binary** 指需要新原生設定或 SDK 時才必要，非所有列項皆必然需要。

| 優先級 | 網站已有、App 實際缺口 | 建議範圍 | 後端／Render | DB migration | App OTA | Store binary |
|---|---|---|---|---|---|---|
| **P0** | Email／密碼登入、註冊、忘記／重設密碼、已登入變更密碼。App 現為 LINE／Google／iOS Apple OAuth；既有網站密碼會員無等值 App 流程。 | 先做產品決策：支援 Email／密碼，或正式 OAuth-only 加入既有會員安全連結／遷移與協助路徑。 | 需核對／補 App 可用 auth contract，並部署於 Render。 | 原則上否，除非帳戶連結模型不足。 | 是，表單／路由可 OTA。 | 通常否。 |
| **P0** | 集運線上付款閉環：App 建單 UI 固定 `TRANSFER`；雖型別／API 保留 WALLET、ECPAY、NEWEBPAY、SINOPAC、retry 與 handoff，UI 未提供付款方式、外部 handoff、結果頁或待付款續付。 | 依伺服器允許能力呈現方式；建立後開啟受驗證 handoff；增加 retry、結果刷新、失敗／逾期／背景恢復處理。 | 是；支付 allowlist、callback 查單、結果契約及 Render 發布。 | 視支付 audit／冪等 ledger 設計而定，建議需要。 | 是（若既有 URL scheme 可用）。 | **條件式**：若需新增 universal link／custom scheme／原生支付 SDK 設定。 |
| **P0** | App 無批量取消；Web 已有 batch cancel，App v1 REST 無 batch endpoint。 | `POST /api/v1/shipments/batch-cancel`，1..50 ids 去重、本人權限、重用 reversal service，回每筆成功／略過理由；App 加選取、全選資格、確認與部分失敗呈現。 | **是**，新 REST adapter／service 部署。 | 無條件需求，但與 reversal ledger 併入時需要。 | 是。 | 否。 |
| **P0** | App 沒有網站八階段狀態進度列，且缺 `CUSTOMS_INSPECTION` label、`containerDate` 與事件歷程。 | 先以既有 current status 做靜態階段列；後續改讀後端 status events、顯示目前／最後更新／下一步與例外態。 | 靜態版否；事件版是。 | 事件版是。 | 靜態版是；事件版也是。 | 否。 |
| **P0** | App「我的包裹」沒有日常獨立查看 `package-detail` 入口；`RECEIVED` 點擊主要用於集運勾選，詳情大多僅由通知深連結可達。 | 在每張包裹卡加入不與勾選衝突的「查看詳情」；覆蓋有／無照片、零／多分箱與各狀態路由。 | 否。 | 否。 | **是**。 | 否。 |
| **P1** | App 集運列表沒有網站的狀態篩選、跨頁／載入更多與批量取消；目前固定 page=1、limit=20。 | 補 status filter、無限捲動／分頁、重新整理及 batch cancel UI。 | batch cancel 需要；分頁／filter API 現已支援。 | 否。 | 是。 | 否。 |
| **P1** | App 集運建立缺網站的訂單備註與每個附加服務備註；App 現僅傳 selectedServices 布林值。 | 補欄位及建立／預覽契約；服務備註採受驗證結構，不以任意 JSON 信任客戶端。 | 可能需要擴充／驗證 API 後 Render。 | 視現有 `additionalServices` JSON 是否可安全承載而定。 | 是。 | 否。 |
| **P1** | App 預報缺網站單筆表單的型號、規格輸入；目前需後續待入庫編輯補填。 | 在預報／批量預報項目加入 model/spec，並對齊伺服器驗證。 | 需確認／擴充 batch contract。 | 否。 | 是。 | 否。 |
| **P1** | 通知中心缺 createdAt、分頁與完整 native route 映射；`INVOICE`、`NEWS`、`ANNOUNCEMENT`、`SYSTEM` 等連結目前可能標已讀後不導頁。 | 建立共用通知目標契約；映射 finance／public-content／notifications，支援分頁／無限載入與安全 fallback。 | 連結契約需 Render；既有資料可用。 | 否。 | 是。 | 若要處理 OS 推播 action／新 deep link 設定，條件式需要。 |
| **P1** | 網站有最近包裹／最近集運單、認領包裹與 feature-enabled 傢俱代採的首頁快捷；App 首頁只有彙總／基本操作。 | 補最近列表、查看全部、單筆導頁與快捷入口；保留 App 已有倉庫資訊／公告。 | 可能需首頁聚合 API；也可先利用既有列表。 | 否。 | 是。 | 否。 |
| **P1** | App 帳戶資料缺已登入 Email 雙次確認修改、預設地址；缺八項 Email／LINE 通知偏好與 LINE 解除綁定／綁定詳情。 | 後端統一本人驗證、偏好 schema；App 加安全確認、LINE unlink、偏好讀回。 | 是。 | 通常否；資料模型不足時才需。 | 是。 | 否。 |
| **P1** | 傢俱代購是簡化需求表，缺網站工廠、RMB 單價、後端費率／最低費用預覽、最多五張參考圖與管理備註。 | 統一資料模型與由後端回傳的權威報價預覽，不在 App 複製費率公式。 | 是。 | 可能需要媒體／欄位 migration。 | 是。 | 若選圖／上傳僅用既有能力則否；新 native media 需求才條件式。 |
| **P1** | 公開內容：App 缺新聞全文／Markdown、重要公告標示；隱私僅純文字，可能與網站靜態完整政策不同版本。 | 採同一受版控內容來源、版本／更新日與可點擊連結；新聞可進全文。 | 內容 API／來源對齊需 Render。 | 否。 | 是。 | 否。 |
| **P2** | App 財務呈現少付款日期、人類可讀支付方式、虛擬帳號／繳費碼遮罩及到期；發票少買受人、開立日、稅額、Email 驗證提醒、折讓與統計。 | 先核對 API 權限欄位再補 UI；敏感支付資料遮罩。 | 可能需擴 API。 | 否。 | 是。 | 否。 |
| **P2** | 推薦少被推薦好友、獎勵類型／筆數／每票規則；已有介紹人仍可輸入推薦碼。 | 補明細與資格控制，已綁介紹人時隱藏／停用輸入。 | 可能需既有 endpoint 擴欄。 | 否。 | 是。 | 否。 |
| **P2** | App 筆記社群少固定分類／搜尋／分頁、封面圖、Markdown、瀏覽數、分享。 | 以探索功能分批補齊，不阻斷核心物流。 | 可能需要搜尋／統計 API。 | 視搜尋／內容模型。 | 是。 | 否。 |

### 5.1 反向差異與刻意保留事項

- App 集運詳情已能顯示商品連結、商品／入庫照片、偏遠配送與企業發票資料；網站集運詳情未完全對齊，應另列 Web parity 工作，不應刪除 App 現有能力。
- App 錢包、錢包儲值與入口受 `ClientFeatureGate feature="walletEnabled"` 完整保護，並在 API 失敗時 fail closed：`piggy-mobile-full/src/features/clientFeatureFlags.tsx:9-81`。這是營運存取控制，不是單純漏做。
- 付款紀錄、電子發票與集運企業統編**不受** `walletEnabled` gate 控制；不能把 App 集運金流缺口誤判成「旗標隱藏」。
- App 已有裝置 session 撤銷與 App 內刪帳等網站未必具同等 UI 的能力；功能對等不應退化這些既有安全能力。

---

## 6. 三個發布批次實作路線圖

### 批次 A：V384-A — 可見性、語意一致性與低風險 App 修正

**目標：**先消除「看似沒有運送進度」與明顯跨端誤解，不改變金流或狀態轉換的商業副作用。

| 項目 | 內容 | 發布方式 |
|---|---|---|
| 單一 App 狀態字典 | 新增 `SHIPMENT_STATUS_LABELS`／`shipmentStatusLabel`；十態齊全，取代列表與詳情的兩份 local map；未知值以「狀態更新中」安全 fallback。 | **純 OTA 可行**（會員 App TS/UI）。 |
| App 靜態階段進度列 | 依目前 status 顯示與網站一致的八階段、`CANCELLED`／`RETURNED` 例外訊息；不偽稱為真實事件歷程。 | **純 OTA 可行**。 |
| App 包裹詳情入口 | 在 packages list 增加明確「查看詳情」，不破壞入庫包裹選取集運。 | **純 OTA 可行**。 |
| 通知 native mapping | 補 finance-records、public-content、notifications fallback，未映射時顯示明確提示／停留通知中心；集中安全驗證。 | **純 OTA 可行**；若新增 OS action URL／scheme 設定，需轉批次 C binary。 |
| Android 管理端文案與選項防呆 | 修正 OCEAN／PROCESSING／SHIPPED label，移除 `PAID`、`ARRIVED` 等非法集運選項；加入正確狀態的可見性，但暫不讓 UI 繞過後端。 | 既有 Expo Updates／runtime 相容時 **OTA**；否則需 **Android binary**。 |
| CI 修復 | 將舊 `/home/ubuntu/piggy-mobile` 測試路徑改為 repo-relative 或 `piggy-mobile-full`；新增十態 label 與 `CUSTOMS_INSPECTION` list/detail 測試。 | 原始碼／CI；無資料庫、無 Render 必要。 |

**本批次不做：**不硬開 `walletEnabled`、不改退款規則、不把靜態階段列宣稱為事件時間線、不以 UI 修正取代後端狀態機。

### 批次 B：V384-B — 後端狀態機、取消／退回與付款安全收斂

**目標：**讓所有單筆、批量、REST、tRPC、Web、Android 管理端走同一轉換與 reversal 規則，先停止新增不一致資料。

| 項目 | 內容 | 發布方式 |
|---|---|---|
| 共享 domain 狀態 contract | 在 server/shared 定義受控 status union、label、terminal、transition matrix、角色權限、訊息與 `assertAllowedTransition`；移除權威路徑的任意 `z.string()`。 | **需 Render**（後端）；Web／管理 UI 如有改動也需其部署。**無 DB migration 的最小版可先上。** |
| 專用取消／退回 service | 建立 `reverseShipment`：條件式轉換、一次性 reversal、包裹釋放、積分／支付／發票 gate、逐筆 batch 結果。禁止通用 update/batch update 任意寫 `CANCELLED`。 | **需 Render；建議 DB migration** 新增 reversal／idempotency ledger，以安全處理競態與重播。 |
| App 批量取消 | 新增受 JWT user-bound 的 REST endpoint 與選取 UI；回 `cancelled[]`、`skipped[]` 的 reason code。 | 後端 **Render** + 會員 App **OTA**。 |
| 支付閉環第一階段 | App 依 server capability 顯示支付方式，建單後安全 handoff；待付款加入 retry、轉帳憑證、刷新；不信任 URL callback。 | 後端 **Render**；App **OTA**。若 URL scheme／universal link 未配置，遞延到 **Store binary**。 |
| 管理端保護 | 批量先預檢 eligible／ineligible，提交回逐筆結果；`containerDate` 只在合法進入 `PROCESSING` 時寫入。 | **Render** + Web／管理 App OTA 或 binary 視分發。 |
| Excel 與 LINE 補齊 | 匯出 map 補 `OCEAN_EXPRESS`／`CUSTOMS_INSPECTION`；將 `status_ocean_express` 完整登錄 LINE 事件、設定、模板、顏色／icon。 | **Render**；無 migration。 |

**資料庫 migration 說明：**若只做 label／transition validation 可以沒有 migration；但要達到「並發取消恰一筆 reversal、可稽核退款、不可重複外部退款」的驗收，reversal/idempotency ledger 應視為本批次必需 migration，而非選配。

### 批次 C：V384-C — 可稽核事件時間線、通知 outbox 與跨端完整對等

**目標：**把目前依「現在 status」推導的視覺階段，升級為可回答「何時、由誰、因何轉換」的可信歷程。

| 項目 | 內容 | 發布方式 |
|---|---|---|
| `shipment_status_events` | 新增 `shipmentId`、`fromStatus`、`toStatus`、`occurredAt`、`actorId/role`、`source`、`reason`、`customerMessage`、`metadata`、`batchId` 與索引；每次有效轉換同 transaction 寫入。 | **需要 DB migration + Render**。 |
| notification outbox | commit 後建立站內／LINE job，以 event id 去重、重試、保存 template version、發送／失敗結果與 `userId`。 | **建議 DB migration + Render**。 |
| API／App 真實 timeline | list 回 current status/label/step/updatedAt；detail 回 events、`containerDate`、物流資訊。Web／iOS／Android 以同 contract 畫事件時間、下一步與例外訊息。 | **Render + App OTA**；Web 需部署。 |
| Archive／purge 治理 | 管理端 delete 改為封存／隱藏；必要 purge 須先確認 payment、invoice、shipment_boxes 依賴並維護可稽核保留策略。 | **migration + Render**。 |
| 支付回跳強化 | 以註冊 HTTPS universal/app link、state／nonce、伺服器查單與背景恢復完成支付確認。 | App UI 可 OTA；**若需要新增 URL scheme、associated domains、原生 SDK／intent filter，需 Store binary**。 |
| 完整 parity | 補多金流儲值、儲值統編、財務呈現、帳號密碼決策、通知偏好、傢俱報價、新聞／隱私單一來源等後續 P1/P2。 | 依各功能：Render、OTA，schema／native 設定條件式。 |

---

## 7. 主要風險

### 7.1 高風險

1. **任意／跳階狀態寫入。** `shipments.status` 是無 DB enum 約束的 `varchar(32)`，單筆管理 API 接受任意字串。可讓未付款或未審核集運單被標為 `DELIVERED`，甚至觸發送達推薦積分等副作用。
2. **錯誤退款與帳務不一致。** 現有管理取消、delete／batchDelete 在部分路徑直接以 `totalCost` 加入錢包，未可靠判斷付款是否完成；線上金流沒有原路退款、payment refunded 狀態或 `paymentSurcharge` 一致處理。
3. **發票與硬刪資料追溯中斷。** 付款 callback／審核可能開發票，但 cancel／reject／delete 未先作廢／折讓；硬刪 shipment 亦讓無 FK 的 `shipment_boxes` 成為孤兒。
4. **競態與部分成功。** 取消、退回、delete、狀態更新、錢包／積分與包裹釋放不在單一 transaction；雙擊、單筆與批量並行可能重複退款或半完成。批量回應又只給 skipped count，缺 id／原因。
5. **通知早於資料提交。** `updateStatus` 先通知、後更新資料；失敗或重送可造成假／重複「轉海快」通知。
6. **Android 管理端可寫非正式狀態。** UI 選項有 `PAID`、`ARRIVED`，在單筆 `z.string()` 路徑可能被持久化；客戶端會 raw code 或無法正常處理。

### 7.2 中高風險

1. **客戶誤解運輸狀態。** 「處理中」「海快運輸中」把已審核、等待裝櫃、已裝櫃等不同作業混為一談；`CUSTOMS_INSPECTION` 露出英文碼。
2. **LINE 海快事件未正式註冊。** `as any` 掩蓋型別缺口，無法以完整設定／模板正常管理，也使 audit log 的 user 追溯不完整。
3. **沒有事件歷程。** 泛用 `activity_logs` 不保存一致的 from/to、發生時間、角色、理由、批次結果或通知結果；客服與客戶無法可靠核對物流進度。
4. **App／Web／Server notification route 漂移。** service fallback 有 finance／public-content，但原生 resolver 沒有這些分支；不可解析通知先 mark read 後無導頁。底部紅點亦可能在進入通知頁即清零而非按全量未讀同步。
5. **部署版本落差。** 靜態原始碼的 status data chain 正確，不保證生產 API、App binary 與 OTA 使用同一 contract。

---

## 8. 回歸測試、驗收條件與上線前核對

### 8.1 必做測試矩陣

| 類別 | 最低測試內容 | 通過條件 |
|---|---|---|
| 十態 API contract | 對十個合法 shipment status 分別驗證 `/api/v1/shipments` 與 `/:id`。 | 每一筆都有原始 `status`，list/detail 一致；未知值被後端拒絕而非寫入。 |
| Cross-client labels | Web、會員 App、Android 管理端讀同一 contract／測試 fixture。 | 上表十態均符合規格；`CUSTOMS_INSPECTION` 不露 raw code；OCEAN 不稱「海快運輸中」。 |
| Transition matrix | 逐一測正向、付款捷徑、憑證退件、取消、退回、海關路徑、終態與非法跳階。 | 未列轉換回 4xx／可診斷 reason；終態不可被重開；同狀態不重發通知。 |
| 權限 | 本人／他人／客服／審核／倉務／財務角色。 | 僅授權角色可轉換；客戶無法取消他人或裝櫃後貨件。 |
| 取消／退款 | `PENDING_PAYMENT`、轉帳、錢包、各線上金流、points、payment surcharge、已開票與未開票。 | 無付款不憑空退款；已付款走正確 reversals；發票先完成規則；錢包與 provider 可核對。 |
| 競態／冪等 | 雙擊取消、單筆與 batch 同時、callback 重播、網路逾時重試。 | 恰一筆成功 reversal／event／通知；其餘得到可識別 idempotent 結果。 |
| 批量 | 1、50、超限、重複 id、部分不符合、部分外部退款失敗。 | 預檢與提交皆回逐筆 `updated/cancelled/skipped[{id, reason}]`；策略明確為 atomic 或可恢復 partial。 |
| 通知 outbox | DB 更新失敗、發送失敗、重試、相同 event、LINE ocean event。 | 未 commit 不通知；commit 後最多一次客戶語意通知；有送達／失敗稽核。 |
| 原生 App E2E | list/detail、深連結、timeline、package-detail、batch cancel、付款回跳、背景恢復。 | 正確導頁與刷新；惡意 external／`//`／非法 ID URL 被拒絕。 |
| 部署驗證 | 專用非敏感測試帳戶覆蓋十態。 | 對照 API response、網站、iOS／Android build version 與 OTA revision；記錄結果但不包含帳密／金流秘密。 |

### 8.2 發布驗收條件

1. **顯示驗收：**App list/detail、Web、Android 管理端對十態的客戶 label 全數符合第 3 節；unknown 不外露內部 code。
2. **流程驗收：**只有第 4 節 transition matrix 的合法轉換可成功，並有角色與理由驗證。
3. **包裹驗收：**合法 cancel／return 成功後，對應每個包裹皆為 `RECEIVED`、`shipmentId=null`，且在 App packages list 可重新選擇建立集運；裝櫃後禁止直接回倉。
4. **金流驗收：**各付款方式、點數、手續費、發票與退款結果可逐筆調和；任何外部退款不確定狀態不可宣稱已退款。
5. **通知驗收：**通知只在資料成功提交後產生，含可用 deep link；通知失敗可重試且不重複客戶語意。
6. **稽核驗收：**每次有效狀態變更有 from/to、時間、actor/source、理由、批次 id（如有）與可追查通知結果。
7. **CI 驗收：**更新舊 mobile repo path；將 label／轉換／支付／批量／通知／Android options 測試加入可執行 CI，不再以靜態字串檢查作唯一保護。

---

## 9. 不應立即更動的功能與做法

1. **不要在 App 本地硬開 `walletEnabled`。** 它在離線、舊快取與 clientFeatures API 失敗時刻意 fail closed；後端權限也必須持續判斷。
2. **不要為了「兩端對稱」而讓客戶端實作物理 hard delete。** 客戶端的「刪除」應定義為取消／隱藏並保留 shipment、payment、invoice、box snapshot 與 audit；一般客戶不可 hard delete。
3. **不要把 `updateStatus(CANCELLED)` 或 `batchUpdateStatus(CANCELLED)` 當成通用取消入口。** 應改由具 reversal 語意的專用 API／service 處理。
4. **不要從 `PROCESSING`、`CUSTOMS_INSPECTION`、`SHIPPED` 或 `DELIVERED` 直接釋放包裹為 `RECEIVED`。** 此類情況需退運、異常、退款核准等受控流程與物流證據。
5. **不要刪除或重用 shipmentNo／shipmentBoxNo。** 既有號碼與快照應保留以維持追溯性；先建立 archive／FK／保留策略再處理歷史孤兒。
6. **不要只信任 App payment handoff URL、deep link query 或畫面回跳判定付款成功。** 付款金額、幣別、交易識別與本人歸屬必須由伺服器簽章 webhook／查單結果確認。
7. **不要把靜態狀態階段列包裝為實際物流歷程。** 在 `shipment_status_events` 上線前，只能稱為「目前流程階段」；不可捏造每一步時間。
8. **不要靜默批次正規化歷史 `PAID`、`ARRIVED` 或未知 code。** 先做只讀盤點、取得核准、建立具稽核的修復程序與 rollback 計畫。

---

## 10. 建議的最小下一步

1. 以一筆非敏感測試集運單，在已部署 API 與已安裝 iOS／Android App 比對 `status`、build version、OTA revision，先區分「工作樹問題」與「部署版本問題」。
2. 排入批次 A：App 十態共用 map、`CUSTOMS_INSPECTION`、統一文案、靜態進度列、包裹詳情入口、通知 target mapping，以及修復舊測試路徑。
3. 在批次 B 開始前完成取消／退款／開票／硬刪的產品政策簽核；未簽核前不要擴大 batch delete 或直接開放 Android 管理端任意狀態選項。
4. 以共享 transition contract 和 `reverseShipment` 取代分散的 status／refund 邏輯，並將多金流／批量取消按該 contract 實作。
5. 最後以批次 C 的 event + outbox + archive 改造，把「可見狀態」提升為「可稽核、可客服說明、可跨端一致」的物流生命週期。

---

## 11. 稽核聲明

本文件為整合性技術稽核結論，基於指定工作目錄及七份唯讀稽核結果。**本次未修改任何應用程式、資料庫 schema、測試、設定或文件以外的檔案；未進行 Render／App Store／Google Play／OTA 部署；未使用生產帳號、未讀取及未輸出秘密、銀行帳號、token 或客戶個資。**
