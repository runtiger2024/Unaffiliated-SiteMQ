# App JWT Bearer API 雙軌認證遷移設計

## 既有基線

現有 Web 認證已使用 `jose` 簽發 HS256 JWT，但 token 僅放入 httpOnly session cookie；`createContext` 只經由 `sdk.authenticateRequest(req)` 從 cookie 讀取使用者。因此既有 Web 端安全模型可維持，但原生 App 尚無標準 `Authorization: Bearer`、refresh token、裝置撤銷或 API versioning 契約。

## 設計目標

新 App API 必須與現有 Web cookie session **並行**：任何既有 Web、LINE、Email OTP、密碼登入與 staging 測試登入流程均不得中斷。Bearer 驗證僅作為 context 的第二個受控來源；Web Cookie 仍優先用於瀏覽器流量。

| 元件 | 設計 | 安全條件 |
|---|---|---|
| Access token | 15 分鐘 HS256 JWT，claims 為 `sub`、`sid`、`aud=runpiggy-mobile`、`scope`、`jti`。 | 僅接受 Authorization Bearer；固定 issuer/audience/演算法；不得放入 URL 或 local storage。 |
| Refresh token | 30 天、不透明隨機值；DB 僅儲存 SHA-256 雜湊。 | 每次 refresh rotation；重複使用偵測後撤銷同裝置 token family。 |
| 裝置 session | 新增 `app_refresh_tokens` 資料表，記錄 userId、token hash、familyId、deviceName、expiresAt、revokedAt、lastUsedAt。 | 能在帳號設定中列出並撤銷指定裝置。 |
| Context | Cookie session → Bearer access token 的順序解析。 | 同時提供時以 cookie 優先；兩者對應不同使用者則拒絕請求並記錄安全事件。 |
| App endpoints | `/api/v1/auth/otp/verify`、`/refresh`、`/logout`、`/sessions`。 | 僅在 OTP／密碼驗證成功後簽發；staging test login 永不發 App token。 |
| API 契約 | `/api/v1` 逐步包裝既有業務服務，不重寫既有 tRPC。 | 統一 `{ data, error, meta }` 格式、穩定錯誤碼與 pagination。 |

## 實作分批

第一批建立 token service、schema、Bearer context fallback、OTP 與密碼登入後的 App token 簽發、refresh rotation、註銷與完整 Vitest；此批不建立任何 App UI。

第二批建立 `/api/v1` 核心客戶 API：個人資料、包裹、集運單、通知、錢包與上傳 presigned URL。管理端仍保留 Web，避免第一版 App 擴大權限面積。

第三批建立 Expo App：登入、客戶儀表板、包裹、集運單、通知與錢包，再整合 FCM/APNs、隱私政策、商店 metadata 與上架驗收。

## 資料與部署保護

本遷移需要新增資料表與 index，故先在隔離 staging DB migration、測試登入與撤銷，再由使用者另行核准 production migration。既有 users、cookie、資料與 Web URL 不刪除、不改寫；正式 Render service、DB、DNS、流量維持零未授權變更。
