# 小跑豬物流系統：正式遷移就緒度深度審查

**審查日期：** 2026-08-16（GMT+8）  
**審查範圍：** 正式 Web、正式／隔離 staging API、PostgreSQL 資料模型、客戶端 App、管理端 App、EAS 發行設定與第三方整合。  
**審查原則：** 正式環境零寫入、零部署、零流量切換；未取得明確正式發布核准前，所有驗證僅在隔離 staging 進行。

## 結論摘要

> **可以採取「平行擴充」式無痛遷移，但目前不應執行「全面取代正式網站」或直接發布原生 App 正式版。**

現有正式 Web 與新 Web／雙 App **共用同一套後端業務模型與使用者資料識別**，並非要把舊資料搬到一個全新的資料庫。因此，正確策略不是複製、匯入或重建會員／包裹／集運資料，而是讓新版 Web 與正式版 App 在完成驗收後，透過正式 API 讀寫既有正式 PostgreSQL 資料庫。只要切換前完成備份、正式環境變數核對、第三方金鑰核對與端對端驗收，既有會員、包裹、集運、錢包與歷史紀錄可以原樣延續。[1](../drizzle/schema.ts) [2](../docs/APP_JWT_API_MIGRATION_DESIGN.md)

目前建議的正式策略是 **保留正式網站與網站管理後台作為公開入口、SEO／PWA、複雜列印與報關作業的權威介面，同步將客戶端 App 與管理端 App 逐步以正式 API 上線。** 此策略不會中斷既有網站使用者，也避免原生 App 尚未覆蓋的公開頁、PDF／列印與商店簽署工作成為一次性切換風險。

| 遷移目標 | 現況判斷 | 是否可立即正式切換 | 關鍵理由 |
| --- | --- | --- | --- |
| 現有正式資料延續至新版 Web | **條件式可行** | 否 | 不需要資料搬遷，但需先完成正式 DB 備份、migration／環境變數核對與回復演練。 |
| 保留正式網站、加入新版功能 | **可行** | 待正式核准 | 正式網站與 API 目前可達；新版採相同後端模型，屬漸進式發布。 |
| 客戶端 Android 正式發布 | **尚未就緒** | 否 | 需 Google Play Console、資料安全表單、正式金鑰／正式 API 端對端驗收。 |
| 管理端 Android 正式發布 | **尚未就緒** | 否 | 需 staging 真機完成倉庫、財務、職務權限驗收，以及管理端私有來源庫同步。 |
| iOS preview／正式發布 | **尚未就緒** | 否 | 程式與 iOS 靜態 bundle 已驗證；仍缺 Apple Developer 簽署與 Provisioning 授權。 |
| 完全停止網站、只保留 App | **不建議** | 否 | 會失去公開頁、SEO、PWA、複雜 PDF／報關列印等網站專屬能力。 |

## 一、已確認可沿用、無需資料搬遷的內容

核心 PostgreSQL schema 已統一定義使用者、包裹、集運單、錢包、通知與關聯資料；新版 Web 及兩個 Expo App 均透過既有 API 契約使用同一套識別與業務資料。App 採 access token／refresh token 與安全儲存，管理端則經由既有 `adminProcedure`、角色與模組權限檢查執行敏感操作，而非另建一條未受保護的行動 API。[1](../drizzle/schema.ts) [2](../docs/APP_JWT_API_MIGRATION_DESIGN.md) [3](./ADMIN_MOBILE_FUNCTION_MATRIX_2026-08-15.md)

正式網站、正式 API 與隔離 staging 在本次唯讀檢查均回應 HTTP 200。兩個 App 的 `preview` profile 固定指向 staging，而 `production` profile 指向正式 API，且以 `EXPO_PUBLIC_STAGING_MODE` 區隔測試與正式行為；這是維持正式資料不被 preview 測試碰觸的必要基線。[4](../../piggy-mobile/eas.json) [5](../../piggy-admin-mobile/eas.json)

| 資產／資料 | 遷移處理方式 | 資料遺失風險 | 結論 |
| --- | --- | --- | --- |
| 會員、角色、職務、包裹、集運、錢包、通知 | 新版仍用同一正式 API／PostgreSQL；**不做重新匯入** | 低，前提是正式 schema 與備份檢核通過 | 可原樣延續 |
| 上傳影像、入庫照片、憑證 | 維持 Cloudinary 與資料庫 URL／metadata 關聯 | 中，正式與 staging 前綴／憑證不可混用 | 可延續，需金鑰核對 |
| LINE、金流、電子發票 | 保持伺服器端整合與回調 | 高，正式 key／redirect／商戶設定錯配會中斷服務 | 需正式端對端驗收 |
| 客戶端／管理端登入 | Web cookie 加 App Bearer 雙軌 | 中，需確認 refresh token table、JWT_SECRET 與 staging 測試登入在 production 關閉 | 可延續，須驗收 |

## 二、功能覆蓋與應保留的網站能力

客戶端 App 已覆蓋登入、首頁、倉庫收件資訊、包裹、預報、集運、收件人、錢包、充值與通知等核心會員流程。管理端 App 已覆蓋倉庫拍照／掃碼、會員、包裹、無主認領、集運、財務、發票、費率、系統設定、內容管理、LINE 草稿、活動日誌與職務權限等日常營運工作。[3](./ADMIN_MOBILE_FUNCTION_MATRIX_2026-08-15.md) [6](./ADMIN_MOBILE_PREVIEW_BUILD_2026-08-15.md)

但「App 已覆蓋核心作業」不等於「網站可完全下線」。公開行銷頁、SEO、PWA 安裝、FAQ／隱私政策的公開存取，以及複雜報關清單、A4 批量列印與 PDF 文件處理，仍以網站更合適。因此應讓 Web 與 App 共同服務，而非進行破壞性的單一入口替換。

| 領域 | 現況 | 正式遷移決策 |
| --- | --- | --- |
| 客戶核心業務 | App 與 Web 共用後端，核心流程已具備 | 可先平行上線 App，不搬資料。 |
| 倉庫與管理營運 | 管理端已有掃碼、入庫照片、包裹／集運明細與權限流程 | 必須先完成 staging 真機驗收。 |
| 公開說明、FAQ、新聞、隱私與 SEO | 以網站為主，App 非完整公開內容替代 | **保留網站。** |
| 報關、批量列印、PDF／複雜報表 | 網站瀏覽器列印及文件能力較完整 | **保留網站管理端作業入口。** |
| 金流、LINE、發票 | 後端整合已存在 | 正式 key、redirect、webhook 需逐項驗收。 |

## 三、正式切換前不可省略的風險閘門

正式遷移目前的風險不是資料格式轉換，而是**正式環境設定、第三方整合、回復能力與發行授權**。以下項目未完成前，不應部署新後端到正式服務、改變正式資料庫 schema，或將 production App 指向正式 API。

| 風險 | 等級 | 為何不能跳過 | 必要處置 |
| --- | --- | --- | --- |
| 正式 DB PITR／冷備份與回復演練未再次確認 | 高 | 有 schema 或設定回歸時，無法證明可回到可用資料點 | 在 Render Dashboard 建立／確認 PITR 或快照，完成一次隔離回復演練並記錄時間點。 |
| 正式第三方設定未做端對端驗收 | 高 | 金流、發票、LINE 或 Cloudinary 正式 key 錯配會造成交易、登入或媒體中斷 | 使用正式測試帳號／最小測試金額驗證；Cloudinary 嚴格保持正式與 `staging/` 前綴隔離。 |
| 管理端私有 GitHub 來源同步失敗 | 高 | 最新管理端 APK 已由本機可追溯提交建置，但目前 GitHub 遠端 token 無法推送；將削弱日後重建與交接能力 | 重新授權 GitHub 對 `runtiger2024/piggy-admin-mobile` 的寫入權，確認提交可推送後再做 production build。 |
| iOS 簽署尚未授權 | 中 | iOS 靜態 bundle 可通過不代表可在實機安裝或上架 | Apple Developer Program 持有人完成 App ID、Distribution Certificate、Provisioning／App Store Connect 授權。 |
| Google Play 發行資料尚未完成 | 中 | Android preview APK 不等於可上架版本 | 完成 Play Console 身分驗證、Data safety、隱私政策 URL、商店素材與正式 release track。 |
| staging 測試登入護欄 | 中 | 測試登入只應存在於 staging，正式不得洩漏白名單捷徑 | 在正式 build／環境驗收 `EXPO_PUBLIC_STAGING_MODE=false`、staging 測試 procedure 被正式環境封鎖。 |
| App 原生真機驗收仍有待辦 | 中 | 相機、掃碼、職務限制等需要真機授權與操作驗證 | 以 staging 管理員和一般／受限職務帳號完成驗收紀錄。 |

> Render staging 服務目前採 `main` 分支且 `autoDeploy: no`。這有助於避免未核准的 staging 自動發布；正式服務的 Auto-Deploy、PITR 與保留期限仍需在 Render Dashboard 由帳號擁有者再確認。[7](../RENDER_DEPLOY.md)

## 四、建議的零停機正式遷移流程

以下流程的設計目標是：**不改資料來源、不停止正式網站、不在無回復點時切換。**

| 階段 | 執行內容 | 正式資料影響 | 完成判定 |
| --- | --- | --- | --- |
| 0. 凍結與備份 | 記錄正式版本、建立 PITR／快照、導出 migration 清單、確認回復責任人 | 無寫入 | 可在隔離環境還原並通過核心資料讀取。 |
| 1. Staging 完整驗收 | 以白名單會員、管理員、受限職務帳號驗收登入、錢包、集運、掃碼、權限與通知 | 僅 staging 寫入 | 驗收清單全數通過。 |
| 2. 正式設定核對 | 核對正式 API／Web 之 DB、JWT、Cloudinary、LINE、金流、發票、寄信、APP_URL、CORS | 無程式部署 | 由兩人覆核與截圖／紀錄留存。 |
| 3. 正式 Web 漸進發布 | 先發布可回復的 Web／後端版本；保留原正式網域與資料庫 | 受控部署，無資料搬遷 | health check、唯讀核心查詢、登入與公開頁通過。 |
| 4. App production build | 客戶端與管理端 production profile 指向正式 API；先 internal testing，再提交商店 | 讀寫既有正式 API | Android／iOS 內測通過，無 staging flag。 |
| 5. 觀察與回復 | 監看錯誤、交易、發票、LINE、上傳與登入；問題時回退應用版本，不回滾已完成的商業交易 | 嚴格受控 | 連續觀察期無 P1／P2 問題。 |

## 五、您下一步需要做什麼

在未要求您提供任何密碼的前提下，建議依此順序完成：

1. **確認遷移策略：** 採用「保留正式 Web＋管理網站台，平行上線雙 App」；不要執行網站下線或資料庫搬家。
2. **Render 正式保護：** 在 Dashboard 確認正式服務的 Auto-Deploy、資料庫 PITR／備份保留與最後可回復時間點；將結果提供為截圖或唯讀資訊。
3. **完成 staging 真機驗收：** 管理端須驗收掃碼、拍照、包裹／集運明細、全中文設定、職務角色與受限帳號；客戶端須驗收包裹、集運、錢包、收件人與通知。
4. **修復管理端 GitHub 寫入授權：** 重新授權 GitHub 對 `runtiger2024/piggy-admin-mobile` 的寫入；目前最新本機提交可建置 APK，但尚未成功同步至私有遠端。
5. **準備商店帳號與資料：** 提供 Apple Developer 與 Google Play Console 的安全登入授權（不是密碼）、隱私政策 URL、商店名稱／圖示／截圖／描述、支援信箱，以及法務／商業資訊。
6. **核准正式切換窗口：** 僅在上述閘門全部通過後，指定低流量時段與回復責任人，再進行正式 Web 漸進發布與 App production build；我會在每個部署、商店提交或金流測試前再次取得您的明確確認。

## 最終判定

**資料層面：可無痛延續；產品與發行層面：條件式就緒。**

現有設計不需要把會員或物流資料從舊系統複製到新系統，因此可以避免常見的資料遺失風險。真正要完成的是有紀律的發布流程：備份、staging 真機驗收、正式整合核對、GitHub 可重建來源、商店簽署及逐步切換。完成這些閘門後，您可以讓新 Web／App 接續使用既有正式資料，而不需要中斷服務或重建用戶資料。

## 參考資料

1. [Drizzle 資料模型](../drizzle/schema.ts)
2. [App JWT 與 API 遷移設計](./APP_JWT_API_MIGRATION_DESIGN.md)
3. [管理端 App 功能對齊矩陣](./ADMIN_MOBILE_FUNCTION_MATRIX_2026-08-15.md)
4. [客戶端 EAS 發行設定](../../piggy-mobile/eas.json)
5. [管理端 EAS 發行設定](../../piggy-admin-mobile/eas.json)
6. [管理端 Android Preview 建置紀錄](./ADMIN_MOBILE_PREVIEW_BUILD_2026-08-15.md)
7. [Render 部署指南](../RENDER_DEPLOY.md)
