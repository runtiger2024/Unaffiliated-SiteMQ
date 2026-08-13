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
};
