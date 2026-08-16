# LINE、Apple 登入與 OTA 外部前置條件

本文件記錄已完成的程式實作與仍需帳號擁有人在第三方控制台完成的設定。此類設定不會修改正式網站頁面、Web 部署、DNS 或既有使用者資料。

| 項目 | 已完成的程式能力 | 尚需外部設定 |
|---|---|---|
| LINE 原生登入 | 使用短效單次 code 回到 `piggy://`／`piggy-admin://`，App 再以 TLS 交換 App JWT；URL 不含 access token 或 refresh token。 | 在 LINE Developers Console 將 production 與 staging API 的 `https://<host>/api/line/callback` 加入 LINE Login callback URL 白名單。 |
| LINE 新會員 Email | LINE 新會員登入後導向 Email 補件，未完成 Email 驗證時 App v1 拒絕建立集運單。 | 確認正式 Email 服務可寄送驗證信，並測試電子發票通知信箱。 |
| Apple 登入（iOS） | iOS 使用系統 Sign in with Apple 按鈕；伺服器驗證 Apple JWK、issuer、audience 與 nonce，再簽發 App JWT。 | Apple Developer 啟用 `com.runpiggy.client` 的 Sign in with Apple capability，更新 Provisioning Profile／iOS build，並於 App Store Connect 完成隱私資料填報。 |
| OTA | 雙 App 啟動時僅針對相同 `runtimeVersion` 與 EAS channel 檢查、下載並重啟套用已簽名更新；失敗時繼續使用當前版本。 | 每個 channel 的第一個原生 build 完成後，才可使用 EAS Update 發布 JavaScript／資產更新；原生權限、SDK 或 runtimeVersion 變更仍需重建 APK／iOS 包。 |
| OAuth schema | 已產生 `app_oauth_handoffs` 非破壞性資料表遷移。 | 先由隔離 staging 資料庫套用並驗證；Render 的目前 build／start 指令不會自動執行 Drizzle migration，因此不得直接假設正式 DB 已更新。 |

## Apple 官方依據

Apple 的人機介面指引指出，Sign in with Apple 可讓使用者用 Apple Account 設定或登入帳號，並應使用系統提供的按鈕；若收集額外資訊，需明確說明其必要性。[1]

Apple 也指出，上傳新 App 或更新時，App Store Connect 必須填寫 App Privacy 資料收集實務；Email、姓名、電話、地址等若為 App 功能持續收集的資料，應如實揭露。[2]

## 上線前驗收邊界

1. 先在 staging 套用資料表遷移與 LINE callback 白名單，完成 client／admin LINE 登入與 Email 補件真機測試。
2. Apple capability 與 iOS 簽章更新完成後，建置 iOS internal build，測試 Apple 登入、私密轉送 Email 及 Email 補件。
3. 對每個 EAS channel 先建立含 `expo-updates` 的原生 baseline build，再發布同 channel 的 OTA 測試更新；禁止跨 staging／production channel 推送。
4. 上述驗收通過後，才進入 TestFlight／Google Play internal testing；商店公開送審與發行必須由帳號擁有人最後確認。

## 來源

[1] [Apple Human Interface Guidelines — Sign in with Apple](https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple)

[2] [Apple — App privacy details on the App Store](https://developer.apple.com/app-store/app-privacy-details/)
