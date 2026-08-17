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

## 7. 商店帳號存取檢查紀錄

2026-08-17 已開啟 App Store Connect 登入入口進行唯讀存取檢查。當前瀏覽器未帶入可用的 App Store Connect 登入工作階段，頁面停留於 Apple 登入載入狀態；尚未建立 app record、輸入帳號資料、上傳 binary、提交 TestFlight 或送審。待帳號擁有人於既有 Apple ID 工作階段完成登入及雙因素驗證後，再核對角色權限並建立非公開測試軌道。

同日已開啟 Google Play Console。瀏覽器已導向 Google 帳號登入頁，顯示 Email／電話輸入欄位，代表目前沒有可用的 Play Console 登入工作階段；尚未輸入帳號資料、建立應用程式、上傳 AAB、建立測試軌道或提交審查。

登入後已確認開發者帳戶為「跑得快國際貿易有限公司」，並已開啟新應用程式表單。帳號擁有人已明確確認可建立下列非公開草稿，並確認 Google Play Developer Program 政策及美國出口法律聲明：客戶端名稱「小跑豬物流」、套件 `com.runpiggy.client`；管理端名稱「小跑豬物流管理端」、套件 `com.runpiggy.admin`。兩者預設繁體中文（台灣）、應用程式、免費、台灣首發；此紀錄時客戶端表單僅完成名稱與套件欄位填入，尚未按下建立、未上傳 AAB、未建立測試軌道、未送審或公開。

後續已確認客戶端表單實際選取「應用程式」與「免費」，Google Play Developer Program 政策符合聲明及美國出口法律聲明皆為已勾選狀態；Google 亦顯示自動防護功能提示。建立按鈕尚未送出，因此沒有建立、上傳或公開任何版本。

Google Play 已在表單中回報 `com.runpiggy.client`「可以使用這個套件名稱」。此時仍停留在建立頁，需由主控台完成建立後才能取得 App record；尚未上傳 AAB、建立測試軌道、送審或公開。

客戶端 Google Play App record 已建立成功：名稱「小跑豬物流」、套件 `com.runpiggy.client`、Google Play app ID `4972428590705796768`。主控台目前僅顯示初始設定與最多 100 位內部測試人員的建議工作，尚未上傳 AAB、建立 release、開放封閉／公開測試、送審或發行正式版。

建立客戶端草稿後，Google Play Console 的應用程式列表已顯示該 App 為「草稿」。建立第二個管理端 App record 時，主控台顯示「完成帳戶驗證即可建立新應用程式」。唯讀檢查 Android 開發人員驗證頁後，頁面指向「套件名稱／身分識別」驗證流程與 Android 開發人員驗證網站；此帳戶驗證需由帳號擁有人提供或確認必要組織身分資料後完成。未嘗試登入驗證網站、未提交身分資料，亦未建立管理端草稿、上傳 AAB、建立測試或公開發行。

身分識別分頁已可唯讀顯示機構名稱與台灣地址資料，資料來源為 Play 管理中心開發人員帳戶；本次沒有修改該資料或替帳號擁有人提交驗證。

開發人員帳戶總覽顯示機構類型、網站與公開聯絡欄位已有平台驗證標記。儘管相關資料已顯示，應用程式列表的「建立應用程式」仍提示需完成帳戶驗證才能新增下一個 App record；因此管理端 `com.runpiggy.admin` 仍暫時無法建立。未變更開發人員名稱、網站、電話、Email、組織資料或付款資料。

客戶端草稿的 Google Play 初始設定共列出 11 項：隱私權政策、登入詳細資料、廣告、內容分級、目標對象、資料安全性、政府應用程式、金融功能、健康、應用程式類別／詳細聯絡資料與商店資訊。此清單與本專案的 `APP_STORE_PRIVACY_DISCLOSURE_PREP_2026-08-17.md` 對照文件一致；當前已開啟隱私權政策表單，待填入已公開驗證的 HTTPS 網址。

客戶端草稿的隱私權政策欄位已填入 `https://run-piggy.com/privacy`；該網址已在正式網站以匿名 HTTPS 驗證。此時欄位變更尚未按下 Google Play 的「儲存」，也尚未送交審查或公開發行。

Google Play 已回報隱私權政策網址「已儲存變更」，並說明僅會先存放在發布總覽，須另行送交審查才會生效。本次未送交審查、未上傳 AAB、未建立 release，亦未對任何使用者公開 App。

後續 Google Play 應用程式列表已顯示「已成功註冊所有應用程式，符合 Android 開發人員驗證規定」，且「建立應用程式」入口恢復可用。先前限制已解除，管理端 `com.runpiggy.admin` 可依帳號擁有人已確認的名稱、套件、免費及繁體中文（台灣）設定建立非公開草稿；此時仍未建立管理端 record、上傳 AAB、建立 release、送審或公開發行。

管理端建立表單已開啟，頁面具有兩個空白文字欄位、應用程式／遊戲與免費／付費選項，以及兩項帳號擁有人已確認的政策與出口法律聲明。此時「建立應用程式」按鈕仍因必填資料尚未填入而停用；尚未寫入任何資料或送出表單。

管理端表單已填入顯示名稱「小跑豬物流管理端」與套件 `com.runpiggy.admin`，預設語言保持繁體中文（台灣）。表單尚未勾選聲明、未提交建立、未上傳 AAB、未建立 release、未送審或公開發行。

依帳號擁有人先前確認，管理端表單已實際選取「應用程式」及「免費」，且 Google Play Developer Program 政策符合聲明與美國出口法律聲明均為已勾選狀態。表單尚未送出建立；未上傳 AAB、未建立 release、未送審或公開發行。

已在 Google Play 表單啟動 `com.runpiggy.admin` 的套件名稱可用性檢查；平台顯示自動防護說明提示，但尚未回覆套件檢查結果，也未建立管理端 App record。

Google Play 已確認 `com.runpiggy.admin`「可以使用這個套件名稱」。依帳號擁有人先前確認，已送出管理端非公開草稿建立請求；此時尚待平台回應建立結果，未上傳 AAB、未建立 release、未送審或公開發行。

Google Play 已將瀏覽器導向管理端 App dashboard URL，路徑含 Google Play app ID `4975939230044584694`，表示已取得新的 App record 路由。主控台仍在載入，待完整頁面載入後再確認草稿狀態；本階段未上傳 AAB、未建立 release、未送審或公開發行。

管理端 dashboard 已完整載入，名稱為「小跑豬物流管理端」，Google Play app ID `4975939230044584694`，處於初始草稿設定階段；未上傳 AAB、未建立 release、未送審或公開發行。客戶端 dashboard 已顯示隱私權政策為 11 項內容設定中的第 1 項完成，其餘登入詳細資料、廣告、內容分級、目標對象、資料安全性、政府應用程式、金融功能、健康、分類／聯絡資料與商店資訊尚未提交。

客戶端「應用程式內容」總覽已確認尚有九項政策聲明需處理：廣告、登入詳細資料、內容分級、目標對象及內容、資料安全性、廣告 ID、政府應用程式、金融功能與健康應用程式。此後將僅依專案實際功能與已公開的隱私權政策填寫，不會將任何草稿送交 Google 審查或公開發行。

客戶端廣告聲明表單已確認選項。專案未整合廣告聯播網、未顯示第三方廣告、未經營廣告版位，故準備以實際狀態選取「否，我的應用程式不含廣告」；此時尚未儲存表單或送交審查。

表單已選取「否，我的應用程式不含廣告」。平台將此項變更暫存為可寫入發布總覽的內容；尚待按下正確的「儲存」控制項，未送交審查或公開發行。

Google Play 已確認客戶端「不含廣告」聲明儲存成功。該聲明僅在發布總覽等待後續審查，未送交 Google、未上傳 AAB、未建立 release、未公開發行。

重新載入客戶端應用程式內容總覽後，Google Play 已將廣告聲明移至已處理項目，需處理聲明由 9 項降為 8 項。未完成項目為登入詳細資料、內容分級、目標對象及內容、資料安全性、廣告 ID、政府應用程式、金融功能與健康應用程式。

客戶端政府應用程式聲明表單已開啟。小跑豬由跑得快國際貿易有限公司營運，提供民營家具物流服務，不是政府開發或代表政府提供的服務；將依實際性質選取「否」。此時尚未儲存、送交審查或公開發行。

Google Play 已確認客戶端「非政府應用程式」聲明儲存成功。該聲明僅在發布總覽等待後續審查，未送交 Google、未上傳 AAB、未建立 release、未公開發行。

重新載入客戶端應用程式內容總覽後，Google Play 已將政府應用程式聲明移至已處理項目，需處理聲明由 8 項降為 7 項。未完成項目為登入詳細資料、內容分級、目標對象及內容、資料安全性、廣告 ID、金融功能與健康應用程式；其中登入審核存取方式、目標年齡與電子錢包／付款功能分類需帳號擁有人確認，避免對審查平台作出不正確陳述。

## Google OAuth 準備檢查

2026-08-17 已以目前已登入的 Google 帳號開啟 Google Cloud Console 的 OAuth 憑證頁並檢查專案選取器。帳號目前未顯示任何可選取的 Cloud 專案，因此尚未有可安全重用的 Google OAuth client。Google 登入功能須先建立專屬 Cloud 專案、完成 OAuth 同意畫面、登記網站與原生 App redirect／client IDs，並將 server-side audience allowlist 及行動端 public client IDs 以受控設定方式保存；本檢查未建立或修改任何 Google Cloud 資源。

其後已依 Google／Gmail 登入需求建立獨立的 Google Cloud 專案 `RunPiggy OAuth`（project ID：`runpiggy-oauth`）。專案目前沒有 API key、OAuth client 或服務帳戶；尚待設定 OAuth 同意畫面及分別建立網站、Android、iOS client IDs。此專案僅用於身分驗證，不啟用付費服務。

Google Auth Platform 已開啟，但新建專案在平台介面仍處於初始化／選取專案狀態；在 OAuth 同意畫面、品牌資訊或 client ID 未確認儲存前，不得視為 Google 登入已啟用。

OAuth 品牌建立流程已填入使用者可見名稱「小跑豬物流」。Google Cloud 只允許目前帳號可驗證的 `rruntiger@gmail.com` 作為 OAuth 同意／技術支援信箱；該信箱僅用於 Google 同意畫面相關技術聯絡。對外客服、隱私資料請求及刪除申請仍維持 `2runtigers@gmail.com`，並已在公開政策及 Google Play 草稿中使用。

在尚未按下 Google Auth Platform 的「建立」前，瀏覽器工作階段意外回到空白頁；因此上述 OAuth 品牌欄位不得視為已儲存。恢復登入工作階段後需重新核對並提交品牌設定，再建立各平台 OAuth client。

恢復後已再次填入「小跑豬物流」及選取 `rruntiger@gmail.com`，但 Google Cloud 介面在未提交的表單狀態下會使互動索引失效。目標對象、聯絡資訊與「建立」尚未操作，必須重新取得最新頁面狀態後續作。

再次直接載入同一專案後，Google Auth Platform 已正常回到品牌建立表單，且欄位顯示為未填狀態，確認未曾送出或建立 OAuth 品牌。後續操作必須在每個步驟確認後再提交，避免動態頁面刷新遺失資料。

已改以頁面原生 input 事件重新寫入品牌名稱「小跑豬物流」，並開啟支援信箱選單以待選取。這些欄位尚未送出，未建立 OAuth 品牌、client ID 或任何登入功能。

目前 Google Auth Platform 已接受品牌名稱「小跑豬物流」、技術支援信箱 `rruntiger@gmail.com`，並選取「外部」目標對象，以支援一般台灣 Google 帳號登入。開發人員聯絡資訊與最終「建立」尚未填寫或提交，因此 OAuth 品牌仍未生效。

開發人員聯絡資訊已加入 `rruntiger@gmail.com`。此帳號用於接收 Google Auth Platform 的技術與驗證通知；對外客服仍為 `2runtigers@gmail.com`。目前僅剩完成步驟與最終建立按鈕，尚未提交 OAuth 品牌。

帳號擁有人已明確確認同意 Google API 服務使用者資料政策。實作範圍限定為 `openid`、`email`、`profile` 三個基本身分 scope，僅供登入、身分驗證與會員識別；不要求 Gmail、Drive、聯絡人、日曆或其他 Google 資料，也不將 Google 資料用於廣告或出售。品牌表單仍等待將該確認寫入 Google Auth Platform。

Google API Services User Data Policy 已在瀏覽器中開啟查閱，內容要求正確揭露身分、資料與用途、公開且完整的隱私權政策、最小必要權限與安全處理；這與現行最小 scope 設計一致。先前點擊的是政策說明連結而非表單核取方塊，因此 OAuth 品牌尚未建立，需返回 Google Auth Platform 以實際核取並提交。

返回 Google Auth Platform 時，沙盒瀏覽器工作階段再次回到空白頁，無法可靠維持動態同意畫面。故截至本紀錄：專案已建立、表單前三步與帳號擁有人的政策確認均已完成，但政策核取與 OAuth 品牌「建立」尚未在平台寫入；未生成 client ID 或 secret。後續可由帳號擁有人在同一 Google Cloud 專案完成最後一個核取／建立動作，或待瀏覽器工作階段恢復後續作。

Google Play 官方要求：若 App 的功能需要登入，提交給審核人員的存取方式必須持續有效、可重複使用、各地可用；如依賴第三方登入，需提供帳號資訊和清楚步驟。官方也允許最多 100 名測試者使用內部測試軌道。來源：<https://support.google.com/googleplay/android-developer/answer/15748846?hl=en>；<https://support.google.com/googleplay/android-developer/answer/9845334?hl=en>。

2026-08-17 最新客戶端內容總覽仍列出 7 項待處理：登入詳細資料、內容分級、目標對象和內容、資料安全性、廣告 ID、金融功能及健康應用程式。隱私權政策、無廣告與非政府應用程式三項已在 Google Play 草稿中完成。由於 Google／Gmail 審核專用帳號尚未建立，登入詳細資料不可先行提交；其餘聲明僅依帳號擁有人已確認的「18 歲以上、非健康、無廣告 ID、物流付款／錢包但無借貸投資保險」產品範圍填寫，且不送交正式審查。

健康應用程式第一步已選取「我的應用程式沒有任何健康功能」，符合客戶端僅提供家具物流、會員、付款及集運服務的實際功能；尚待完成 Google Play 的區域規定步驟並儲存聲明，未送交審查或公開發行。

Google Play 已顯示「已儲存變更」，確認非健康聲明已寫入發布總覽。平台同時提示仍須在發布總覽送交審查才會生效；本次沒有執行送審、上傳 AAB 或公開發行。

回到客戶端應用程式內容總覽後，Google Play 已將健康應用程式移至已處理，待處理聲明由 7 項降為 6 項：登入詳細資料、內容分級、目標對象和內容、資料安全性、廣告 ID 與金融功能。登入詳細資料仍等候建立可重複使用的 Google 審核帳號；其餘項目依既有產品與資料盤點繼續完成草稿。

廣告 ID 聲明已選取「否」。此選擇與客戶端未使用廣告 ID、未整合廣告 SDK、未使用跨 App 廣告追蹤的現況一致；尚待按下儲存，未送交審查或公開發行。

已選擇「否」並觸發 Google Play 表單儲存控制項；下一步會僅確認主控台是否顯示儲存成功，不進行發布、送審或 AAB 上傳。

Google Play 已確認「已儲存變更」，廣告 ID 聲明已寫入發布總覽。此更新不包含 AAB 上傳、測試軌道發行、正式送審或公開發行。

2026-08-17 再次於 Google Play Console 主控台核對，開發人員帳戶顯示已成功註冊所有應用程式並符合 Android 開發人員驗證規定。`com.runpiggy.client`（小跑豬物流）及 `com.runpiggy.admin`（小跑豬物流管理端）皆維持草稿狀態，尚無已安裝測試版本或正式發行版本。

客戶端應用程式內容總覽目前顯示尚餘 5 項需處理聲明：登入詳細資料、內容分級、目標對象和內容、資料安全性及金融功能。隱私權政策、不含廣告、非政府、非健康及不使用廣告 ID 已完成草稿設定；尚未送交 Google 審查或公開發行。

## References

[1] [Apple Developer — App Privacy Details](https://developer.apple.com/app-store/app-privacy-details/)  
[2] [Apple App Store Connect Help — Manage app privacy](https://developer.apple.com/help/app-store-connect/manage-app-information/manage-app-privacy/)  
[3] [Google Play Console Help — Account deletion requirements](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)  
[4] [Expo — Submit to app stores](https://docs.expo.dev/deploy/submit-to-app-stores/)
