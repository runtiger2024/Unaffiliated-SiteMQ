# V322 Email 補件後 App Session 連續性

## 問題定位

新建 LINE 會員可完成 OAuth callback、建立會員與 Email 補件，證明 LINE 身分、一次性 handoff 與 `auth.updateInvoiceEmail` 均已成功。失敗發生在補件頁執行 `router.replace('/')` 後的第一個原生 REST 會員讀取 `/api/v1/me`。舊 REST resolver 會先嘗試 web-session SDK，之後才處理 App Bearer；這使原生 App 的有效 Bearer session 與網頁 cookie 驗證路徑混合，並將失敗呈現為不透明的首頁載入錯誤。

## 修正

當請求具 `Authorization: Bearer` 時，`/api/v1/*` 現在會先驗證 App JWT、以 `openId` 及 `userId` 還原 active user，且不再嘗試 web-session SDK。沒有 Bearer 的網頁請求才使用 SDK session。Email 補件頁在儲存成功後，也會以同一個 App JWT 讀回會員資料並確認 Email 已存在，才導向首頁；如果 REST session 有問題，使用者留在可重試的補件頁，而不是進入全頁錯誤。

| 驗證項目 | 結果 |
|---|---|
| V322 專項回歸 | 2 項通過。 |
| 完整回歸 | Vitest 246 個檔案通過、1,651 項通過、2 項跳過。 |
| 行動端驗證 | 客戶端 TypeScript 與 Android bundle 通過。 |
| Render production API | commit `48fe5d0a` 已 live。 |
| 客戶端 OTA | `production` group `97d0944f-5727-4780-a0c7-30c17a3c9784`；Android `01a01d3f-da3c-73e6-a33f-4d26abde6dba`；iOS `01a01d3f-da3c-756c-ac89-f2c50d2559b8`。 |

> 本次是既有登入與補件流程修復；未建立 IPA／AAB，未變更 Apple iOS build 6、Google Play versionCode 5、商店資訊、公開發行設定或會員資料。
