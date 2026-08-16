import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

describe("Expo EAS 發行憑證", () => {
  // This test contacts an external CLI service. Keep normal regression runs
  // deterministic; release verification explicitly opts in with this flag.
  const itWithExpoToken = process.env.EXPO_TOKEN && process.env.RUN_EXTERNAL_EXPO_TOKEN_TEST === "1" ? it : it.skip;

  itWithExpoToken("可透過官方 EAS CLI 的唯讀 whoami 驗證 token，且不建立或修改任何發行資源", async () => {
    expect(process.env.EXPO_TOKEN).toBeTruthy();
    const { stdout } = await execFileAsync("pnpm", ["dlx", "eas-cli@latest", "whoami"], {
      cwd: "/home/ubuntu/piggy-code-review",
      env: process.env,
      timeout: 60_000,
    });
    expect(stdout).toContain("authenticated using EXPO_TOKEN");
    expect(stdout).toContain("runpiggy");
  }, 90_000);
});
