# V376 集運常用 Email 與未開放付款功能隱藏

**日期：**2026-10-06  
**範圍：**正式網站、iOS／Android 客戶端、正式 API  
**狀態：**已部署正式 Render，並已發布 iOS／Android 雙 runtime production OTA

## 影片根因

影片中的「建立集運單」按鈕其實有觸發請求；正式 API 會在會員未設定常用 Email 時回傳：

> 請先填寫常用 Email，Email 將用於寄送電子發票與重要通知。

因此畫面看起來像按鈕沒有反應，但實際攔截條件是 **缺少可寄送電子發票的 Email**，而不是免責聲明沒有勾選。

## 修復內容

### 1. 集運流程直接完成一次性 Email 設定

- iOS／Android 的集運步驟 1 新增必填的「常用 Email（電子發票與重要通知）」。
- 點選下一步前就會做格式檢查，不再等到最後建立集運單時才因伺服器回應而中斷。
- 若帳戶尚無 Email 或使用者更正 Email，App 會先透過受登入保護的 `/api/v1/me` 更新；成功後保存為會員常用 Email。
- 已有相同 Email 的會員不會在每張集運單重複寫入或要求再次設定。
- API 會驗證格式與 Email 唯一性；不可覆寫其他會員的 Email。

### 2. 先隱藏未完善的會員錢包與線上付款

在網站、iOS、Android 中，會員只保留 **銀行轉帳**：

- 隱藏會員錢包、儲值、積分折抵入口。
- 隱藏線上信用卡、ATM 虛擬帳號、超商代碼等金流選項。
- 會員頁面、首頁摘要、側邊導覽、集運付款頁和直接網址均採保守預設。
- 後端增加雙層防護：即使舊版 App 或網頁繞過介面直接送出錢包／線上付款方式，API 仍會拒絕；既有付款與對帳紀錄不受影響。

### 3. 後續重新啟用方式

網頁管理端新增「**系統設定 → 功能設定 → 線上付款總開關**」。

線上信用卡與虛擬帳號必須同時滿足：

1. 開啟「線上付款總開關」；以及
2. 開啟對應金流服務的個別開關。

目前正式設定為錢包關閉，且線上付款總開關未設定；V376 會將其安全解讀為關閉，避免未完成功能意外再次出現。

## 驗證

| 項目 | 結果 |
|---|---|
| V376 網站/API 定向 Vitest | 3 檔、20 項通過 |
| iOS／Android 客戶端完整 Vitest | 15 檔、38 項通過 |
| 網站 TypeScript | 通過 |
| 行動端 TypeScript | 通過 |
| 網站 production build | 通過 |
| Git diff 檢查 | 通過 |
| 正式 API 功能設定唯讀核對 | 錢包關閉；線上付款總開關不存在，依 V376 安全視為關閉 |
| Android／iOS Hermes export | runtime `0.1.0`、`0.1.1` 均以正式 API、`staging=false` 匯出通過 |

> 網站完整 `pnpm test` 中，195 個測試通過、2 個跳過；另有 69 個既有測試因仍硬編碼不存在的歷史目錄 `/home/ubuntu/piggy-mobile` 而失敗。這些失敗發生於舊測試的檔案讀取前，與 V376 修改無關；本次相關測試、型別檢查與 production build 均通過。

## 正式發布結果

使用者已於 2026-10-06 明確授權部署與發布。

| 項目 | 結果 |
|---|---|
| Render 正式部署 | `dep-db2fg4vlk1mc738sve4g`，狀態 `live`，來源為 V376 checkpoint commit `06f25dd8` |
| 正式網站／dashboard | `https://run-piggy.com/` 與 `/dashboard` 均為 HTTP 200 |
| 正式 API health | HTTP 200，環境回應為 `production` |
| 正式 clientFeatures | `walletEnabled: false`、傢俱與社群亦為關閉狀態 |
| OTA runtime 0.1.0 | production group `06b9b3f5-4fa7-454d-9567-8091109013f7`；Android `01a11191-92fa-71f3-a47d-8b927462970e`、iOS `01a11191-92fa-739d-a785-59a81b85d17c` |
| OTA runtime 0.1.1 | production group `794303ec-ef93-482d-9a0e-f349eb51b161`；Android `01a11193-2bf8-73f7-9ef1-31bb8e25be97`、iOS `01a11193-2bf8-725e-bd7d-a08d6ec8ea4b` |

兩個 OTA group 均已以 EAS 唯讀核對：branch 為 `production`、各含 Android 與 iOS、runtime 分別為 `0.1.0` 與 `0.1.1`、`isRollBackToEmbedded=false`。發布時固定使用正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`。

本次只發布 JavaScript OTA，**未建立、上傳或提交新的 Google Play／App Store binary**。客戶完全關閉再重開 App 後會下載相容 runtime 的更新。
