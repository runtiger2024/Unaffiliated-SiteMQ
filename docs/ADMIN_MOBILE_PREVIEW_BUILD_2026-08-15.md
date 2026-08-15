# 小跑豬管理端 App Android Preview 建置紀錄

| 項目 | 值 |
| --- | --- |
| 管理端私有來源庫 | `https://github.com/runtiger2024/piggy-admin-mobile` |
| Source commit | `fddea7a` |
| EAS project | `@runpiggy/piggy-admin-mobile` (`7dd8fea4-1298-486e-9ffd-dfdd6fa40940`) |
| Android package | `com.runpiggy.admin` |
| Preview build ID | `89e7ea9d-48dd-48e3-9440-0cb9d3a98050` |
| Build profile | `preview`（隔離 staging） |
| Final status | Finished |
| Completed at | 2026-08-15T16:16:14.477Z |
| APK artifact | https://expo.dev/artifacts/eas/7RKRmcvt1A0ajKlQs45IhKv9CdO7D8IdBFRVPIY0llU.apk |

## 驗證範圍

管理端以 App Bearer token 直接呼叫既有 `adminProcedure`。隔離 staging 已唯讀驗證儀表板、待處理徽章、會員、包裹、集運單、交易、系統設定與活動日誌八個管理 API 契約。正式網站、正式後端、正式資料庫及所有對外 LINE 發送均未變更；staging 廣播畫面僅可建立草稿，伺服器會封鎖外寄。

## 深度可操作化與倉庫掃碼版

| 項目 | 值 |
| --- | --- |
| Source commit | `2542488` |
| Preview build ID | `166310d6-db96-4702-ae78-b8d1d55dc778` |
| Final status | Finished |
| Completed at | 2026-08-15T16:44:27.392Z |
| APK artifact | https://expo.dev/artifacts/eas/pzhVL-_8R3K8recxo5wUWWZIa35ArzzVFAKaOseGsD8.apk |
| Scope | 會員資料維護／啟停、集運明細／退回、中文狀態與日誌、相機條碼掃描、分箱、計價類別、入庫照片、歸戶與重複入庫防護 |

## 掃碼版啟動閃退修復

Android 真機回報掃碼版安裝後閃退。診斷發現該管理端使用 Expo SDK `54.0.29`，但相機依賴誤裝為 `expo-camera 57.0.3`；Expo 的相容性檢查明確要求 SDK 54 使用 `expo-camera ~17.0.10`。已改為 `expo-camera ^17.0.10`，並重新完成 TypeScript、Expo public config（含 `android.permission.CAMERA`）與 Android bundle 驗證。下一版 preview 會使用此相容原生模組。

| 閃退修復版 source commit | `45f10bf` |
| --- | --- |
| Preview build ID | `8cc0e72a-f7c7-4a83-a78d-a2ae3c801858` |
| Final status | Finished |
| Completed at | 2026-08-15T17:07:26.553Z |
| APK artifact | https://expo.dev/artifacts/eas/XhmY-zGIkJPCPYlqULqdF8HwP7vylYE9hiME77bY_xc.apk |
