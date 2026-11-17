# V398 海快正式發布與 Android 管理端 OTA

**狀態：已獲授權，發布進行中；尚未宣稱正式部署及 OTA 完成。**

使用者於2026-11-17 15:53（台灣時間）確認部署Render、精確更新海快設定、發布公開client雙runtime iOS／Android production OTA，並另授權Android管理端production-internal OTA（含未發布V397管理功能及本次海快）。

## 發布範圍

| 項目 | 本次範圍 |
|---|---|
| Render | 既有小跑豬正式API與網站服務，不新增服務 |
| 海快公式 | 最後外箱長×寬×高（公分）÷9000；材積重與整包實重取高 |
| 低實重派送費 | 最後出貨包實重低於10kg，加NT$100一次；剛好10kg不加 |
| 單包上限 | 整包實重30kg；超過須拆包或人工確認 |
| 轉板提醒 | 超過10材提醒，新竹貨運如收取轉板費實報實銷，不預收固定費 |
| 動態設定 | 上述數字可在後台費率設定調整 |
| 公開App | runtime0.1.0／0.1.1，iOS＋Android，production |
| Android管理端 | runtime0.1.0，Android only，production-internal；含V397商城唯讀、工作人員完成及V398終包量測／設定 |

原海快類別52元/kg與專用入口55元/kg為發布前公開基線，不擅自統一；保存時以最新正式值為準。原海快低消375元及所有其他海運、家具、附加服務與偏遠設定不改價，歷史訂單不重新計算。

本次沒有schema migration、APK／AAB、iOS binary、商店提交、外部Cron或新增付費資源。

## 發布前驗收

三端來源與不推送本機驗收快照一致。網站相依75檔2046項、商城前端151項、公開App772項、管理App66項及三端TypeScript／diff、網站build通過。網站5／App6個實際UI流程通過；真本機PostgreSQL22項、精度suite82項、獨立金融93項及最後兩入口39項通過。這些套件有重疊，不加總為唯一案例數，也不宣稱所有歷史網站suite皆已執行。

公開四組、Android管理端一組本機Hermes已驗證正式API與staging=false，公開來源還原為0.1.1／appVersion，未含本機合成token。公開production與管理production-internal皆為啟用、單一正確分支。

## 正式發布紀錄

Render、正式設定及五個平台／runtime更新ID將於實際完成、遠端manifest雜湊及channel驗證通過後補入。

## 營運驗收

正式更新後請以網頁「費率設定 → 海快計費設定」核對五項數字，並在集運詳情核對最後出貨包外箱與實重。未核對前不產生正式可付款金額；來源商品體積不能代替最後外箱。

App更新後仍須iPhone、Android客戶及Android管理員實機測試打包量測、正常補憑證及人工核款。發布驗收不會建立正式測試訂單、扣款或開真發票。
