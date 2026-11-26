import { describe, it, expect, vi } from "vitest";
vi.mock("./services/clientFeatureFlags", () => ({ getClientFeatureFlags: async () => ({ agentWithdrawalEnabled: true, agentLeaderboardEnabled: true }) }));
import { createAgentRewardsRouter } from "./routers/agentRewards";
import { createAgentRewardsService } from "./services/agentRewards";
import { createMemoryAgentRewardsStore } from "./services/agentRewardsMemory";
import type { TrpcContext } from "./_core/context";
function fixture(role: "user" | "admin" | null) {
  const m = createMemoryAgentRewardsStore();
  const service = createAgentRewardsService(m.store);
  return {
    m,
    caller: createAgentRewardsRouter(service).createCaller({
      req: {} as TrpcContext["req"],
      res: {} as TrpcContext["res"],
      user: role
        ? ({
            id: role === "admin" ? 99 : 1,
            role,
            isActive: true,
          } as TrpcContext["user"])
        : null,
    }),
  };
}
describe("reward router authentication and source ownership", () => {
  it("anonymous cannot read own contribution or public competition", async () => {
    const f = fixture(null);
    await expect(f.caller.getMyContributions()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(
      f.caller.getLeaderboard({ period: "MONTHLY", year: 2026, index: 1 })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
  it("member cannot invoke admin events/review/config", async () => {
    const f = fixture("user");
    await expect(
      f.caller.adminRecordPayment({
        operationKey: "synthetic-operation-key",
        eventId: "real-event",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(f.caller.adminGetConfig()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
  it("payload cannot set owner, source eligibility, bank/tax approval, client amounts or release time", async () => {
    const f = fixture("admin");
    await expect(
      f.caller.adminRecordPayment({
        operationKey: "synthetic-operation-key",
        eventId: "real-event",
        paidMainShippingMoneyCents: 100000,
      } as never)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const m = fixture("user");
    await expect(
      m.caller.getMyContributions({ ownerId: 2 } as never)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      m.caller.applyWithdrawal({
        operationKey: "synthetic-operation-key",
        pointQty: 1000,
        eligibility: "ELIGIBLE_COMMISSION",
        bankApproved: true,
      } as never)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("strict integer/period/nickname validations preserve disabled UNKNOWN", async () => {
    const f = fixture("user");
    await expect(
      f.caller.applyWithdrawal({
        operationKey: "synthetic-operation-key",
        pointQty: 1.5,
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      f.caller.getLeaderboard({ period: "QUARTERLY", year: 2026, index: 5 })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      f.caller.saveLeaderboardPreference({
        operationKey: "synthetic-operation-key",
        optedIn: true,
        nickname: "0912345678",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect((await f.caller.getMyStatus()).balances).toBeNull();
    expect(
      (
        await f.caller.getOperationReceipt({
          operationKey: "synthetic-operation-key",
          kind: "WITHDRAW",
        })
      ).state
    ).toBe("UNKNOWN");
  });
});
