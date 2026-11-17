# V401 包裹快速篩選、列表下拉更新與首頁轉場

日期：2026-11-17。狀態：**V401已依2026-11-17 23:53:25另獲授權正式發布Render與公開雙runtime四項production OTA；遠端核對完成，營運實機仍待確認。**

本次按22:36的要求修改公開網站與iOS／Android客戶端。V400既有照片燈箱與首頁背景刷新保留；Android管理端未修改。這是JavaScript／UI及既有包裹讀取API的向後相容擴充，未新增原生套件、權限或schema。本次已於23:53:25另獲發布授權，不沿用前版已執行完的授權。

## 1. 包裹列表快速標籤

網站列表上方增加「全部包裹」「待補件」「可集運」；App維持額外的「預報中」。標籤依小跑豬既有淡色風格與明確選取狀態，手機觸控高度保持48pt。

- 待補件：本人PENDING_INFO、未綁集運，而且商城來源訂單及來源品項都未綁定。商城採購資料不可被誤當一般補件。
- 可集運：本人RECEIVED或RETURNED、未綁集運；申請時仍要通過有效倉庫及同倉核對，不是只要出現在標籤就允許下單。

條件在SQL分頁與總數之前套用，不是篩當頁。網站顯示API真實總數與頁碼；手機只說目前已載入的件數，不拿當頁數字冒充全部數。切換快速標籤重設頁碼／衝突舊狀態，舊filter遲回不覆蓋新filter；登入或會員scope不同時不顯示上一會員清單。

跨頁已勾選項不因不在目前頁面而消失。網站可逐筆取消隱藏選取，申請及聲明確認後兩次新鮮詳情核對；失效或讀取失敗一律停止。App沿用同倉選取與原申請前重新讀取詳情／倉庫的守衛。

## 2. 手機包裹與集運下拉更新

兩列表使用既有React Native RefreshControl，不加原生依賴。iOS短／空列表仍可拉，Android有品牌色刷新指示。

下拉不先清空畫面，不切整頁loading，不清目前篩選；同一讀取範圍的下拉與載入更多互斥，卸載／切帳／切篩選的舊回應不能落地。網路失敗保留上一成功畫面與選取並顯示短句重試，不假成功。

包裹刷新讀最新第一頁，所有已選ID再以受保護詳情GET核對；第二頁／隱藏選取不會因不在第一頁而被假判失效。狀態變為已綁集運、明確404或所屬倉庫改變者取消選取並提醒；詳情網路失敗則不套用整次更新。集運刷新讀回已載入頁數，原子替換後核對是否仍可取消；未回到清單的已選ID另讀詳情。匯款資料獨立讀取，不拖住貨態清單或刷新spinner。

這些刷新僅做本人GET，不會代替使用者付款、取消、上傳、核款或標讀通知。底層HTTP transport未改，generation防落地並非宣稱已中止底層請求。

## 3. 首頁六入口輕量轉場

包裹預報、我的包裹、運費試算、我的集運、採購商城、聯絡客服增加短載入回饋與按壓反應，仍沿用原路由與登入／商城開關。不存在的商城入口不顯示，不造新服務。

導航立即執行，不等動畫。650ms是回饋及同入口重複點擊鎖定的上限，不是畫面切換必須等待的時間。網站先以flushSync提交短載入回饋，再以React非阻塞轉場立即執行原導頁；按壓約150ms，鍵盤／修飾鍵開新分頁不加動畫，減少動態時不spin或縮放。App依AccessibilityInfo顯示ActivityIndicator或靜態圖示，卸載清timer與listener。

客服仍使用原LINE網址；外部開啟失敗沿用原短提示。既有首頁數字卡背景更新及公告返回首頁／三天暫停行為不變。

## 4. 初始驗收狀態（歷史階段，最終結果見第7節）

網站工作包新增32項、保留回歸124項通過；App新增43項、指定17檔181項通過。首頁包含舊首頁及V400刷新定向網站27項／App31項通過。這些是定向收據，**不代表整體suite已全部通過**。

整體離線Vitest、三端TypeScript、網站production build、九項本機真UI及四組Hermes仍由父流程整合驗收。首輪網站4個失敗是原海快VM缺新依賴／hook模型，已交獨立測試owner遷移，原case與金融／量測assert不刪；UI啟動工具先遇Expo互斥旗標與project-scoped依賴問題，保存失敗收據後只修工具，不改產品迎合。

本機Chrome／ExpoWeb可驗實際點擊、payload、分頁、可見更新／重試與轉場，不假稱RNWeb已觸發原生下拉手勢。iOS／Android實機手勢、極慢網路及外部LINE仍待營運實測。

## 5. 保存與不執行項（初始階段）

已保存僅首頁已驗收檔的`refs/manus-checkpoints/v401-foundation`。最後整批要待驗收通過再保存不推送本機checkpoint；不呼叫會觸發autoDeploy的網站正式checkpoint。

本批未部署Render、未EAS OTA、未正式設定寫入、未migration、未管理端OTA、未建立APK／AAB或iOS binary、未提交商店、未新增Cron／付費資源。所有測試採最小環境與外網封鎖，不用正式會員訂單、付款或發票作測試。

## 6. 獨立審核發現與必要修正（歷史階段）

23:11獨立真source離線審核找到3個P1：既有REST包裹列表未透傳新quickFilter/noShipment；網站兩次新鮮詳情只檢查eligible而沒與選取時倉庫比較；App第二頁重疊列覆寫首次選取倉基準。已停在本機驗收，交互斥owner補接線、不可覆寫選取綁定與必要回歸。此紀錄保留發現歷史，最後要由原三個fixture修後復驗，再重跑完整suite／UI／四Hermes，不能僅以其他測試綠燈宣稱完成。

UI已驗4/9；其餘為受控時鐘的lazy路由與虛擬列表捲動、非同步MutationObserver連線狀態等驗收工具缺口。DOM回饋已建立與真實原生可見frame是不同證據，不藉由延遲導航或重做頁面壓成全綠。原生下拉及可見frame仍待實機。

## 7. 最後本機驗收結果

必要3個P1已修正，原實證保留且獨立真source修後復驗通過：REST改沿既有packages caller與真schema透傳quickFilter/noShipment（false不變true、錯enum／非scalar拒絕、userId只取本人登入）；網站以選取時公開id／倉庫綁定快照與兩次fresh detail比對；App保存不可覆寫首次snapshotWarehouseId，取消重選才採新倉。原金融／schema／倉庫及其他REST路由行為保留。

- 網站完整相依回歸：94 passed (94)，2334 passed | 1 skipped (2335)。既有PG專用模式未提供本機測試URL時仍skip，不宣稱本批重跑真PG。
- 公開App全部Vitest：80 passed (80)，1011 passed (1011)。
- 三端TypeScript、網站production build及diff檢查通過；大型chunk警告不當成build失敗。
- 9項真UI全部通過，未知／mutation API為0，所有API都本機GET fixture；測試服務停止、臨時Metro精確還原。正常／減少動態均檢查回饋、立即原導頁、計時上限；照片燈箱等既有操作未移除。
- 四組原生Hermes（runtime0.1.0／0.1.1×iOS／Android）通過；106個App原生來源指紋與目前檔案一致，正式API／staging=false已編譯，排除本批及歷史QA標記；app.json還原0.1.1／appVersion。

### 真UI證據界線

受控時鐘只用於驗證650ms回饋上限；導航URL已立即改變，之後恢復時鐘供lazy／Suspense目的頁載入，不向產品加延遲。虛擬列表採真滑鼠輪動及重新定位列，不用scrollIntoView反覆改virtualizer anchor，也不force click／改DOM。App回饋DOM已建立且目的頁在timer前可見；MutationObserver回呼時斷線不代表沒有更新，也不證明原生可見frame。本批不假稱已驗原生手勢或真手機paint，iOS／Android下拉手勢及極慢網路仍待營運實機。

首次全量／UI工具失敗、原P1重現與每輪校準收據均保留，沒有覆寫歷史或刪安全assert。舊V394／V398 VM只遷移精確新依賴與真caller，所有原case／expect保留。

最後使用本機`refs/manus-checkpoints/v401-validated`保存三端可還原來源，branch／index不變，不推送。其後23:53:25使用者另確認本次發布，既有Render及公開雙runtime四項production OTA已遠端核對；仍不含管理端OTA、設定寫入、migration、APK／AAB／iOS binary、商店或Cron。

## 8. 正式發布補記

上方保留本機實作、首輪失敗與修後驗收歷史。本版正式部署與四個update ID見同目錄V401_PRODUCTION_WEB_AND_PUBLIC_OTA_RELEASE_2026-11-17.md。原海快／家具／偏遠費率、公告schema／內容、商城與有效倉保全，沒有正式設定寫入。裝置需下載後重新啟動套用OTA，手機下拉手勢、極慢網路與原生可見回饋仍待使用者驗收。最後文件版本及doc-only Render若觸發的結果保存repo外收據，不再循環更新發布文件。
