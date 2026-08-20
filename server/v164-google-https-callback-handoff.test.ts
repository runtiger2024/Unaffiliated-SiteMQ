import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V164 Google HTTPS callback handoff", () => {
  it("使用 HTTPS Google callback，並依原生平台使用已註冊的 App 回呼 URI", () => {
    const login = read("../piggy-mobile/app/login.tsx");
    const client = read("../piggy-mobile/src/api/client.ts");
    expect(login).not.toContain('makeRedirectUri({ scheme: "piggy"');
    expect(login).toContain("appAuth.googleAppLoginUrl");
    expect(login).toContain("WebBrowser.openAuthSessionAsync(start.url, appAuthRedirectUri)");
    expect(client).toContain('Platform.OS === "android"');
    expect(client).toContain('? "piggy://auth/complete"');
    expect(client).toContain(': "com.runpiggy.client://auth/complete"');
  });

  it("uses an exact HTTPS Google callback then only deep-links a short-lived handoff", () => {
    const callback = read("server/googleCallback.ts");
    const router = read("server/routers/public.ts");
    expect(callback).toContain('https://run-piggy.com/api/auth/google/callback');
    expect(callback).toContain("code_verifier: handoff.oauthVerifier");
    expect(callback).toContain("completeAppOAuthState({ provider: \"google\"");
    expect(router).toContain("createGoogleAppOAuthState");
    expect(router).toContain("code_challenge_method: \"S256\"");
  });
});
