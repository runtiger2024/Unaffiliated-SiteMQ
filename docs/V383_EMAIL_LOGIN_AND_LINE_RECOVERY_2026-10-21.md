# V383：Email 登入帳戶辨識與 LINE 授權中斷修復

日期：2026-10-21

## 事件結論

本次以正式資料庫與服務日誌進行唯讀稽核。指定會員帳戶仍為啟用狀態，並已有有效密碼雜湊；其帳戶主識別並非 `email:` 前綴，而是 Apple 建立的外部身份。因此，使用者在網站的 Email／密碼登入輸入正確 Email 時，舊程式只以 `email:<輸入 Email>` 尋找 `openId`，錯誤判定為「Email 尚未註冊」。帳戶並未遺失，也沒有更動任何會員資料。

同時，提供的 LINE 畫面是 LINE 授權頁在尚未回到小跑豬 callback 前回覆 HTTP 400。正式服務日誌沒有對應的 callback、交換碼或 handoff 失敗，代表請求在 LINE 端就被拒絕，並非本系統重複使用交換碼或後端登入失敗。現有正式 LINE 設定、redirect URI 與 App handoff state 保持可用；這次不變更 LINE 憑證、channel 設定、帳戶綁定或任何已登入會員資料。

## 修復內容

### 1. Email／密碼登入

- `emailPasswordLogin` 改為以使用者 `email` 查找會員，不再假設 Email 登入帳戶的 `openId` 必為 `email:<Email>`。
- Email 會先去除前後空白並轉為小寫；資料庫比對使用 `LOWER(email)`，避免大小寫造成已註冊帳戶被誤判。
- 登入成功後，以既有會員的實際 `openId` 建立 session，維持 Apple、LINE、Google 與 Email 身份原有關聯，不自動合併帳戶。
- 若外部登入會員從未設定密碼，明確提示使用原身份登入後再設定密碼，而非錯稱 Email 未註冊。
- 網站登入視窗加入說明：以 Apple／LINE 建立的會員設定密碼後，可使用同一 Email 登入。

### 2. LINE 授權中斷

- iOS／Android App 對非使用者取消的 AuthSession 結果提供明確可重試提示。
- 當 LINE 授權頁顯示 400 時，客戶可關閉該頁後重試；若 LINE 暫時仍無法完成，可先以 Apple 或 Google 登入，再到會員中心綁定 LINE。
- 原本的 Android Router 單一交換、iOS AuthSession、深連結與 session recovery 流程均保留，避免修正提示時引入重複交換碼問題。

### 3. 忘記密碼外寄韌性

- SendGrid 寄送失敗時，如果日後配置 SMTP，系統會自動嘗試 SMTP 備援。
- 本次唯讀稽核顯示正式環境目前沒有可用 SMTP 備援設定，因此不能以本次修復替代外寄服務的設定工作；此項不影響指定會員現有 Apple 登入，也不需寄信即可套用 Email 帳戶查找修正。

## 已完成驗證

| 類別 | 結果 |
|---|---|
| 帳戶、外部身份、登入方式、LINE handoff 與 callback | 正式資料與服務日誌唯讀稽核完成；未更動帳戶或憑證 |
| 網站登入／LINE／密碼管理回歸 | V285、V383、密碼管理共 25 項通過 |
| 行動端登入回歸 | 完整 Vitest 20 檔／54 項通過 |
| 型別與網站 production build | 通過 |
| Diff 檢查 | 通過 |
| iOS／Android Hermes export | runtime `0.1.0`、`0.1.1` 均以正式 API與 `staging=false` 匯出通過 |

網站完整歷史測試仍有既知基線問題：部分舊測試依賴已移除的歷史行動端目錄或過期流程。已將 V285 OAuth 回歸測試改為目前的 `/home/ubuntu/piggy-mobile-full` 專案與現行登入流程；本次相關測試均已通過，未修改其他無關舊測試以避免掩蓋既有問題。

## 發布範圍與回復

本次包含後端 Email 帳戶查找與前端登入說明，故需先部署正式 Render 服務；行動端 LINE 提示需發布公開 client `production` OTA。兩者均為 JavaScript／TypeScript 變更，不需資料庫 migration、Android 管理端 OTA、Google Play 或 App Store 新 binary。

預定發布時需固定：

- 正式 API：`https://runpiggy-api.onrender.com`
- `EXPO_PUBLIC_STAGING_MODE=false`
- 公開 client channel：`production`
- runtime：`0.1.0` 與 `0.1.1` 分別發布 iOS／Android 更新

## 正式發布結果

使用者於 2026-10-21 明確授權後，Render 已自動將 V383 commit 部署至正式服務，deploy `dep-dbc8p3u7bikc73fpf0f0` 為 `live`。部署後 `run-piggy.com` 首頁、`/dashboard` 與 API health 均回傳 HTTP 200；啟動日誌確認服務正常接流量，未見 V383 相關啟動錯誤。

公開 client 已發布至 Expo `production` channel，固定使用正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`：

| runtime | OTA group | Android update | iOS update |
|---|---|---|---|
| `0.1.0` | `8027e2b8-e526-47c0-b39c-50b82cad5336` | `01a15e48-5d93-7e14-a37e-5cd295c7a0ef` | `01a15e48-5d93-7238-95bd-205b43b06c6d` |
| `0.1.1` | `636868ec-e354-4d51-97a0-ef38c7aa7b75` | `01a15e49-b864-714b-81c6-8474984597ad` | `01a15e49-b864-74dc-bca8-4cda28c08a69` |

四個更新皆已唯讀核對為 `production` branch、各自正確 runtime、iOS 與 Android 各一筆，且 `isRollBackToEmbedded=false`。未建立或提交 Google Play／App Store 新 binary，未發布 Android 管理端 OTA，未變更資料庫、LINE 憑證或任何會員帳戶資料。
