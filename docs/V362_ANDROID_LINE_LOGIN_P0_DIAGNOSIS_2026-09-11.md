# V362｜Android LINE 登入交換失敗 P0 診斷與修復

**日期：**2026-09-11（GMT+8）  
**影響範圍：**Android 客戶端的 LINE 登入／註冊。  
**不受影響範圍：**Android 管理端、Google Play 商店 binary、iOS build 14 的 Apple App Review。

## 使用者錄影與正式環境證據

使用者提供的 Android 錄影顯示，按下「使用 LINE 登入／註冊」後，外部頁面顯示成功並自動返回 App；隨後 App 顯示「登入交換失敗，請返回後重新嘗試。」並回到登入頁。這個文字只會由 `app/auth/complete.tsx` 的 custom-scheme completion route 顯示，證明 Android 已收到 `piggy://auth/complete` 回呼，但回呼的安全交換階段未能完成。

正式 Render 應用程式日誌在錄影時段記錄多次 `[LINE App OAuth] Authorization started`，代表正式 API 已成功建立短效 OAuth state 與授權 URL。因 native app 成功 callback 不額外輸出成功 console，日誌不能單獨證明 code 是否已被第二條入口消費；但錄影與客戶端程式路徑已足以定位客戶端競態。

## 根因

Android 的 `piggy://auth/complete` 同時可能由下列三個客戶端入口處理：

| 入口 | 修復前行為 | 風險 |
|---|---|---|
| `Linking` listener | Android 收到 URL 時呼叫登入頁的 `finishLineCallback` | 可能先交換一次性 handoff code。 |
| `WebBrowser.openAuthSessionAsync` result | Custom Tab 成功結束時再呼叫登入頁的 `finishLineCallback` | 與 listener／Router 時序不同時可能再次處理。 |
| Expo Router `/auth/complete` | route mount 時自行呼叫 `exchangeLineCode` | 影片中的錯誤頁即來自此入口。 |

伺服器 handoff code 是有意設計為一次性使用；同一 code 被延遲的第二入口重送時，後端會拒絕並造成使用者看到交換失敗。雖然 client 已有 module-level promise 去重，三個入口的非同步路由與元件重新掛載仍留下時序邊界，無法將 Android 交易所有權明確收斂。

## V362 最小化修復

修復後，Android 將 **Expo Router `app/auth/complete.tsx` 指定為唯一的 LINE handoff code 交換入口**。登入頁不再在 Android 設置競爭的 `Linking` listener，且 `openAuthSessionAsync` 回傳成功 URL 時不再第二次交換。iOS 保留已經 TestFlight smoke test 通過的 `openAuthSessionAsync` 成功結果處理，因此 V362 將僅針對 Android 平台發布。

此外，`app/auth/complete.tsx` 新增 callback key ref，避免 Android Custom Tab 關閉過程中 Expo Router 對相同 URL 重渲染而再次開始交換。這是純 JavaScript／路由所有權修正，沒有調整 URL scheme、權限、Expo runtime 或任何原生設定。

## 驗證結果

| 驗證項目 | 結果 |
|---|---|
| V343、V353、V354 與新 V362 OAuth 契約測試 | 4 檔、9 項通過 |
| 全量行動端 Vitest | 8 檔、20 項通過 |
| TypeScript | `pnpm check` 通過 |
| Android Hermes JavaScript bundle export | 通過；正式 API 與 `staging=false` 設定下成功輸出 |
| iOS binary／Apple submission | 未建立、未修改、未撤回 |

## 發行建議

經使用者授權後，已於 2026-09-11 發布 `piggy-mobile-full` 的 **Android-only `production` OTA**。發布時明確指定 `EXPO_PUBLIC_API_BASE_URL=https://runpiggy-api.onrender.com`、`EXPO_PUBLIC_STAGING_MODE=false` 及 Android 平台。唯讀核對結果如下：

| 欄位 | 已核對值 |
|---|---|
| Branch | `production` |
| Runtime | `0.1.0` |
| Platform | `android`（僅 Android） |
| Update group ID | `37d2c079-8846-4a94-af92-20b3e05f73d9` |
| Android update ID | `01a09032-f662-7d5b-b300-fe51da29df81` |

本次不會產生 Google Play 新版本，也不會向 iOS 發送新的 OTA，因此不會改變正在 Apple 審查的 build 14。下一步應以 Android 一般客戶端完整關閉、重開兩次，連續測試 LINE 登入至少三次；成功標準是每次都自動返回 App 並前往首頁或 Email 設定頁，不顯示交換失敗。
