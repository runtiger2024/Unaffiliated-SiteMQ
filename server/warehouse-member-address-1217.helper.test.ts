import { describe, expect, it } from "vitest";
import * as projection from "../shared/memberWarehouseShare";
import { officialWarehouseAddress } from "../client/src/lib/warehouseUi";
const addressForMember = (address: string, memberNo: string | null | undefined): string | null => (projection as any).warehouseAddressForMember(address, memberNo);
const warehouse = Object.freeze({ id: 71, code: "SYN", name: "合成倉", recipient: "小跑豬+[您的姓名]", address: "合成路28號139鋪＋會員編號", phone: "020-SYN-001", postalCode: "SYN_POST", isDefault: true });
describe("1217 explicit member-address token boundaries", () => {
  it.each([
    ["合成路28號139鋪＋會員編號", "合成路28號139鋪＋RP_SYN_71"],
    ["合成路28號+会员编号", "合成路28號+RP_SYN_71"],
    ["合成路28號+ 您的會員編號", "合成路28號+ RP_SYN_71"],
    ["會員編號", "RP_SYN_71"],
    ["合成路28號 会员编号", "合成路28號 RP_SYN_71"],
    ["合成路28號＋[套用會員編號]", "合成路28號＋RP_SYN_71"],
    ["合成路28號+［套用会员编号］", "合成路28號+RP_SYN_71"],
    ...["[會員編號]", "［會員編號］", "【會員編號】", "(會員編號)", "（會員編號）", "{會員編號}", "{{會員編號}}", "[您的会员编号]", "（你的會員編號）"].map(token => [`合成路28號＋${token}`, "合成路28號＋RP_SYN_71"]),
    ...["本人會員編號", "｛本人會員編號｝", "［ 會員編號　］"].map(token => [`合成路28號＋${token}`, "合成路28號＋RP_SYN_71"]),
    ["[會員編號] 合成路28號＋会员编号", "RP_SYN_71 合成路28號＋RP_SYN_71"],
  ])("projects only explicit token in %s", (address, expected) => { expect(addressForMember(address, " RP_SYN_71 ")).toBe(expected); });
  it.each(["會員編號：RP9988776", "合成路＋會員編號 : RP9988776", "合成路｛會員編號）"])('preserves fixed member labels and mismatched pairs %s', address => { expect(addressForMember(address, "RP_SYN_71")).toBe(address); });
  it.each(["合成固定路28號139鋪", "合成會員編號路28號", "合成路＋會員編號路28號", "合成路＋會員編號碼", "合成路+RP_LITERAL", "合成路[會員姓名]", "合成路[會員編號格式]", "合成路(會員編號]", "合成路{{其他編號}}", "合成路+[memberId]"])("does not append or rewrite literal address %s", address => { expect(addressForMember(address, "RP_SYN_71")).toBe(address); expect(addressForMember(address, null)).toBe(address); });
  it.each([null, undefined, "", "   ", "RP1\nX", "RP1\rX", "RP1\tX", "RP1\u0000X", "RP1\u007fX"])("missing or unsafe member %s cannot expose unresolved token", member => { expect(addressForMember(warehouse.address, member)).toBeNull(); expect(projection.buildMemberWarehouseCard({ memberNo: member, warehouse }).canExport).toBe(false); });
  it.each(["", "   ", "地址\n[會員編號]", "地址\u0000會員編號"])("invalid original address %j remains unusable", address => { expect(addressForMember(address, "RP_SYN_71")).toBeNull(); });
  it("never derives RP from unrelated fields, mutates warehouse, or applies the member number to admin template", () => {
    const member = "MY_TRUSTED_FULL_MEMBER";
    const card = projection.buildMemberWarehouseCard({ memberNo: member, warehouse });
    expect(card.values.address).toBe("合成路28號139鋪＋MY_TRUSTED_FULL_MEMBER"); expect(card.values.phone).toBe(warehouse.phone); expect(card.values.postalCode).toBe(warehouse.postalCode); expect(card.values.recipient).toBe("小跑豬+" + member);
    expect(officialWarehouseAddress(warehouse)).toContain("地址：" + warehouse.address); expect(officialWarehouseAddress(warehouse)).not.toContain(member); expect(warehouse.address).toBe("合成路28號139鋪＋會員編號");
  });
  it("replacement treats trusted member text literally, not as replacement-pattern syntax", () => { expect(addressForMember("合成路＋會員編號", "MEM_$&")).toBe("合成路＋MEM_$&"); });
});
