# V381 集運單台北日流水與固定分箱編號

## 目的

將新建立的集運單從不可讀的亂數格式改為台北營業日流水號，方便客服、倉庫與客戶依日期查詢；當一張集運單含多個實體分箱時，為每箱建立固定且可追溯的物流編號。

## 編號規則

- 母單格式：`LHYYYYMMDDNNN`。
- 營業日採用 `Asia/Taipei`，不是伺服器 UTC 日期。
- 每一台北營業日從 `011` 開始遞增，最大為 `999`；新的一天重新由 `011` 起算。
- 例如 2026-10-20 的第一、二、三筆集運單分別為 `LH20261020011`、`LH20261020012`、`LH20261020013`。
- 單一實體分箱沿用母單號，例如 `LH20261020011`。
- 多分箱依集運單建立當下的跨包裹實體箱排序加上後綴，例如 `LH20261020011-1`、`LH20261020011-2`、`LH20261020011-3`。

## 實作與一致性保護

1. 新增 `shipment_number_counters`，以 PostgreSQL `INSERT … ON CONFLICT … DO UPDATE … RETURNING` 原子保留當日下一個流水號；同時建立 `(taipeiBusinessDate, dailySequence)` 唯一約束，避免併發下重複單號。
2. 新增 `shipment_boxes` 快照表。建立集運單時，會將每個實體箱的包裹、原箱號、顯示順序、尺寸／重量與 `shipmentBoxNo` 一次寫入。後續即使上游包裹資料有調整，已成立集運單的分箱物流編號不會漂移。
3. `breakdownJson` 也寫入 `shipmentBoxNo`，讓費用明細、會員詳情、管理端詳情與管理端列印都使用同一個固定識別。
4. 現有歷史集運單**不回填、不改號**，避免改動既有對帳、付款、報關與客服紀錄；本規則只套用於正式 migration 之後新建立的集運單。
5. App 僅增加 API 回應的 `shipmentBoxes` 型別與詳情顯示，無原生模組、權限、runtime 或登入流程變更。

## 正式資料庫 migration

正式環境需先執行以下受保護指令，確認新表、欄位與索引存在後，才部署使用新表的網站／API：

```bash
RUN_PRODUCTION_SHIPMENT_NUMBERING_MIGRATION=YES_I_UNDERSTAND_SHIPMENT_NUMBERING_MIGRATION \
pnpm db:ensure:production-shipment-numbering
```

此指令具有以下保護：拒絕 staging、要求明確環境變數、使用單一交易、所有結構操作皆具 `IF NOT EXISTS`，可安全重跑。它只新增資料結構與索引，**不更新任何既有集運單或包裹資料**。

## 驗證

- `server/v381-shipment-numbering.test.ts`：台北日邊界、`011` 起始規則、單／多分箱編號、舊資料相容快照、原子流水與三端顯示契約。
- `server/v381-production-shipment-numbering-migration.test.ts`：正式 migration 明確認可、staging 防護、交易與可重複執行結構。
- `server/shipment-flow.test.ts`：既有集運建立流程改為驗證日流水與固定分箱快照。
- 專屬網站/API 回歸：3 檔、24 項全數通過。
- iOS／Android 完整 Vitest：19 檔、52 項全數通過。
- 網站與行動端 TypeScript、網站 production build、diff 檢查均通過。
- 已在正式 API／`staging=false` 設定下匯出 iOS／Android Hermes bundle；runtime `0.1.0` 與 `0.1.1` 均具可發布 bundle。

網站全量歷史測試目前仍有 68 個既有失敗，主要是早期測試引用不存在的 `/home/ubuntu/piggy-mobile` 專案路徑或已被後續正式規則取代的過期斷言；V381 專屬與相依集運流程測試皆通過，未改寫無關歷史測試以免掩蓋基線問題。

## 正式發布方式

使用者已授權正式 migration、Render 部署與雙 runtime OTA。由於正式 Render Shell 沒有可用的互動登入／SSH session，V381 以同樣受保護、可重複執行的結構驗證納入 production API 啟動流程：只在 `NODE_ENV=production` 且非 staging 執行，並用單一 Drizzle transaction 依序套用所有 `IF NOT EXISTS` 結構操作。Render 的 `main` 自動部署會在 API 開始接收流量前完成此步驟；任一 DDL 失敗時部署不會啟動，因此不會出現程式碼已上線但缺少資料表的狀況。

服務啟動時不會執行歷史資料回填、更新既有集運單或修改包裹資料。Shell 可用時，原有受保護手動指令仍可安全重跑作為維護檢查：

```bash
RUN_PRODUCTION_SHIPMENT_NUMBERING_MIGRATION=YES_I_UNDERSTAND_SHIPMENT_NUMBERING_MIGRATION \
pnpm db:ensure:production-shipment-numbering
```

部署 live 且以唯讀 SQL 驗證結構後，將發布公開 client `production` OTA 至 runtime `0.1.0` 與 `0.1.1`，兩組均含 iOS／Android。此功能無需建立新的 Google Play、App Store 或 Android 管理端 binary／OTA。

## 正式發布結果

- Render deployment `dep-dbbmdr3m8hqs7394cjkg` 已 live。啟動日誌出現 `[V381] Shipment numbering schema is present and verified.`；公開首頁、`/dashboard` 與 API health 皆為 HTTP 200。
- 以 Render Postgres 唯讀查詢確認：`shipments` 的 3 個新欄位均存在、`shipment_number_counters` 與 `shipment_boxes` 兩張新表均存在、3 個流水／分箱唯一索引均存在。未執行任何歷史資料回填或改號。
- runtime `0.1.0` production OTA group `ac515672-9bb2-44ef-bd31-e05d06800d64`：Android `01a1596d-fcfc-7439-bb84-10a8c927ac26`、iOS `01a1596d-fcfc-74d1-95c3-494f28673976`。
- runtime `0.1.1` production OTA group `debebfe5-b108-48c5-bd18-a987883d3d72`：Android `01a1596f-d43d-7164-be41-52bf34b59cfd`、iOS `01a1596f-d43d-7c47-afd6-7abfdfa4c103`。
- 四個 update 均已唯讀核對為 `production` branch、預期 runtime、`isRollBackToEmbedded=false`，並固定使用正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`。未建立 Google Play／App Store 新 binary，也未發布 Android 管理端 OTA。
