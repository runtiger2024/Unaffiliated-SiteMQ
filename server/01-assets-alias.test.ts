import express from "express";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APPROVED_BRAND_ALIASES, brandArtworkAlias } from "./brandArtworkAliases";
let server: Server, base: string;
beforeAll(async () => {
  const app = express(); app.use(brandArtworkAlias); app.use((_req, res) => { res.status(404).end(); });
  server = createServer(app); await new Promise<void>(resolve => { server.listen(0, "127.0.0.1", resolve); });
  const address = server.address(); if (!address || typeof address === "string") throw new Error("loopback bind failed");
  base = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => { await new Promise<void>((resolve, reject) => { server.close(e => e ? reject(e) : resolve()); }); });
describe("01 exact four brand public aliases (real loopback Express, no remote fetch)", () => {
  it("allowlist is exactly four static HTTPS URLs, no private upload path", () => {
    expect(Object.keys(APPROVED_BRAND_ALIASES)).toHaveLength(4);
    for (const [path, url] of Object.entries(APPROVED_BRAND_ALIASES)) { expect(path).toMatch(/^\/manus-storage\/[a-z0-9_]+\.png$/); expect(url).toMatch(/^https:\/\/files.manuscdn.com\/user_upload_by_module\/session_file\/310519663310428667\/[A-Za-z]+\.png$/); }
  });
  it.each(Object.entries(APPROVED_BRAND_ALIASES))("GET %s redirects only to its approved fixed target", async (path, target) => {
    const res = await fetch(base + path, { redirect: "manual" }); expect(res.status).toBe(302); expect(res.headers.get("location")).toBe(target); expect(res.headers.get("cache-control")).toBe("public, max-age=3600"); expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it.each(Object.entries(APPROVED_BRAND_ALIASES))("HEAD %s gives same fixed alias with no body", async (path, target) => {
    const res = await fetch(base + path, { method: "HEAD", redirect: "manual" }); expect(res.status).toBe(302); expect(res.headers.get("location")).toBe(target); expect(await res.text()).toBe("");
  });
  it.each(["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])("%s never redirects or writes approved graphics", async method => {
    for (const path of Object.keys(APPROVED_BRAND_ALIASES)) { const res = await fetch(base + path, { method, redirect: "manual" }); expect(res.status).toBe(405); expect(res.headers.get("allow")).toBe("GET, HEAD"); expect(res.headers.get("location")).toBeNull(); }
  });
  it.each(["/manus-storage/private_identity.png", "/manus-storage/agent_member_badge_6d5c136e.png?url=https://evil.invalid", "/manus-storage/agent_member_badge_6d5c136e.png/extra", "/manus-storage/%61gent_member_badge_6d5c136e.png", "/manus-storage/__proto__", "/manus-storage/toString", "/private-verification/object"])("unknown/query/encoded path %s falls through", async path => {
    const res = await fetch(base + path, { redirect: "manual" }); expect(res.status).toBe(404); expect(res.headers.get("location")).toBeNull();
  });
});
