import { describe, it, expect } from "vitest";
import { appRouter } from "./routers";

// Create a public caller (no auth needed for calculator)
const caller = appRouter.createCaller({ user: null } as any);

describe("calculator.config", () => {
  it("returns rates with categories having weightRate and volumeRate", async () => {
    const result = await caller.calculator.config();
    expect(result).toBeDefined();
    expect(result).toHaveProperty("rates");
    expect(result).toHaveProperty("warehouseInfo");
    expect(result).toHaveProperty("remoteAreas");
    expect(typeof result.usageCount).toBe("number");

    // Verify rate structure has both weightRate and volumeRate
    const rates = result.rates as any;
    if (rates?.categories) {
      const firstCat = Object.values(rates.categories)[0] as any;
      expect(firstCat).toHaveProperty("weightRate");
      expect(firstCat).toHaveProperty("volumeRate");
      expect(typeof firstCat.weightRate).toBe("number");
      expect(typeof firstCat.volumeRate).toBe("number");
    }

    // Verify constants include MINIMUM_CHARGE, OVERSIZED_FEE, OVERWEIGHT_FEE
    if (rates?.constants) {
      expect(rates.constants).toHaveProperty("MINIMUM_CHARGE");
      expect(rates.constants).toHaveProperty("OVERSIZED_FEE");
      expect(rates.constants).toHaveProperty("OVERWEIGHT_FEE");
      expect(rates.constants).toHaveProperty("OVERSIZED_LIMIT");
      expect(rates.constants).toHaveProperty("OVERWEIGHT_LIMIT");
    }

    // Verify categoryOrder exists and matches category keys
    if (rates?.categoryOrder) {
      expect(Array.isArray(rates.categoryOrder)).toBe(true);
      const catKeys = Object.keys(rates.categories || {});
      for (const key of rates.categoryOrder) {
        expect(catKeys).toContain(key);
      }
    }
  });
});

describe("calculator.calculateSea", () => {
  it("calculates sea freight using weight vs volume comparison", async () => {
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

    // Verify item has both cost breakdowns
    const item = result.calculationResult.allItemsData[0];
    expect(item.itemWeightCost).toBeDefined();
    expect(item.itemVolumeCost).toBeDefined();
    expect(item.rateInfo).toHaveProperty("weightRate");
    expect(item.rateInfo).toHaveProperty("volumeRate");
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
          type: "special_a",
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

  it("applies minimum charge (單筆低消) when total is below threshold", async () => {
    // A very small/light item should trigger minimum charge
    const result = await caller.calculator.calculateSea({
      items: [
        {
          name: "小擺飾",
          type: "general",
          calcMethod: "dimensions",
          quantity: 1,
          weight: 1,
          length: 10,
          width: 10,
          height: 10,
          cbm: 0,
        },
      ],
      deliveryLocationRate: 0,
    });
    expect(result.success).toBe(true);
    // The final freight cost should be at least the minimum charge
    expect(result.calculationResult.finalSeaFreightCost).toBeGreaterThanOrEqual(
      result.calculationResult.minimumCharge
    );
    // The initial cost should be less than the minimum charge
    expect(result.calculationResult.initialSeaFreightCost).toBeLessThan(
      result.calculationResult.minimumCharge
    );
  });

  it("charges oversized fee only once per order", async () => {
    // Two oversized items - fee should only be charged once
    const result = await caller.calculator.calculateSea({
      items: [
        {
          name: "超長板材A",
          type: "general",
          calcMethod: "dimensions",
          quantity: 1,
          weight: 30,
          length: 350, // exceeds 300cm limit
          width: 50,
          height: 10,
          cbm: 0,
        },
        {
          name: "超長板材B",
          type: "general",
          calcMethod: "dimensions",
          quantity: 1,
          weight: 25,
          length: 320, // also exceeds 300cm limit
          width: 40,
          height: 10,
          cbm: 0,
        },
      ],
      deliveryLocationRate: 0,
    });
    expect(result.success).toBe(true);
    expect(result.calculationResult.hasAnyOversizedItem).toBe(true);
    // Oversized fee should be charged exactly once (not twice)
    expect(result.calculationResult.totalOversizedFee).toBe(
      result.calculationResult.allItemsData[0].rateInfo ? 800 : 0
    );
    // Both items should be flagged as oversized
    expect(result.calculationResult.allItemsData[0].hasOversizedItem).toBe(true);
    expect(result.calculationResult.allItemsData[1].hasOversizedItem).toBe(true);
  });

  it("charges overweight fee only once per order", async () => {
    // Two overweight items - fee should only be charged once
    const result = await caller.calculator.calculateSea({
      items: [
        {
          name: "重型保險箱A",
          type: "special_b",
          calcMethod: "dimensions",
          quantity: 1,
          weight: 150, // exceeds 100kg limit
          length: 60,
          width: 50,
          height: 80,
          cbm: 0,
        },
        {
          name: "重型保險箱B",
          type: "special_b",
          calcMethod: "dimensions",
          quantity: 1,
          weight: 120, // also exceeds 100kg limit
          length: 50,
          width: 40,
          height: 70,
          cbm: 0,
        },
      ],
      deliveryLocationRate: 0,
    });
    expect(result.success).toBe(true);
    expect(result.calculationResult.hasAnyOverweightItem).toBe(true);
    // Overweight fee should be charged exactly once (not twice)
    expect(result.calculationResult.totalOverweightFee).toBe(800);
    // Both items should be flagged as overweight
    expect(result.calculationResult.allItemsData[0].isOverweight).toBe(true);
    expect(result.calculationResult.allItemsData[1].isOverweight).toBe(true);
  });

  it("takes the higher of weight cost vs volume cost for each item", async () => {
    // Heavy but small item - weight cost should win
    const result = await caller.calculator.calculateSea({
      items: [
        {
          name: "鐵製小櫃",
          type: "general",
          calcMethod: "dimensions",
          quantity: 1,
          weight: 80,
          length: 40,
          width: 40,
          height: 50,
          cbm: 0,
        },
      ],
      deliveryLocationRate: 0,
    });
    expect(result.success).toBe(true);
    const item = result.calculationResult.allItemsData[0];
    // The final cost should be the max of weight and volume
    expect(item.itemFinalCost).toBe(Math.max(item.itemWeightCost, item.itemVolumeCost));
  });
});
