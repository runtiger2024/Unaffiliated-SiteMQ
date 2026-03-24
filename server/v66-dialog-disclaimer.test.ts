/**
 * V66 Tests: Dialog Scroll Fix & Disclaimer Flow
 * - AdminPackages create dialog scrollable
 * - Shipments disclaimer flow logic
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const adminPackagesCode = readFileSync(
  resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
  "utf-8"
);

const shipmentsCode = readFileSync(
  resolve(__dirname, "../client/src/pages/dashboard/Shipments.tsx"),
  "utf-8"
);

describe("V66 - AdminPackages Create Dialog Scrollable", () => {
  it("should have max-h and overflow-y-auto on the create package DialogContent", () => {
    // Find the create dialog content
    const createDialogMatch = adminPackagesCode.match(
      /Dialog open=\{createOpen\}[\s\S]*?DialogContent className="([^"]+)"/
    );
    expect(createDialogMatch).toBeTruthy();
    const classes = createDialogMatch![1];
    expect(classes).toContain("max-h-");
    expect(classes).toContain("overflow-y-auto");
  });

  it("should have the same scrollable pattern as edit dialog", () => {
    const editDialogMatch = adminPackagesCode.match(
      /Dialog open=\{!!editItem\}[\s\S]*?DialogContent className="([^"]+)"/
    );
    expect(editDialogMatch).toBeTruthy();
    const classes = editDialogMatch![1];
    expect(classes).toContain("max-h-");
    expect(classes).toContain("overflow-y-auto");
  });
});

describe("V66 - Shipments Disclaimer Flow", () => {
  it("should have showDisclaimer state declared", () => {
    expect(shipmentsCode).toContain("showDisclaimer");
    expect(shipmentsCode).toContain("setShowDisclaimer");
  });

  it("should have disclaimerAgreed state declared", () => {
    expect(shipmentsCode).toContain("disclaimerAgreed");
    expect(shipmentsCode).toContain("setDisclaimerAgreed");
  });

  it("should open disclaimer dialog when 建立集運單 button is clicked", () => {
    expect(shipmentsCode).toContain("onClick={() => setShowDisclaimer(true)}");
    expect(shipmentsCode).toContain("建立集運單");
  });

  it("should NOT directly open showCreate from 建立集運單 button click", () => {
    // The main 建立集運單 button should trigger showDisclaimer, not showCreate directly
    // Find the button that says 建立集運單 (not 建立第一個集運單)
    const mainButtonMatch = shipmentsCode.match(
      /setShowDisclaimer\(true\)[^>]*>[^<]*<Plus[^/]*/
    );
    expect(mainButtonMatch).toBeTruthy();
    // Ensure no button directly opens showCreate with text 建立集運單
    const directCreateButton = shipmentsCode.match(
      /Button onClick=\{\(\) => setShowCreate\(true\)\}[^>]*>\s*<Plus[^<]*<\/Plus[^<]*建立集運單/
    );
    expect(directCreateButton).toBeFalsy();
  });

  it("should open showCreate only after disclaimer agreement", () => {
    expect(shipmentsCode).toContain("setShowCreate(true)");
    // The setShowCreate(true) should be inside the disclaimer agree handler
    // Check that the agree button text and setShowCreate(true) are in the same onClick handler
    const agreeButtonWithCreate = shipmentsCode.match(
      /onClick=\{[^}]*setShowDisclaimer\(false\)[^}]*setDisclaimerAgreed\(false\)[^}]*setShowCreate\(true\)[^}]*\}/
    );
    expect(agreeButtonWithCreate).toBeTruthy();
  });

  it("should have all 6 disclaimer clauses", () => {
    expect(shipmentsCode).toContain("num: 1");
    expect(shipmentsCode).toContain("num: 2");
    expect(shipmentsCode).toContain("num: 3");
    expect(shipmentsCode).toContain("num: 4");
    expect(shipmentsCode).toContain("num: 5");
    expect(shipmentsCode).toContain("num: 6");
  });

  it("should have the checkbox for agreement", () => {
    expect(shipmentsCode).toContain("disclaimer-agree");
    expect(shipmentsCode).toContain("disclaimerAgreed");
    expect(shipmentsCode).toContain("setDisclaimerAgreed");
  });

  it("should disable the confirm button when not agreed", () => {
    expect(shipmentsCode).toContain("disabled={!disclaimerAgreed}");
  });

  it("should reset disclaimerAgreed when disclaimer dialog is closed", () => {
    expect(shipmentsCode).toContain("if (!o) setDisclaimerAgreed(false)");
  });

  it("should show disclaimer when navigated from packages page via URL params", () => {
    // The URL params handler should call setShowDisclaimer(true), not setShowCreate(true)
    const urlParamsSection = shipmentsCode.match(
      /params\.get\("create"\) === "1"[\s\S]*?navigate\("\/dashboard\/shipments"/
    );
    expect(urlParamsSection).toBeTruthy();
    expect(urlParamsSection![0]).toContain("setShowDisclaimer(true)");
    expect(urlParamsSection![0]).not.toContain("setShowCreate(true)");
  });

  it("should include key disclaimer terms", () => {
    expect(shipmentsCode).toContain("保丟不保損");
    expect(shipmentsCode).toContain("易碎品");
    expect(shipmentsCode).toContain("海運服務");
  });
});
