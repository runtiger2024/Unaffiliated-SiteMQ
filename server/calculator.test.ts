import { describe, it, expect } from "vitest";
import { appRouter } from "./routers";

// Create a public caller (no auth needed for calculator)
const caller = appRouter.createCaller({ user: null } as any);

describe("calculator.config", () => {
  it("returns rates, warehouse info, and remote areas", async () => {
    const result = await caller.calculator.config();
    expect(result).toBeDefined();
    expect(result).toHaveProperty("rates");
    expect(result).toHaveProperty("warehouseInfo");
    expect(result).toHaveProperty("remoteAreas");
    expect(typeof result.usageCount).toBe("number");
  });
});

describe("calculator.calculateSea", () => {
  it("calculates sea freight for a single item by weight", async () => {
    const result = await caller.calculator.calculateSea({
      items: [
        {
          name: "沙發",
          type: "general",
          calcMethod: "dimensions",
          quantity: 1,
          weight: 50,
          length: 200,
          width: 80,
          height: 90,
          cbm: 0,
        },
      ],
      deliveryLocationRate: 0,
    });
    expect(result.success).toBe(true);
    expect(result.calculationResult).toBeDefined();
    expect(result.calculationResult.allItemsData).toHaveLength(1);
    expect(result.calculationResult.finalTotal).toBeGreaterThan(0);
    expect(result.calculationResult.totalShipmentVolume).toBeGreaterThan(0);
  });

  it("calculates sea freight by CBM", async () => {
    const result = await caller.calculator.calculateSea({
      items: [
        {
          name: "餐桌",
          type: "general",
          calcMethod: "cbm",
          quantity: 1,
          weight: 30,
          length: 0,
          width: 0,
          height: 0,
          cbm: 0.5,
        },
      ],
      deliveryLocationRate: 0,
    });
    expect(result.success).toBe(true);
    expect(result.calculationResult.totalCbm).toBeGreaterThan(0);
    expect(result.calculationResult.finalTotal).toBeGreaterThan(0);
  });

  it("applies remote area fee", async () => {
    const resultNoRemote = await caller.calculator.calculateSea({
      items: [
        {
          name: "書架",
          type: "general",
          calcMethod: "dimensions",
          quantity: 1,
          weight: 20,
          length: 100,
          width: 40,
          height: 180,
          cbm: 0,
        },
      ],
      deliveryLocationRate: 0,
    });

    const resultWithRemote = await caller.calculator.calculateSea({
      items: [
        {
          name: "書架",
          type: "general",
          calcMethod: "dimensions",
          quantity: 1,
          weight: 20,
          length: 100,
          width: 40,
          height: 180,
          cbm: 0,
        },
      ],
      deliveryLocationRate: 3000,
    });

    expect(resultWithRemote.calculationResult.finalTotal).toBeGreaterThan(
      resultNoRemote.calculationResult.finalTotal
    );
    expect(resultWithRemote.calculationResult.remoteFee).toBeGreaterThan(0);
  });

  it("handles multiple items", async () => {
    const result = await caller.calculator.calculateSea({
      items: [
        {
          name: "沙發",
          type: "general",
          calcMethod: "dimensions",
          quantity: 2,
          weight: 50,
          length: 200,
          width: 80,
          height: 90,
          cbm: 0,
        },
        {
          name: "大理石桌",
          type: "specialA",
          calcMethod: "cbm",
          quantity: 1,
          weight: 80,
          length: 0,
          width: 0,
          height: 0,
          cbm: 1.2,
        },
      ],
      deliveryLocationRate: 0,
    });
    expect(result.success).toBe(true);
    expect(result.calculationResult.allItemsData).toHaveLength(2);
    expect(result.calculationResult.finalTotal).toBeGreaterThan(0);
  });

  it("rejects zero weight", async () => {
    await expect(
      caller.calculator.calculateSea({
        items: [
          {
            name: "椅子",
            type: "general",
            calcMethod: "dimensions",
            quantity: 1,
            weight: 0,
            length: 50,
            width: 50,
            height: 100,
            cbm: 0,
          },
        ],
        deliveryLocationRate: 0,
      })
    ).rejects.toThrow();
  });
});
