# V395 正式發布紀錄

日期：2026-11-16（台灣時間）。使用者19:36明確確認部署V395 Render，並發布公開client雙runtime iOS＋Android production OTA。**本次正式發布與遠端驗證已完成。**

## 發布內容

網站管理側欄最上方新增獨立「採購商城管理」，內含「商城商品與開關」及「商城訂單與核款」；網站與App商城六頁、規格彈窗採鵝黃色購物版型，具搜尋、現貨／預購、真正跨頁價格排序、規格／數量、購物車與結帳動線。

App包裹問題的根因為倉庫RPC送出JSON null，而公開查詢要求省略無輸入參數；倉庫查詢失敗又會連帶遮蔽成功載入的包裹。已修正參數、拆開包裹與倉庫載入／重試，並補齊建立集運首次載入失敗後的安全重試。倉庫不可用時仍不猜倉或放行新預報／集運。

保留既有LINE／Google／Apple登入、全額新台幣銀行轉帳、人工核款、已移除的退款操作、倉庫與來源包裹安全、企業發票、物流費率及偏遠設定。物流／會員全域配色沒有改為黃色。

**商城開關仍維持原本的「未開放」狀態，沒有自行啟用或上架範例商品。** 管理員可進網頁管理後台的商城商品與開關，上架實際商品、確認內容後自行啟用。

此次沒有新的資料庫migration、Android管理端OTA、APK／AAB、App Store／Google Play商店binary、外部Cron或新增付費資源。

## 發布前驗證

| 項目 | 結果 |
|---|---|
| 網站V394／V395指定相依Vitest | 35檔615項通過，不代表所有歷史網站suite |
| 商城獨立前端Vitest | 3檔113項通過 |
| 公開App完整Vitest | 48檔558項通過 |
| 兩端TypeScript／diff與網站production build | 通過，僅既有大chunk提醒 |
| 本機隔離PostgreSQL商品篩選／排序 | 8項通過，全部transaction回滾 |
| 網站本機真UI | 13流程／99RPC全攔截、圖片實際載入 |
| App Expo web相容真UI | 5流程／17API全攔截，規格固定確認按鈕、短視窗與倉庫503降級／重試通過 |
| 本機原生Hermes | runtime0.1.0／0.1.1的iOS／Android四組通過 |

12個核心來源指紋在發布前後完全相同；原生bundle沒有本機QA token／stub，臨時Metro配置已移除。上述本機測試沒有正式寫入；web相容畫面不取代iPhone／Android實機或原生鍵盤測試。

## Render 正式部署

| 項目 | 紀錄 |
|---|---|
| 功能checkpoint／commit | `156b11266cd788e325979e62dc962ee30d06f997` |
| 正式服務 | `runpiggy-api` |
| 功能deploy | `dep-dbten8dbedkc73d7ak7g` |
| Live時間 | 2026-11-16 19:41:55 |
| 版本確認 | Render MCP確認deploy commit與功能checkpoint完全相符 |

正式首頁、商城、會員及兩個商城後台路徑HTTP200；API health為production，新價格排序schema及有效篩選請求核對通過。正式主入口與已測本機資源同名，實際側欄AdminDashboardLayout資源SHA256與本機相同，三個商城管理標籤均存在。

正式430／1440px商城畫面確認鵝黃色、無水平溢出、無退款或工程文字；維持真實未開放狀態。未登入的會員／管理查詢依原規則拒絕。

發布前後原費率、偏遠設定、倉庫、銀行、公告及客服連結雜湊完全一致；mall.config與可選倉庫列表也完全相同。OTA發布後再次GET核對仍通過。19:41:55–19:50:19正式application error日誌為空。這次正式驗收只用GET，沒有提交付款、訂單、設定或維護操作。

## 公開 production OTA

| Runtime | 平台 | Update ID |
|---|---|---|
| 0.1.0 | iOS | `01a1e42f-56d2-7547-92da-a369b6059b41` |
| 0.1.0 | Android | `01a1e42f-56d2-72e1-9571-19a9bdccde5a` |
| 0.1.1 | iOS | `01a1e430-5a8a-73cc-b011-42ce44ed9937` |
| 0.1.1 | Android | `01a1e430-5a8a-7336-a2cb-a08a2a08c5e1` |

runtime0.1.0更新群組：`b2268250-ca1d-437b-bcdc-b25fbc46e357`。runtime0.1.1更新群組：`b42875bd-77c3-43ec-8342-19cf38b5332c`。

四個更新均已發布且遠端確認為production、正確runtime／platform、非rollback。逐平台實際protocol1 production channel manifest的更新ID、SHA256及asset key與本次EAS發布的Hermes完全相符。API固定正式環境，staging=false已編譯，原生bundle沒有QA token／stub。

發布後production channel仍未暫停，且只映射production。每組發布後均逐位元還原app.json，最後來源version為0.1.1、runtimeVersion政策為appVersion，沒有新增原生權限或binary設定。

## 使用者實測

網頁管理後台重新整理後，左側最上方應顯示採購商城管理的商品與核款入口；若仍是舊側欄，可先強制重新整理。商城仍關閉不是部署失敗，而是保留原營運設定，需上架實際商品並由管理員啟用。

iPhone／Android既有正式App保持網路連線，完全關閉後再開啟，讓App下載OTA；下載完成後再關閉重開以套用。確認商城配色、包裹載入及集運重試。無需重新下載APK、更新商店binary或重新提交審核。

Android管理端本次未發布OTA；外部維護排程未新增或啟用，不宣稱定時釋放／outbox背景派送已生效。實機與原生鍵盤回饋仍由使用者測試，不以網頁截圖代替。
