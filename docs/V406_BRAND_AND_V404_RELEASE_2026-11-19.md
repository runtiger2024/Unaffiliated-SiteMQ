# V406 品牌改版與 V404 地址修復整批發布

## 使用者授權

2026-11-19 18:20:28（台灣時間），使用者明確指示正式部署並發布OTA。範圍為既有Render網站／API與公開客戶端runtime 0.1.0／0.1.1的iOS＋Android production OTA。

## 本次包含

- V404：完整台灣派送地址相容全形數字、郵遞區號、中文門牌及非強制村里／路名；未命中後台偏遠設定的完整地址為一般地區，已命中偏遠或待確認者不可降級，設定失敗與版本衝突仍拒絕。客戶端隱藏「資料讀取」時間與工程說明、取消時客戶可見原因輸入；保留真正載入、重試、歷史原因與後台稽核。
- V406：公開App內啟動載入層、首頁、包裹、試算、商城、會員及五分頁導覽依使用者提供素材統一品牌。首頁入口對接既有真功能；保留通知、公告、照片燈箱、快篩、下拉刷新、會員與商城守衛，不新增假VIP、優惠券或積分入口。

本輪網站發布主要為V404既有修復；V406新品牌畫面為公開iOS／Android App，不把它誤稱為網站美術全站改版。

## 已完成本機驗收

最後同源八項gate全部exit 0：網站3932 passed／0 failed（1項既有資料庫專項skip，未列成功）、公開App1608 passed／0 failed、管理端既有291 passed／0 failed；三端TypeScript、網站production與server build通過。最後六條本機真UI涵蓋五頁與320px窄屏，正式API呼叫／寫入、未知請求及page errors均為0，來源與所有暫存及程序已清理。本機四組Hermes為正式API、staging=false、無QA標記，app.json逐位還原。V404另有原八條UI與完整地址回歸收據保留。

## 發布程序與狀態

先保存已驗收來源及營運設定只讀基準，觸發既有Render自動部署；核對確切commit live、production health、六個HTML與所有本版JS／CSS及13項原營運設定保全後，再以已驗收原Hermes逐runtime單次發布公開production OTA。每組核對實際通道manifest、原HBC與全部宣告資產，最後再次核對四項、通道與來源還原。

本文件建立時：**發布準備中，尚未宣稱Render或OTA完成。** 正式結果以repo外本次發布收據及後續發布紀錄為準。

## 不包含與安全界線

不含V405發票修復（僅完成獨立只讀診斷）、Android管理端OTA、原生開機第一幀、APK／AAB／IPA／原生binary、商店提交、schema／migration、營運設定寫入或新付費資源／Cron。不重播V402 migration，不真下單、核款或開票。費率、低消、偏遠營運設定、海快計價、金融與登入角色守衛保持原有。

App內載入畫面不是作業系統原生第一幀；原生第一幀若另改，須獨立套件與商店程序。實際iOS／Android原生裝置與營運流程仍待使用者驗收，不把本機RN Web及Hermes通過當作真機或真金流全綠。

## 正式發布完成

2026-11-19T19:11:45.238148+08:00：Render功能版本`22fa49fc3e739f3aaa8530caf9f3aa88d5f8695d`已live，六頁／全部529 JS-CSS／13設定保全通過；公開雙runtime iOS＋Android四OTA已單次發布並兩輪實際manifest／Hermes／全部資產逐位驗證。app.json還原與唯一active production通道通過。詳見`V406_RELEASE_2026-11-19.md`；實機驗收仍待使用者，發票修復與原生第一幀不含本批。
