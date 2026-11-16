# V393 客戶端偏遠派送文案清理

日期：2026-11-16  
狀態：已依2026-11-16 13:00本次授權完成V393 Render及公開client雙runtime iOS＋Android production OTA，正式畫面／manifest／Hermes核對通過；正式費率設定未變。

## 問題與修正原則

使用者提供的三芝試算畫面，將後台群組名稱「每方NT$2,000起（依四張圖表）」直接顯示於客戶費率徽章。相關手選、待確認訊息、App 報價與 PDF 也可能直接顯示規則原始備註或工程判別原因。這些是對營運的查核資料，不是適當的客戶服務文案。

本次將「資料／判斷」與「客戶顯示」分層：原設定、來源、規則備註與稽核資料保留；客戶畫面僅顯示地區、價格、起價意義與必要的客服確認。不能直接清洗資料庫或判別核心，因為原名稱／備註參與選項身份、衝突判斷與設定版本校驗。

## 客戶顯示

三芝範例改為：

> 偏遠地區派送費 NT$2,000／方起  
> 派送地區：新北市三芝區

移除「依四張圖表」、原圖／官方對照／內部來源、原始規則備註、設定版本與工程診斷等對內說明。保留真實地名及村里／道路範圍，不一律刪除括號；例如地理限定與「需客服確認」仍有作用。

以下原句完整保留：

> 偏遠地區派送費僅供參考，實際費用依客服提供為準

待確認地區使用正常服務提示，例如「此地區的派送費需由客服確認，請提供完整地址或聯絡客服後再試算。」未知、歧義、服務範圍待確認仍禁止生成可用報價，不因移除說明而被改成零費。

## 程式範圍

- 網站：費率徽章、地址輸入錯誤提示、手選清單與摘要、派送決策顯示。
- iOS／Android 公開 App：選項搜尋／名稱、手選與自動判別卡片、結果、無障礙標籤及 PDF；展示快照不再攜帶原始 note，PDF 名稱在 HTML 跳脫前再次使用同一文案層。
- 後端：僅調整報價選擇校驗錯誤訊息為客服可理解的行動提示，保留原 BAD_REQUEST／CONFLICT、版本驗證、手選精確 ID、重新驗證費率及禁止報價／寫入的條件。
- 新增網站與 App 位元組相同的純顯示 helper，不修改偏遠匹配核心、原始設定／DTO 或管理員資料。

本次是「客戶不顯示原文」修復，不宣稱公開 API 已不再傳送完整設定 metadata；公開／管理員 DTO 分流不在本次範圍。

## 驗證

| 項目 | 結果 |
|---|---|
| 網站 V389／V392／V393 全部偏遠相依回歸 | 16 檔／559 項通過，0 失敗 |
| V393 新增網站測試 | 客戶文案 47 項＋後端拒絕文案 5 項通過 |
| 公開 App 完整 Vitest | 28 檔／239 項通過，V393 新增41項 |
| 網站／App TypeScript、diff check | 通過 |
| 網站 production build | 通過 |
| runtime 0.1.0／0.1.1 iOS＋Android Hermes | 四組正式 API／staging=false 本機匯出通過；來源0.1.1／appVersion已還原 |
| 430px 本機瀏覽器互動 | 三芝價格／原文不外露、手選待確認、自動待確認、獨立試算頁四流程通過；使用隔離fixture、不寫報價或設定 |

必要更新的舊測試只調整文案或 raw note 展示斷言。CONFLICT、BAD_REQUEST、不建立報價／usage寫入、原 ID／價格／設定版本、待確認不能報價等安全斷言保留。網站歷史全量測試此次未重跑，不宣稱其他歷史失敗已清除。

## 正式資料與發布界線

本次唯讀確認正式設定仍為8群組、130全區三碼、21細地址規則，價格依序為1,800／2,000／2,500／3,000／4,000／4,500／5,000／7,000；revision為 `7c5905833551af28d60bb5af09749397e34cebbde3bd73b63fb1204df63bfe7f`。

13:00授權前未寫入正式偏遠設定、未部署 Render、未發布公開／管理端 OTA、未 migration、未建立 APK/AAB 或提交商店 binary；先保存不推送main的本機checkpoint，避免未授權autoDeploy。

使用者已於2026-11-16 13:00明確確認V393 Render與公開client runtime0.1.0／0.1.1 iOS＋Android production OTA，以下均已執行及核對；不變更130郵碼、21規則或其價格，不包含Android管理端OTA、新APK、migration或商店提交。

## 正式發布結果

網站checkpoint `758bd567643684f34d13fce2f8e47b2ea83dcbbb` 由既有main autoDeploy部署為 `dep-dbt8tpm7bikc73fsvlh0`，`2026-11-16T05:06:11.616331Z` 完成live。

正式網站430px實際資料驗收三項通過：三芝2,000起／地區與全文免責保留且內部來源不顯示；陽明山手選保留客服確認、不顯示原備註；獨立Quote手選金山4,500價格與正常文案。沒有建立報價或提交設定，沒有pageerror。正式首頁、dashboard、API health均200／production，部署後error等級應用日誌無記錄。

| Runtime | 平台 | OTA群組 | Update ID |
|---|---|---|---|
| 0.1.0 | iOS | `41a3e450-2aed-4532-8932-7823e3d6c735` | `01a1e2c2-0afc-73b8-b52f-08e6f9135e37` |
| 0.1.0 | Android | `41a3e450-2aed-4532-8932-7823e3d6c735` | `01a1e2c2-0afc-7c1b-8bda-ade0cd6f3c4f` |
| 0.1.1 | iOS | `2a6d2926-b32b-4c89-a8ba-13a4c157fb3d` | `01a1e2c3-9790-71ad-85fb-b6d36e4356a3` |
| 0.1.1 | Android | `2a6d2926-b32b-4c89-a8ba-13a4c157fb3d` | `01a1e2c3-9790-73e7-8a5c-ae36cf6bdd26` |

四個更新遠端核對均為production、正確runtime／平台、非rollback。production channel Active且只映射production分支；各runtime／平台實際protocol1 manifest的update ID、SHA-256及asset key均對上本次EAS匯出Hermes。正式API與staging=false環境變數已編譯；來源app.json version0.1.1／appVersion已還原，發布後TypeScript與diff check通過。

發布前後完整公開calculator.config相等，revision仍為 `7c5905833551af28d60bb5af09749397e34cebbde3bd73b63fb1204df63bfe7f`，本次沒有設定寫入；保留後台原label／來源資料。本機驗證與正式畫面證據、精簡發布摘要保存於 `/home/ubuntu/reports/v393-customer-copy/`，不包含憑證或臨時簽名下載網址。
