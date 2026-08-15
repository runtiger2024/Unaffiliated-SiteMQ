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

## 正式後台完整作業對齊版

| 項目 | 值 |
| --- | --- |
| Source commit | `fae1bde` |
| Staging backend deployment | 2026-08-15 18:31 GMT+8（live，僅隔離 staging） |
| Preview build ID | `a4234f25-ce53-4007-8c5a-6fccd2c208e3` |
| Final status | Finished |
| Completed at | 2026-08-15T18:41:00.640Z |
| APK artifact | https://expo.dev/artifacts/eas/1gB8bPyukWKT0R3XHfvPbPL-GMaa22KvgS3zsxpfgrg.apk |
| Scope | 可見拍照／掃碼工作台、包裹／集運完整詳細作業、付款憑證、費用與物流、內容管理、設定、LINE 草稿與活動日誌 |

## 全中文設定與管理員權限版

| 項目 | 值 |
| --- | --- |
| Source commit | `f7e5619` |
| Preview build ID | `14cea35b-9c29-4e77-a640-16a884471359` |
| Final status | Finished |
| Completed at | 2026-08-15T19:29:33.353Z |
| APK artifact | https://expo.dev/artifacts/eas/iKjZIbYGU--MWtZonG6yxG8IICaNGMrZyS10Fp4vHpY.apk |
| Scope | 全中文設定分類、用途說明、內容／LINE／日誌捷徑、管理員帳號與既有 user/admin 角色指派、Android／iOS 靜態 bundle 驗證 |

## 其他系統設定直覺操作版

| 項目 | 值 |
| --- | --- |
| Source commit | `29d6679` |
| Preview build ID | `f48d892a-8fd7-46cd-a3de-9e8a0d45fba8` |
| Final status | Finished |
| Completed at | 2026-08-15T20:00:46.937Z |
| APK artifact | https://expo.dev/artifacts/eas/khSeap9WXjHouCDfLctb0AwUcscPLv2GreDjQYeZacg.apk |
| Scope | 其他系統設定依功能中文化、用途／影響／填寫說明、全螢幕直接表單、取消與儲存確認 |

## 會員直接操作、總覽導向與職務權限版

| 項目 | 值 |
| --- | --- |
| Source commit | `5d857b0`（管理端本機提交；GitHub 遠端 token 尚未能推送） |
| Staging backend deployment | 2026-08-15 20:15 GMT+8（live，僅隔離 staging） |
| Preview build ID | `442914c1-3587-4b01-b2e7-d9d8768c95ed` |
| Final status | Finished |
| Completed at | 2026-08-15T20:27:40.528Z |
| APK artifact | https://expo.dev/artifacts/eas/bi2O6IhsIm3kejN_UOgc9TLTE5p1p35NNkieAh1JIac.apk |
| Scope | 會員卡直接明細、總覽中文統計與待處理導向、職務建立／模組選擇／帳號指派，以及後端模組權限閘門 |
