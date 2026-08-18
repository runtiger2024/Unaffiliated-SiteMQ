# Google Play 商店資訊草稿 — 小跑豬傢俱物流

> **適用 App**：小跑豬傢俱物流（客戶端）  
> **Android package**：`com.runpiggy.client`  
> **預設商店語言**：繁體中文（台灣）  
> **狀態**：素材與文字草稿；**尚未送交公開審查或公開上架**。

## 建議商店文案

| 欄位 | 可直接填寫的繁體中文內容 |
| --- | --- |
| App 名稱 | 小跑豬傢俱物流 |
| 短說明 | 海運海快試算、包裹追蹤、集運申請與物流通知，一站完成傢俱跨境運輸。 |
| 類別建議 | 購物（最終以 Play Console 類別選項與實際服務性質為準） |
| 客服信箱 | 2runtigers@gmail.com |
| 隱私權政策 | https://run-piggy.com/privacy |
| 帳號與資料刪除 | https://run-piggy.com/account-deletion |

### 完整說明

小跑豬傢俱物流為台灣使用者提供傢俱跨境運輸的行動服務。您可以在 App 內查看海外倉庫收件資訊、依尺寸與重量預估海運或海快費用、追蹤包裹入庫與集運狀態，並於符合條件時選取包裹建立集運申請。

**主要功能**

* **透明運費試算**：支援海運與海快估算，提供材積、重量、遠端地區與附加費用的清楚明細。
* **包裹與集運管理**：集中檢視包裹、補充預報資訊、選取可集運包裹、查看集運單與付款狀態。
* **地址與發票資料**：管理常用收件地址、預設發票抬頭與統一編號，建立訂單時可快速帶入並再次確認。
* **錢包與付款紀錄**：查看餘額、交易流水與充值入口；實際付款方式依訂單與服務設定顯示。
* **物流通知**：App 內通知中心即時整理服務通知。完成 LINE 綁定後，可接收物流狀態的官方 LINE 通知。
* **帳號選擇**：支援 LINE、Google／Gmail 登入；iOS 版本亦提供 Apple 登入。新會員需填寫常用 Email，以利電子發票資訊處理；此欄位不要求 Email 驗證。

我們持續改善操作介面與資訊透明度，讓傢俱跨境運輸的每個步驟更容易掌握。

## 圖像素材檢核表

| 素材 | 目前狀態 | 檔案／來源 | 上傳前檢核 |
| --- | --- | --- | --- |
| App 圖示 | 已建立候選檔 | `/home/ubuntu/webdev-static-assets/runpiggy-google-play-icon-final-512.png` | 512×512 RGB PNG；已清理原始深色矩形背景，保留豬頭、帽子與「小跑豬」中文字樣比例，置於淺藍底色。上傳前仍應於 Play Console 預覽確認。 |
| Feature Graphic | 已建立候選檔 | `/home/ubuntu/webdev-static-assets/runpiggy-google-play-feature-graphic-final-1024x500.png` | 1024×500 RGB PNG（無透明通道）；使用深藍品牌底色與清理背景後的原始比例 LOGO，沒有未經驗證的功能文字。另有生成版可在完成後評估是否替換。 |
| 手機截圖 1 | 候選已完成 | `/home/ubuntu/webdev-static-assets/store-screenshots/runpiggy-google-play-login.png` | 實際登入頁：LINE、Google／Gmail 登入與 LINE 物流通知說明。 |
| 手機截圖 2 | 候選已完成 | `/home/ubuntu/webdev-static-assets/store-screenshots/runpiggy-google-play-calculator.png` | 實際試算頁：海運／海快費用公式、尺寸／材積切換與台灣地址欄位。 |
| 手機截圖 3 | 候選已完成 | `/home/ubuntu/webdev-static-assets/store-screenshots/runpiggy-google-play-package-prealert.png` | 實際包裹預報頁：商品、物流編號、數量與備註輸入流程。 |
| 手機截圖 4 | 候選已完成 | `/home/ubuntu/webdev-static-assets/store-screenshots/runpiggy-google-play-shipment-create.png` | 實際建立集運頁：四步驟流程、包裹選取與費用確認入口。 |
| 手機截圖 5 | 候選已完成 | `/home/ubuntu/webdev-static-assets/store-screenshots/runpiggy-google-play-furniture.png` | 實際傢俱代購頁：需求提交、詢價與客服聯繫流程。 |

> **截圖原則**：只使用實機或同等的 App 執行畫面；避免用示意資料、未完成頁面、系統通知內容或含個資的畫面。若呈現訂單資料，必須使用不含真實個資的測試資料。

> **擷取紀錄**：公開代理網址下的 Expo Web 預覽因正式 API 跨來源限制顯示「暫時無法載入」，該錯誤畫面已排除，不會用作商店素材。後續擷取將改用本機 `localhost` 原始來源，以保留 App 實際執行畫面。

> **候選進度**：`runpiggy-client-login-screen.png` 已由客戶端實際 Expo App 登入路由擷取，不含會員、包裹或付款個資，可作為登入功能候選畫面。未登入首頁仍會因會員資料保護而顯示錯誤狀態，該畫面已排除；其餘物流頁需以隔離測試登入後的實際畫面擷取。

> **候選進度更新**：`runpiggy-client-calculator-screen.png` 已由客戶端實際 Expo App 試算路由擷取，顯示正式費用公式、尺寸／材積輸入切換與台灣派送地址欄位，不含會員個資，可作為運費試算候選畫面。

> **候選進度更新**：`runpiggy-client-furniture-candidate.png` 已由客戶端實際 Expo App 傢俱代購路由擷取，顯示需求提交、詢價與客服聯繫流程，不含會員、包裹或付款個資，可作為服務流程候選畫面。

> **候選進度更新**：`runpiggy-client-prealert-candidate.png` 已由客戶端實際 Expo App 包裹預報路由擷取，顯示商品、物流編號、數量與備註表單，不含會員、包裹或付款個資，可作為包裹流程候選畫面。`runpiggy-client-public-content-candidate.png` 因公開內容資料讀取失敗而排除，不會用於商店素材。五張 720×1280 候選檔已另行輸出；聯絡表位於 `/home/ubuntu/webdev-static-assets/store-screenshots/runpiggy-google-play-contact-sheet.png`，僅供內部審閱。

## 上傳前最終確認

1. 在 Play Console 的 **Main store listing** 中，使用繁體中文（台灣）填入名稱、短說明、完整說明、客服信箱與隱私權政策網址。
2. 確認所有圖像、截圖與文字確實反映目前 App 功能；Google Play 說明指出 Feature Graphic、截圖與短說明會用於商店頁與其他 Google 宣傳版位。[1]
3. 圖像素材放入後會在所有測試軌與商店頁可見，請先確認不含測試帳號、私人聊天、電話、住址、付款憑證或未公開營運資料。[1]
4. 完成商店資訊不代表公開發布；送交公開審查前，仍需由負責人確認公開版本、商店素材及所有發布候選變更。

## 參考資料

[1]: https://support.google.com/googleplay/android-developer/answer/9866151?hl=en "Google Play Console Help — Add preview assets to showcase your app"
[2]: https://play.google.com/console/about/storelistings/ "Google Play Console — Store listings"
