# V375：首頁公告圖片跨平台支援

**日期：**2026-10-05  
**狀態：**已部署正式網站／API，已發布公開 client production OTA  
**範圍：**正式網站管理端、正式網站首頁、iOS／Android 客戶端首頁公告彈窗與「公告與服務說明」頁

## 目的

首頁重要公告原本只支援文字與色彩。V375 在既有 `system_settings.announcement` 中新增可選的單張 `imageUrl`，讓管理員可以用公告圖呈現休假、費率、時程等視覺訊息，同時保留文字公告。

> 仍只有**一份**首頁公告資料：網站管理端寫入 `announcement`，公開 `calculator.config` 回傳相同設定，網站／iOS／Android 都從此讀取；沒有新資料表、第二份公告 API 或每平台獨立設定。

## 管理端操作

1. 前往**系統設定 → 公告管理 → 首頁公告**。
2. 啟用公告；文字可選填。
3. 在「公告圖片（選填）」選擇一張 JPG、PNG 或 WebP 圖片（上限 10MB）。
4. 選擇色彩樣式，確認預覽後按「儲存公告設定」。

可單獨使用圖片，也可圖文並用；移除圖片並儲存即可恢復純文字公告。

## 顯示與暫停規則

| 平台／位置 | 顯示行為 |
|---|---|
| 網站首頁 | 在既有重要公告區顯示圖片（完整呈現、不裁切）與選填文字 |
| iOS／Android 首頁 | 公告 Modal 的可捲動內容中顯示圖片與選填文字，保留「知道了」及「三天內不再顯示」 |
| iOS／Android 公告與服務說明 | 「目前首頁公告」可隨時查看圖片與文字；三日暫停不影響此處 |

三日暫停的公告版本現在包含**文字、色彩與圖片網址**：更換、移除或新增圖片均視為新公告，會立刻重新提示；暫停仍僅限本機、僅限該公告版本、最長 72 小時。

## 安全與相容性

- 管理端沿用既有已登入圖片上傳端點；公開回應僅接受 HTTPS 圖片網址，拒絕 HTTP、空白、無效或超長網址。
- API 會正規化公告內容；未啟用，或文字與圖片皆空白時，公開端視為未啟用。
- 只改 JavaScript／TypeScript、樣式與既有設定資料；未變更資料庫、原生模組、URL scheme、登入、權限或 runtime 相容性。

## 驗證

| 項目 | 結果 |
|---|---|
| 網站公告圖片專屬 Vitest | 2 檔／4 項通過（公告單一來源與圖片正規化） |
| 行動端 Vitest | 14 檔／36 項通過（含 V369／V371 及圖片版本回歸） |
| 網站 TypeScript、production build、diff 檢查 | 通過 |
| iOS／Android TypeScript、diff 檢查 | 通過 |
| 正式 API／staging=false Hermes export | iOS、Android 均通過 |

網站全量歷史 Vitest 目前仍有既有失敗：部分歷史測試硬編碼讀取已不存在的 `/home/ubuntu/piggy-mobile` 目錄，與 V375 無關。V375 涉及的兩份網站專屬測試、所有行動端測試與兩端型別／bundle 驗證均已通過。

## 正式發布結果

使用者已明確授權後，正式發布完成如下：

| 發布項目 | 結果 |
|---|---|
| Render 正式部署 | `dep-db1fmk8jo6nc73ai6qtg`，commit `11d0042ccf954e63a06994f75317aea41a6ea240`，狀態 `live` |
| 正式 API | `calculator.config` 已回傳 announcement 的 `imageUrl` 欄位；正式 API 與自訂網域 health 均通過 |
| production channel | active、未暫停，持續指向 `production` branch |
| 既有商店 App runtime 0.1.0 | OTA group `3b87c72d-7a0c-426b-8cd9-b4c336460470`：Android `01a109f0-0c38-73c1-b485-d23c148f2c33`、iOS `01a109f0-0c38-7eee-b332-3eeed01f725f` |
| 新商店 binary runtime 0.1.1 | OTA group `58d7cfd2-0711-46a6-99aa-b16ad5258296`：Android `01a109f2-1a91-76ff-b2df-770ea41bab3f`、iOS `01a109f2-1a91-75e7-8116-c17935d81676` |

兩組 OTA 都在 `production` branch，皆為 iOS＋Android、非 rollback，且使用正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false`。

發布時僅會暫時以 `0.1.0` 產生舊 runtime 的同一份 JS bundle，完成後立即還原專案設定為正式的 `0.1.1`，再產生新 runtime bundle；不會改變任何已建置 binary、native 設定或商店版本資料。

不需建立新的商店 binary；此次功能未影響正在審查的 Android V372 或 iOS V373 binary。客戶端完全關閉後重新開啟，即可下載相容 runtime 的 OTA。
