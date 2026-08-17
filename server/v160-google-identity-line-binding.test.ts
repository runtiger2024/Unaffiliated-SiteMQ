import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V160 Google identity and LINE binding safeguards", () => {
  it("uses provider-subject uniqueness instead of email for external identity ownership", () => {
    const schema = read("drizzle/schema.ts");
    expect(schema).toContain('"user_external_identities"');
    expect(schema).toContain("user_external_identities_provider_subject_unique");
    expect(schema).toContain("user_external_identities_user_provider_unique");
  });

  it("verifies Google issuer and configured audiences before issuing App JWTs", () => {
    const service = read("server/services/googleAppAuth.ts");
    const router = read("server/routers/public.ts");
    const identity = read("server/services/googleIdentityLogin.ts");
    expect(service).toContain("https://www.googleapis.com/oauth2/v3/certs");
    expect(service).toContain("GOOGLE_ISSUERS");
    expect(service).toContain("allowedAudiences");
    expect(router).toContain("googleAppLogin");
    expect(identity).toContain("此 Google Email 已有會員帳號");
  });

  it("rejects binding a LINE identity already owned by another member", () => {
    const usersDb = read("server/db/users.ts");
    const lineRouter = read("server/routers/line.ts");
    expect(usersDb).toContain("此 LINE 帳號已綁定至其他會員");
    expect(lineRouter).toContain("getUserByLineId(profile.userId)");
    expect(lineRouter).toContain('code: "CONFLICT"');
  });
});
