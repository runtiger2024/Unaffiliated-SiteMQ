import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("App v1 OpenAPI contract", () => {
  it("covers the current App JWT security, core endpoints, pagination and shipment idempotency", async () => {
    const spec = await readFile(new URL("../docs/openapi/app-v1.yaml", import.meta.url), "utf8");
    expect(spec).toContain("openapi: 3.1.0");
    expect(spec).toContain("bearerAuth:");
    expect(spec).toContain("/api/v1/me:");
    expect(spec).toContain("/api/v1/packages:");
    expect(spec).toContain("/api/v1/shipments:");
    expect(spec).toContain("/api/v1/shipments/preview:");
    expect(spec).toContain("/api/v1/payment-info:");
    expect(spec).toContain("/api/v1/wallet:");
    expect(spec).toContain("/api/v1/notifications:");
    expect(spec).toContain("Idempotency-Key");
    expect(spec).toContain("maximum: 100");
    expect(spec).toContain("AppEnvelope:");
  });
});
