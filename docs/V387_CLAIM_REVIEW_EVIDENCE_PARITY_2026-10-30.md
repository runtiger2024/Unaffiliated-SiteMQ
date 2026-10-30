# V387：無主認領審核證據一致性修復

日期：2026-10-30

## 根因

網頁管理端「待審核認領」清單原本只零散顯示倉庫入庫照片，未呈現客戶補件的 `productImages`；審核彈窗亦未提供雙方證據的完整來源區分與空態。商品連結與照片 URL 雖多由既有流程正規化，但顯示端仍未先限制為具 hostname 的絕對 `http`／`https` URL。另計費類別在彈窗中寫死為四類，與正式 `calculator.config` 的 `rates.categories` 不一致，無法自動涵蓋 `special_equipment` 或後續管理端新增的類別。

## 網頁修復

- `AdminUnclaimed.tsx` 的待審核清單與審核彈窗，均分為「客戶商品照片」(`productImages`) 與「倉庫入庫照片」(`warehouseImages`) 兩個來源區塊；每個區塊顯示張數、縮圖或明確空態。
- 客戶商品照片與倉庫照片縮圖僅以安全 URL 渲染，點選後在新分頁開啟；所有外部連結使用 `target="_blank"` 與 `rel="noopener noreferrer"`。
- 保留商品連結顯示，但僅在 URL 通過嚴格檢查後才建立連結。安全 helper 僅接受具有 hostname 的絕對 `http` 或 `https` URL；`javascript:`、`data:`、協定相對 URL、無 hostname 或格式錯誤的 URL 都不會用於 `src` 或 `href`。
- 審核類別改為讀取 `trpc.calculator.config` 的正式 `rates.categories`，並遵守 `categoryOrder`。因此 `special_equipment` 與未來新增類別會自動出現在選項中。
- 若正式費率類別仍在載入、讀取失敗、沒有任何類別，或目前選項不是正式設定的一員，核准按鈕會停用並顯示明確狀態。
- 審核彈窗加入 `max-height` 與可捲動證據內容區，頁尾核准／拒絕按鈕保留在可見範圍。

## API／資料欄位確認

不需要資料庫 migration 或後端欄位調整。既有 runtime `server/db.ts` 的 `listPendingReviewPackages()` 以完整 `packages` 列查詢 `PENDING_INFO` 與 `PENDING_REVIEW`，並由 `admin.packages.listPendingReview` 直接供應網頁，因此可帶出下列審核欄位：

| 欄位 | 用途 | 網頁顯示 |
| --- | --- | --- |
| `productImages` | 客戶提供的商品照片 | 客戶商品照片證據區 |
| `productUrl` | 客戶商品連結 | 通過安全 URL 檢查後的外部連結 |
| `warehouseImages` | 倉庫拍攝的入庫照片 | 倉庫入庫照片證據區 |
| `billingCategory` | 客戶建議或管理員確認的類別 key | 對照正式 `rates.categories` 顯示名稱 |
| `status` | `PENDING_INFO` / `PENDING_REVIEW` | 判斷是否可開啟審核 |
| `claimReviewStatus` / `exceptionNote` | 審核狀態與駁回原因 | 保留既有後端審核流程使用 |

## Android 管理端對等修復

- `app/admin/package-detail.tsx` 新增「認領佐證」工作卡，將「客戶商品照片」、「倉庫現場照片」與「商品連結」分開呈現；待審核案件在核准／駁回操作前會明確提示先查閱三類證據。
- 商品／倉庫照片可點擊開啟全螢幕預覽；單張圖片載入失敗時僅略過該圖片，不影響其他佐證與審核畫面。
- 商品連結提供複製與以系統瀏覽器開啟。`safeHttpUrl`／`safeHttpUrls` 僅接受具 hostname 的絕對 `http`／`https` URL，拒絕 `javascript:`、`data:`、`file:`、`ftp:`、協定相對與畸形值；不安全連結不會交給原生圖片、剪貼簿或 Linking API。
- Android 管理 API 新增具名 `AdminPackageDetail`／`AdminPackageBox` 型別，明確包含 `productImages`、`productUrl`、`warehouseImages` 與審核必要欄位，不再讓詳情畫面以無型別通用物件遺漏證據。
- 包裹管理加入 `PENDING_INFO`／`PENDING_REVIEW` 篩選；工作台的「待審核無主認領」提醒會直接帶入 `PENDING_REVIEW` 篩選，讓倉庫人員可開啟明細後查看佐證再處理。
- `PENDING_REVIEW` 的一般包裹編輯、狀態與計費類別控制在 Android 管理端會鎖定，必須使用受控的「核准認領／駁回並通知會員」流程，避免繞過證據核對或直接將狀態改為已到倉。

## 驗證結果

- 網站/API：V387 與認領補件相依 Vitest 4 檔／38 項全數通過；TypeScript、production build、`git diff --check` 通過。production build 僅有既有 chunk size 警告，未阻擋輸出。
- Android 管理端：Node 回歸 7 項全數通過（包括 URL 安全、三類佐證、待審核篩選／導頁、具名型別，以及正式 API fallback 防護）；TypeScript、`git diff --check` 通過。
- Android 管理端正式 Hermes bundle：以正式 API 與 `staging=false` 匯出成功；來源仍為 `version 0.1.0`、runtime policy `appVersion`。
- 追加安全加固：`src/admin/adminApi.ts` 與 `src/api/client.ts` 在 `EXPO_PUBLIC_API_BASE_URL` 缺失時，都改以正式 API 為預設值；staging 只能由 development／preview profile 的明確 API URL 或明確 staging flag 啟用，不能再因 OTA 或原生設定遺漏而降級至 staging。
- 本次沒有資料庫 migration、沒有建立新商店 binary，也沒有放寬後端審核權限或改寫既有客戶照片／網址資料。

## 正式發布結果

- V387 checkpoint `67a722b952073e024528afde6e520869b5791b50` 已由既有 Render autoDeploy 部署為 `dep-dbi7m6942hec73fbdiqg`，狀態 `live`。正式網站首頁、dashboard 與 API health 均回應 HTTP 200；health 確認為 production，部署後 error 等級應用日誌為空。沒有資料庫 migration。
- Android 管理端最終 OTA 已發佈至 `production-internal`：群組 `c21131c8-3f67-4c01-8d3d-69f309488f39`、Android update `01a18c8a-1d4d-7a96-a836-417cde6e11ad`、runtime `0.1.0`。遠端唯讀核對：channel Active、branch `production-internal`、僅 Android、非 rollback。
- 發布過程中先建立一組同範圍 OTA，隨即發現環境變數缺失時的 staging fallback 風險；已完成上述安全修正、完整重驗證並以最終群組覆蓋 channel。最終應採用本節列出的群組／update；不需要使用先前暫時群組。
- 公開客戶端 iOS／Android、本次無變更；未建立 APK／AAB、未上傳或提交 Google Play／App Store binary。
