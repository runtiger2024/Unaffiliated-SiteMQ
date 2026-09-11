# V367 跨平台公告與計價設定同步稽核

## 結論

網頁管理端與 Android 管理端均透過正式 API 的同一組持久化資料來源管理設定；不是各自儲存在裝置或 App 內。首頁公告使用系統設定 `announcement`，新聞公告使用正式 `news` 資料表，而海運、海快、計價分類與附加規則均使用系統設定 `rates_config`。

一般客戶端的 iOS 與 Android 共用同一份 Expo 程式碼，首頁及試算頁皆讀取 `calculator.config`。Android 管理端的入庫與費率工作台也讀取相同的 `calculator.config`，並經由受權限保護的 `updateSeaExpressRates`、`updateSeaFreightRates` 或設定寫入端點回寫正式設定。因此，管理端儲存後，**下一次取得資料的網站、iOS、Android 客戶端及 Android 管理端會讀到相同內容**。

## 資料來源與同步範圍

| 項目 | 正式資料來源 | 管理寫入入口 | 用戶端讀取入口 | 生效範圍 |
|---|---|---|---|---|
| 首頁橫幅公告 | `system_settings.announcement` | 網頁管理端系統設定；Android 管理端系統設定 | `calculator.config` | 網站首頁、iOS／Android 客戶端及管理端後續載入 |
| 新聞公告 | `news` | 網頁管理端公告；Android 管理端「內容管理」 | `public.news.list` | 網站與 iOS／Android「公告與服務說明」頁 |
| 海運／海快費率、商品計價分類與附加規則 | `system_settings.rates_config` | 網頁管理端費率；Android 管理端費率工作台／系統設定 | `calculator.config` | 網站試算、iOS／Android 試算、倉庫入庫分類與管理端費率畫面 |

## V367 修復

正式 `public.news.list` 回應使用 `data` 作為公告陣列欄位，而既有一般客戶端只解析 `items` 或 `news`。這會使 App 的「最新公告」無法呈現正式資料，即使管理端已成功建立公告。

V367 已讓一般客戶端同時支援 `data`、`items` 與 `news`，且優先讀取正式 API 回應的 `data` 欄位。同時，當正式公告清單尚無資料時，App 會顯示清楚的空狀態說明，不再持續顯示載入動畫。已通過 V367 Vitest 2 項、TypeScript，以及正式 API／`staging=false` 下的 iOS、Android JavaScript bundle 匯出。

## 操作與生效規則

管理端儲存成功後，不必重新發布網站或重新建立商店 binary。現正停留在資料頁面的 App 不會即時推播重新抓取；請離開再進入相關頁面，或完全關閉後重開 App，使其取得最新正式設定。已建立的歷史試算、已建立集運單或已出帳費用不會因修改費率而回溯改寫；新試算、後續計價及新作業才套用新設定。

V367 是共用 JavaScript 修復，與原生設定、runtime `0.1.0`、權限或 URL scheme 無關。發布時可透過 public `production` OTA 同步推送 iOS 與 Android 客戶端，不需新建 Google Play 或 App Store binary；但仍須先取得使用者的明確發行授權。

## 正式發布紀錄

使用者已明確授權後，V367 已發布至公開 `production` OTA group `468bc272-477d-4d3c-8bc1-eb8f48991eff`。EAS 唯讀核對確認此群組僅含 iOS update `01a0913c-c5f1-775c-9378-31666d8bcd98` 與 Android update `01a0913c-c5f1-7bed-ab56-575abee58a94`；兩者皆為 branch `production`、runtime `0.1.0`、且 `isRollBackToEmbedded=false`。發布命令明確使用正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`。未建立 Google Play 或 App Store 新 binary，Android 管理端未受本次客戶端 OTA 影響。
