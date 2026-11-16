# V396 公開 App production OTA 發布紀錄

**狀態：正式發布完成，四平台遠端核對通過。** 使用者於 2026-11-16 21:50（台灣時間）明確授權「發布 V396 公開 client 雙 runtime iOS＋Android production OTA」。本次約 21:54開始發布，21:56完成兩組發布與逐平台核對，21:57完成發布後 channel、來源還原及正式 API 健康驗證。

本次**未部署 Render、未執行資料庫 migration、未發布 Android 管理端 OTA、未建立 APK／AAB 或商店 binary、未新增資源或排程**。

## 1. 更新內容

首頁、包裹、試算與通知中心對齊會員頁的卡片、間距、字級、按鈕與適度收摺；重要操作和提醒不隱藏。商城真正共用「首頁、包裹、試算、商城、會員」五個分頁及相同 Ionicons，保留鵝黃色局部主題，鈴鐺改為暖黃底、深棕圖示。

共用品牌列移除「會員中心／帳號與服務管理」、「首頁／物流服務總覽」等重複頁名與副標，保留品牌、通知鈴鐺、必要返回及內容區標題。沒有修改 LINE／Google／Apple 登入、費率、商城核款政策或正式營運設定。

## 2. 正式發布紀錄

| Runtime | 平台 | 更新 ID | 群組 ID | 結果 |
|---|---|---|---|---|
| 0.1.0 | iOS | `01a1e4a4-31c3-72bc-82d9-81fdaed79049` | `546b8178-02b2-47d1-a7ef-9277f31788d1` | production／非 rollback／manifest 雜湊通過 |
| 0.1.0 | Android | `01a1e4a4-31c3-7e2c-b8af-dc45c7148f6f` | 同上 | production／非 rollback／manifest 雜湊通過 |
| 0.1.1 | iOS | `01a1e4a5-5dbb-7f14-9bde-ee5525999d84` | `95e65f74-5ad5-458c-bca3-4695652642c7` | production／非 rollback／manifest 雜湊通過 |
| 0.1.1 | Android | `01a1e4a5-5dbb-7f60-babc-65c89eb0b17b` | 同上 | production／非 rollback／manifest 雜湊通過 |

四個更新皆為公開 client 的 production 分支，平台及 runtime 完全符合，`isRollBackToEmbedded=false`。已實際以 production channel protocol 1 請求各平台／runtime 的 manifest，更新 ID、SHA256 與 asset key 對上本次 EAS 匯出並發布的 Hermes 產物，而非只確認 CLI 顯示成功。

發布前後皆核對 production channel **未暫停、唯一映射 production**，沒有修改 channel 或流量設定。四個 bundle 固定 `https://runpiggy-api.onrender.com`，staging=false 已編譯；不存在尚未替換的公開環境變數、本機 QA stub 或合成 token。

## 3. 驗收與來源完整性

| 驗證 | 結果 |
|---|---|
| 公開 App 完整回歸 | 53 檔／647 項通過，TypeScript 與 diff 通過 |
| 實際 App web 相容 UI | 15 項流程／99 次 API 全攔截，0正式 API／寫入 |
| 小視窗 | 320／390／430px 導覽及390×600規格、購物車／結帳固定操作通過 |
| 操作守衛 | 分箱草稿收摺保留；通知標讀失敗不跳頁不假清零，成功後安全導頁；倉庫503不遮蔽成功包裹 |
| 本機原生驗證 | 0.1.0／0.1.1 × iOS／Android 四組 Hermes 通過 |
| 發布前來源 | 九個核心指紋、85個 App／src／assets／原生設定檔與驗收快照一致 |
| 發布後來源 | 核心指紋一致，app.json原始位元組精確還原 version 0.1.1／runtime policy appVersion |
| QA 配置 | 暫時 Metro web配置已移除，正式原生 bundle無合成token／stub |
| 正式健康 | `/api/health` HTTP200、environment=production |

本次沒有修改網站或後端業務程式，正式 API健康檢查是唯讀確認，不是新部署。未讀取或修改正式會員、銀行、商品、訂單與資料庫資料，也沒有觸發外部維護排程。

**限制：** 本機視覺驗收是實際 Expo App的web相容渲染及合成資料，不替代iPhone／Android實機、大字體或原生鍵盤測試。圖中測試價格與會員不代表正式採購，未將範例商品上架。

## 4. 如何套用更新

保持網路連線，開啟小跑豬 App並等待背景下載，之後完全關閉App再重新開啟以套用新版本。若第一次仍是舊畫面，可稍候再重開；**不需刪除App、不需重新下載安裝包，也不需重新登入**。

請實際確認首頁、包裹、試算、通知中心卡片風格一致；進商城後五個導覽小圖示與其他頁相同、鈴鐺採暖色；頂端重複頁名／副標已移除。再測試試算草稿收摺、通知標讀導頁及包裹載入。

## 5. 保存與範圍

更新內容與預覽見[版面實作及完整驗收報告](/home/ubuntu/piggy-code-review/docs/V396_PUBLIC_APP_MEMBER_STYLE_CHROME_AND_PAGE_POLISH_2026-11-16.md)。發布證據位於 `/home/ubuntu/reports/v396-release/`，不把簽章 URL、Expo登入token或憑證列入交付文件／Git。

本文件與todo已回寫，使用 `refs/manus-checkpoints/v396-production-release-record` 保存不推送本機checkpoint，保留原HEAD／index；**沒有呼叫會推送主線、觸發Render的WebDev checkpoint工具**。Android管理端與商店版本維持不變，實機驗收保留待辦。
