# Expo 客戶端 App 基線

## 目標

原生 iOS 與 Android App 將作為**獨立 Expo 專案**建立，僅透過已驗收的 App JWT 與 `/api/v1` 存取小跑豬後端。現有 React Web、tRPC、Cookie session、正式使用者資料與網域不會被搬移或替換。

## 第一版客戶端範圍

第一版採客戶端優先，包含 Email OTP 登入、SecureStore refresh token、個人資料、包裹、集運單、通知、錢包與付款憑證上傳。管理端繼續保留既有 Web，避免在 App 初版引入過大的管理權限與上架風險。

| App 層 | 已就緒後端基線 | 後續 App 工作 |
|---|---|---|
| 認證 | App JWT access/refresh、Bearer fallback、裝置 session | SecureStore、token refresh interceptor、登入／登出畫面 |
| 客戶資料 | `/api/v1/me`、packages、shipments、wallet | 底部分頁、資料型別、loading/error/retry UI |
| 通知與上傳 | `/api/v1/notifications`、Bearer 上傳相容 | 通知列表、已讀操作、照片選取與上傳進度 |
| 後續寫入 | 既有 tRPC user-bound 邏輯 | 預報包裹、個人資料、集運單提交的版本化 App API |

## 專案邊界

Expo 專案建立後需採用 Expo Router、React Native、TypeScript、TanStack Query 與 Expo SecureStore。所有 token 僅存於 SecureStore；不得存入 AsyncStorage、URL、log 或 source control。App API base URL 由環境設定提供，開發與 staging 先使用 staging URL；production URL 需待正式上架前另行核准。
