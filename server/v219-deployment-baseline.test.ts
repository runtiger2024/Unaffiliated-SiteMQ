import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V219 部署基線", () => {
  const entry = fs.readFileSync("/home/ubuntu/piggy-code-review/server/_core/index.ts", "utf8");
  const packageJson = JSON.parse(fs.readFileSync("/home/ubuntu/piggy-code-review/package.json", "utf8")) as {
    engines?: { node?: string };
    scripts?: Record<string, string>;
  };

  it("在實際伺服器入口提供不含機密的健康檢查", () => {
    expect(entry).toContain('app.get("/api/health"');
    expect(entry).toContain('status: "ok"');
    expect(entry).toContain('environment: process.env.NODE_ENV ?? "development"');
    expect(entry).toContain("timestamp: new Date().toISOString()");
    expect(entry).not.toContain("DATABASE_URL");
  });

  it("宣告支援的 Node 版本並保留正式建置與啟動腳本", () => {
    expect(packageJson.engines?.node).toBe(">=20.0.0");
    expect(packageJson.scripts?.build).toContain("vite build");
    expect(packageJson.scripts?.build).toContain("esbuild server/_core/index.ts");
    expect(packageJson.scripts?.start).toBe("NODE_ENV=production node dist/index.js");
  });
});
