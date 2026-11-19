# V407 — 網頁費用預覽與 App 可集運入口

日期：2026-11-19。使用者19:58確認先前完整地址預覽問題發生於網頁，另要求修復App「可集運」沒有畫面。

狀態：產品修復與本機驗收通過，**正式Render與OTA未發布**。不沿用V406發布授權。

## 已修復

- 網站預覽錯誤採精確受控白名單，不再把缺商品證據、包裹貨態或倉庫、地址確認等拒絕一律覆蓋成「請檢查填寫內容後再試」。持續提示、保留輸入，提供重新選包、另開包裹補交、重判地址或重試。未知原始API／SQL／provider錯誤不外露，晚回與切帳號不落地。
- 中央地址綁定改用既有normalizeTaiwanAddress比對等價字形，保留原地址、真正改址重確認、設定版本鎖、待人工確認與偏遠不可降級、讀取失敗拒絕。
- App消耗並正規化快篩route intent，允許再次相同首頁可集運入口；新篩選歸零原生列表位置，原下拉刷新保留anchor；loading／error／真empty不混淆。
- 我的包裹維持同倉多選合併，進建立頁前加入可捲動免責聲明，預設不同意，取消／換選取／換帳號失效；勾選後再次fresh detail/catalog並防重複，最終建立頁原聲明仍需另同意。沿用既有申報、包裝／易碎、配送與上樓、超重、保丟不保損條款，沒有變更營運收費。

不能認定這些離線重現缺口就是使用者當次唯一根因。該台南市東區完整地址在最新公開設定的離線判斷為一般地區；沒有讀當事人正式資料／當次請求。不取消商品證據、本人、同倉、貨態或金融安全守衛。

## 真實驗收

網站完整3977通過／0失敗／1既有PG專項skip未算成功；公開App完整1625通過／0失敗；管理Node291通過且管理產品來源未改。三端TypeScript及網站production/server build通過。

原完整八gate integrated-final 中網站、管理、三端型別與雙build成功，App11項舊案例期待直接push而與新免責要求不相容。只遷移四個舊測試真勾選步驟，原安全斷言保留。收尾integrated-closure重新執行App完整suite與TypeScript，其餘六項在網站／管理完整來源與原成功收據前後逐位一致時重用；摘要明列executedAgain/reusedFrom/來源證明，不宣稱全部重新跑過。最後八gate均exit0，同源完整盤點不變。

真UI最後run 20261119T121855Z-db4d1674為4/4通過，63本機精確攔截請求，unknown／blocked／pageErrors／formal API/writes均0。Metro bytes+mode精確還原、來源未變、owned server/browser停止、ports free，原有瀏覽器保留。首輪Web bridge選取屬性錯誤與修正證據保留，不改產品迎合測試。

四組本機Hermes：0.1.0／0.1.1 × iOS／Android；正式API、staging=false、無QA污染，app.json逐位還原。這不是OTA發布或原生實機全測通過。

最終外部證據：/home/ubuntu/reports/v407/repair/local-validation-final.json、final-gates/integrated-closure/summary.json、hermes-export-manifest.json；完整對外報告為V407_網頁預覽與App可集運修復結果_2026-11-19.md，原失敗／遷移／UI清理證據均保留。

## 邊界與後續

不改schema/migration、費率／偏遠設定、正式客戶或歷史資料、付款發票、登入／權限／原生設定；沒有真核款／開票／provider、管理OTA、binary／商店、套件／Cron／付費資源。

待明確發布授權後，先Render網站/API精確live與正式GET保全，再公開client 0.1.0／0.1.1 iOS＋Android production OTA；本修復為JS可OTA範圍，不需建立binary。原生實機手勢／捲動／當次navigation仍待使用者確認。

## 正式發布完成

2026-11-19T21:14:17.697368+08:00：依20:37:59明確授權，Render功能版本`01dc41f4c8594849adf713176a5ad412a68f3a30`已live，正式六HTML／全部JS-CSS與13設定保全通過，公開雙runtime iOS＋Android四OTA單次發布與遠端manifest／原Hermes／全部資產核對通過，來源還原與唯一active通道通過。前文「未發布」為本機驗收時點紀錄，本節為正式結果；詳見V407_RELEASE_2026-11-19.md，原生實機仍待使用者確認。
