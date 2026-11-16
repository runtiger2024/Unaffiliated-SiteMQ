import { getUserById, listMemberLevels } from "../db";

export type MemberSummary = {
  levelCode: string | null;
  levelName: string | null;
  levelState: "assigned" | "default" | "unknown";
  color: string | null;
};

export function selectMemberSummary(
  level: unknown,
  levels: ReadonlyArray<{ code: string; name: string; color: string | null }>,
): MemberSummary {
  const code = typeof level === "string" ? level.trim() : "";
  if (!code || code === "NORMAL") {
    return { levelCode: "NORMAL", levelName: "一般會員", levelState: "default", color: null };
  }
  const assigned = levels.find(row => row.code === code);
  if (!assigned || !assigned.name.trim()) {
    return { levelCode: code, levelName: null, levelState: "unknown", color: null };
  }
  const color = assigned.color && /^#[0-9a-f]{6}$/i.test(assigned.color) ? assigned.color : null;
  return { levelCode: code, levelName: assigned.name.trim(), levelState: "assigned", color };
}

export async function getMemberSummary(userId: number): Promise<MemberSummary> {
  const user = await getUserById(userId);
  if (!user) return { levelCode: null, levelName: null, levelState: "unknown", color: null };
  // An inactive tier can still be attached to a historical member. Do not
  // silently downgrade that member just because the tier is no longer offered.
  const code = user.level;
  if (!code || code === "NORMAL") return selectMemberSummary(code, []);
  const levels = await listMemberLevels(true);
  return selectMemberSummary(code, levels);
}
