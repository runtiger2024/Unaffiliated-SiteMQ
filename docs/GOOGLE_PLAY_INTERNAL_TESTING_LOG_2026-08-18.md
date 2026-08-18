# Google Play Internal Testing 操作紀錄

## 2026-08-18（GMT+8）

| 項目 | 狀態 | 驗證／說明 |
| --- | --- | --- |
| 客戶端 App | 小跑豬物流（`com.runpiggy.client`） | Google Play Console app ID `4972428590705796768` |
| Gmail 原生登入 | 已通過 | 使用者以 Android productionInternal APK 驗收成功；正式 API、V164 HTTPS callback 與 production schema 均已生效 |
| Google Play AAB | 已完成 | EAS build `bf0a1913-8324-4acc-a0cf-4b9b90bbf852`；`0.1.0`、versionCode `4`、`production` channel、`STORE` distribution |
| Internal Testing 草稿 | 已建立 | Google Play Console 內部測試 track，release draft `1` |
| AAB 上傳 | 已完成 | 使用者已在 Google Play Console 手動上傳完整產物 `runpiggy-client-0.1.0-v4.aab`（50.2 MB）並儲存為 Internal Testing 草稿 |
| 草稿版本資料 | 已完成 | 內部版本名稱為 `0.1.0 (4) — Google 登入與功能補齊`；繁體中文版本資訊已儲存並被預覽頁辨識為 `zh-TW` |
| 預覽檢查 | 已完成 | App bundle `4 (0.1.0)`、最低 API `24+`、目標 SDK `36`、新安裝大小 `18.5 MB`；去模糊化檔案警告不阻擋 Internal Testing |
| 測試名單 | 已套用 | `Internal QA v4`，僅含 `randyhuang1007@gmail.com` |
| 發布狀態 | 已發布 | 2026-08-18 04:29（GMT+8）顯示「提供給內部測試人員」；僅供受邀測試者，不在公開正式版軌道 |

> 這是 **內部測試** 版本，不是公開正式發布；僅有受邀的 `Internal QA v4` 測試者可以安裝。建議完成 Google 登入、LINE 綁定、包裹／集運詳情、通知偏好等驗收，但不得進行真實付款。

## App Dashboard 商店設定盤點

Google Play Dashboard 顯示初始設定已完成 4／11 項。已完成的項目為隱私權政策、廣告、政府應用程式與健康聲明；仍待填寫或確認的項目為登入詳細資料、內容分級、目標對象、資料安全性、金融功能、應用程式類別／聯絡資訊，以及商店資訊。這些項目尚未填寫或提交，不影響目前僅供受邀者使用的 Internal Testing 版本。

登入詳細資料現已儲存為「受限存取：是」，含一組專用 Google 審核帳號與英文 Google 原生登入操作說明，並已勾選完整存取確認。憑證不會寫入本紀錄、程式碼或測試資料。此變更目前僅儲存在 Google Play 的發布總覽候選變更中，尚未送交 Google 審查。

帳號擁有人已確認依既有資料盤點儲存內容分級、18 歲以上目標對象、資料安全性及「行動付款與數位錢包」金融功能聲明。然而在確認後重新進入 App Dashboard／目標對象表單時，Google Play Console 連續停留於載入畫面並跳回應用程式列表；截至本紀錄，四項聲明尚未儲存，亦未送交審查或公開發布。

後續已恢復登入詳細資料頁面，並確認既有 TESTER 審核項目包含英文 Google 原生登入操作說明及完整存取確認。頁面的「儲存」與「捨棄」按鈕皆已停用，代表沒有尚未寫入的變更；登入詳細資料已儲存至發布總覽候選變更。憑證內容未寫入本紀錄。

自動化工作階段在此頁無法可靠切換至「應用程式內容」總覽；該導覽問題不影響已儲存的登入詳細資料。內容分級與資料安全性仍未保存，後續需在可正常操作的 Console 工作階段續辦。

帳號擁有人重新開啟內容分級問卷後，第一步已確認為 IARC 類別選擇：遊戲、社交／通訊或其他所有應用類型。小跑豬物流符合「其他所有應用類型」，並已填入客服信箱作為 IARC 分級結果聯絡信箱；問卷尚未進入下一步或儲存內容分級聲明。

## Internal Testing 環境修復（V179）

| 項目 | 狀態 | 驗證／說明 |
| --- | --- | --- |
| versionCode 4 問題 | 已確認 | Google Play 安裝的 App 顯示 staging 預覽提示，且 Google 登入呼叫 staging 後端不存在的 `public.googleAppLoginUrl`；LINE 流程可用但該 AAB 不可作正式驗收。 |
| 根因修復 | 已完成 | `eas.json` 的 store `production` profile 已強制使用 Expo `production` environment；V163／V179 回歸與 TypeScript 通過。 |
| 修復版 AAB | 已完成 | EAS build `66a27fc1-171c-4ac5-a416-e4efb104bc64`；versionCode `5`、production channel、store distribution。 |
| Google Play 修復版本 | 上傳中 | 已建立 Internal Testing release draft `2`，已於此頁選取 versionCode 5 AAB；尚未完成 Google 上傳、預覽或發布。 |

> 在 versionCode 5 完成發布與真機驗收前，不得將 versionCode 4 視為正式 production 版本，亦不應用它驗收 Google 登入。
