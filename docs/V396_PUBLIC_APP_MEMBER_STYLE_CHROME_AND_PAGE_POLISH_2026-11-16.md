# V396 手機版主頁美編、共用導覽與簡潔頁首

**狀態：V396 公開 client production 雙 runtime iOS＋Android OTA 已發布完成。** 使用者於 2026-11-16 21:50另行明確授權，21:56完成四平台發布與manifest核對，21:57完成channel、來源還原與正式API健康驗證。本次僅公開App調整，沒有Render部署、migration、管理端OTA或新商店binary；實機驗收仍待使用者確認。

## 1. 依使用者三項要求完成

| 要求 | 完成內容 |
|---|---|
| 會員頁美編套用至其他主頁 | 首頁、包裹、試算、通知中心使用相同會員基準的卡片、圓角、間距、字級、主按鈕、分類與適度收摺。重要資料與操作不藏進收摺。 |
| 商城保留其他主頁的底部導覽 | 商城改為真正共用同一個 `PiggyBottomNav`，維持「首頁、包裹、試算、商城、會員」相同順序、Ionicons 小圖示、尺寸、觸控區、安全區及選取語義，不再使用只有文字的第二套導覽。商城仍採鵝黃色，僅局部配色不同。 |
| 商城通知鈴鐺配色 | 商城鈴鐺改為暖黃底、深棕圖示，保留紅色未讀點、完整未讀數、登入與通知導頁；紅點邊色與當頁背景一致。其他物流頁保持藍白配色。 |
| 移除最上方重複頁名／副標 | 共用品牌列不再顯示「會員中心／帳號與服務管理」、「首頁／物流服務總覽」等傳入頁名與副標。LOGO、小跑豬、品牌識別、鈴鐺及必要返回／操作保留；內容區需要的唯一標題保留，登入／結帳等頁不失去上下文。 |

### 各頁配置

**首頁：** 常用服務前置，試算、預報、包裹、建立集運可直接操作；服務進度以會員選單卡呈現。一般貨物費率預設展開，其他類別分區收摺；主要低消及客服警語仍可見。公告圖片與「三天內不再顯示」保留，啟用公告時可手動重開。

**包裹：** 預報／認領、篩選、清單、同倉選取與合併操作對齊會員風格。只有輔助說明收摺，待補件、管理員說明、狀態與錯誤不隱藏。維持 FlatList，並補齊分頁與下拉刷新、去重／請求鎖／帳號隔離；V395 包裹與倉庫獨立載入／重試和來源包裹保護保留。

**試算：** 逐分箱與派送區採同款卡片，多分箱輸入、增加／移除、手動地區、試算、結果明細及客服提醒保留。長篇規則才收摺；PDF 報價分享按鈕前移到結果總額下方，收摺或重載不丟草稿，過期報價／PDF 仍拒收。沒有更改費率、公式、偏遠判定、API payload 或報價版本守衛。本版保留現有 PDF 匯出分享，**未新增原先不存在的「試算結果直接預報」能力**。

**通知：** 未讀摘要、全部標已讀、篩選、通知清單與錯誤／空態／分頁採同款卡片。未讀仍取完整摘要，篩選明確限定已載入通知。成功標讀及刷新未讀後才導頁；失敗不跳頁、不假清零，補強換帳號／卸載／舊請求及快速連點隔離。

## 2. 完整驗收結果

| 驗證 | 結果 |
|---|---|
| 公開 App 完整 Vitest | **53 檔／647 項全數通過** |
| TypeScript | `tsc --noEmit` 通過 |
| 差異格式 | App 與文件 `git diff --check` 通過 |
| 真 React／Native host 回歸 | 新增共用頁首／導覽／鈴鐺、首頁、包裹、試算與通知操作回歸；保留原有安全測試 |
| 實際 App web 相容畫面 | **15 個流程通過、99 次 API 全攔截**，無外部 API 或正式寫入 |
| 小螢幕 | 320／390／430px 導覽圖示、觸控高度、選取狀態與無水平溢出通過 |
| 390×600 短視窗 | 商品規格確認／關閉、購物車與結帳固定操作區及底部導覽完整可見；未提交訂單或付款 |
| 既有載入修復 | 倉庫 503 時仍顯示包裹，目錄重試獨立恢復 |
| 通知真 UI 操作 | 標讀 503 不跳頁不假清零；成功後導向包裹詳情 |
| 試算真 UI 操作 | 多分箱草稿收摺保留、手選、報價結果及 PDF 入口可見 |
| 本機 Hermes | runtime **0.1.0／0.1.1 × iOS／Android 四組通過**，固定正式 API、staging=false |
| 原生來源還原 | `app.json` 精確還原 version 0.1.1／runtime policy appVersion；無合成 token／QA stub，暫時 Metro web 配置已移除 |

首次全量驗收發現四個歷史測試的舊元件／VM 白名單／字串契約失配及新測試 TypeScript 推導問題，已只修測試 fixture 與精確型別，沒有刪案例、skip、排除測試、退回兩套導覽或放寬業務守衛。最終全量以上述 647 項為準，不重複加總子單元數字。

**驗收限制：** 瀏覽器畫面是實際 Expo App 的 web 相容渲染及全 API 合成回應，不是另外繪製的設計稿，但不替代 iPhone／Android 實機、系統大字體或原生鍵盤實測。圖中會員、商品、價格與通知均為本機驗收資料；布局驗收的模擬報價不代表正式費率或真實採購。未宣稱所有系統功能皆已實機通過。

## 3. 實際預覽

可查看[首頁卡片與常用服務](/home/ubuntu/reports/v396/V396_app_home_390px.png)、[包裹卡片與篩選](/home/ubuntu/reports/v396/V396_app_packages_390px.png)、[試算分箱卡片](/home/ubuntu/reports/v396/V396_app_calculator_390px.png)、[通知中心卡片](/home/ubuntu/reports/v396/V396_app_notifications_390px.png)及[商城圖示導覽與暖色鈴鐺](/home/ubuntu/reports/v396/V396_app_mall_390px.png)。[會員頁基準](/home/ubuntu/reports/v396/V396_app_member_390px.png)保留原本會員等級與常用服務設計。

## 4. 版本保存與發布邊界

`todo.md` 與本文件已更新。使用 `refs/manus-checkpoints/v396-local-validated` 保存網站文件及公開 App 的不推送本機 Git 快照，保留原 HEAD／index，避免使用會推送主線並觸發 Render 的 WebDev checkpoint。快照摘要與九個核心來源指紋保存在 `/home/ubuntu/reports/v396/`，不包含憑證或商店 binary。

已依新授權完成 **V396 公開 client production 的 runtime 0.1.0／0.1.1 iOS＋Android OTA**。四個更新的平台／runtime／非rollback與實際channel manifest更新ID／SHA256／asset key全部核對；固定正式API／staging=false，channel未暫停且只映射production，來源0.1.1／appVersion精確還原。完整發布ID與驗證結果見[正式OTA發布紀錄](/home/ubuntu/piggy-code-review/docs/V396_PRODUCTION_OTA_RELEASE_2026-11-16.md)。本次發布紀錄另存不推送的`refs/manus-checkpoints/v396-production-release-record`，不觸發Render。

本版不需重新上架 binary，不包含 Render 部署、migration、Android 管理端 OTA、新 APK／AAB、商店提交或新增付費排程。未觸及 LINE／Google／Apple 登入、正式商品／訂單／會員等級、銀行設定、費率或資料庫。
