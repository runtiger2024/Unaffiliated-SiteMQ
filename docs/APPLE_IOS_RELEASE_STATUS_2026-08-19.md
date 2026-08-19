# Apple iOS 發行前置狀態

**更新日期：** 2026-08-19  
**範圍：** 僅限小跑豬客戶端 `com.runpiggy.client`；不得修改既有「跑跑虎」App。

| 項目 | 狀態 | 說明 |
|---|---|---|
| Apple Developer 協議 | 已解除阻擋 | 帳號持有人已接受協議；App Store Connect 不再顯示協議阻擋。 |
| 帳號角色 | 帳號持有人工作階段 | Apple Developer 顯示團隊 `V2NGGZ65S8`；目前已切換至帳號持有人帳號。 |
| App Store Connect App | 已建立 | 小跑豬物流 iOS App 已建立，Apple app ID 為 `6802984473`；僅使用 `com.runpiggy.client`，未修改既有跑跑虎。 |
| Bundle ID | 已建立 | Apple Developer 已建立描述 `Run Piggy Client` 與 explicit Bundle ID `com.runpiggy.client`；識別碼記錄 ID 為 `79VB55X5HP`。 |
| Sign in with Apple | 已啟用 | 已在 `com.runpiggy.client` 的 capability 表單啟用，並顯示為 primary App ID。 |
| 公開 App Store 審查 | 未送出 | 本輪僅處理識別碼、簽章與 TestFlight 前置。 |

## 保護邊界

Apple Developer 團隊內另有既有跑跑虎 App。所有本輪操作均以 `Run Piggy Client` 與 `com.runpiggy.client` 為唯一新增目標；不得開啟、修改、提交或刪除跑跑虎的版本、商店資料、憑證或識別碼。

除 Sign in with Apple 外，尚未啟用任何其他 capability。下一步是使用此 Bundle ID 建立 App Store Connect 的小跑豬 App 記錄與 TestFlight 簽章前置。

## App Store Connect 建立表單

表單僅選用 iOS 平台與 `Run Piggy Client - com.runpiggy.client`，名稱為「小跑豬物流」，SKU 為 `runpiggy-client-ios`，使用者存取權限為完整，主要語言為「繁體中文」。表單已送出並建立小跑豬專屬記錄，未建立或變更任何跑跑虎資源。

## 簽章前置

EAS 的非互動 iOS 建置尚未找到可供內部分發使用的憑證，因此已由 Apple Developer 啟動新的 **Apple Distribution** 憑證申請。對應的 CSR 與私鑰僅存於權限受限的沙箱暫存目錄，未寫入專案、Git 或正式服務。

Apple 已簽發新的 Distribution 憑證（識別碼 `KAV9WPW3Q6`，到期日 2027-08-19，帳號持有人建立）。下載已由帳號持有人瀏覽器觸發，但該瀏覽器的本機下載檔未同步至沙箱，因此在取得 `.cer` 前不能安全產生包含私鑰的 `.p12` 或上傳 EAS。取得憑證後的下一步是建立 `com.runpiggy.client` 的 App Store provisioning profile。

Apple Developer 已建立小跑豬專屬的 App Store provisioning profile：`Run Piggy Client App Store 2026`，綁定 `V2NGGZ65S8.com.runpiggy.client` 與新的 Distribution 憑證，於 2027-08-19 到期。描述檔下載同樣已由帳號持有人瀏覽器觸發，但不會同步至沙箱；後續 EAS 手動簽章需取得 `.cer` 與 `.mobileprovision` 公開檔案，私鑰仍只保留於沙箱受限暫存位置。

## TestFlight build 3

帳號持有人已提供公開 `.cer`、`.mobileprovision` 及 App Store Connect API 私鑰檔。憑證、描述檔與 API 私鑰皆僅安裝於受限且被 Git 忽略的沙箱目錄；文件、專案原始碼與版本控制均不含私鑰、密碼或 API key 內容。

小跑豬客戶端 iOS `production` build 已使用 App Store distribution 簽章完成 EAS 雲端建置，版本為 `0.1.0`、build number `3`，EAS build ID 為 `9cd8d947-7b2c-4a5d-9cbc-4737f2b9e346`。初次 P12 因 Keychain 匯入相容性失敗；改以相容封裝後，重建已成功完成。

帳號持有人已授權 App Store Connect API 供內部開發、測試與報告使用，並建立名稱為 `Run Piggy EAS TestFlight`、App 管理角色的團隊 key。該 key 已僅用於將 build 3 上傳至小跑豬專屬 App Store Connect 記錄；Apple 已成功接收 binary，後續仍由 Apple 進行 TestFlight processing。公開 App Store 審查未送出，既有跑跑虎 App 未被變更。
