# App v1 API 契約

## 目的與版本政策

本文件定義小跑豬客戶端 iOS／Android App 使用的 REST API 邊界。所有行動端 HTTP API 均位於 `/api/v1`，並與既有 Web Cookie session、tRPC 及管理端操作並行。現行 `v1` 的資料結構只會新增可選欄位，不會移除欄位或改變既有欄位型別；任何破壞性調整必須以 `/api/v2` 新版本提供。

| 項目 | v1 規則 |
|---|---|
| 認證 | Cookie session 優先；原生 App 使用 `Authorization: Bearer <access token>`。 |
| Access token | 15 分鐘有效；401 時以 refresh token 呼叫既有 tRPC rotation，成功後只重送一次原請求。 |
| Refresh token | 僅保存於裝置安全儲存；30 天輪替，重複使用或登出後撤銷。 |
| 資料範圍 | 每一端點僅能讀取或寫入目前登入使用者擁有的資料；管理員資料不會透過 App v1 回傳。 |
| 分頁 | `page` 最小為 1，`limit` 預設 20、最大 100；回應 `meta` 回傳實際 page/limit。 |
| 冪等性 | 建立集運單必須傳送 8–128 字元的 `Idempotency-Key`；同一使用者與相同鍵會回傳原集運單，不重複扣款或建單。 |

## 統一回應格式

所有 `/api/v1` 成功與失敗回應使用同一 envelope；App 不應以 HTTP 文字訊息解析商業狀態。

```json
{
  "data": {},
  "error": null,
  "meta": { "page": 1, "limit": 20 }
}
```

```json
{
  "data": null,
  "error": { "code": "BAD_REQUEST", "message": "包裹資料無效" },
  "meta": {}
}
```

| HTTP | `error.code` | App 行為 |
|---|---|---|
| 400 | `BAD_REQUEST` | 顯示欄位或商業規則錯誤，不自動重送。 |
| 401 | `UNAUTHORIZED` | 先執行一次 refresh rotation；失敗即清除 SecureStore 並返回登入頁。 |
| 403 | `FORBIDDEN` | 不顯示受限資料，提示使用者無權操作。 |
| 404 | `NOT_FOUND` | 將清單或詳情重新載入，避免假設資源仍存在。 |
| 409 | `CONFLICT` | 重新載入最新資料；集運單建立優先依 `Idempotency-Key` 的既有結果處理。 |
| 429 | `RATE_LIMITED` | 顯示稍後再試，不進行自動高頻重試。 |
| 500 | `INTERNAL_ERROR` | 顯示可手動重試的錯誤狀態，不暴露內部堆疊或設定。 |

## 端點範圍

| Method | Path | 範圍 | 主要用途 |
|---|---|---|---|
| GET／PATCH | `/api/v1/me` | `profile:read`／`profile:write` | 讀取個人資料；僅可更新姓名與電話。 |
| GET／POST | `/api/v1/packages` | `packages:read`／`packages:write` | 讀取自有包裹；建立預報包裹。 |
| GET／POST／DELETE | `/api/v1/shipments`、`/api/v1/shipments/:id` | `shipments:read`／`shipments:write` | 列表、費用預覽、建立與可取消集運單。 |
| POST | `/api/v1/shipments/preview` | `shipments:read` | 以自有 `RECEIVED`／`RETURNED` 包裹取得費用明細，不寫入資料。 |
| GET | `/api/v1/payment-info` | `payments:read` | 待付款銀行資訊；最小欄位為銀行、分行、帳號與戶名。 |
| GET | `/api/v1/wallet` | `wallet:read` | 錢包餘額、積分與自有交易紀錄。 |
| GET／PATCH | `/api/v1/notifications`、`/api/v1/notifications/:id/read` | `notifications:read`／`notifications:write` | 通知歷史與明確已讀操作。 |

## OpenAPI 發布範圍

在 iOS／Android 上架前，應由程式碼或 CI 產生只含 App v1 路徑的 OpenAPI 3.1 文件，放置於受版本控制的 `docs/openapi/app-v1.yaml`。文件必須描述每個 request body、成功 envelope、錯誤 envelope、Bearer security scheme、Cookie 相容性、分頁限制與 `Idempotency-Key`。管理端 tRPC procedure、付款服務商 callback、內部環境設定及管理員端點不得列入公開 App 文件。

> App v1 的安全界線是「每個 request 都以 server-side user-bound helper 或既有受保護 procedure 再次檢查歸屬」，而不是由客戶端隱藏 ID 或畫面決定權限。
