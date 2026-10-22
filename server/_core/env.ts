export const ENV = {
  // Core
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  isProduction: process.env.NODE_ENV === "production",
  isStaging: process.env.STAGING_MODE === "true",
  stagingTestLoginEmails: process.env.STAGING_TEST_LOGIN_EMAILS ?? "",

  // Admin identity (replaces OWNER_OPEN_ID)
  adminEmail: process.env.ADMIN_EMAIL ?? "",

  // Cloudinary (replaces Manus S3)
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME ?? "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY ?? "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET ?? "",

  // App metadata (for emails, etc.)
  appName: process.env.APP_NAME ?? "小跑豬家具專線",
  appUrl: process.env.APP_URL ?? "",

  // Manus Forge API (only required when a deployed Heartbeat callback needs
  // to create, list, update, or delete a managed schedule).
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",

  // Required only by the deployed, external scheduler that drains durable
  // notification outbox jobs. It is never exposed to web or mobile clients.
  notificationOutboxCronToken: process.env.NOTIFICATION_OUTBOX_CRON_TOKEN ?? "",

  // Google identity. Public native client IDs are used only as token audiences;
  // the optional web secret never reaches a browser or native bundle.
  googleAndroidClientId: process.env.GOOGLE_OAUTH_ANDROID_CLIENT_ID ?? process.env.GOOGLE_ANDROID_CLIENT_ID ?? "",
  googleIosClientId: process.env.GOOGLE_OAUTH_IOS_CLIENT_ID ?? process.env.GOOGLE_IOS_CLIENT_ID ?? "",
  googleWebClientId: process.env.GOOGLE_OAUTH_WEB_CLIENT_ID ?? process.env.GOOGLE_WEB_CLIENT_ID ?? "",
  googleWebClientSecret: process.env.GOOGLE_OAUTH_WEB_CLIENT_SECRET ?? process.env.GOOGLE_WEB_CLIENT_SECRET ?? "",
};
