import { describe, expect, it } from "vitest";
import { notificationDestination } from "../client/src/lib/notificationDestination";

describe("V394 member notification destination", () => {
  it.each(["/mall/orders/1", "/mall/orders/37", "/mall/orders", "/dashboard/shipments?id=10", "/dashboard/packages#item-3"])('accepts safe member destination %s', path => expect(notificationDestination(path)).toBe(path));
  it.each(["https://evil.example/orders/1", "//evil.example", "/\\evil.example", "javascript:alert(1)", "/mall/orders/0", "/mall/orders/-1", "/mall/orders/1/..", "/mall/orders/1/../../admin", "/mall/orders/9007199254740993", "/admin/mall/orders", "/login", "", null, undefined, "/mall/orders/1\n"])('blocks unsafe or unrelated destination %s', path => {
    if (path === "/mall/orders/1\n") expect(notificationDestination(path)).toBe("/mall/orders/1");
    else expect(notificationDestination(path)).toBeNull();
  });
  it("keeps valid order query/hash locally", () => expect(notificationDestination(" /mall/orders/7?tab=payment#proof ")).toBe("/mall/orders/7?tab=payment#proof"));
});
