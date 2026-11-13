# V389 偏遠派送費：安全匹配、App 手選與設定整合實作

日期：2026-11-13（台灣時間）  
狀態：V389-A 與設定整合程式已完成，本機驗證通過；尚未部署 Render、發布 OTA 或寫入正式收費設定。

## 一、已完成的客戶端行為

網站與 iOS／Android 試算器現在以同一套正規化設定取得派送地區。客戶可輸入地址自動判別，也可手動選擇派送地區；每個選項以「群組 ID＋地名」作穩定身份，不再用價格作唯一識別。空郵碼但有價格的群組仍保留手選，不會被誤改成一般地區。

以本次唯讀正式設定快照核對，「竹南」「竹南鎮」「苗栗縣竹南」「苗栗縣竹南鎮」與「350」都能取到既有 NT$2,000／CBM 參考費率。程式以既有行政區與郵碼配置為依據，不硬編 NT$2,000；核心測試另用不同費率確認價格來自設定。

| 情境 | 修正後行為 |
|---|---|
| 唯一行政區簡稱 | 安全對應正式行政區與既有配置 |
| 中正、大安等重名 | 要求補縣市或手選，不任取第一候選 |
| 路名／門牌／長編號 | 不以文字片段或數字前綴錯配郵碼 |
| 郵碼與縣市矛盾 | 標示衝突，要求確認 |
| 台／臺、南庄／南莊 | 使用一致正規化及明確別名 |
| 已知收費範圍但缺郵碼涵蓋 | 標示設定待確認，不默認免收 |
| 手選含明確零費一般地區 | 手選優先，不被晚到自動回應或地址變更覆蓋 |
| 恢復自動判別 | 清除手選，重新採用當前地址的可用結果 |
| 快速改地址／清空／頁面卸載 | 舊 success、error、finally 回應不回填 |
| 條件或設定改動 | 舊報價失效；非同步計算／PDF 亦核對版本 |

以下完整提醒固定出現在網站與 App 的選擇區、試算結果與 PDF；不隱藏在收合區，不因偏遠費等於零而消失：

> 偏遠地區派送費僅供參考，實際費用依客服提供為準

App 新增可搜尋的手選視窗與 FlatList，保留既有多分箱、尺寸／CBM、重量、數量、動態類別、逐箱公式與 PDF 分享。網站保留原有傢俱及海快試算、照片及公告等功能。未修改原計價公式或登入交換流程。

## 二、設定整合與保存保護

### 單一相容模型

`shared/remoteDeliveryConfig.ts` 定義帶 `version: 2` 的 canonical 設定：每個群組保留 `id`、`label`、`level`、`fee`、`zipCodes`、`areas`，並附涵蓋／衝突警告。App 使用位元組一致的副本，零 web/server imports；有效郵碼檢查以既有資料表 key 快照為準，測試驗證資料一致性。

既有 `remote_area_zipcodes` 與 `remote_areas` 在讀取時整合，保留兩份地名的聯集。同價但不同群組不互相覆蓋，舊格式投影以聯集去重。價格或郵碼不從地名自動推算，不回填程式預設覆蓋已存在的正式設定。損壞 JSON、無效欄位及缺少設定不能靜默當作已確認一般地區。

本次快照的八個群組全部保留。原有地名皆保留，費率及有效郵碼涵蓋沒有增加或減少。2000 群組中重複的 228 在相容讀取去重並給警告；另外七組的空郵碼收費範圍仍完整保留手選。整合後快照共 161 個手選選項，含明確一般地區選擇及兩份設定保留的名稱別名；這不是新增 161 個收費地區。

### 後台單次保存

網頁費率管理只在 `calculator.getRemoteAreaConfig` 成功且完整時初始化。載入失敗、背景重載或編輯未套用時，不能以空白／預設草稿保存。名稱、郵碼、費率、群組 ID 及逐項地名保留；空郵碼收費群組明確標示「僅手選／範圍待確認」。

管理端改走 `calculator.updateRemoteAreaConfig` 一次保存，傳入已讀版本 `expectedRevision`。後端先嚴格驗證郵碼、費率、群組身份與組內／跨組重複，再在同一 PostgreSQL transaction 中保存兩個相容設定及活動稽核。交易級 advisory lock 保護包含初次建立的並行保存；舊版本編輯者收到 CONFLICT，不會覆蓋新設定。設定查詢以單次 SELECT 讀兩個 key，避免讀到兩份不同時間的資料。

舊通用管理設定入口對這兩個 key 拒絕分開寫入並提示使用統一保存；其他設定仍走原流程。具備既有 `settings` 權限的管理職務可使用新入口，只有包裹或倉庫權限的帳號不可改費率。後台地址測試明確測「已儲存設定」，不把未存草稿誤當已生效規則。

此整合使用現有 JSON 設定表和活動日誌，不新增資料表、不需要 migration。部署程式後，相容讀取即可生效；只有管理員按統一儲存才寫入兩份設定。

## 三、特殊範圍的界線

程式與保存整合已完成，但不代表可以自行決定所有營運派送範圍。新竹市 300／香山的粗粒度對照、陽明山、梨山、宜蘭其他地區、全縣與局部高價例外等，保留人工確認；不自動擴大到整個郵碼區、不猜優先序或改價格。

這些地區仍可從既有清單手選參考費率。自動判別遇到已知涵蓋缺口時要求確認，不能宣稱免收。正式補齊郵碼或例外規則需要先確認逐項營運範圍，再另行授權設定寫入。差異文件：`V389_REMOTE_SETTINGS_INTEGRATION_DIFF_2026-11-13.md`。

## 四、驗證結果

| 驗證 | 結果 |
|---|---|
| V389 核心解析與設定模型 | 116 項通過 |
| V389 原子保存、版本／權限、交易回滾 | 20 項通過 |
| V389 網頁後台整合 | 30 項通過 |
| V389 網站手選、競態、SSR、PDF | 27 項通過 |
| 網站本次及相依回歸合計 | 9 檔／275 項通過 |
| 網站 TypeScript、production build、diff check | 通過 |
| 公開 App 完整 Vitest | 25 檔／132 項通過，含 V389 新增 30 項 |
| 公開 App TypeScript、diff check | 通過 |
| 共用模型網站／App 位元組比對 | 一致 |
| 本機窄螢幕瀏覽器互動 | 5 個流程通過，無頁面錯誤或訂單／設定寫入 |
| runtime 0.1.0 iOS／Android Hermes export | 兩組通過 |
| runtime 0.1.1 iOS／Android Hermes export | 兩組通過 |
| 公開 App 來源版本 | 匯出後還原 0.1.1／appVersion |

網站相依測試包含既有 remoteArea、V388 動態計費名稱、V380 補照片、V384 集運生命週期與 V386 REST 補件轉接；新修正不宣稱全量歷史測試套件已全綠。前次稽核提及的 v145 舊 App 路徑、v172 Android 管理工作台舊契約失敗仍屬歷史基線，此次不擴大修改它們或 Android 管理端。

瀏覽器驗收以本機 server 讀取，不點會寫估價單的「開始計算」，並攔截非只讀 mutation；對正式來源的預覽 CORS 改以本機 API 路由隔離，外部分析追蹤亦攔截。驗證固定提醒可見、手選零費優先於晚到竹南結果、恢復自動顯示花蓮涵蓋缺口、空郵碼有價格群組可手選，以及 Quote 的明確零費選擇。這不是 iOS／Android 實機驗收，手機部分驗證以行為測試及 Hermes 匯出為準。

四組匯出固定 `EXPO_PUBLIC_API_BASE_URL=https://runpiggy-api.onrender.com` 與 `EXPO_PUBLIC_STAGING_MODE=false`，並確認 Hermes 產物與正式 API 字串、SHA-256 及版本還原。第一次匯出驗證錯把不存在的 app.json.extra 欄位當必要值，於開始 bundle 前停止且還原來源；更正驗證後四組皆成功。此為本機匯出工具驗證修正，不是產品失敗或已發布 OTA。

## 五、主要變更檔案

網站／後端：`shared/remoteDeliveryConfig.ts`、`shared/remoteAreaDetector.ts`、`server/services/remoteDeliverySettings.ts`、`server/routers/calculator.ts`、兩個通用管理設定入口與精確 settings 權限映射；`AdminRates.tsx` 及 adapter；`Home.tsx`、`Quote.tsx`、`AddressInput.tsx`、`RemoteAreaBadge.tsx`、共用控制／偵測／報價 hook 與 `generateQuotePdf.ts`。

公開 App：`app/calculator.tsx`、`src/api/client.ts` 的 calculator 型別、`src/calculator/remoteDeliveryConfig.ts`、`remoteDeliveryState.ts` 與 V389 測試。未修改 app.json 的最終來源設定、原生權限、商店 binary 或 Android 管理端。

## 六、尚未發布與 checkpoint

實作期間先保存不推送主線的本機 checkpoint（完整本次檔案、patch、測試及匯出證據），避免未授權的 Render autoDeploy。使用者於 2026-11-13 11:25 明確確認部署 V389 Render 並發布公開 client 雙 runtime iOS＋Android production OTA；接下來保存可部署 checkpoint 並驗證正式結果。

本次已授權發布固定正式 API／staging=false，在 Render 正式健康驗證後發布 runtime 0.1.0／0.1.1 iOS＋Android `production` OTA；不包含正式費率／郵碼範圍寫入、migration、Android 管理端 OTA、APK/AAB 建置或商店提交。尚未完成發布，實際結果將另行回寫。
