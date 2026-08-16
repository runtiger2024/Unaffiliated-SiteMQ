import { describe, expect, it } from "vitest";
import fs from "node:fs";

const read = (path: string) => fs.readFileSync(path, "utf8");

describe("V116 雙 App 表單直接展開與自動置頂", () => {
  const adminForm = read("/home/ubuntu/piggy-admin-mobile/src/admin/AdminFullScreenForm.tsx");
  const clientForm = read("/home/ubuntu/piggy-mobile/src/ui/PiggyFullScreenForm.tsx");
  const content = read("/home/ubuntu/piggy-admin-mobile/app/admin/content.tsx");
  const permissions = read("/home/ubuntu/piggy-admin-mobile/app/admin/permissions.tsx");
  const shipments = read("/home/ubuntu/piggy-admin-mobile/app/admin/shipments.tsx");
  const warehouse = read("/home/ubuntu/piggy-admin-mobile/app/admin/warehouse.tsx");
  const line = read("/home/ubuntu/piggy-admin-mobile/app/admin/line.tsx");
  const finance = read("/home/ubuntu/piggy-admin-mobile/app/admin/finance.tsx");
  const recipients = read("/home/ubuntu/piggy-mobile/app/recipients.tsx");

  it("兩套共用表單均使用全螢幕 Modal，並在開啟時重設捲動到頂端", () => {
    for (const source of [adminForm, clientForm]) {
      expect(source).toContain('presentationStyle="fullScreen"');
      expect(source).toContain("scrollTo({ y: 0, animated: false })");
      expect(source).toContain('keyboardShouldPersistTaps="handled"');
    }
  });

  it("管理端內容、職務、集運、倉庫與 LINE 模板均由清單卡片直接開啟完整表單", () => {
    expect(content).toContain("AdminFullScreenForm");
    expect(content).toContain("openEditor(row)");
    expect(permissions).toContain("openRoleEditor(role)");
    expect(permissions).toContain("chooseUser(user)");
    expect(shipments).toContain("<AdminFullScreenForm visible={!!detail}");
    expect(warehouse).toContain("<AdminFullScreenForm visible={!!result?.pkg}");
    expect(line).toContain("openEditor(item)");
  });

  it("管理端財務操作在點選資料列後立即開啟原因、作廢或折讓表單", () => {
    expect(finance).toContain("const [action, setAction]");
    expect(finance).toContain('openAction("reject", row)');
    expect(finance).toContain('openAction("void", row)');
    expect(finance).toContain('openAction("allowance", row)');
    expect(finance).toContain("<AdminFullScreenForm visible={!!action}");
  });

  it("客戶端常用收件人以全螢幕表單處理新增與編輯，保留偏遠地區判別與集運帶入", () => {
    expect(recipients).toContain("PiggyFullScreenForm");
    expect(recipients).toContain("openEditor(item)");
    expect(recipients).toContain("detectRemoteArea");
    expect(recipients).toContain('pathname: "/shipment-create"');
  });
});
