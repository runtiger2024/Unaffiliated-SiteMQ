# V411 混類提示、付款審核與地址修復

<!-- V411_RELEASE_STATUS_BEGIN -->
Render 功能 commit `59433d8367bc38f7a14c80065a2cfa84b6b74843`、deploy `dep-dbvlkqgjo6nc73a837g0` 已 live；公開四 production OTA 與最後 Android 管理 production-internal OTA 均真發布並全量 manifest／Hermes／資產位元驗證。詳細 ID、Group、真 provider 四個時間及雜湊見 V411_RELEASE_2026-11-20.md。歸倉277／106仍暫停、原生實機未全驗；此回寫不代表文件專用部署。
<!-- V411_RELEASE_STATUS_END -->

## 修復內容

海快與海運計費重疊時，網站、公開 App、Android 管理端顯示「包裹內有海快/海運計費重疊，請連繫客服人員」。既有混類拒絕仍保留，不自動拆單、改分類、改費率或移倉。

網站列表與詳情的審核按鈕開啟最新付款憑證核對面板；逐張／批量審核須人工確認，送出完整 proofReview、版本、憑證事件與原操作識別。Android 管理端同步修正，付款核准與一般物流更新分離。回應不明只查原結果，不自動重送；已付款、取消／核准競態、來源一致性與共同交易鎖保持。後端對帳查詢分開處理發票 ENUM 與付款 pending，未修改 ENUM、schema 或核款核心。

可唯一判斷的縣轄市地址自動補縣供驗證與偏遠偵測，例如臺東市；原輸入文字保留。全形數字、台／臺、中文門牌及郵碼相容；含糊、矛盾郵碼／行政區仍拒絕。偏遠費與設定版本守衛不變，未改正式會員或歷史地址。

主要按鈕／handler／API／schema 已建立對照，另補管理最新包裹詳情接口、公開願望清單合法空值與三端郵碼按鈕契約。静態盤點不是所有原生裝置按鈕已真點擊。

## 本機驗收

最後 `integrated-final-fixed` 八項完整新執行：三端測試、三端 TypeScript、網站 production／server build，全部通過且來源不變。十條三端 production/no-dev 真 UI 全通過，176 個精確本機攔截請求，unknown／pageErrors／正式 API／正式寫入均為 0；暫存 Metro、服務、瀏覽器與埠完整還原及清理。首輪測試與 UI 失敗證據保留，未修改成功數冒充原失敗。

Hermes 與完整 Git 來源另由正式發布父 gate 核對；只有全部驗收及正式 Render live、GET／原營運設定保全通過後才發布公開四組 OTA，Android 管理端第五組最後發布。原生 iOS／Android 實機仍需營運驗收。

## 安全邊界

正式歸倉277包裹／106關聯父單仍暫停。沒有真建單、核款、退款、provider 開票、LINE 派送測試或批次歷史資料修改；本次不含 migration、APK／AAB／IPA、商店提交、新原生權限、Cron 或付費資源。原费率、偏遠設定、原生設定、依賴、既有資產、LINE 儲值核准通知及金融守衛保全。
