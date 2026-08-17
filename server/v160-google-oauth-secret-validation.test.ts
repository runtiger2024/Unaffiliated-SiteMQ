import { describe, expect, it } from "vitest";

const googleClientIdPattern = /^[0-9]+-[a-z0-9-]+\.apps\.googleusercontent\.com$/;

describe("V160 Google OAuth credential configuration", () => {
  it("has three correctly shaped Google OAuth client IDs", () => {
    expect(process.env.GOOGLE_OAUTH_ANDROID_CLIENT_ID).toMatch(googleClientIdPattern);
    expect(process.env.GOOGLE_OAUTH_IOS_CLIENT_ID).toMatch(googleClientIdPattern);
    expect(process.env.GOOGLE_OAUTH_WEB_CLIENT_ID).toMatch(googleClientIdPattern);
    expect(process.env.GOOGLE_OAUTH_WEB_CLIENT_SECRET).toBeTruthy();
  });

  it("accepts the web OAuth client credentials at Google's token endpoint", async () => {
    const body = new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_WEB_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_OAUTH_WEB_CLIENT_SECRET ?? "",
      grant_type: "authorization_code",
      code: "runpiggy-credential-validation-no-authorization-code",
      redirect_uri: "https://run-piggy.com/api/auth/google/callback",
    });

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const result = (await response.json()) as { error?: string };

    // A valid client is expected to reject only the intentionally fake authorization code.
    // `invalid_client` would mean that the stored client ID/secret pair is not usable.
    expect(response.status).toBe(400);
    expect(result.error).not.toBe("invalid_client");
  });
});
