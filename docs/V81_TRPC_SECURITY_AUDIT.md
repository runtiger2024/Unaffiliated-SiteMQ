# V81 tRPC 授權、輸入驗證與例外處理安全盤點

**盤點日期：** 2026-08-14  
**範圍：** 26 個 tRPC router 原始檔，約 170 個 procedures；涵蓋公開 mutation、帳務與金流、包裹、發票、LINE OAuth，以及管理端操作。  
**執行方式：** 初始唯讀程式碼檢閱與高風險流程交叉驗證；經使用者明確核准後，已完成下列程式與 Vitest 修復。正式環境仍未修改。

## 結論摘要

本輪確認 **3 項高優先授權／資料隔離風險、4 項中優先完整性與輸入驗證風險，以及 2 項低優先防禦性改善項目**。最優先的是模擬登入結束流程：目前伺服器信任可由瀏覽器改寫的 Cookie，且未驗證該 Cookie 所指定的原始帳號確為管理員；若攻擊者取得或猜測任一帳號的 `openId`，可能將自己目前的 session 切換成該帳號。

> **正式環境保護：** 本盤點為唯讀作業。尚未改動任何 production service、正式資料庫、DNS、流量、部署或使用者資料。

| 優先級 | 發現數 | 處理原則 |
|---|---:|---|
| 緊急 | 1 | 先關閉可被竄改的提權路徑，並補齊偽造／不匹配 session 回歸測試。 |
| 高 | 2 | 阻斷跨帳號資料讀取與匿名估價單枚舉／灌水。 |
| 中 | 4 | 補齊資料歸屬、交易原子性、網域限制與業務狀態防護。 |
| 低 | 2 | 收斂管理端輸入結構與數值邊界，防止資料品質問題。 |

## 已驗證風險與最小修復方案

| ID | 優先級 | 位置 | 根因與影響 | 建議最小修復 |
|---|---|---|---|---|
| V81-01 | 緊急 | `server/routers/impersonate.ts` 的 `stop` | `impersonate_admin_id` 是非 `httpOnly` Cookie，使用者可自行改寫；`stop` 直接以其中的 `openId` 建立新 session，未驗證簽章、原始管理員角色或目前被模擬帳號是否匹配。 | 將 Cookie 改為**簽署且 httpOnly** 的短效模擬狀態，內容至少綁定原始管理員、目標使用者、到期時間及 nonce；`stop` 驗證簽章、原始帳號管理員資格及 `ctx.user.id` 是否等於目標。前端改由受保護的 `status` procedure 讀取模擬狀態。 |
| V81-02 | 高 | `server/routers/packageBoxes.ts` 的 `list`、`summary` | 僅要求登入，直接依 `packageId` 回傳分箱尺寸、重量與 CBM；沒有驗證包裹屬於目前使用者。 | 在共用授權 helper 中先讀取包裹：一般使用者須符合 `pkg.userId === ctx.user.id`，管理員可通過；不存在或未授權皆回傳不洩漏資料的錯誤。 |
| V81-03 | 高 | `server/routers/calculator.ts` 的 `calculateSea`、`calculateSeaExpress`、`getQuote` | 匿名 mutation 可無限制建立數字遞增的 quotes，並接收客戶可偽造的 `userLevel` 來套用折扣；`getQuote` 公開接受可枚舉 ID，且 quotes 沒有建立者欄位。 | 保持公開試算，但移除 client-provided `userLevel`；已登入者由伺服器帳號資料判定等級，匿名者固定一般費率。為匿名試算加入速率與輸入上限，停止持久化匿名試算或改用不可猜測、附期限的存取憑證；取消數字 ID 公開查詢。 |
| V81-04 | 中 | `server/routers/invoice.ts` 的 `status`、`query` | 已登入使用者可提供任意發票號或外部查詢 ID，直接向發票服務查詢，不比對系統內發票紀錄的 `userId`。 | 將對外查詢改為接收內部 `invoiceId`，先確認發票屬於 `ctx.user.id` 再呼叫外部服務；若必須支援 order/invoice 查詢，先以內部記錄與使用者歸屬反查。 |
| V81-05 | 中 | `server/routers/admin/packages.ts` 的 `assignUser` | 管理員可將已綁定 `shipmentId` 的包裹重新歸戶，造成包裹、集運單、付款與通知所屬不一致。 | 若 `pkg.shipmentId` 非空，拒絕一般「指派歸戶」；另設有明確審計、雙方資料同步與必要確認的專用轉移流程。 |
| V81-06 | 中 | `server/routers/admin/index.ts` 的 `transactions.approve` | 錢包餘額異動、交易狀態更新及活動紀錄分散執行，失敗或併發審核時可能造成部分寫入或重複入帳。 | 以單一 DB transaction 包住「條件式認領 PENDING 交易、錢包異動、交易狀態更新、活動紀錄」；通知與自動開票於 commit 後執行。 |
| V81-07 | 中 | `server/routers/line.ts` 的 `getLoginUrl`、`linkAccount` | `origin` 僅為一般字串，直接組裝 LINE OAuth redirect URI 與 state；未驗證 URL 格式或 host。 | 建立共用 `assertAllowedOrigin`，只接受 `APP_URL` 的 origin（開發環境再明確允許 localhost）；state 僅保存經驗證的 origin。 |
| V81-08 | 低 | `server/routers/admin/index.ts` 的 `invoices.issue`、`allowance` | `quantity`、`unitPrice`、`amount` 未限制為正數或合理範圍，也未驗證 `amount` 與數量乘單價的一致性。 | 使用 `z.number().finite().positive()`、合理上限及最小一筆 items；伺服器自行重算金額或拒絕不一致輸入。 |
| V81-09 | 低 | `server/routers/admin/content.ts` 與 `admin/index.ts` 的 LINE 廣播篩選 | `targetFilter` 使用 `z.any()`，篩選結構未受約束。 | 換成明確 Zod object schema，限定允許欄位、值域及陣列大小。 |

## 已確認的既有防護

本輪沒有發現其他管理端 router 繞過既有 `adminProcedure` 的情形。使用者端包裹、收件人、通知、推薦、備註與大部分金流操作已有登入要求及以 `ctx.user.id` 篩選的資料歸屬檢查。V70 至 V79 已完成的 Email OTP、公開付款確認、staging 外部副作用與白名單登入防護，也未在本次檢閱中被重複判定為缺口。

## 修復完成狀態

V81-01 至 V81-09 已完成修復。模擬登入改為 HMAC 簽署、`httpOnly`、兩小時有效且綁定原管理員與被模擬使用者的狀態；前端改由受保護的 `impersonate.status` 讀取狀態。包裹分箱、發票外部查詢與已集運包裹歸戶均已加入資料歸屬／狀態保護。匿名試算不再接受客戶傳入的會員級別，且套用每 IP 每分鐘 60 次的限流；quote ID 查詢改為管理員權限。

交易審核改為在同一資料庫 transaction 中條件式認領 `PENDING` 記錄、異動錢包與更新交易狀態。LINE OAuth 僅接受 `APP_URL` 對應 origin；發票、折讓與 LINE 廣播也已收斂 Zod 數值與結構限制。新增 V81 回歸測試後，完整 Vitest 結果為 **94 個測試檔通過、1 個跳過、1,252 項測試通過**；TypeScript 型別檢查通過。

## 已完成修復的 staging 驗收範圍

下一步僅部署至 staging，驗證白名單登入、模擬登入提示、公開試算、受拒絕的非白名單 LINE OAuth origin 與管理端交易核准。正式環境維持零寫入、零部署與零流量切換。
