import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V343 iOS LINE Universal Link contract", () => {
  it("serves the signed client association document before the SPA fallback", () => {
    const route = read("server/appleAppSiteAssociationRoute.ts");
    const entry = read("server/_core/index.ts");
    expect(route).toContain("V2NGGZ65S8.com.runpiggy.client");
    expect(route).toContain('"/.well-known/apple-app-site-association"');
    expect(route).toContain('"/line-auth/complete"');
    expect(route).toContain('res.type("application/json")');
    expect(entry.indexOf("app.use(appleAppSiteAssociationRouter)")).toBeLessThan(entry.indexOf("serveStatic(app)"));
  });

  it("allows only the exact production LINE Universal Link in addition to known custom schemes", () => {
    const handoff = read("server/services/appOAuthHandoff.ts");
    expect(handoff).toContain('redirectUri === "https://run-piggy.com/line-auth/complete"');
    expect(handoff).toContain('provider === "line" && lineUniversalLinkAllowed');
  });
});
