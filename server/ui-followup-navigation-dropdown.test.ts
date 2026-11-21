import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
const captured = vi.hoisted(() => ({ change: null as null | ((value: string) => void) }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ onValueChange, children }: any) => { captured.change = onValueChange; return React.createElement("div", null, children); },
  SelectContent: ({ children }: any) => React.createElement("div", null, children),
  SelectItem: ({ value, disabled, children }: any) => React.createElement("option", { value, disabled }, children),
  SelectTrigger: ({ children, ...props }: any) => React.createElement("button", props, children),
  SelectValue: ({ placeholder }: any) => React.createElement("span", null, placeholder),
}));
import { CustomerFilterSelect } from "../client/src/components/CustomerFilterSelect";
const options = [{ value: "", label: "全部", count: 0 }, { value: "unread", label: "未讀", count: null }, { value: "disabled", label: "已讀", disabled: true }];
describe("customer filter select presentation only", () => {
  it("encodes empty option values without losing zero or unknown counts", () => {
    const html = renderToStaticMarkup(React.createElement(CustomerFilterSelect, { label: "通知篩選", value: "", options, onChange: vi.fn() }));
    expect(html).toContain('value="option-0"'); expect(html).toContain("全部（0）"); expect(html).not.toContain("未讀（0）"); expect(html).toContain('aria-label="通知篩選"');
  });
  it("valid selection returns original filter including empty string", () => {
    const change = vi.fn(); renderToStaticMarkup(React.createElement(CustomerFilterSelect, { label: "狀態", value: "unread", options, onChange: change }));
    captured.change!("option-0"); expect(change).toHaveBeenCalledTimes(1); expect(change).toHaveBeenCalledWith("");
  });
  it("disabled, nonexistent and current options cannot mutate state", () => {
    const change = vi.fn(); renderToStaticMarkup(React.createElement(CustomerFilterSelect, { label: "狀態", value: "", options, onChange: change }));
    for (const value of ["option-0", "option-2", "option-9"]) captured.change!(value); expect(change).not.toHaveBeenCalled();
    renderToStaticMarkup(React.createElement(CustomerFilterSelect, { label: "狀態", value: "", options, onChange: change, disabled: true })); captured.change!("option-1"); expect(change).not.toHaveBeenCalled();
  });
  it("unknown current value never triggers implicit reset", () => {
    const change = vi.fn(); renderToStaticMarkup(React.createElement(CustomerFilterSelect, { label: "狀態", value: "gone", options, onChange: change })); expect(change).not.toHaveBeenCalled();
  });
  it("migrated customer screens keep original paging/search/count contracts", () => {
    const source = (name: string) => readFileSync(new URL(`../client/src/pages/${name}`, import.meta.url), "utf8");
    for (const name of ["dashboard/Shipments.tsx", "dashboard/Notifications.tsx", "dashboard/Notes.tsx", "dashboard/Wallet.tsx", "mall/Orders.tsx", "dashboard/Profile.tsx", "About.tsx"]) expect(source(name)).toContain("<CustomerFilterSelect");
    expect(source("dashboard/Shipments.tsx")).toContain("setStatusFilter(value || undefined); setPage(1)");
    expect(source("mall/Orders.tsx")).toContain("matchesOrderTab(order, tab)"); expect(source("mall/Orders.tsx")).toContain('setTab("ALL")');
    expect(source("dashboard/Notes.tsx")).toContain("searchQuery.trim()"); expect(source("dashboard/Notes.tsx")).toContain("n.category === activeCategory");
    expect(source("dashboard/Notifications.tsx")).toContain("controller.setFilter(value)");
  });
});
