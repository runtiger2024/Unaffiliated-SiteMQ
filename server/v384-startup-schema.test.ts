import { describe, expect, it } from "vitest";
import { applyShipmentLifecycleSchemaStatements } from "./services/shipmentLifecycleSchema";

describe("V384 正式啟動 schema 防護", () => {
  it("僅以可重複執行的新增結構建立狀態事件與通知 outbox", async () => {
    const statements: string[] = [];
    await applyShipmentLifecycleSchemaStatements(async (statement) => {
      statements.push(statement);
    });

    expect(statements.join("\n")).toContain('CREATE TABLE IF NOT EXISTS "shipment_status_events"');
    expect(statements.join("\n")).toContain('CREATE TABLE IF NOT EXISTS "notification_outbox"');
    expect(statements.join("\n")).toContain('CREATE UNIQUE INDEX IF NOT EXISTS "notificationOutbox_notificationId_unique"');
    expect(statements.join("\n")).not.toMatch(/\b(UPDATE|DELETE|DROP)\b/i);
  });
});
