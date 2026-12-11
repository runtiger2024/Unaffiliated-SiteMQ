import { beforeEach, describe, expect, it, vi } from "vitest";
import { recipientsRouter } from "./routers/recipients";
import type { TrpcContext } from "./_core/context";

const db = vi.hoisted(() => ({
  listRecipientsByUser: vi.fn(), createRecipient: vi.fn(),
  updateRecipient: vi.fn(), deleteRecipient: vi.fn(),
}));
vi.mock("./db", () => db);

function caller(id: number | null = 990001) {
  return recipientsRouter.createCaller({
    user: id === null ? null : { id, role: "user", email: "recipient-qa@example.invalid" },
    req: { headers: {}, protocol: "https" }, res: {},
  } as unknown as TrpcContext);
}
const personal = { name: "合成收件人", phone: "0912345678", address: "台北市中正區忠孝西路一段1號", idNumber: "A123456789", isDefault: false };
const company = { ...personal, taxId: "12345678", invoiceTitle: "合成公司" };

beforeEach(() => {
  vi.clearAllMocks(); db.listRecipientsByUser.mockResolvedValue([]);
  db.createRecipient.mockResolvedValue(900001); db.updateRecipient.mockResolvedValue(undefined);
  db.deleteRecipient.mockResolvedValue(undefined);
});

describe("1211 常用收件人既有 API 的本人資料與公司發票契約", () => {
  it("完整保存公司統編與抬頭，userId 固定取登入本人且不更改預設", async () => {
    expect(await caller().create({ ...company, userId: 123 } as typeof company)).toEqual({ id: 900001 });
    expect(db.createRecipient.mock.calls).toEqual([[{ ...company, userId: 990001 }]]);
    expect(db.updateRecipient).not.toHaveBeenCalled();
  });
  it("個人收件人只保存個人資料，不把電話當作統編", async () => {
    await caller().create(personal);
    expect(db.createRecipient.mock.calls).toEqual([[{ ...personal, userId: 990001, taxId: undefined, invoiceTitle: undefined }]]);
  });
  it("公司欄位去除前後空白，完整地址維持原值", async () => {
    await caller().create({ ...company, taxId: " 12345678 ", invoiceTitle: " 合成公司 " });
    expect(db.createRecipient.mock.calls).toEqual([[{ ...company, userId: 990001 }]]);
  });
  it.each([
    { taxId: "1234567", invoiceTitle: "合成公司" },
    { taxId: "123456789", invoiceTitle: "合成公司" },
    { taxId: "0912345678", invoiceTitle: "合成公司" },
    { taxId: "12345678", invoiceTitle: "" },
    { taxId: "", invoiceTitle: "合成公司" },
  ])("拒絕不完整的公司發票資料，不保存：%j", async fields => {
    await expect(caller().create({ ...personal, ...fields })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.createRecipient).not.toHaveBeenCalled();
  });
  it.each(["name", "phone", "address", "idNumber"] as const)("必填欄位 %s 空白字串拒絕零寫入", async field => {
    await expect(caller().create({ ...personal, [field]: "" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.createRecipient).not.toHaveBeenCalled();
  });
  it("列表查詢固定限定登入本人", async () => {
    const row = { ...company, id: 900001, userId: 990001 };
    db.listRecipientsByUser.mockResolvedValue([row]);
    expect(await caller().list()).toEqual([row]);
    expect(db.listRecipientsByUser.mock.calls).toEqual([[990001]]);
  });
  it.each(["list", "create", "update", "delete"] as const)("未登入不可呼叫 %s", async method => {
    const c = caller(null);
    const request = method === "list" ? c.list() : method === "create" ? c.create(company) : method === "update" ? c.update({ id: 900001, ...company }) : c.delete({ id: 900001 });
    await expect(request).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    for (const fn of Object.values(db)) expect(fn).not.toHaveBeenCalled();
  });
  it("編輯公司欄位只沿本人的既有收件人資料補齊另一欄", async () => {
    db.listRecipientsByUser.mockResolvedValue([{ id: 900001, userId: 990001, taxId: "12345678", invoiceTitle: "舊合成公司" }]);
    await caller().update({ id: 900001, invoiceTitle: "新合成公司" });
    expect(db.listRecipientsByUser.mock.calls).toEqual([[990001]]);
    expect(db.updateRecipient.mock.calls).toEqual([[900001, 990001, { taxId: "12345678", invoiceTitle: "新合成公司" }]]);
  });
  it("編輯個人收件人時明確清空統編與抬頭", async () => {
    db.listRecipientsByUser.mockResolvedValue([{ id: 900001, userId: 990001, taxId: "12345678", invoiceTitle: "舊合成公司" }]);
    await caller().update({ id: 900001, taxId: "", invoiceTitle: "" });
    expect(db.updateRecipient.mock.calls).toEqual([[900001, 990001, { taxId: "", invoiceTitle: "" }]]);
  });
  it("不能取用另一位會員的收件人公司資料", async () => {
    db.listRecipientsByUser.mockResolvedValue([]);
    await expect(caller().update({ id: 123, invoiceTitle: "合成公司" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(db.updateRecipient).not.toHaveBeenCalled();
  });
  it("資料庫保存失敗保持拒絕，不回假成功、不自動重送", async () => {
    db.createRecipient.mockRejectedValue(new Error("synthetic transport failure"));
    await expect(caller().create(company)).rejects.toThrow("synthetic transport failure");
    expect(db.createRecipient).toHaveBeenCalledTimes(1);
  });
});
