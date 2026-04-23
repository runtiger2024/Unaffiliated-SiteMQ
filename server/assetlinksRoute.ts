/**
 * assetlinksRoute.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Serves /.well-known/assetlinks.json for TWA (Trusted Web Activity) domain
 * verification. Required for Android APP packaging via PWABuilder / Bubblewrap.
 *
 * HOW TO FILL IN sha256_cert_fingerprints:
 * 1. Go to https://www.pwabuilder.com/ and enter https://run-piggy.com/
 * 2. Click "Package for stores" → "Android"
 * 3. In the generated package, find the SHA-256 fingerprint of your signing key
 *    (shown in the PWABuilder UI or in the generated signing-key-info.txt)
 * 4. Replace the placeholder below with your actual fingerprint
 * 5. Redeploy to Render
 *
 * The package name should match what you set in PWABuilder (default suggestion below).
 */

import { Router } from "express";

const assetlinksRouter = Router();

const ANDROID_PACKAGE_NAME = "com.runpiggy.express";
const SHA256_FINGERPRINT = "DD:11:93:04:2A:D5:B0:3D:14:29:87:18:ED:1C:97:F8:36:3E:40:ED:83:1E:B5:3C:E6:6E:7B:12:08:A1:3D:29";

assetlinksRouter.get("/.well-known/assetlinks.json", (_req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.json([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: ANDROID_PACKAGE_NAME,
        sha256_cert_fingerprints: [SHA256_FINGERPRINT],
      },
    },
  ]);
});

export { assetlinksRouter };
