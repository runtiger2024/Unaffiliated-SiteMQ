# V385 已入庫包裹商品照片補交回歸修復紀錄

**日期：** 2026-10-22  
**範圍：** iOS／Android 公開客戶端的已入庫包裹補件頁  
**發布狀態：** 已完成公開 client 雙 runtime iOS／Android production OTA；未部署後端，未建立商店 binary。

## 使用者回報與根因

使用者回報在「已入庫」包裹的「補交商品連結／照片」頁面無法上傳商品照片。

根因已由程式與獨立稽核確認：`app/package-edit.tsx` 雖接受 `RECEIVED`（已入庫）包裹、保留商品連結欄位與安全儲存分支，但照片欄位被 `!isReceived` 條件包住。故已入庫時 `ProductPhotoPicker` 根本不會渲染，使用者看不到也無法按下「選擇商品照片」，不會發出任何上傳請求。

此行為與頁面「已入庫包裹可補交照片與商品連結」文案矛盾，也使沒有既有照片的已入庫包裹無法滿足既有的至少一張照片保存規則。

## 修復內容

- 移除已入庫狀態對商品照片欄位的錯誤隱藏條件。
- `PENDING`、`PENDING_INFO`、`RECEIVED` 三種可編輯狀態均會渲染既有 `ProductPhotoPicker`。
- 已入庫包裹仍只能經既有 API 更新 `productUrl` 與 `productImages`；不可修改物流單號、商品名稱、數量、倉庫資料、所有權或已加入集運單的資料。
- 不更改待補充資訊的「商品照片或連結擇一」規則；已入庫包裹維持既有「至少保留一張商品照片」保護規則。
- 新增 `tests/v385-received-package-photo-supplement.test.ts`，防止日後再次把 `RECEIVED` 狀態的照片選擇器隱藏，並確認該狀態只提交受允許的兩個欄位。

## 跨端／後端檢核

- 公開 App 的 `FormData` 上傳欄位、Bearer 認證、`/api/upload` 與 `{ url, key }` 回應契約均未更動，和既有後端相符。
- 後端已對本人、未加入集運單的 `RECEIVED` 包裹限定只接受 `productUrl`／`productImages`，維持資料完整性。
- 網站端已入庫包裹的 `ImageUpload` 與補件資料鏈沒有同一個隱藏條件；正式服務近期亦未見此流程的應用程式錯誤。此次不修改網站或 API。

## 驗證結果

- 公開 client 完整 Vitest：22 檔、63 項通過（新增 V385 2 項）。
- 公開 client TypeScript：`tsc --noEmit` 通過。
- `git diff --check` 通過。
- 以固定正式 API、`staging=false` 匯出公開 client Hermes bundle：
  - runtime `0.1.0`：iOS 與 Android 各 1 個 bundle，通過。
  - runtime `0.1.1`：iOS 與 Android 各 1 個 bundle，通過。
- 公開 client 原始 `app.json` 已還原並確認為 version `0.1.1`、runtime policy `appVersion`。

## 發布判定與邊界

本次修復僅涉及已安裝原生 runtime 載入的 TypeScript／JavaScript 畫面，不涉及原生依賴、權限、資料庫、API 或登入設定。因此只需向公開 client `production` 發布相容的 runtime `0.1.0` 與 `0.1.1` iOS／Android OTA；不需要後端部署，不需要 Android 管理端 OTA，也不需要新的商店 binary／審查。

## 正式 OTA 發布紀錄

使用者明確授權後，已發佈以下公開 client 更新：

| Runtime | 更新群組 | Android 更新 | iOS 更新 |
|---|---|---|---|
| `0.1.0` | `3d3ad057-3c38-4b51-b0ff-1b85b1a4a656` | `01a162c0-2e58-7ed3-9673-87dd03268492` | `01a162c0-2e58-7f05-881d-923b2f733235` |
| `0.1.1` | `aefb8f3a-4ced-4866-a5e8-fd5f65cfb47c` | `01a162c2-70eb-7f10-876a-2e68bc4e9caf` | `01a162c2-70eb-739b-8bb4-be0043aff71e` |

已以遠端唯讀資料確認兩組皆為 `production` branch、分別對應正確 runtime、同時包含 iOS／Android，且 `isRollBackToEmbedded=false`；production channel 為啟用狀態。公開 client 來源已確認恢復為 version `0.1.1`、runtime policy `appVersion`。正式 API health 同時正常。未進行後端部署、資料庫變更、Android 管理端更新或建立／提交商店 binary。
