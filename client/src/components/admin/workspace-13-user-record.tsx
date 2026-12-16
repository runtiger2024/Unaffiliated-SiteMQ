import { type ReactNode } from "react";
import { AdminRecordShell, AdminWorkSections } from "./AdminWorkspaces";

export type UserWork = "basic" | "level" | "roles";
export type UserDraft = {
  name: string;
  phone: string;
  role: string;
  level: string;
  isActive: boolean;
};

export function userDraftFromRecord(user: Partial<UserDraft>): UserDraft {
  return {
    name: user.name ?? "",
    phone: user.phone ?? "",
    role: user.role ?? "user",
    level: user.level ?? "",
    isActive: user.isActive !== false,
  };
}

export function userDraftIsDirty(
  record: Partial<UserDraft> | null,
  draft: UserDraft
) {
  if (!record) return false;
  const saved = userDraftFromRecord(record);
  return (Object.keys(saved) as (keyof UserDraft)[]).some(
    key => saved[key] !== draft[key]
  );
}

export function userUpdatePayload(
  record: { id: number; role: string },
  draft: UserDraft
) {
  return {
    id: record.id,
    name: draft.name || undefined,
    phone: draft.phone || undefined,
    role:
      draft.role !== record.role ? (draft.role as "user" | "admin") : undefined,
    level: draft.level || undefined,
    isActive: draft.isActive,
  };
}

export function warehouseAccountValidity(input: {
  account: string;
  mode: "new" | "reuse";
  memberNo: string;
  selected: { id: number; memberNo: string } | null;
  ids: number[];
  scopes: { id: number; isActive: boolean }[] | undefined;
  loading: boolean;
  error: boolean;
}) {
  return {
    normalizedAccount: input.account.trim().toLowerCase(),
    validAccount: /^[a-z][a-z0-9_-]{2,63}$/.test(
      input.account.trim().toLowerCase()
    ),
    validScope:
      !input.loading &&
      !input.error &&
      input.ids.length > 0 &&
      input.ids.length <= 50 &&
      input.ids.every(id => input.scopes?.some(w => w.id === id && w.isActive)),
    validIdentity:
      input.mode === "new" ||
      (!!input.selected &&
        input.selected.memberNo === input.memberNo.trim().toUpperCase()),
  };
}

export function UserRecordWorkspace({
  title,
  summary,
  active,
  onSelect,
  onBack,
  dirty,
  blocked,
  basic,
  level,
  roles,
  actions,
}: {
  title: ReactNode;
  summary: ReactNode;
  active: UserWork;
  onSelect: (work: UserWork) => void;
  onBack: () => void;
  dirty: boolean;
  blocked: boolean;
  basic: ReactNode;
  level: ReactNode;
  roles: ReactNode;
  actions: ReactNode;
}) {
  return (
    <AdminRecordShell
      title={title}
      summary={summary}
      onBack={onBack}
      dirty={dirty}
      blocked={blocked}
      backLabel="返回會員清單"
    >
      <AdminWorkSections
        active={active}
        onSelect={work => onSelect(work as UserWork)}
        label="選擇會員工作"
        sections={[
          { id: "basic", label: "會員資料", content: basic },
          { id: "level", label: "會員權益", content: level },
          { id: "roles", label: "帳號與權限", content: roles },
        ]}
      />
      {actions}
    </AdminRecordShell>
  );
}
