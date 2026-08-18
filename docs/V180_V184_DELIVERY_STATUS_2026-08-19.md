# V180–V184 階段成果與上架前狀態

> **狀態**：視覺深度優化、商店文案與靜態品牌素材已完成；尚未送交公開審查或公開發布。  
> **正式環境原則**：本階段未部署 Render、未寫入 production DB、未發布 OTA／AAB、未變更 DNS。

## 已完成範圍

| 版本 | 完成項目 | 保留的既有能力 |
| --- | --- | --- |
| V180 | 客戶端 App 的登入、首頁、包裹、集運、試算、錢包、會員、通知與社群筆記皆改為一致品牌 Hero、原生圖示、狀態卡、空狀態及觸控層級。 | LINE／Google／Apple 登入、物流追蹤、集運、付款、PDF、帳戶資料與內容安全流程。 |
| V181 | 管理端總覽、倉庫、包裹、集運、會員、費率、內容、設定與權限頁統一為中文化管理工作台。 | RBAC、拍照掃碼、歸戶、分箱、付款／文件、匯出、活動日誌與設定驗證。 |
| V182 | 網頁首頁、獨立試算、FAQ、關於我們、會員控制中心與管理後台共用外殼對齊新版設計系統。 | 正式計價、偏遠地區判別、公開內容、登入、RBAC、紅點與路由。 |
| V183 | 完成跨平台型別、bundle、核心測試及網頁預覽回歸。 | 不變更正式 API、資料庫或商店版本。 |
| V184 | 建立 Google Play 繁中商店文案、512×512 圖示候選檔、1024×500 Feature Graphic 候選檔及截圖規格檢核。 | 不提交公開審查；僅準備上架素材。 |

## 驗證結果

| 項目 | 結果 |
| --- | --- |
| 客戶端 Expo TypeScript | 通過 |
| 管理端 Expo TypeScript | 通過 |
| 客戶端 Android／iOS 靜態 bundle | 通過 |
| 管理端 Android／iOS 靜態 bundle | 通過 |
| Web TypeScript 與本機預覽 | 通過；開發服務正常，LSP 無錯誤。 |
| Vitest 核心回歸 | 3 個測試檔、7 項測試全數通過：跨平台視覺、內容安全匯出、Google Play 素材契約。 |

> 完整 Web Vite production build 曾在沙盒中因大型相依套件超出記憶體上限而被系統中止；後續 TypeScript、LSP、開發預覽與核心 Vitest 未發現程式型別或服務載入錯誤。此限制不等同於正式部署失敗。

## Google Play 素材與文案

| 類別 | 位置／內容 | 狀態 |
| --- | --- | --- |
| 商店說明與檢核表 | `docs/GOOGLE_PLAY_STORE_LISTING_V184.md` | 已完成草稿 |
| App 圖示 | `/home/ubuntu/webdev-static-assets/runpiggy-google-play-icon-final-512.png` | 512×512 RGB PNG 候選檔 |
| Feature Graphic | `/home/ubuntu/webdev-static-assets/runpiggy-google-play-feature-graphic-final-1024x500.png` | 1024×500 RGB PNG 候選檔 |
| 實機截圖 | 首頁、試算、包裹、集運詳情、會員中心 | **待以正式 API 測試版擷取** |

Google Play 將 Feature Graphic、截圖與短說明用於商店頁與其他 Google 宣傳位置，因此上傳前應只採用反映目前實際功能、且不含個人或營運敏感資料的畫面。[1]

## 尚待執行的非破壞性上架準備

1. 使用客戶端 Google Play Internal Testing 的正式 API 測試版，擷取五張不含真實個資的實機截圖。
2. 在 Play Console 的繁體中文（台灣）主商店頁，填入已備妥的名稱、短說明、完整說明、客服信箱與隱私權政策網址。
3. 上傳圖示、Feature Graphic 與實機截圖後，在 Play Console 預覽檢查素材裁切與可讀性；商店素材會於各測試軌的商店頁顯示。[1]
4. 待負責人明確認可後，才進行公開審查或正式發布；本文件不構成發布授權。

## 參考資料

[1]: https://support.google.com/googleplay/android-developer/answer/9866151?hl=en "Google Play Console Help — Add preview assets to showcase your app"
