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
| **Start Command** | `node dist/index.js` |
| **Node Version** | `22` |

### 3. 設定環境變數

在 Render Web Service 的 **Environment** 頁面，填入以下環境變數：

#### 必填

| 變數名稱 | 說明 |
|---------|------|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Render Database → External Database URL（含 ?sslmode=require） |
| `JWT_SECRET` | 隨機 32+ 字元字串（openssl rand -base64 32） |
| `SENDGRID_API_KEY` | SendGrid 後台 Settings → API Keys |
| `SENDGRID_FROM_EMAIL` | 已在 SendGrid 驗證的寄件人 Email |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary Dashboard |
| `CLOUDINARY_API_KEY` | Cloudinary Dashboard |
| `CLOUDINARY_API_SECRET` | Cloudinary Dashboard |

#### 選填

| 變數名稱 | 說明 | 預設值 |
|---------|------|-------|
| `ADMIN_EMAIL` | 管理員 Email（登入後自動取得 admin 角色） | 無 |
| `APP_NAME` | 應用程式名稱 | 小跑豬家具專線 |
| `APP_URL` | 應用程式公開 URL | 無 |

### 4. 資料庫遷移

部署後，在 Render Shell 中執行：
```bash
pnpm db:push
```

### 5. 設定管理員帳號

在 Environment 中設定 `ADMIN_EMAIL=your@email.com`，重新部署後使用該 Email 登入即可取得管理員權限。

## 注意事項

- DATABASE_URL 請使用 External Database URL（含 ?sslmode=require）
- JWT_SECRET 請使用強隨機字串
- 圖片上傳功能需要 Cloudinary 帳號
- Email OTP 登入需要 SendGrid 帳號並驗證寄件人 Email
