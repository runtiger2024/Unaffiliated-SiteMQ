# 小跑豬集運單：原付款恢復與取消協調

## 既有服務與視覺

延續原React19／TypeScript網站與Express／tRPC後端，PostgreSQL17及原Render服務不更換。客戶網站、手機網站及公開App共用 shipmentCashier 與 shipmentCancellationReview；管理Android WebView沿原onrender網站，不新增APK或原生依賴。

沿用現有品牌藍、白卡片、原LOGO與素材，資料優先。待付款卡片及詳情顯示同原單「繼續付款」，轉帳資訊與一鍵複製保持。取消狀態與下一步直接顯示，普通說明用原問號，觸控至少44px，小螢幕與兩倍字體自然換行、不裁切。

## 原付款恢復

Web的 checkoutOptions／checkoutReceipt／checkout RPC 與 App的既有REST呼叫同一服務。伺服器沿原付款id、商店編號、金額、版本與操作編號；未知只重查，READY只重新簽發同原表單交接，不使用舊retry新建付款API。

交接HMAC驗簽後，appPaymentHandoffFence重新核對本人、原付款、原單、單一付款、原金額、原gateway、未付未實體出貨及取消狀態。若有APP_CASHIER_INTENT，必須唯一READY且完整表單及版本一致。此層不發送外部請求或寫付款。藍新保留上一輪JIT只更新原TimeStamp及AES／SHA、GET限定及原HMAC期限；回呼先核SHA再嚴格解密。

## 取消交易與發票

使用既有shipment_status_events單次key／metadata及invoice JSON保存申請、管理審核、原票作廢意圖與結果，不新增正式DDL。本人與管理端依服務端能力操作；權限、原倉scope、owner、來源、CAS、原支付與資產守衛保留。

真正未付款且沒有外送／未知發票或付款的單可直接取消。空白預設issued占位不冒充已開票；DISPATCHING／UNKNOWN或外部活表單不冒充安全未付款。已有外部付款的單先保留包裹、等待核對；取消fence阻新付款／交接／核價／出貨／開票，但不丟棄有效原收款回呼。

已付款申請管理審核；APPROVE／REJECT／CHECK沿原申請key與revision。原票作廢先持久預留、出鎖最多一次外送；code0只代表受理。以原號、order、buyer、稅額與總額核對原票，查詢確認C0501／A0501且status99及wait空才完成本地取消。未知可查原票，不盲重送，不憑本地voided跳過確認。既有折讓或身份不符留人工核對。

已核准待確認的原票增加有界補查與交易內重核，不依賴另找人工 CHECK 入口；主要狀態使用同一取消投影，取消處理中不得冒充可安排出貨。補查只查原票，不能重送作廢或退款。

退款沿原付款的持久單次 journal 擴充藍新信用卡，商店／原商店訂單／藍新交易／金額嚴格綁定，管理員明確確認後才送原路退授權或退刷；未知只重查，付款與取消狀態分離。取消不抹除已付款、不自行轉入錢包；已付cash-full／mixed不套未付預留釋放。原積分／代理資產返還及未完成推薦回饋失效沿原交易服務，保持單次與回滾。

## 隔離驗收與發布

本輪在reports下獨立複製候選修改，正式repo保持fc1f69de基線並保全09d3藍新修復，通過相關單元、真本機PG17.9、兩端完整非增量TypeScript、production build及有界版面檢查後才套用。測試環境不傳正式DSN／provider憑證，不操作正式訂單或發票。

沿原canonical main檢查點與原GitHub鏡像，保留歷史、非force；Render沿原main自動部署，不另送重複部署。核對同commit建置、原服務exact live、雙origin頁面與全JS／CSS及13公開DTO、匿名權限守衛。網站完成後才發布本輪公開四組OTA，原生真機及真付款未操作，不冒稱已驗。
