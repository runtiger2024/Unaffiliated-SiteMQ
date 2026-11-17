# V399 正式網站與公開客戶端 OTA 發布紀錄

## 授權與目前狀態

使用者於2026-11-17 18:52（台灣時間）明確確認發布：V399 Render，以及公開客戶端runtime0.1.0／0.1.1的iOS＋Android production OTA。

**目前狀態：發布中。尚未以此文件宣稱Render或OTA已完成。**

本次不含Android管理端OTA、APK／AAB、iOS binary、商店提交、資料庫schema／migration、正式費率或公告設定寫入、新增Cron或付費資源。既有正式海快55元/kg、低消375、除數9000、實重低於10kg派送100、實重上限30kg、轉板門檻10材及自訂一材9000保持營運值，不擅自調整。

## 已驗收來源

- 網站：本機ref `refs/manus-checkpoints/v399-validated`、commit `ab042b281c8a`（完整commit存於私有來源收據）。
- 公開App：同一ref、commit `3a56168556d9`；目前檔案逐檔與本機快照一致。
- Android管理端：本批產品來源未變，不發布管理端。
- 網站86檔、2,223項通過，1項專用PostgreSQL測試在無DB模式跳過；公開App73檔919項通過。
- 24個本機真UI流程，全API攔截；三端TypeScript／diff、網站production build通過。
- 公開App雙runtime×雙平台共四組本機Hermes已通過：正式API、staging=false、無本機QA標記，app.json已逐位元組還原0.1.1／appVersion。
- 12核心來源hash不變；150鎖定來源為148不變與2個有限客戶文字例外。七組純模組兩端一致。
- 最後獨立審核的自選單倉A→B靜默切換P1已修復，4項新增回歸與6組closure通過，最後已知P0／P1為0。

## 發布次序與保全

1. 先保存正式公開設定、商城開關與有效倉清單hash基線；不讀會員／訂單或核款。
2. 保存V399網站checkpoint觸發既有Render autoDeploy，核對確切commit與live。
3. 正式GET-only核對production健康、新首頁與公告後台等frontend資產SHA256、品牌圖片位元、原設定與有效倉保全；只有預期公告公開投影允許依精確本機算法比對，不能忽略公告hash。
4. production通道必須未暫停且只映射production。先runtime0.1.0 iOS＋Android，再runtime0.1.1 iOS＋Android；使用本次已驗收Hermes原檔skip-bundler發布，不重新打包來源。
5. 每組以EAS update:view與實際protocol1 channel manifest核對ID、runtime、平台、分支及非rollback；SHA256與MD5 asset key一致，另下載遠端Hermes逐位元組核對。資產授權標頭及簽章URL只存在私有證據，不寫此文件或版控。
6. 每次暫時version操作finally逐位元組還原0.1.1，102個原生來源指紋與103個建置檔保持一致；任何發布失敗停止，不盲目重試。
7. 最後再次唯讀核對正式健康、設定hash與production通道，以及本次時間範圍的API application error。
8. 完成後回寫不敏感部署與四更新ID、待辦、版本；若文件checkpoint再觸發doc-only Render，另確認該最終版live及健康。

## 正式結果

待Render與四個公開OTA全部遠端驗證通過後填入。不得以本機測試取代正式部署證據。

## 仍需營運實機確認

正式發布後請iOS／Android實機確認首頁六入口與真實數字、收費摘要與展開、商品／入庫照片分組、會員RP複製、通知標讀與導頁、公告圖片與文字格式，以及一般關閉／三天暫停／新公告再提醒。預報選倉及補交照片亦需用正常營運流程確認。

本次不以真付款、核款、發票、範例商品或正式測試訂單做驗收。App集運PDF下載仍為既有未新增功能，本批只保留原試算PDF與網站PDF／列印。原API未知網路完成或跨重載exactly-once不在本批新增保證。
