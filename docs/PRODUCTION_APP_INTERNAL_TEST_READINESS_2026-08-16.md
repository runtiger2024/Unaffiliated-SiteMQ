# 小跑豬正式 App 內部測試與上架準備

**日期：**2026-08-16  
**原則：**此計畫只建立原生 App 的正式 API 內部測試能力；不變更正式網頁版、Web 部署、資料庫 schema、DNS、staging 或商店公開發行。

## 已完成的正式發行基線

| 項目 | 客戶端 | 管理端 | 驗證／邊界 |
|---|---|---|---|
| App 識別碼 | `com.runpiggy.client` | `com.runpiggy.admin` | 不影響既有網頁版。 |
| 正式 API | `https://runpiggy-api.onrender.com` | `https://runpiggy-api.onrender.com` | 僅由新增的 `productionInternal` profile 使用。 |
| Staging 隔離 | preview 仍指向 `runpiggy-staging` | preview 仍指向 `runpiggy-staging` | 正式與 staging 版本可同時存在。 |
| 登入 | OTP 與 App JWT | OTP 與 App JWT | 管理端已改用專用 admin 認證封裝；staging 白名單登入只在 staging 啟用。 |
| Android 內部測試 | 已提交 productionInternal build | 已提交 productionInternal build | 僅 internal distribution，不會送至 Google Play。 |
| 深連結 | `piggy://` scheme | `piggy-admin://` scheme | Universal/App Link 為後續增強，未阻礙內部測試。 |

## 內部測試必要驗收

| App | 測試人員可執行範圍 | 禁止操作 |
|---|---|---|
| 客戶端 | 正式帳號 OTP 登入、讀取包裹／集運／錢包、費用預覽、偏遠地區判別、付款頁安全瀏覽器交接、登出與 token refresh。 | 不以測試為目的建立真實付款或無法回復的集運訂單。 |
| 管理端 | 正式管理員 OTP 登入、唯讀儀表板、包裹與集運查詢、PDF／CSV 產生、LINE 草稿管理、登出與權限確認。 | 不對真實會員進行退款、刪除、狀態變更、廣播外發或大量匯入。 |

> 正式 API 已可達；受保護資料端點必須在 App JWT 後才會回應，未授權回應不代表服務不可用。

## 商店送審前仍需帳號擁有人完成

| 平台 | 必要項目 |
|---|---|
| Apple | Apple Developer Program、App Store Connect App Record、Distribution Certificate／Provisioning、TestFlight 測試群組、App Privacy Details、截圖、支援網址與隱私政策網址。 |
| Google | Google Play Console、App 建立、開發者身分驗證、Data Safety、內容分級、隱私政策、Internal／Closed Testing 軌道與商店素材。 |
| 共通 | 最終商店名稱、1024×1024 icon、截圖、商店描述、客服信箱／網址、隱私政策 URL、帳號刪除／資料請求處理方式。 |

## 後續發布順序

1. 下載並真機驗收 `productionInternal` Android APK；先做唯讀及可逆測試。
2. 由帳號擁有人提供 Apple／Google 發行權限後，建立 iOS TestFlight 與 Google Play Internal Testing 軌道。
3. 完成商店隱私、安全表單與素材，執行封閉測試。
4. 由帳號擁有人確認送審；公開發行與漸進推送必須另行確認。
