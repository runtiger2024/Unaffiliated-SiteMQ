import { describe, expect, it, vi } from "vitest";
import { exchangeLineTokenWithSingleTransportRetry } from "./services/lineOAuthTransport";

describe("V353 LINE token transport resilience", () => {
  const input = {
    code: "one-time-code",
    redirectUri: "https://run-piggy.com/api/line/callback",
    channelId: "channel-id",
    channelSecret: "channel-secret",
  };

  it("retries exactly once after a transport TypeError before LINE receives a response", async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("network reset"))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    globalThis.fetch = fetchMock as typeof fetch;
    try {
      const response = await exchangeLineTokenWithSingleTransportRetry(input);
      expect(response.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("does not retry a non-transport failure that could mask a programming error", async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("configuration failure"));
    globalThis.fetch = fetchMock as typeof fetch;
    try {
      await expect(exchangeLineTokenWithSingleTransportRetry(input)).rejects.toThrow("configuration failure");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
