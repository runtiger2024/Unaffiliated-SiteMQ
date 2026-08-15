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
