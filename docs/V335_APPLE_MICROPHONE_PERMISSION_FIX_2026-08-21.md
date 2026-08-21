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
