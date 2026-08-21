# V335 Apple 麥克風權限用途說明拒絕修復

## 拒絕原因與根因

Apple 指出 iOS 1.0 build 6 的 `NSMicrophoneUsageDescription` 為通用文字：`Allow app to access your microphone`，未清楚說明資料用途。小跑豬客戶端沒有錄音、語音輸入、影片錄製或任何需要收音的功能；目前所有影像選取呼叫均限定為圖片，僅用於付款憑證與包裹／訂單相關照片。

根因是 `expo-image-picker` 的預設原生設定會同時加入相機、相簿與麥克風用途說明，即使 App 沒有錄音需求。先前設定沒有覆寫此預設值，因此 production build 6 內含不需要且文字不足的 `NSMicrophoneUsageDescription`。

## 修復內容

| 項目 | 修復方式 | 預期結果 |
|---|---|---|
| 麥克風 | 在 `expo-image-picker` 設定 `microphonePermission: false` | iOS 預生成的 `Info.plist` 不再包含 `NSMicrophoneUsageDescription`。 |
| 相機 | 加入繁體中文、具體用途說明 | 僅在使用者拍攝包裹、付款憑證或集運文件時請求相機。 |
| 相簿 | 加入繁體中文、具體用途說明 | 僅在使用者選擇上傳包裹照片或付款憑證時存取相簿。 |
| 回歸測試 | 新增 `piggy-mobile/tests/ios-permissions.test.ts` | 防止未來設定變更重新加入麥克風用途說明。 |
| 相依健康度 | 補齊 `expo-font`、`expo-constants` 並更新 Expo SDK 54 相容的 patch 版本 | Expo 官方診斷由 16/18 改為 18/18 通過。 |

## 驗證結果

| 檢查 | 結果 |
|---|---|
| 客戶端 Vitest | 1 個測試檔、2 項通過。 |
| TypeScript | `pnpm check` 通過。 |
| Expo iOS bundle 匯出 | 通過，產出 Hermes iOS bundle。 |
| Expo 原生預生成 | 通過；最終 `Info.plist` 確認不含 `NSMicrophoneUsageDescription`。 |
| Expo Doctor | 18/18 通過。 |
| EAS production iOS build | 已完成 build `7`，EAS build ID `d7d8909d-5e25-4f26-a18e-8240a95b1ee0`，產物為 store IPA；production channel、正式 API、`staging=false`。 |

## 發行邊界

此修復變更 iOS 原生 `Info.plist` 權限宣告，**不能**透過 OTA 修正，必須建立新的 iOS binary。建置完成且上傳 App Store Connect 後，應選取 build 7，並在 Resolution Center／App Review Notes 中簡述「移除非必要的麥克風權限，並更新相機與相簿用途說明」後重新送審。正式 API、資料庫與已上線 Android／iOS 使用者資料均未變更。

## V336 上傳與重新送審執行紀錄

build `7` 已透過 EAS 成功上傳 App Store Connect，Apple 處理狀態為 `VALID`。已以 App Store Connect API 將 iOS `1.0` 版本選取為 build `7`，並保留既有 reviewer notes 後追加英文修正說明。選取新 build 後，Apple 將版本狀態由 `REJECTED` 轉為 `PREPARE_FOR_SUBMISSION`，此為可重新送件狀態。

App Store Connect API key 對 `appStoreVersionSubmissions` 僅具刪除權限，Apple 回傳 `403 FORBIDDEN` 並拒絕 API 建立送審；因此需改由已登入的 App Store Connect 網頁介面完成最後一次「Submit for Review」。目前 My Browser 可開啟送審頁 URL 與識別帳號，但頁面主內容尚未載入，未能點擊提交按鈕。

重新載入後，App Review 網頁已顯示 iOS `1.0` 使用 build `0.1.0 (7)`，且「重新提交至 App 審查」控制項可見。已依授權點擊該控制項，但頁面仍維持「已拒絕」且未顯示新的 submission 成功狀態。提交列表同時顯示待辦準則 `5.1.1 Legal: Privacy - Data Collection and Storage`；必須先檢視該項目的編輯頁或錯誤詳情，確認是否仍有未完成的 metadata／隱私聲明要求，才能安全完成重新提交。

在 iOS `1.0` 編輯頁確認 build `7` 已被正確選取，App 審查登入資訊、聯絡人與備註欄均存在，且頁面提供「更新審查內容」動作。未見額外的必填欄位錯誤；畫面中的 `5.1.1 Legal: Privacy - Data Collection and Storage` 是被拒提交的待辦標籤。下一步將依授權以「更新審查內容」重新建立／更新審查提交，再核對狀態。

已完成「更新審查內容」流程，提交項目更新為 build `0.1.0 (7)` 的「準備審查」。隨後再次點擊「重新提交至 App 審查」並成功完成送件；App Store Connect 顯示 iOS App `1.0`／build `0.1.0 (7)` 狀態為**等待審查**，提交時間為 2026-08-21 13:34（使用者時區），提交 ID 維持 `5a1f91d4-af7b-4870-bcca-8b31161287c5`。舊的 App Review 訊息仍會保留在訊息串中，並不代表 build 7 再次遭拒。

## 參考資料

[1] [Apple：Modify the build for an app store version](https://developer.apple.com/documentation/appstoreconnectapi/patch-v1-appstoreversions-_id_-relationships-build)

[2] [Apple：Modify an app store review detail](https://developer.apple.com/documentation/appstoreconnectapi/patch-v1-appstorereviewdetails-_id_)
