# V380：包裹補充商品照片跨平台修復

日期：2026-10-16

## 確認結果

問題**確實存在**，但並非所有既有照片上傳入口都完全失效。

- 網頁版「已入庫包裹」的既有編輯視窗原本可以上傳商品照片。
- iOS／Android「已入庫包裹補件」的既有表單原本也有照片選擇器。
- 但網頁、iOS、Android 的「待補充資訊（`PENDING_INFO`）」與「無主包裹認領後補件」流程，都沒有把商品照片納入送出 payload；後端 `packages.submitClaimInfo` 也沒有接受或保存 `productImages`。因此使用者在這兩條流程無法完成照片補件。
- iPhone 相簿常見 HEIC／HEIF 格式原被 `/api/upload` 的檔案白名單拒絕，會造成部分 iOS 使用者選取照片後上傳失敗。

## 修復內容

### 網頁版

- 「我的包裹 → 待補充資訊 → 補充資訊」視窗新增最多 5 張商品照片上傳、預覽與移除。
- 送出時要求至少提供「商品照片」或「商品連結」其中一項，並同步提交至正式的 `packages.submitClaimInfo`。
- 同步補上「特殊設備／機械類」計費類別，與既有 iOS／Android 選項一致。
- 網頁圖片元件提示新增 HEIC 格式。

### iOS／Android

- 「我的包裹 → 待補充資訊」表單新增商品照片選擇、上傳、預覽及移除；商品照片與商品連結至少擇一。
- 「認領無主包裹」完成認領後的補件表單也加入相同照片補交機制，避免兩條補件流程出現功能落差。
- iOS 相簿選取改要求 Image Picker 提供相容表示；即使原始照片是 HEIC，也優先取得可跨平台使用的影像。
- App API 型別與送出 payload 已擴充 `productImages`，最多 5 張。

### 正式 API／儲存服務

- `packages.submitClaimInfo` 接受並保存受控的商品照片 URL，資料完成後才將包裹轉入 `PENDING_REVIEW`。
- 後端要求商品照片或商品連結至少一項，防止無法報關或計價的空白補件。
- `/api/upload` 接受 HEIC／HEIF；儲存服務在偵測到 HEIC／HEIF 時交付 JPEG，避免 Android、網頁與後台預覽不相容。

Cloudinary 官方文件列出 HEIF／HEIC 為可上傳且可轉換的圖片格式，因此儲存層可安全轉為 JPEG 交付。[1]

## 驗證

- 網站／API：V380、App v1 API、既有無主包裹回歸測試共 **41 項通過**。
- 行動端相關回歸：V337、V377、V380 共 **10 項通過**；完整行動端 Vitest **19 檔／52 項通過**。
- 網站 TypeScript、production build、行動端 TypeScript 與雙專案 `git diff --check` 通過。
- 以正式 API `https://runpiggy-api.onrender.com` 和 `EXPO_PUBLIC_STAGING_MODE=false` 匯出 runtime `0.1.1`、`0.1.0` 的 iOS／Android Hermes bundle 均通過。

## 發布影響

- 後端與網頁照片補件／HEIC 支援需要 Render 正式部署。
- iOS／Android UI 與 payload 修復需要 public client `production` OTA；因正式商店版仍同時存在 runtime `0.1.0` 與 `0.1.1`，兩個 runtime 都需發布 iOS＋Android OTA。
- 本次僅修改 TypeScript／JavaScript、API 驗證和既有 Image Picker 行為；沒有新增原生模組、權限、scheme、runtime、bundle ID 或資料庫 migration，不需要新的 Google Play 或 App Store binary。

## 正式發布結果

Render 已於 2026-10-16 自動部署 V380 checkpoint commit `d44a38f3816a80708489e4e2bedfc4661af3892a`，部署 `dep-db8t8ak9v7es7399h1m0` 狀態為 live。2026-10-20 再次核對正式首頁、Dashboard 與 API health 均回應 HTTP 200；因此依使用者授權不重複觸發無變更部署。

V380 已發布公開 client `production` OTA，固定使用正式 API 與 `staging=false`。runtime `0.1.0` group 為 `62883af4-55c5-47e1-80dd-430890ab60ef`，Android update 為 `01a158ec-7a4e-7bfe-92eb-663085d73671`、iOS update 為 `01a158ec-7a4e-740f-8d3f-434f528e16af`。runtime `0.1.1` group 為 `0735547e-e891-4425-8636-9412dd04e996`，Android update 為 `01a158ed-c0c7-7699-809d-ba82cbe88801`、iOS update 為 `01a158ed-c0c7-7311-bfd8-ebbaf76ad845`。四個更新均經唯讀核對為 production branch、runtime 相符、非 rollback，production channel 為 Active 且指向這四項更新。

未建立或提交 Google Play／App Store 新 binary，Android 管理端未變更。

## References

[1]: https://cloudinary.com/documentation/image_format_support "Cloudinary Image format support"
