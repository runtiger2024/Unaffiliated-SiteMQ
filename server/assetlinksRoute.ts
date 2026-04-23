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

// The fingerprint below is a PLACEHOLDER — replace after getting it from PWABuilder
const ANDROID_PACKAGE_NAME = "com.runpiggy.app";
const SHA256_FINGERPRINT = "REPLACE_WITH_YOUR_SHA256_FINGERPRINT_FROM_PWABUILDER";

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
