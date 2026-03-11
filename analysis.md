# 功能分析結果

## 已完整實作（需在 todo 中標記為完成）
1. **集運單建立流程** - Shipments.tsx 有完整的 5 步驟流程（選包裹→收件人→配送地區→附加服務→付款方式）
2. **集運單詳情和狀態追蹤** - Shipments.tsx 有 Timeline 組件和完整的 detail Dialog
3. **錢包儲值功能** - Wallet.tsx 有完整的 deposit Dialog（含上傳憑證、金額輸入）
4. **首頁運費試算結果詳細顯示** - Home.tsx 有完整的 ResultsDisplay 組件（逐項分析、費用總結）

## 需要新增實作
1. **Dashboard 認領包裹功能** - 目前是 toast.info("功能開發中") 佔位符
   - 需要新增 claim 相關的 API（packages router）
   - 需要在 Dashboard.tsx 中加入認領 Dialog
   
2. **批量預報功能** - Dashboard 的 ForecastForm 只支援單個包裹
   - 需要支援一次預報多個包裹
   
3. **管理後台集運單列印/報關明細** - AdminShipments.tsx 缺少列印功能
   - 需要加入列印按鈕和列印頁面

4. **Quote 頁面** - 目前只有簡單的單品試算，與首頁的多品項傢俱試算器不一致
   - 需要升級為與首頁一致的多品項試算器，或至少提供更詳細的結果

## 需要修改的文件
- server/routers/packages.ts - 新增 claim mutation
- server/db.ts - 新增 claimPackage 函數
- client/src/pages/dashboard/Dashboard.tsx - 認領包裹 Dialog + 批量預報
- client/src/pages/admin/AdminShipments.tsx - 列印/報關明細功能
- client/src/pages/Quote.tsx - 升級試算功能
