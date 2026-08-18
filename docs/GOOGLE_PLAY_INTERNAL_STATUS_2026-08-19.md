# Google Play Internal Testing 狀態核對

核對日期：2026-08-19（GMT+8）

本次僅以已登入的 Google Play Console 進行唯讀查看，未建立版本、未修改測試人員、未送交公開審查，亦未變更任何商店設定。

| 項目 | 核對結果 |
| --- | --- |
| 應用程式 | 小跑豬物流（`com.runpiggy.client`） |
| 測試軌道 | Internal Testing，狀態為啟用 |
| 有效最新版本 | `0.1.0 (5)`，版本說明為「正式環境與 Google 登入修復」 |
| 版本狀態 | 已在內部測試軌道生效，尚未審查公開發布 |
| 後續人工驗收 | 使用受邀 Gmail 安裝 versionCode 5，確認無 staging 提示、Google 登入與 LINE 登入正常 |
| 公開發布 | 尚未送交公開審查；需負責人另行確認 |

> 此紀錄不代表真機功能已完成驗收；其唯一用途是確認目前可供受邀內部測試人員安裝的版本基線。

## App Store Connect 唯讀登入核對

本次在 `https://appstoreconnect.apple.com/apps` 進行唯讀登入檢查時，系統導向 `authResult=FAILED` 的 Apple 登入頁，尚未取得 App Store Connect 工作階段。因此，無法在不進行帳號持有人驗證的情況下確認或建立 iOS App 記錄、啟用 Sign in with Apple、管理 provisioning profile、建立 TestFlight build 或提交審查。

| iOS 發行前置條件 | 目前狀態 |
| --- | --- |
| Apple Developer／App Store Connect 工作階段 | 尚未取得；需帳號持有人完成登入或密碼復原 |
| `com.runpiggy.client` Sign in with Apple capability | 待 Apple Developer 帳號持有人啟用並更新 App ID／Provisioning Profile |
| iOS 內部散布簽章 | 待 Apple Developer 憑證與 provisioning 授權 |
| TestFlight 與公開審查 | 尚未開始；需在簽章、隱私揭露與真機驗收完成後由負責人確認 |

> 本次未嘗試輸入密碼、進行雙因素驗證、建立 App、修改 capability 或提交任何 Apple 平台資料。
