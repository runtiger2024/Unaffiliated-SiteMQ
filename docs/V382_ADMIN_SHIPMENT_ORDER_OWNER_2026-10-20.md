# V382 管理端集運單下單會員辨識

**日期：**2026-10-20  
**範圍：**網頁管理端、正式管理 API、Android 管理端  
**狀態：**已完成開發與驗證，尚未部署／發布 OTA

## 問題確認

集運單詳情原本主要呈現收件人姓名、電話與地址。收件人可以是會員的家人、公司或客戶，因此不能用收件人資料推斷實際下單會員；管理人員在詳情內無法可靠辨識是哪一個會員帳戶建立訂單。

另有資料契約不一致：管理 API 的清單資料慣用 `userMemberNo`、`userName`、`userEmail`，而個別畫面有時會讀取 `memberNo`。這會使某些管理端詳情出現空白或只能看到不完整資料。

## 修復內容

### 正式管理 API

- 新增 `server/services/adminShipmentOwner.ts`，將下單會員資料正規化為單一 `orderOwner`，並同步回傳相容欄位：`memberNo`、`userMemberNo`、`userName`、`userEmail`。
- `admin.shipments.getById` 以 `shipment.userId` 查詢實際會員資料，不從收件人欄位推測。
- `admin.shipments.getByIds` 以批次會員查詢組裝同一份欄位契約，避免列印／批量詳情與單筆詳情不一致。
- 共用 `getUsersByIds` 補齊 Email 選取欄位；僅受已授權的管理端程序使用。

### 網頁管理端

集運單詳情新增獨立的「下單會員」區塊，顯示：

- 會員編號
- 會員姓名
- 會員 Email

收件人資訊維持在獨立區塊，並明確說明其可與下單會員不同。

### Android 管理端

- 新增 `src/admin/shipmentOwner.ts`，相容處理 `memberNo`／`userMemberNo` 等 API 欄位別名。
- 集運詳情新增淡藍色「下單會員」工作卡，顯示會員編號、姓名與 Email。
- 清單和單筆詳情都先做欄位正規化，再顯示或列印作業資料。

## 資料與相容性

- 不新增、不修改會員或集運單資料表；不需資料庫 migration。
- 現有集運單會以其既有 `shipments.userId` 查詢會員資料後顯示。
- 若歷史資料的會員已刪除或資料缺漏，畫面安全顯示「未設定」，不會以收件人資料冒充會員。
- 不變更客戶端 iOS／Android App、付款、集運狀態或集運日流水規則。

## 驗證

- V382 專屬及 V210 管理集運詳情回歸：**2 檔／7 項通過**。
- 網站 TypeScript、production build、`git diff --check`：通過。
- Android 管理端 TypeScript、`git diff --check`：通過。
- Android 管理端以正式 API 與 `staging=false` 匯出 Android Hermes bundle：通過。
- 網站全套歷史測試含若干既有、與本次未變更 OAuth／舊行動流程相關的靜態斷言失敗；本次受影響的 V210 與 V382 測試已全部通過。

## 發布範圍與待確認事項

要讓網頁管理端與 Android 管理端都取得此修正，需要：

1. 部署 Render 正式網站／API。
2. 發布 Android 管理端 `production-internal` OTA，固定使用正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`。

此項修正不需要客戶端 iOS／Android OTA，不需要建立 APK、Google Play 或 App Store 新 binary。

## 正式發布紀錄

**發布時間：**2026-10-20 21:25–21:28（Asia/Taipei）

- Render 服務 `runpiggy-api` 採 Git main 自動部署；V382 commit `5afc97b4` 對應 deploy `dep-dbbmmv7lk1mc73dvqp1g` 已為 `live`。因服務啟用 commit 自動部署，沒有重複手動觸發部署。
- 正式健康核對：`https://run-piggy.com/`、`/dashboard` 均回應 HTTP 200，`https://runpiggy-api.onrender.com/api/health` 回應 production `ok`。Render 啟動日誌顯示服務成功啟動，未見 V382 相關錯誤。
- Android 管理端 `production-internal` OTA 已發布：group `4c6d6be0-df7c-4125-95bb-22bad4fef5b7`、Android update `01a1597f-1f24-78ac-8298-0cf74eefc2c1`、runtime `0.1.0`、branch／channel `production-internal`、非 rollback。
- OTA 發布明確使用正式 API `https://runpiggy-api.onrender.com` 與 `EXPO_PUBLIC_STAGING_MODE=false`；唯讀核對確認 production-internal channel 為 Active，最新群組即為 V382。
- 未發布客戶端 iOS／Android OTA，未建立或送出 Google Play／App Store binary，未變更資料庫。

## 驗收建議

Android 管理端完全關閉後重開兩次，登入後前往「集運單管理」任選一筆集運單開啟詳情。應同時看到「下單會員」和「收件人資訊」兩個獨立區塊；前者須顯示建立訂單會員的 RP 編號、姓名與 Email，後者仍只顯示實際收件資料。
