# V400 正式網站及公開客戶端 OTA 發布紀錄

使用者於2026-11-17 22:02:54（台灣時間）明確確認「發布V400 Render＋公開客戶端雙runtime iOS／Android production OTA」。**目前狀態：V400網站與公開客戶端雙runtime四項production OTA已發布，正式遠端驗證通過；營運實機驗收仍待使用者確認。**

## 本次範圍

網站／公開App包裹商品與倉庫入庫照片燈箱、首頁狀態卡懸停回饋及前景60秒背景更新。圖片分類與實際候選URI保持不變；網站Escape／焦點回復，App安全區／返回／失敗重試。空圖或品牌示意不提供假放大入口。圖片縮圖畫質提醒用客戶短句，不顯示配對或內部檔案等工程字眼。

數字更新不整頁重載、不重新彈公告或重抓錢包。網站可見／連線、App首頁聚焦／前景才啟用；App沒有原生NetInfo，前景離線仍可能60秒重試，保留上次真數字並提醒待更新，不宣稱原生離線暫停或OS背景喚醒。完整分頁、本人授權、Token／focus／generation護欄保留。

## 本機驗收與發布守衛

網站89檔2,253項通過，1項既有PG模式跳過；公開App75檔942項全部通過。兩端TypeScript、網站production build、四組runtime0.1.0／0.1.1 × iOS／Android Hermes及桌面／390px六個真瀏覽器UI流程通過。測試67個API皆本機GET fixture，正式寫入0；不宣稱native實機或真訂單金流全綠。

網站同Document切帳號共用in-flight query風險已改既有本人tRPC直接query；實際TSX／真tRPC／QueryClient複驗新帳號送自己的請求，不回顯前會員數字。App同一會員同focus的手動完整載入與背景計數序列化，新的focus或會員不等待舊Storage，遲回及舊finally不污染新工作。原失敗歷史與12項修後獨立探針收據保留。

本次OTA使用四組已驗收Hermes原檔，skip-bundler，不重新打包過期來源。發布前105個原生指紋及106個快照建置檔核對；固定正式API與staging=false、無QA／stub／暫時Metro。production通道已唯讀確認未暫停且只有正確單一production分支；每組發布後核對實際protocol1 channel manifest的runtime／platform／updateID／非rollback、SHA256／MD5key及下載遠端HBC位元，finally精確還原app.json0.1.1／appVersion。

## 正式結果（已完成遠端驗證）

Render功能checkpoint `69c86919`／commit `69c8691942c978022845e0f6703f9f91d8207900`，部署 `dep-dbu6192jnfac73e44ggg`於2026-11-17 22:13:15（台灣時間）live。正式API health為production；5條HTML路由/root/入口及56個資產SHA256逐位與已驗收本機build一致，涵蓋首頁60秒生命週期、包裹列表與共享燈箱chunk、既有公告及海快守衛，五張品牌CDN圖檔位元相同。

部署前後8個非usageCount設定hash保持相同，海快與偏遠費率、公告內容／schema、商城開關與有效倉清單均未寫入或覆蓋。本次公告純投影差異為0；唯一排除正常usageCount，未知營運變更不豁免。驗收GET-only、無憑證、未讀本人清單／訂單、未執行真上傳／下單／付款／核款／開票。

| runtime | 平台 | update ID |
|---|---|---|
| 0.1.0 | iOS | `01a1e9dd-8a7f-79d9-8b3c-65ebabfd51fc` |
| 0.1.0 | Android | `01a1e9dd-8a7f-721a-adba-3644b24cf823` |
| 0.1.1 | iOS | `01a1e9de-bf3f-7417-88b5-52e7b42e856e` |
| 0.1.1 | Android | `01a1e9de-bf3f-75fe-9b5a-a7742157e409` |

runtime0.1.0群組`548a6bd9-5bd4-4828-b44c-47effead0afb`；runtime0.1.1群組`0bfa7c1a-df6f-412b-9f26-cc086ccc880c`。四項以本次已驗收Hermes原檔skip-bundler發布，production／正確runtime及平台／非rollback；實際protocol1 channel manifest ID／SHA256／MD5 asset key相符，並使用extensions的單一asset授權標頭下載遠端HBC，四份逐位元組相同，不只依賴發布回報。私有URL／asset headers未放文件或版控。

最後production通道未暫停，只映射原production單一分支。105個原生指紋及106個快照建置檔一致；app.json每組finally逐位精確還原0.1.1／appVersion。正式API、staging=false已編譯、無QA／stub／Metro。正式GET核對時間`2026-11-17T14:19:09Z`，四更新統一核對`2026-11-17T14:19:34Z`。

原本機網站89檔2,253／既有PG1 skip、App75檔942、兩端TS／build／6個UI／四原生Hermes證據保留，不宣稱所有native實機或正式金流皆已測試。最新應用error範圍與最後文件checkpoint若觸發doc-only Render的live／health／metadata及設定保全另保存repo外收據，避免循環文件部署。

本次未管理端OTA、schema／migration、正式設定寫入、APK／AAB／IPA／iOSbinary或商店提交、外部Cron／常駐服務／付費資源；裝置須下載並重啟套用OTA，不代表每台裝置已更新。

## 不執行範圍

沒有Android管理端OTA、資料庫schema／migration、APK／AAB／IPA或商店提交、正式費率／公告／商城／倉庫設定寫入、外部Cron／常駐服務或新增付費資源。費率、偏遠規則、付款／核款／開票與歷史訂單保持原樣。正式驗收僅GET，不讀會員／訂單清單，不做真照片上傳、下單、付款或發票測試。

## 上線後實機確認

請營運使用者在iOS／Android完整關閉重開App以接收production更新，再確認商品與入庫照片開啟／關閉／返回、首頁停留更新／切頁及回前景、原公告關閉與三天不顯示行為。沒有手機滑鼠時不以未出現懸停動畫判斷故障；網站用滑鼠及鍵盤確認懸停與焦點回復。
