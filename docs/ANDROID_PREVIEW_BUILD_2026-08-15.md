# Android Preview Build Tracking — 2026-08-15

## Scope

This internal Android preview build packages the staging-only App token test-login path and the original RunPiggy logo for the login screen, splash screen, and Android adaptive icon. It does not publish to Google Play and it does not target the production API.

## Build

| Field | Value |
| --- | --- |
| Expo build ID | `cf117741-648d-4dc2-aa3c-e8c8c26d9570` |
| Build profile | `preview` |
| API target | `https://runpiggy-staging.onrender.com` |
| Staging flag | `EXPO_PUBLIC_STAGING_MODE=true` |
| Final status | Finished |
| Completed at | 2026-08-15T12:44:42.914Z |
| APK artifact | https://expo.dev/artifacts/eas/zBierfR3CyvDozorQQcKEw3Qufj8ZsBB5DyBr8xoVD8.apk |
| Build page | https://expo.dev/accounts/runpiggy/projects/piggy-mobile/builds/cf117741-648d-4dc2-aa3c-e8c8c26d9570 |

## Verified Pre-Build Checks

The web TypeScript check, dedicated four-test staging-login and brand suite, Expo TypeScript check, public config validation, and Android static bundle export all passed before build upload. The isolated staging backend deployment `dep-da05kr5g1s2s73ccvolg` reached `live` and the staging root returned HTTP 200.

## Visibility Fix Rebuild

| Field | Value |
| --- | --- |
| Source commit | `85b36c6` |
| Expo build ID | `201f1ac9-3b67-48b4-a9ae-bc55db15f970` |
| Build profile | `preview` |
| Build page | https://expo.dev/accounts/runpiggy/projects/piggy-mobile/builds/201f1ac9-3b67-48b4-a9ae-bc55db15f970 |
| Final status | Finished |
| Completed at | 2026-08-15T13:12:31.962Z |
| APK artifact | https://expo.dev/artifacts/eas/Kbk2Ijm1JfmfFqn97VTFzm-iwdCY4QeD_Gad5pDZ_vA.apk |

The app now accesses `EXPO_PUBLIC_STAGING_MODE` directly, with the isolated staging API base URL as an additional safe preview signal. In a staging build, the prefilled allow-listed account and the single primary **使用預覽測試登入** button replace the unavailable Email-sending action.

## Data Contract Fix Rebuild

| Field | Value |
| --- | --- |
| Source commit | `e613ee2` |
| Expo build ID | `42fecdff-abee-41d5-abac-3320100e17a7` |
| Build profile | `preview` |
| Build page | https://expo.dev/accounts/runpiggy/projects/piggy-mobile/builds/42fecdff-abee-41d5-abac-3320100e17a7 |
| Final status | Finished |
| Completed at | 2026-08-15T13:38:55.672Z |
| APK artifact | https://expo.dev/artifacts/eas/iR1mk8ybGvFx23Qq11JucxHhhNTvGwajBQZw2eVwYWk.apk |

This rebuild adds App API page normalization so the staging `{ data: [...] }` response is converted to the Expo screen contract `{ items: [...] }`. It prevents the home screen from treating successful post-login API responses as a generic connection failure.

## 網站版視覺與 Safe Area 對齊版

| 項目 | 值 |
| --- | --- |
| Source commit | `2a59fe3` |
| Expo build ID | `2af938d5-7b67-4781-9517-20c7e633abb1` |
| Build profile | `preview`（隔離 staging） |
| Final status | Finished |
| Completed at | 2026-08-15T14:15:32.925Z |
| APK artifact | https://expo.dev/artifacts/eas/3sof7jGiyYgRHtLQfQBTAeivL_AXuKmVXy5_dZySOYc.apk |
| Scope | 網站版藍白設計 token、品牌頁首、圓角卡片、核心畫面重構，以及 SafeArea／可捲動容器避免通知欄遮擋 |

## 正式網站資訊與底部主導覽版

| 項目 | 值 |
| --- | --- |
| Source commit | `a5b933e` |
| Expo build ID | `ab7079b1-a571-4405-b96a-540cf883f772` |
| Build profile | `preview`（隔離 staging） |
| Staging backend deployment | `dep-da07lhou01pc738iec10`（live） |
| Final status | Finished |
| Completed at | 2026-08-15T14:51:28.356Z |
| APK artifact | https://expo.dev/artifacts/eas/sM6T2llm8VGAWuHBF8wLjgG6KhazSiyL0QaOmpApaoc.apk |
| Scope | 底部五項主導覽、會員專屬倉庫收件資訊、動態收費標準、沿用正式 API 的運費試算及會員中心服務入口 |

## 正式網站同步與會員擴充版

| 項目 | 值 |
| --- | --- |
| Source commit | `8216c92` |
| Expo build ID | `615c981a-e3f9-45a2-8f68-23cf095d78ca` |
| Build profile | `preview`（隔離 staging） |
| Staging backend deployment | `dep-da088n6gekts739bk9f0`（live） |
| Final status | Finished |
| Completed at | 2026-08-15T15:34:21.508Z |
| APK artifact | https://expo.dev/artifacts/eas/ap9oJdSqRVAygpoZhlEZZXlIUK-287UJzHgReN1aXAg.apk |
| Scope | 管理後台品類色彩／備註同步、中文包裹狀態、尺寸／CBM 試算、錢包充值與流水、常用收件人及偏遠地區快速帶入 |
