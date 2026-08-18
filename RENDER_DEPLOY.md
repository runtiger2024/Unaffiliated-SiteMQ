# Render 部署指南 - 小跑豬家具專線

## 架構說明

本專案是一個 **全端 Node.js 應用程式**，前後端合併在同一個服務中：
- **前端**：React + Vite（打包後由 Express 靜態服務）
- **後端**：Express + tRPC
- **資料庫**：PostgreSQL（Render 付費方案）

## 部署步驟

### 1. 連接 GitHub Repository

在 Render Dashboard 中：
1. 點擊 **New → Web Service**
2. 連接您的 GitHub repository
3. 選擇 `main` 分支

### 2. 設定 Build & Start 指令

| 設定項目 | 值 |
|---------|-----|
| **Build Command** | `pnpm install && pnpm build` |
| **Start Command** | `pnpm start` |
| **Node Version** | `20` 或以上 |

### 3. 設定環境變數

在 Render Web Service 的 **Environment** 頁面，填入以下環境變數：

#### 必填

| 變數名稱 | 說明 |
|---------|------|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Render Database → External Database URL（含 ?sslmode=require） |
| `JWT_SECRET` | 隨機 32+ 字元字串（openssl rand -base64 32） |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary Dashboard |
| `CLOUDINARY_API_KEY` | Cloudinary Dashboard |
| `CLOUDINARY_API_SECRET` | Cloudinary Dashboard |
| `LINE_CHANNEL_ID`／`LINE_CHANNEL_SECRET` | LINE Login Channel 的正式憑證（若服務使用 LINE 登入） |
| Google OAuth 相關變數 | 由現有 Google 原生登入設定提供，值只在 Render Environment 管理 |

#### 選填

| 變數名稱 | 說明 | 預設值 |
|---------|------|-------|
| `APP_NAME` | 應用程式名稱 | 小跑豬家具專線 |
| `APP_URL` | 應用程式公開 URL | 無 |

### 4. 資料庫遷移

只有在已核准資料庫 schema 變更、完成備份與隔離驗證後，才可在 Render Shell 中執行：
```bash
pnpm db:push
```

### 5. 設定管理員帳號與登入

管理員權限應由既有管理端會員與角色／權限管理程序指派，不應透過 Environment 內的 Email 自動升權。客戶端主登入使用 **LINE、Google 與 Apple**；Email 僅用於電子發票與通知資料補件，不提供 Email OTP 主登入。

## 注意事項

- DATABASE_URL 請使用 External Database URL（含 ?sslmode=require）
- JWT_SECRET 請使用強隨機字串
- 圖片上傳功能需要 Cloudinary 帳號
- 所有秘密都只在 Render 的 Environment 頁面維護；不要提交 `.env` 或真實憑證到版本庫
- Render 健康檢查使用 `GET /api/health`，只回傳服務狀態、執行環境與時間，不會暴露資料庫或秘密資訊
