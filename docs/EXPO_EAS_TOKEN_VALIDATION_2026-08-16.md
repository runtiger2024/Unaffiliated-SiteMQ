# Expo／EAS Token 驗證紀錄

**日期：** 2026-08-16（GMT+8）

本專案以官方文件所述的 `EXPO_TOKEN` 環境變數模式執行唯讀 `eas whoami`，已確認 token 可存取 `runpiggy` 帳號。驗證沒有建立、修改或提交任何 Expo 發行資源；後續 Android preview APK 僅使用既有 EAS project ID 與 `preview` profile，該 profile 固定指向隔離 staging API。

官方文件指出，access token 會覆寫帳號密碼登入；使用 token 的 EAS build 需要 App 已連結 EAS project。若 token 外洩，可在 Expo 的 Access Token 設定頁撤銷，而無須更改帳號密碼。[1]

## 來源

[1] [Expo Docs — Programmatic access](https://docs.expo.dev/accounts/programmatic-access/)
