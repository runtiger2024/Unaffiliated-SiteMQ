# V185 原生遷移完整性復核

> **審查基準**：網站路由設定、客戶端與管理端 Expo 路由清單、V143 遷移審計，以及財務工作台實際呼叫入口。  
> **範圍限制**：本次為靜態路由與能力復核，不替代正式 API 實機驗收，也不寫入 production 資料。

## 結論

目前未發現會阻礙日常物流營運的**核心網站能力未被原生 App 承載**。客戶端已提供包裹、集運、試算、收件人、錢包、付款與發票紀錄、會員資料、通知、認領、推薦、傢俱代購與社群內容；管理端已提供總覽、包裹、集運、會員、財務、倉庫、費率、內容、設定、角色權限、活動日誌與 LINE 作業。

部分網站能力刻意保留為**安全交接**而非移入 APK，例如第三方金流／發票／LINE 密鑰設定、SEO 與 Cookie 相關公開網站能力。這些不是遺漏，而是避免在原生 App 暴露敏感憑證或重複維護不適合移動端的公開營運功能。

## 客戶端能力對照

| 網站功能分類 | 客戶端原生承載 | 復核結論 |
| --- | --- | --- |
| 首頁、倉庫資訊、物流摘要與通知 | `index.tsx`、`notifications.tsx` | 已承載。 |
| 包裹預報、編輯、詳情、可集運選取與認領 | `packages.tsx`、`package-prealert.tsx`、`package-edit.tsx`、`package-detail.tsx`、`unclaimed.tsx` | 已承載。 |
| 集運建立、列表、詳情、付款與費用透明化 | `shipment-create.tsx`、`shipments.tsx`、`shipment-detail.tsx` | 已承載。第三方付款以安全瀏覽器交接。 |
| 海運／海快試算與偏遠地區判別 | `calculator.tsx` | 已承載。 |
| 收件人、預設地址、統編與發票抬頭 | `recipients.tsx`、`profile.tsx` | 已承載。 |
| 錢包、充值、付款紀錄與電子發票 | `wallet.tsx`、`wallet-deposit.tsx`、`finance-records.tsx` | 已承載；`finance-records.tsx` 僅讀取目前登入會員資料。 |
| LINE／Google／Apple 登入與帳戶安全 | `login.tsx`、`profile.tsx`、`sessions.tsx`、`email-setup.tsx` | 已承載，保留 LINE 綁定與 Email 發票資料流程。 |
| 傢俱代購、推薦、社群與公開內容 | `furniture.tsx`、`referral.tsx`、`notes.tsx`、`public-content.tsx` | 已承載；社群具檢舉與封鎖控制。 |

## 管理端能力對照

| 網站功能分類 | 管理端原生承載 | 復核結論 |
| --- | --- | --- |
| 營運總覽、包裹、集運與無人認領 | `dashboard.tsx`、`packages.tsx`、`shipments.tsx`、`claims.tsx` | 已承載。 |
| 倉庫掃碼、入庫、分箱、歸戶與通知 | `warehouse.tsx`、`package-detail.tsx` | 已承載。 |
| 會員、會員等級、推薦與職務權限 | `users.tsx`、`member-levels.tsx`、`referrals.tsx`、`permissions.tsx` | 已承載。 |
| 錢包、轉帳、付款、退款與電子發票 | `finance.tsx` | 已承載。工作台含篩選、核准／拒絕、付款退款標記、發票開立／重試／作廢／折讓與憑證預覽。 |
| 費率、偏遠地區與地址判別 | `rates.tsx` | 已承載。 |
| 內容安全與網站內容 | `content.tsx`、`notes.tsx` | 已承載。 |
| LINE 設定、精準廣播與資料作業 | `line.tsx`、`line-broadcast.tsx`、`data-ops.tsx` | 已承載或保留安全交接。 |
| 系統設定、外部整合與活動日誌 | `settings.tsx`、`integrations.tsx`、`activity-logs.tsx` | 已承載；敏感第三方密鑰不顯示於 App。 |

## 刻意保留的安全邊界

| 能力 | 安全處理方式 | 原因 |
| --- | --- | --- |
| 第三方金流、發票、LINE、Cloudinary 的密鑰設定 | 原生 App 顯示中文化說明並交接至受保護的正式網站頁面。 | 避免 APK 暴露、傳輸或儲存第三方敏感憑證。 |
| 管理員模擬客戶登入 | 不提供原生入口。 | 既有網站契約未提供可撤銷的 App JWT，直接搬移可能形成帳號接管風險。 |
| 公開 SEO、Cookie 同意與行銷導流 | 維持網站責任。 | 屬公開網站營運能力，不是行動物流 App 的必要功能。 |
| 原生內嵌地圖與語音輸入 | 保持系統地圖／文字輸入交接。 | 已由需求明確排除，且不阻礙上架或物流日常操作。 |

## 尚待平台或實機驗收的事項

| 項目 | 原因 | 下一步 |
| --- | --- | --- |
| Google Play 商店實機截圖 | 商店頁應使用實際 App 畫面且避免個資。 | 以正式 API Internal Testing 版擷取首頁、試算、包裹、集運詳情、會員中心五張畫面。 |
| Google Play 公開審查 | 需由帳號擁有人確認發布候選變更。 | 將 V184 文案與素材上傳並完成預覽後，再取得明確發布指示。 |
| Apple App Store／TestFlight | Apple ID 密碼復原尚未完成。 | 完成帳號恢復後，以同一份隱私政策、商店文案與實機截圖策略進行。 |
| 正式 API 實機端對端驗收 | 靜態與 bundle 驗證不替代真機測試。 | 以已發布 Internal Testing 版本驗收 LINE／Google 登入、付款交接、集運、掃碼與內容安全。 |

## 審計佐證

* V143 審計已判定包裹、集運、付款、發票、收件人、倉庫、財務、角色、內容、文件與資料作業具備原生頁面或受驗證的安全交接。
* V180–V183 已完成所有核心原生頁的設計系統與跨平台回歸；V184 已補齊 Google Play 商店文案與靜態素材候選檔。
* 本次復核確認上述路由與工作台仍存在於目前客戶端與管理端專案，且財務作業透過既有管理 API／後端狀態機處理。
