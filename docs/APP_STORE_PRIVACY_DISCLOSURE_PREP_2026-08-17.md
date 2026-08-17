# 小跑豬雙 App 商店隱私揭露準備表

**版本：** 2026-08-17（送審前工作稿）  
**公開網址：** [隱私權政策](https://run-piggy.com/privacy)；[帳號與資料刪除](https://run-piggy.com/account-deletion)  
**客服窗口：** [2runtigers@gmail.com](mailto:2runtigers@gmail.com)

> 本文件是根據目前程式 schema、原生設定、登入、付款、發票與媒體上傳流程編製的送審工作稿，不是商店表單的自動填寫結果。Apple App Privacy 與 Google Play Data Safety 必須在送審時，依實際 production build、後端設定與第三方 SDK 的現況逐欄核定；不得以本文件替代最終平台聲明。

## 1. App 與公開連結

| 對象 | 客戶端 App | 管理端 App |
|---|---|---|
| 商店識別 | `com.runpiggy.client` | `com.runpiggy.admin` |
| 主要對象 | 物流／集運會員 | 受授權的倉庫、客服與營運管理人員 |
| 登入 | LINE；iOS 顯示 Sign in with Apple | LINE，且後端需驗證有效管理職務／權限 |
| 特殊原生功能 | 選取／上傳商品、付款或物流圖片；系統瀏覽器付款交接 | 相機掃描物流條碼、入庫拍照、選取圖片 |
| 隱私政策 | `https://run-piggy.com/privacy` | `https://run-piggy.com/privacy` |
| 資料刪除 | `https://run-piggy.com/account-deletion` | `https://run-piggy.com/account-deletion` |
| 支援信箱 | `2runtigers@gmail.com` | `2runtigers@gmail.com` |

## 2. 已驗證的資料處理盤點

| 資料群組 | 代表欄位／功能 | 主要用途 | 商店揭露核對方向 |
|---|---|---|---|
| 聯絡與帳號資料 | 姓名、Email、電話、會員編號、LINE 使用者資料、Apple 身分資料 | 登入、會員服務、通知、電子發票聯絡 | Apple：Contact Info／User ID；Google：Personal info；依 build 的實際蒐集情況填寫。 |
| 地址與收件資料 | 收件人姓名、電話、地址、身分或報關所需資料 | 物流、集運、配送、報關與客服 | Apple／Google 對地址與其他敏感身分資料分別填報，確認是否與身分連結。 |
| 物流與商品資料 | 物流編號、商品名稱／規格、圖片、箱規、備註、配送狀態 | 預報、倉儲、運費、集運與配送 | Apple：User Content／Other Data；Google：Photos and videos、Other user-generated content、Other。 |
| 付款與發票資料 | 訂單金額、付款狀態、轉帳憑證、錢包、統編、抬頭、發票載具及 Email | 金流、電子發票、退款、會計與爭議處理 | Apple：Financial Info／Contact Info；Google：Financial info／Personal info。完整支付卡資料不由 App 後端保存時，不應勾選 Card data。 |
| 使用與安全資料 | 登入時間、裝置名稱、token hash、權限、活動日誌、LINE 推播紀錄 | 帳號保護、工作階段管理、管理權限與稽核 | Apple：User ID／Diagnostics 或 Other Data 的最終分類須以實際 SDK 行為確認；Google：App info and performance／Other，僅在確有蒐集時聲明。 |
| 相片與相機 | 客戶上傳的商品／付款圖片；管理端入庫照片、條碼掃描 | 物流證明、倉儲與付款審核 | 客戶端與管理端分開填寫。管理端的 Camera 權限及用途不可直接套用至客戶端。 |
| 公開內容 | 筆記、評論、名稱與頭像（使用者主動發表時） | 社群／內容服務及審核 | Apple：User Content；Google：Other user-generated content。確認是否已於 production 對使用者開放後再聲明。 |

## 3. App Store Connect 填寫規則

1. 先在 **App Privacy** 為兩個 App 分別建立資料對照；相同後端不代表相同原生功能或相同資料處理。Apple 要求在 App Store Connect 填寫隱私實務，並提供使用者可存取的隱私權政策 URL。[1] [2]
2. 客戶端 iOS 若啟用 Sign in with Apple，需確認 App ID capability、production provisioning profile 與 Apple login 的實測流程；管理端不應因為同屬小跑豬就宣告客戶端 Apple 登入資料。
3. 付款頁採系統瀏覽器交接時，仍須按 App 實際蒐集的訂單、付款狀態與憑證資料填寫；不要因信用卡欄位在第三方金流頁面輸入，就誤報 App 後端保存卡號。
4. 如未導入廣告 SDK 或跨 App／跨網站追蹤，不應勾選 Tracking；在最終送審前仍須以 production build 的所有 SDK 與網路請求複核。

## 4. Google Play Console 填寫規則

1. 在 **Data safety** 中，為客戶端與管理端各自回答資料蒐集、資料分享、安全傳輸、帳號建立與資料刪除問題。Google Play 對提供帳號建立功能的 App 另要求提供可由使用者發起帳號刪除的公開網址。[3]
2. `https://run-piggy.com/account-deletion` 必須保持匿名可開啟、HTTPS、清楚說明申請方法、身分核驗、可刪除範圍與依法保留例外；不得導向登入頁、空白頁或僅要求使用者聯絡 App 內客服。
3. 將相機、相片／檔案、地址、付款／發票、使用者內容與裝置安全資料，逐項標示為「蒐集」或「分享」前，先確認其是否傳至外部伺服器、供應商或僅保留在裝置端。服務提供者代為處理的資料也須依 Google 定義重新核對。
4. 先使用 Google Play Internal／Closed Testing 驗證，再提交公開 production release；上傳 AAB 不會自動完成 Data safety、內容分級、隱私政策或商店素材。[4]

## 5. 送審前必做核對

| 核對項目 | 客戶端 | 管理端 | 責任方 |
|---|---|---|---|
| 隱私政策與資料刪除網址匿名可開啟 | 必做 | 必做 | 工程端驗證、業務覆核 |
| Apple App Privacy／Google Data Safety | 必做 | 必做 | 帳號擁有人填寫、工程端提供對照 |
| 商店支援信箱 | `2runtigers@gmail.com` | `2runtigers@gmail.com` | 業務確認收信與回覆流程 |
| App icon、截圖、商店描述、分類、年齡分級 | 必做 | 必做 | 業務＋設計／工程 |
| LINE 登入與 Apple 登入實測 | 必做（iOS 含 Apple） | LINE 管理權限實測 | 測試人員＋工程 |
| 相機／相片權限實測 | 圖片選取／上傳 | 掃碼與入庫拍照 | 測試人員＋工程 |
| 帳號／資料刪除申請收件與身分核驗演練 | 必做 | 必做 | 客服／營運 |
| 測試軌道 | TestFlight、Play Internal／Closed | TestFlight、Play Internal／Closed | 帳號擁有人＋工程 |

## 6. 仍待營運確認的內容

* 對外法人／商號全名、統編、實體地址及隱私責任聯絡窗口。
* 實際啟用的金流供應商、電子發票供應商、雲端／媒體服務及其資料處理地。
* 發票、付款、物流、照片、活動日誌及備份的保存期限與刪除／匿名化規則。
* 客服收件、身分核驗、申請處理時程與爭議升級流程。
* production build 所含的完整 SDK／第三方網路請求清單，以及原生推播是否在商店第一版啟用。

## References

[1] [Apple Developer — App Privacy Details](https://developer.apple.com/app-store/app-privacy-details/)  
[2] [Apple App Store Connect Help — Manage app privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/)  
[3] [Google Play Console Help — Account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)  
[4] [Expo — Submit to app stores](https://docs.expo.dev/deploy/submit-to-app-stores/)
