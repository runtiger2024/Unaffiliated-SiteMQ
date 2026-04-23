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
const SHA256_FINGERPRINT = "62:D2:37:E8:84:0D:7C:D7:B6:46:49:1F:8F:41:63:9D:3A:11:0F:91:E2:02:B7:69:1D:81:0E:95:84:5C:B5:E6";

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
