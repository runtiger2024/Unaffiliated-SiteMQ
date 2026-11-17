# V401 正式網站與公開客戶端 OTA 發布紀錄

使用者2026-11-17 23:53:25明確授權：V401 Render＋公開客戶端runtime0.1.0／0.1.1的iOS／Android production OTA。

**目前狀態：V401網站及公開客戶端雙runtime四項production OTA已發布，正式遠端驗證通過；營運實機驗收仍待使用者確認。**

## 本次功能與安全邊界

包裹列表增加待補件／可集運快速標籤，條件在本人查詢SQL分頁與總數前套用；既有REST沿真packages caller接線，不能只更新網站而漏接App。跨頁選取保留首次倉庫基準，貨態／倉庫改變或讀取失敗時停止失效操作。

公開App包裹及集運列表下拉更新，保留畫面、目前篩選及必要選取；同範圍讀取互斥、卸載／切帳號／切篩選舊回應不落地，失敗可以重試，不會代替使用者付款或取消。首頁六入口增加短載入回饋，立即走原導頁；網站先提交回饋DOM再執行導航，不等待650ms上限或動畫，支援減少動態。

V400照片燈箱與首頁60秒背景計數、V399公告及海快設定與付款護欄繼續保留。原費率、公告內容、商城開關與有效倉庫不寫入；無schema改動或新原生套件。

## 本機證據

網站94檔／2,334項通過，另1項既有PG專測無本機測試URL略過；公開App80檔／1,011項全部通過。三端TypeScript、網站production build與diff、9項本機真UI及四組雙runtime Hermes通過。本批發現的3個P1已修正並由原真source fixture獨立復驗；首輪失敗歷史保留。

106個App原生指紋／107個快照建置檔必須與來源一致。OTA採已驗收Hermes原檔skip-bundler發布，固定正式API及staging=false，排除本版及歷史QA標記，finally逐位精確還原app.json為0.1.1／appVersion。每組發布後核對實際production protocol1 manifest ID、runtime、平台、非rollback、SHA256／MD5 asset key，下載遠端HBC逐位比對；不只以EAS發布成功作證據。

## 正式結果（已完成遠端驗證）

Render功能checkpoint `8b7b074d`／commit `8b7b074de31c9dcece640184ef83a08f80db0ac8`，部署 `dep-dbu7mg3rjlhs73bhju3g`於2026-11-18 00:06:47（台灣時間）live。正式API health為production；5條HTML路由/root/入口及56個資產SHA256逐位與已驗收本機build相同，涵蓋新包裹快速標籤、首頁回饋、原60秒計數生命週期、照片燈箱、公告及海快護欄。五張品牌CDN圖檔位元相同。

部署前後8個非usageCount設定hash相同，海快／家具／偏遠費率、公告內容／schema、商城開關與有效倉清單未寫入或覆蓋。只排除正常usageCount變動，未知營運變更不豁免。正式驗收GET-only、無會員憑證，不讀本人清單／訂單，不執行真上傳／下單／付款／核款／開票。

| runtime | 平台 | update ID |
|---|---|---|
| 0.1.0 | iOS | `01a1ea45-88a3-7606-8cce-a8b97befbd4b` |
| 0.1.0 | Android | `01a1ea45-88a3-7b8a-a88e-f1d765440bdd` |
| 0.1.1 | iOS | `01a1ea46-94eb-7ddc-a4d5-bee3eecf6786` |
| 0.1.1 | Android | `01a1ea46-94eb-7780-bc92-6ccf0c52272f` |

runtime0.1.0群組`4b41401d-5955-4647-a6ec-ebd38c315d4c`；runtime0.1.1群組`7bded8fb-a464-42d2-be9e-0a23fad3e236`。四項以本版已驗收Hermes原檔skip-bundler發布，production／正確runtime及平台／非rollback；實際protocol1 channel manifest ID、SHA256、MD5 asset key相符，遠端HBC下載後逐位元組相同，不只以EAS發布回報當證據。私有URL及asset授權標頭未放文件或版控。

production通道未暫停，只映射原production單一分支。106個原生指紋與107個快照建置檔相同；app.json每組finally逐位精確還原0.1.1／appVersion。正式API及staging=false已編譯、無本版或歷史QA／stub／Metro。正式GET核對`2026-11-17T16:12:07Z`，四更新統一核對`2026-11-17T16:12:52Z`。

本機網站94檔2,334通過／既有PG1 skip、App80檔1,011通過、三端TS／網站build／9項UI／四Hermes及原3個P1修後獨立證據保留。原生下拉手勢、極慢網路及真畫面paint仍待營運實機確認；不宣稱所有native實機或正式金流均已測試。

最後應用error與只有文件checkpoint若觸發doc-only Render的live／health／metadata及設定保全，另保存repo外收據，避免循環文件部署。此次不含管理端OTA、正式設定寫入、schema／migration、APK／AAB／IPA／iOS binary／商店提交、Cron／常駐服務／付費資源。裝置須下載並重新啟動套用OTA，不代表每台客戶裝置已完成更新。

## 不執行範圍

無管理端OTA、正式設定寫入、migration、APK／AAB／IPA或商店binary／提交、外部Cron／付費資源。正式驗收僅GET與公開資源，不讀本人清單或訂單，不造正式測試訂單，不進行真上傳／付款／核款／開票。

原生手機的下拉手勢、極慢網路、外部LINE與真實畫面paint仍待營運實機確認；本機Chrome／ExpoWeb不冒充原生手勢全綠。OTA需裝置下載並重新啟動套用，不代表所有客戶裝置已完成更新。

發布完成後更新本文件、主實作文件與本批todo，再保存只有文件的checkpoint。若既有autoDeploy觸發doc-only Render，繼續核對live、metadata、健康與資產設定，結果另存repo外，避免循環部署。
