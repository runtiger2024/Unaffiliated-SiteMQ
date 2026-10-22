# V386 已入庫包裹補件保存失效修復紀錄

**日期：** 2026-10-22  
**範圍：** 已入庫（`RECEIVED`）包裹的商品照片與商品連結補交  
**發布狀態：** 正式 API 已部署並健康，公開 client 雙 runtime iOS／Android `production` OTA 已發布；未建立商店 binary。

## 使用者回報與實際根因

使用者截圖顯示「已入庫包裹補件」畫面中，商品照片選擇器與商品連結輸入框均已呈現，但儲存補交資料無法成功。

公開 App 在已入庫分支正確只送出 `productUrl` 與 `productImages`。JSON 序列化也會省略 `undefined` 值。然而，正式 REST 轉接路由原本以固定 object literal 重新組裝所有包裹欄位，再呼叫共用 `packages.update` procedure。即使行動 App 未送出 `trackingNumber`、`productName`、`quantity`、`modelNumber`、`spec` 或 `note`，轉接層仍產生這些值為 `undefined` 的 own properties。

共用 procedure 對已入庫包裹嚴格只允許 `productUrl`／`productImages`，以防會員改動倉庫、物流、所有權或集運資料。它因此將上述 `undefined` own properties 誤判為未授權修改，拒絕整筆請求。這是 REST adapter 與安全 guard 的整合錯誤，不是放寬權限的需求。

## 修復內容

- 新增 `server/services/appPackageUpdateInput.ts`，以固定 allowlist 並透過 own-property 檢查，只轉交 JSON request 實際存在且非 `undefined` 的包裹更新欄位。
- `/api/v1/packages/:id` 的 PATCH 路由改為使用該 helper，再呼叫既有共用 package router。
- 保留既有防護：使用者所有權、已加入集運單禁止修改、已入庫僅可更新商品連結／商品照片、至少保留一張商品照片、URL 正規化與 Zod 格式驗證均未放寬。
- `null` 不會被 adapter 靜默刪除，仍會交由 Zod 拒絕；未知欄位也不會被轉交，避免 REST adapter 擴大可修改範圍。
- 公開 App 已入庫補件畫面新增「商品連結（選填補充）」與「照片仍必填」提示，避免將連結誤解為可取代照片。
- 儲存期間鎖定商品連結輸入，避免使用者在 request 已開始後繼續編輯而誤以為新值已被存入。
- 相簿啟動失敗會顯示可理解的重試提示；原本的照片上傳、大小限制、認證及儲存流程均維持。

## 已確認的業務規則

已入庫補件目前仍是「**至少一張商品照片必填；商品連結可選填補充**」。只有輸入商品連結、沒有任何商品照片時，App 仍會在本機阻擋送出；這是報關與計費資料品質規則，並非此次修復會改動的項目。

## 正式服務唯讀檢查

- 正式 API health 回應為 production 正常。
- 未授權的 `/api/upload` POST 回應 `401`，確認上傳端點仍受登入保護。
- 查詢本次回報時段的正式服務 error／warn 日誌，未見額外 application error。此整合錯誤由路由正常捕捉並回傳 400，故不會必然產生 server error log。

## 驗證結果

- 網站/API 相關 Vitest：4 檔、23 項通過，包含新的 `appPackageUpdateInput` 4 項回歸與 App REST 契約測試。
- 網站/API TypeScript：`tsc --noEmit` 通過。
- 網站 production build：通過。
- 公開 client 完整 Vitest：23 檔、65 項通過。
- 公開 client TypeScript：`tsc --noEmit` 通過。
- 兩個專案 `git diff --check` 均通過。
- 以固定正式 API、`staging=false` 匯出公開 client Hermes bundle：runtime `0.1.0` 的 iOS／Android 各 1 個、runtime `0.1.1` 的 iOS／Android 各 1 個，均通過。
- 公開 client 來源 `app.json` 已確認還原為 version `0.1.1`、runtime policy `appVersion`。

## 正式發布結果

這次修復同時含後端 REST adapter 與公開 App JavaScript 畫面。V386 checkpoint 寫入 `main` 後觸發既有 Render autoDeploy，服務在後續使用者確認 OTA 前已成為 live；使用者於 2026-10-22 隨後明確確認 V386 Render 部署與公開 client 雙 runtime iOS＋Android production OTA，並完成以下健康核對與 OTA 發布。

- Render 的 `main` 自動部署已將 checkpoint commit `315065cc9d6a2eb2e9aaa63c2e7ba06280a27fef` 部署為 `dep-dbcttebbc2fs738rn5b0`，狀態為 `live`。本次沒有資料庫 migration。
- 部署後正式 API health 回應 production 正常；`https://run-piggy.com/` 與 `/dashboard` 均為 HTTP 200。
- 未帶登入憑證的 `PATCH /api/v1/packages/:id` 回應 HTTP 401，確認 V386 白名單修復沒有繞過帳戶驗證或擴大寫入權限。
- 部署完成至 OTA 發布後的 Render application error／warning 日誌均無新項目。
- 公開 client `production` OTA 已發布並經遠端唯讀核對：
  - runtime `0.1.0`：group `42cdff55-98cd-4db7-bdc1-41daede2c78f`；Android `01a16319-b24c-7a3c-a665-eb12b4f3fbe9`；iOS `01a16319-b24c-7bae-bd81-29dd56ee8922`。
  - runtime `0.1.1`：group `4c8a84d8-bf12-4859-8eed-c5a8f11af51f`；Android `01a1631d-161b-7475-9777-3a7a1aa192c2`；iOS `01a1631d-161b-7b69-82f7-a38738798a0f`。
- 四個 OTA 更新均為 production branch、正確 runtime、iOS／Android 雙平台且 `isRollBackToEmbedded=false`。發布時固定注入正式 API 與 `staging=false`，並已在發布前的兩組 Hermes bundle 驗證中確認該設定。
- 公開 client 來源已保留 version `0.1.1`、runtime policy `appVersion`；不需 Android 管理端 OTA，不建立 APK／AAB／iOS binary，也不提交商店審查。
