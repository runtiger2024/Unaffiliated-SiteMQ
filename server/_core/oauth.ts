/**
 * OAuth routes placeholder.
 * Manus OAuth has been removed. Authentication is handled by:
 *  - LINE OAuth: /api/line/callback (server/lineCallback.ts)
 *  - Email OTP:  trpc.public.sendOtp / trpc.public.verifyOtp
 */
import type { Express } from "express";

export function registerOAuthRoutes(_app: Express) {
  // No-op: Manus OAuth routes removed.
  // LINE OAuth callback is registered in server/_core/index.ts via lineCallback.ts
}
