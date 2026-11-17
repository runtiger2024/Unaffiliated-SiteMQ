import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { clampFloatingLinePosition, floatingLinePosition } from "../client/src/lib/floatingLinePosition";

describe("V398 sea quote operational chrome", () => {
  for (const [width, height] of [[320, 600], [390, 844], [430, 932], [1440, 900]]) {
    it(`quote ${width}x${height} default and dragging leave the fixed footer clear`, () => {
      const bounds = floatingLinePosition(width, height, true);
      expect(bounds.initialX).toBeGreaterThanOrEqual(0);
      expect(bounds.initialY).toBeGreaterThanOrEqual(0);
      expect(bounds.initialY + 64).toBeLessThanOrEqual(height - 88);
      const dragged = clampFloatingLinePosition(width + 500, height + 500, width, height, true);
      expect(dragged.x + 64).toBeLessThanOrEqual(width);
      expect(dragged.y + 64).toBeLessThanOrEqual(height - 88);
    });
    it(`non-quote ${width}x${height} retains the prior initial offset`, () => {
      const bounds = floatingLinePosition(width, height, false);
      expect(bounds.initialX).toBe(width - 72 - 24);
      expect(bounds.initialY).toBe(height - 72 - 24);
    });
  }
  it("resize clamps an old desktop position into a narrow quote viewport", () => {
    const position = clampFloatingLinePosition(1300, 800, 320, 600, true);
    expect(position.x).toBeLessThanOrEqual(320 - 64);
    expect(position.y).toBeLessThanOrEqual(600 - 64 - 88);
  });
  it("very small viewports never give a negative position", () => {
    expect(clampFloatingLinePosition(-1, -1, 50, 90, true)).toEqual({ x: 0, y: 0 });
  });
  it("rates header wraps its actions on mobile without altering save guards", () => {
    const source = readFileSync(new URL("../client/src/pages/admin/AdminRates.tsx", import.meta.url), "utf8");
    const header = source.slice(source.indexOf("{/* ─── 貨物品類管理"), source.indexOf("{orderedKeys.length"));
    expect(header).toContain("flex flex-col gap-3 sm:flex-row");
    expect(header).toContain("flex shrink-0 flex-wrap gap-2");
    expect(header).toContain("disabled={!hasLoadedRates.current || updateSeaFreightMutation.isPending}");
    expect(header).toContain("onClick={handleSaveRates}");
    expect(header).toContain("onClick={openAddCategory}");
  });
});
