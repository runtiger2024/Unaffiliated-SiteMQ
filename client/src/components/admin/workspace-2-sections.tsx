import type { ReactNode } from "react";
import { AdminWorkSections } from "@/components/admin/AdminWorkspaces";

export function PackageRecordSections({
  active,
  onSelect,
  data,
  edit,
  boxes,
  photos,
  claim,
  history,
  exception,
}: {
  active: string;
  onSelect: (work: string) => void;
  data: ReactNode;
  edit: ReactNode;
  boxes: ReactNode;
  photos: ReactNode;
  claim: ReactNode;
  history: ReactNode;
  exception: ReactNode;
}) {
  return (
    <AdminWorkSections
      active={active}
      onSelect={onSelect}
      label="本件包裹工作"
      sections={[
        { id: "data", label: "包裹資料", content: data },
        { id: "edit", label: "編輯包裹", content: edit },
        { id: "boxes", label: "分箱", content: boxes },
        { id: "photos", label: "照片", content: photos },
        { id: "claim", label: "認領與計費審核", content: claim },
        { id: "history", label: "處理紀錄", content: history },
        { id: "exception", label: "異常處理", content: exception },
      ]}
    />
  );
}

export function PackageIntakeSections({
  member,
  boxes,
  photos,
}: {
  member: ReactNode;
  boxes: ReactNode;
  photos: ReactNode;
}) {
  return (
    <AdminWorkSections
      label="包裹入庫工作"
      sections={[
        { id: "member", label: "核對會員與預報", content: member },
        { id: "boxes", label: "分箱與計價", content: boxes },
        { id: "photos", label: "入庫照片", content: photos },
      ]}
    />
  );
}
