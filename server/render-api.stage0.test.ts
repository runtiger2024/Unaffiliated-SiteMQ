import { describe, expect, it } from "vitest";

const shouldVerifyRender = process.env.RUN_RENDER_STAGE0_CHECK === "1";

describe.skipIf(!shouldVerifyRender)("Stage 0 Render API credential validation", () => {
  it("can list services through the read-only verification request", async () => {
    const apiKey = process.env.RENDER_API_KEY;
    expect(apiKey).toBeTruthy();

    const response = await fetch("https://api.render.com/v1/services?limit=1", {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
    });

    expect(response.status).toBe(200);
  }, 20_000);
});
