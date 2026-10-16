
## 正式發布紀錄

使用者於 2026-10-16 明確授權後完成以下發布：

| 項目 | 結果 |
|---|---|
| Render 正式部署 | deploy `dep-db8p9rbncjis73evdqlg` 已 live；來源為 V379 checkpoint commit `7615594c`。 |
| 正式網站／API | 首頁、API health 與 `calculator.config` 均回傳 HTTP 200。 |
| runtime 0.1.0 OTA | production group `4695be75-351f-43ba-b709-5a65000fdd76`；Android `01a142b6-dad2-7b68-8ad4-ccbb5728facc`、iOS `01a142b6-dad2-7a51-ae50-1117a4dc7575`。 |
| runtime 0.1.1 OTA | production group `89964c33-a57d-417d-ba89-f5fba58178de`；Android `01a142b8-1169-75d7-af0a-a62d7306d380`、iOS `01a142b8-1169-7940-bd60-1b4b0c4754ff`。 |
| OTA 唯讀核對 | 四個更新皆在 `production` branch、runtime 相符、非 rollback，production channel 為 Active。 |

兩組 OTA 均以正式 API 與 `EXPO_PUBLIC_STAGING_MODE=false` 發布；未建立或提交新的 Google Play／App Store binary，Android 管理端未受影響。
