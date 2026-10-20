export type AdminShipmentOwnerSource = {
  userId?: number | null;
  memberNo?: string | null;
  userMemberNo?: string | null;
  name?: string | null;
  userName?: string | null;
  email?: string | null;
  userEmail?: string | null;
};

export type AdminShipmentOwner = {
  userId: number | null;
  memberNo: string | null;
  name: string | null;
  email: string | null;
};

const asNonEmptyText = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized || null;
};

/**
 * 管理端集運單的下單會員資料契約。
 *
 * 集運單的收件人可以是家人、公司或客戶，因此必須以 shipments.userId
 * 對應的會員資料為準，絕不能從 recipientName 推測下單人。
 * 同時保留既有 userMemberNo/userName/userEmail 欄位，避免 Android 管理端
 * 與舊版管理畫面讀取不同別名時顯示空白。
 */
export function toAdminShipmentOwner(source: AdminShipmentOwnerSource) {
  const memberNo = asNonEmptyText(source.memberNo) ?? asNonEmptyText(source.userMemberNo);
  const name = asNonEmptyText(source.name) ?? asNonEmptyText(source.userName);
  const email = asNonEmptyText(source.email) ?? asNonEmptyText(source.userEmail);
  const userId = typeof source.userId === "number" && Number.isSafeInteger(source.userId) && source.userId > 0
    ? source.userId
    : null;

  const orderOwner: AdminShipmentOwner = { userId, memberNo, name, email };
  return {
    orderOwner,
    // Canonical and backwards-compatible aliases for all management surfaces.
    memberNo,
    userMemberNo: memberNo,
    userName: name,
    userEmail: email,
  };
}
