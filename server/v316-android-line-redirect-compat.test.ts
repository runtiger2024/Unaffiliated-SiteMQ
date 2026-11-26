import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V316 Android LINE callback 原生 scheme 相容性", () => {
  const client = fs.readFileSync(new URL("../../app/src/api/client.ts", import.meta.url), "utf8");
  const appConfig = fs.readFileSync(new URL("../../app/app.json", import.meta.url), "utf8");
  const parsedAppConfig = JSON.parse(appConfig) as { expo: { scheme: string[]; android: { intentFilters: Array<{ data: Array<{ scheme: string; host: string; pathPrefix: string }> }> } } };
  const handoff = fs.readFileSync(new URL("./services/appOAuthHandoff.ts", import.meta.url), "utf8");

  it("Android 必須使用已上架 AAB 註冊的 piggy callback，而 iOS 維持 bundle-ID callback", () => {
    expect(client).toContain('Platform.OS === "android"');
    expect(client).toContain('"piggy://auth/complete"');
    expect(client).toContain('"com.runpiggy.client://auth/complete"');
  });

  it("未來 Android 原生 build 必須同時登錄 legacy 與 bundle-ID callback scheme", () => {
    expect(parsedAppConfig.expo.scheme).toEqual(expect.arrayContaining(["com.runpiggy.client", "piggy"]));
    const callbacks = parsedAppConfig.expo.android.intentFilters.flatMap((filter) => filter.data);
    expect(callbacks).toEqual(expect.arrayContaining([
      expect.objectContaining({ scheme: "piggy", host: "auth", pathPrefix: "/complete" }),
      expect.objectContaining({ scheme: "com.runpiggy.client", host: "auth", pathPrefix: "/complete" }),
    ]));
  });

  it("伺服器 handoff 白名單必須接受兩種已發布 callback", () => {
    expect(handoff).toContain("piggy|piggy-admin|runpiggy-client|com\\.runpiggy\\.client");
  });
});
