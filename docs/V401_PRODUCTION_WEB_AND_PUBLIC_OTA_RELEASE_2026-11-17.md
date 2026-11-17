# V401 正式網站與公開客戶端 OTA 發布紀錄

使用者2026-11-17 23:53:25明確授權：V401 Render＋公開客戶端runtime0.1.0／0.1.1的iOS／Android production OTA。

目前發布流程進行中；正式Render live與四項OTA遠端核對全部完成後才標記完成。

## 本次功能與安全邊界

包裹列表增加待補件／可集運快速標籤，條件在本人查詢SQL分頁與總數前套用；既有REST沿真packages caller接線，不能只更新網站而漏接App。跨頁選取保留首次倉庫基準，貨態／倉庫改變或讀取失敗時停止失效操作。

公開App包裹及集運列表下拉更新，保留畫面、目前篩選及必要選取；同範圍讀取互斥、卸載／切帳號／切篩選舊回應不落地，失敗可以重試，不會代替使用者付款或取消。首頁六入口增加短載入回饋，立即走原導頁；網站先提交回饋DOM再執行導航，不等待650ms上限或動畫，支援減少動態。

V400照片燈箱與首頁60秒背景計數、V399公告及海快設定與付款護欄繼續保留。原費率、公告內容、商城開關與有效倉庫不寫入；無schema改動或新原生套件。

## 本機證據

網站94檔／2,334項通過，另1項既有PG專測無本機測試URL略過；公開App80檔／1,011項全部通過。三端TypeScript、網站production build與diff、9項本機真UI及四組雙runtime Hermes通過。本批發現的3個P1已修正並由原真source fixture独立復驗；首輪失敗歷史保留。

106個App原生指紋／107個快照建置檔必須與來源一致。OTA採已驗收Hermes原檔skip-bundler發布，固定正式API及staging=false，排除本版及歷史QA標記，finally逐位精確還原app.json為0.1.1／appVersion。每組發布後核對實際production protocol1 manifest ID、runtime、平台、非rollback、SHA256／MD5 asset key，下載遠端HBC逐位比對；不只以EAS發布成功作證據。

## 正式結果（發布中）

待保存功能checkpoint並確認Render確切commit live、正式health production、新資產與公開設定hash保全，才依序發布runtime0.1.0與0.1.1的四項更新。最後再次核對production唯一active分支、遠端bundle與來源還原。

## 不執行範圍

無管理端OTA、正式設定寫入、migration、APK／AAB／IPA或商店binary／提交、外部Cron／付費資源。正式驗收僅GET與公開資源，不讀本人清單或訂單，不造正式測試訂單，不進行真上傳／付款／核款／開票。

原生手機的下拉手勢、極慢網路、外部LINE與真實畫面paint仍待營運實機確認；本機Chrome／ExpoWeb不冒充原生手勢全綠。OTA需裝置下載並重新啟動套用，不代表所有客戶裝置已完成更新。

發布完成後更新本文件、主實作文件與本批todo，再保存只有文件的checkpoint。若既有autoDeploy觸發doc-only Render，繼續核對live、metadata、健康與資產設定，結果另存repo外，避免循環部署。
