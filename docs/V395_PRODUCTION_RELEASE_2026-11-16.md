# V395 正式發布紀錄

日期：2026-11-16（台灣時間）。使用者19:36明確確認部署V395 Render，並發布公開client雙runtime iOS＋Android production OTA。

## 發布範圍

網站管理側欄獨立採購商城分組、商城商品與開關／訂單與核款入口；網站與App商城鵝黃色購物版型、商品搜尋／供貨與真正跨頁排序、規格／數量／購物車／結帳動線；App公開倉庫省略無輸入參數、包裹與倉庫獨立載入／重試、建立集運首次失敗後安全重試。

保留既有LINE／Google／Apple登入、全額新台幣銀行轉帳、人工核款、無退款操作、倉庫與來源包裹安全、企業發票、物流費率及偏遠設定。商城營業開關不自行開啟，不上架範例商品。

此次不含新資料庫migration、Android管理端OTA、APK／AAB、App Store／Google Play商店binary、外部Cron或新增付費資源。

## 發布前驗證

網站指定35檔615項、商城前端3檔113項、公開App完整48檔558項全部通過；兩端TypeScript／diff、網站production build與8項隔離PostgreSQL排序回歸通過。網站13流程／99RPC與App web相容5流程／17API全攔截，零正式寫入；不能以web畫面冒稱實機全綠。

公開0.1.0／0.1.1 iOS+Android四組本機Hermes全部通過，固定正式API及staging=false。原生bundle沒有本機QA token／stub，臨時Metro配置已移除，公開來源精確還原0.1.1與appVersion政策。發布前再次核對12個核心來源指紋完全相同，無驗收後功能漂移。

## 正式部署狀態

已授權，正在保存功能checkpoint及等待既有Render autoDeploy。需以確切deploy ID／commit、live、正式health、新網站資源／商城API及application error日誌驗證後，才能發布公開OTA。

## 公開OTA狀態

尚未發布；預定分別對runtime0.1.0及0.1.1發布iOS／Android至production，production channel須只映射production且未暫停。發布後逐平台驗證非rollback、runtime／platform／ID以及真正protocol1 channel manifest的SHA256／asset key與本次EAS Hermes相符，再回寫精確更新ID。

## 後續驗收

完成OTA後由使用者在既有正式iPhone／Android App關閉重開，再檢查商城配色、包裹載入與集運重試；無需重新下載APK或提交新的商店版本。Android管理端與外部維護排程保持另待確認，不宣稱其已因此更新或啟用。
