# V400 正式網站及公開客戶端 OTA 發布紀錄

使用者於2026-11-17 22:02:54（台灣時間）明確確認「發布V400 Render＋公開客戶端雙runtime iOS／Android production OTA」。目前發布流程進行中；正式Render live與四項OTA遠端核對全部完成後才標記完成。

## 本次範圍

網站／公開App包裹商品與倉庫入庫照片燈箱、首頁狀態卡懸停回饋及前景60秒背景更新。圖片分類與實際候選URI保持不變；網站Escape／焦點回復，App安全區／返回／失敗重試。空圖或品牌示意不提供假放大入口。圖片縮圖畫質提醒用客戶短句，不顯示配對或內部檔案等工程字眼。

數字更新不整頁重載、不重新彈公告或重抓錢包。網站可見／連線、App首頁聚焦／前景才啟用；App沒有原生NetInfo，前景離線仍可能60秒重試，保留上次真數字並提醒待更新，不宣稱原生離線暫停或OS背景喚醒。完整分頁、本人授權、Token／focus／generation護欄保留。

## 本機驗收與發布守衛

網站89檔2,253項通過，1項既有PG模式跳過；公開App75檔942項全部通過。兩端TypeScript、網站production build、四組runtime0.1.0／0.1.1 × iOS／Android Hermes及桌面／390px六個真瀏覽器UI流程通過。測試67個API皆本機GET fixture，正式寫入0；不宣稱native實機或真訂單金流全綠。

網站同Document切帳號共用in-flight query風險已改既有本人tRPC直接query；實際TSX／真tRPC／QueryClient複驗新帳號送自己的請求，不回顯前會員數字。App同一會員同focus的手動完整載入與背景計數序列化，新的focus或會員不等待舊Storage，遲回及舊finally不污染新工作。原失敗歷史與12項修後獨立探針收據保留。

本次OTA使用四組已驗收Hermes原檔，skip-bundler，不重新打包過期來源。發布前105個原生指紋及106個快照建置檔核對；固定正式API與staging=false、無QA／stub／暫時Metro。production通道已唯讀確認未暫停且只有正確單一production分支；每組發布後核對實際protocol1 channel manifest的runtime／platform／updateID／非rollback、SHA256／MD5key及下載遠端HBC位元，finally精確還原app.json0.1.1／appVersion。

## 正式結果（發布中）

待依順序填入：功能checkpoint及Render確切live、正式GET設定與資產保全、兩runtime四更新ID、最後production通道與來源還原、應用error日誌及最後文件checkpoint收據。

## 不執行範圍

沒有Android管理端OTA、資料庫schema／migration、APK／AAB／IPA或商店提交、正式費率／公告／商城／倉庫設定寫入、外部Cron／常駐服務或新增付費資源。費率、偏遠規則、付款／核款／開票與歷史訂單保持原樣。正式驗收僅GET，不讀會員／訂單清單，不做真照片上傳、下單、付款或發票測試。

## 上線後實機確認

請營運使用者在iOS／Android完整關閉重開App以接收production更新，再確認商品與入庫照片開啟／關閉／返回、首頁停留更新／切頁及回前景、原公告關閉與三天不顯示行為。沒有手機滑鼠時不以未出現懸停動畫判斷故障；網站用滑鼠及鍵盤確認懸停與焦點回復。
