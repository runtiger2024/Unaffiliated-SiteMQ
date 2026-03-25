import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  // 應用程式 ID（反向域名格式，上架 Google Play / App Store 時使用）
  appId: "com.runpiggy.app",
  // 應用程式名稱（顯示在手機桌面上）
  appName: "小跑豬家具專線",
  // Vite build 輸出目錄（相對於 capacitor.config.ts 所在位置）
  webDir: "dist/public",
  server: {
    // 開發時可設定 url 指向本機或 Render 後端，方便熱更新測試
    // 正式打包時請移除或註解此 url 設定，讓 APP 使用 webDir 的靜態檔案
    // url: "https://runpiggy-api.onrender.com",
    androidScheme: "https",
    iosScheme: "https",
    // 允許 APP 發送跨域請求到 Render 後端
    allowNavigation: [
      "runpiggy-api.onrender.com",
      "run-piggy.com",
      "*.run-piggy.com",
    ],
  },
  android: {
    // Android 最低 SDK 版本（22 = Android 5.1+）
    minWebViewVersion: 60,
    // 允許混合內容（HTTP + HTTPS）
    allowMixedContent: false,
  },
  ios: {
    // 允許 WKWebView 存取本機網路
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    // 如需使用 Capacitor 原生插件（推播通知、相機等），在此設定
    // PushNotifications: {
    //   presentationOptions: ["badge", "sound", "alert"],
    // },
  },
};

export default config;
