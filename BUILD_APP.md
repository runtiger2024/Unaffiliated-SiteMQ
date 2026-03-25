# 小跑豬家具專線 APP 打包指南

本文件說明如何將小跑豬家具專線網站打包成 Android 和 iOS APP，並上架至 Google Play 和 App Store。

---

## 技術架構

本專案使用 **Capacitor 8** 將 React 網頁應用程式包裝成原生 APP。

| 項目 | 說明 |
|------|------|
| APP ID | `com.runpiggy.app` |
| APP 名稱 | 小跑豬家具專線 |
| 後端 API | `https://runpiggy-api.onrender.com`（或 `https://run-piggy.com`） |
| 前端框架 | React 19 + Vite |
| 打包工具 | Capacitor 8 |

---

## 環境需求

### Android 打包（Windows / Mac / Linux 均可）

| 工具 | 版本 | 下載 |
|------|------|------|
| Node.js | 20+ | https://nodejs.org |
| pnpm | 最新版 | `npm install -g pnpm` |
| Java JDK | 17 或 21 | https://adoptium.net |
| Android Studio | 最新版 | https://developer.android.com/studio |
| Android SDK | API 34+ | 透過 Android Studio 安裝 |

### iOS 打包（**僅限 Mac**）

| 工具 | 版本 | 說明 |
|------|------|------|
| macOS | 13+ | 必要條件 |
| Xcode | 15+ | 從 App Store 安裝 |
| CocoaPods | 最新版 | `sudo gem install cocoapods` |
| Apple Developer 帳號 | 每年 $99 美元 | https://developer.apple.com |

---

## 打包步驟

### 第一步：取得專案程式碼

```bash
# Clone 專案（或從 Manus 下載程式碼）
git clone <your-repo-url>
cd piggy-code-review

# 安裝相依套件
pnpm install
```

### 第二步：設定環境變數

在專案根目錄建立 `.env.local` 檔案（此檔案不會被 git 追蹤）：

```bash
# .env.local
# APP 版本的後端 API 網址（必填）
VITE_APP_API_URL=https://runpiggy-api.onrender.com
```

> **重要：** 若你已將網域切換至 `run-piggy.com`，請改填 `https://run-piggy.com`

### 第三步：同步 APP 資源

```bash
# 建置前端 + 同步至 Android/iOS 平台
pnpm cap:sync
```

此指令會：
1. 執行 `pnpm build`（建置 React 前端）
2. 執行 `npx cap sync`（將建置結果複製到 `android/` 和 `ios/` 目錄）

---

## Android 打包

### 方法一：使用指令開啟 Android Studio（推薦）

```bash
pnpm cap:android
```

此指令會自動開啟 Android Studio 並載入專案。

### 方法二：手動開啟 Android Studio

1. 開啟 Android Studio
2. 選擇 **Open** → 選擇 `piggy-code-review/android` 資料夾
3. 等待 Gradle sync 完成

### 在 Android Studio 中打包 APK / AAB

1. 選擇選單 **Build → Generate Signed Bundle / APK**
2. 選擇 **Android App Bundle（.aab）**（上架 Google Play 必須使用 AAB）
3. 建立或選擇 **Keystore 簽名檔**（首次需建立，之後每次都要使用同一個）
4. 填入 Keystore 資訊後點擊 **Next**
5. 選擇 **Release** 版本，點擊 **Finish**
6. 輸出檔案位置：`android/app/release/app-release.aab`

> **重要：Keystore 檔案必須妥善保管！** 一旦遺失就無法更新 APP，只能重新上架新 APP。

### 修改版本號

編輯 `android/app/build.gradle`：

```gradle
defaultConfig {
    versionCode 1      // 每次上架必須遞增（整數）
    versionName "1.0"  // 顯示給使用者看的版本號
}
```

---

## iOS 打包（需要 Mac）

### 開啟 Xcode 專案

```bash
pnpm cap:ios
```

或手動開啟 `ios/App/App.xcworkspace`（注意：要開 `.xcworkspace`，不是 `.xcodeproj`）

### 設定 Bundle Identifier 和 Team

1. 在 Xcode 左側選擇 **App** 專案
2. 選擇 **Signing & Capabilities** 頁籤
3. 設定 **Team**（選擇你的 Apple Developer 帳號）
4. 確認 **Bundle Identifier** 為 `com.runpiggy.app`

### 打包 IPA 檔案

1. 選擇選單 **Product → Archive**
2. 完成後會開啟 **Organizer** 視窗
3. 點擊 **Distribute App**
4. 選擇 **App Store Connect**
5. 按照步驟完成上傳

---

## 上架流程

### Google Play 上架

1. 登入 [Google Play Console](https://play.google.com/console)
2. 建立新應用程式
3. 填寫應用程式資訊（名稱、說明、截圖、分級等）
4. 上傳 `.aab` 檔案至「正式版」軌道
5. 提交審核（通常 1-3 個工作天）

**費用：** 一次性 $25 美元開發者帳號費

### App Store 上架

1. 登入 [App Store Connect](https://appstoreconnect.apple.com)
2. 建立新 App（Bundle ID 填 `com.runpiggy.app`）
3. 填寫 App 資訊（名稱、說明、截圖、分級等）
4. 在 Xcode 中 Archive 並上傳至 App Store Connect
5. 提交審核（通常 1-2 個工作天）

**費用：** 每年 $99 美元 Apple Developer Program

---

## APP 圖示與啟動畫面

### 現有資源

| 檔案 | 尺寸 | 用途 |
|------|------|------|
| `assets/icon.png` | 1024×1024 | APP 圖示（Capacitor 自動縮放） |
| `assets/splash.png` | 2732×2732 | 啟動畫面（Capacitor 自動裁切） |

### 自動生成所有尺寸

```bash
pnpm cap:assets
```

此指令會根據 `assets/icon.png` 和 `assets/splash.png` 自動生成所有平台所需的圖示尺寸。

### 替換圖示

若要使用自訂圖示，請替換以下檔案：
- `assets/icon.png`：1024×1024 PNG，建議使用透明背景
- `assets/splash.png`：2732×2732 PNG，白色背景 + 置中 logo

替換後執行 `pnpm cap:assets` 重新生成。

---

## 常見問題

### Q: APP 打開後顯示空白頁面

**原因：** `VITE_APP_API_URL` 未設定或設定錯誤，導致 API 請求失敗。

**解決：** 確認 `.env.local` 中的 `VITE_APP_API_URL` 設定正確，並重新執行 `pnpm cap:sync`。

### Q: Android 打包時 Gradle sync 失敗

**解決：**
1. 確認 Java JDK 版本為 17 或 21
2. 在 Android Studio 中選擇 **File → Invalidate Caches / Restart**
3. 確認網路連線正常（Gradle 需要下載相依套件）

### Q: iOS 打包時出現 Signing 錯誤

**解決：**
1. 確認 Apple Developer 帳號已啟用
2. 在 Xcode 的 Signing & Capabilities 中選擇正確的 Team
3. 確認 Bundle Identifier `com.runpiggy.app` 未被其他 APP 使用

### Q: 登入功能在 APP 中無法使用

**原因：** Manus OAuth 使用 Cookie 認證，APP 環境的 Cookie 行為與瀏覽器不同。

**解決方案（待實作）：**
- 考慮改用 JWT Token 儲存於 Capacitor Preferences（本機儲存）
- 或使用 Capacitor Browser 插件開啟 OAuth 登入頁面

---

## 版本更新流程

每次更新 APP 內容時：

```bash
# 1. 修改程式碼
# 2. 更新版本號（android/app/build.gradle 的 versionCode 和 versionName）
# 3. 同步至原生平台
pnpm cap:sync
# 4. 在 Android Studio / Xcode 中打包新版本
# 5. 上傳至 Google Play / App Store
```

---

## 聯絡資訊

如有打包問題，請參考 [Capacitor 官方文件](https://capacitorjs.com/docs)。
