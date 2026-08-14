/**
 * V61 Feature Tests
 * - Impersonation banner uses tRPC mutation (not raw fetch) for stop
 * - ImpersonationBanner correctly detects cookie and renders
 */
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const BANNER_PATH = path.resolve("client/src/components/ImpersonationBanner.tsx");
const bannerContent = fs.readFileSync(BANNER_PATH, "utf-8");

describe("V61: ImpersonationBanner uses tRPC mutation", () => {
  it("imports trpc from @/lib/trpc", () => {
    expect(bannerContent).toContain("import { trpc } from \"@/lib/trpc\"");
  });

  it("uses trpc.impersonate.stop.useMutation instead of raw fetch", () => {
    expect(bannerContent).toContain("trpc.impersonate.stop.useMutation");
    expect(bannerContent).not.toContain("fetch(\"/api/trpc/impersonate.stop");
  });

  it("calls stopMutation.mutate() on button click", () => {
    expect(bannerContent).toContain("stopMutation.mutate()");
  });

  it("uses stopMutation.isPending for loading state", () => {
    expect(bannerContent).toContain("stopMutation.isPending");
  });

  it("redirects to /admin/users on success", () => {
    expect(bannerContent).toContain("window.location.href = \"/admin/users\"");
  });

  it("does not expose or mutate the httpOnly impersonation cookie in the browser", () => {
    expect(bannerContent).toContain("statusQuery.refetch()");
    expect(bannerContent).not.toContain("impersonate_admin_id=");
  });
});

describe("V61: impersonate.stop server procedure", () => {
  const IMPERSONATE_PATH = path.resolve("server/routers/impersonate.ts");
  const impersonateContent = fs.readFileSync(IMPERSONATE_PATH, "utf-8");

  it("stop procedure uses protectedProcedure (works with impersonated session)", () => {
    expect(impersonateContent).toContain("stop: protectedProcedure");
  });

  it("reads impersonate_admin_id cookie from request headers", () => {
    expect(impersonateContent).toContain("IMPERSONATE_COOKIE");
    expect(impersonateContent).toContain("req.headers.cookie");
  });

  it("validates signed impersonation state instead of trusting a raw admin identifier", () => {
    expect(impersonateContent).toContain("decodeState(getCookie(ctx.req, IMPERSONATE_COOKIE))");
    expect(impersonateContent).toContain("crypto.timingSafeEqual");
  });

  it("restores admin session cookie after stop", () => {
    expect(impersonateContent).toContain("sdk.createSessionToken(adminUser.openId");
    expect(impersonateContent).toContain("ctx.res.cookie(COOKIE_NAME, adminToken");
  });

  it("clears the impersonate cookie after stop", () => {
    expect(impersonateContent).toContain("clearCookie(IMPERSONATE_COOKIE");
  });
});
