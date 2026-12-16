import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  AdminRecordShell,
  AdminRuleHelp,
  AdminWorkSections,
} from "./AdminWorkspaces";

export type IntakeWorkStep = "verify" | "details" | "confirm";
export function intakeDraftChanged(
  current: {
    remark?: string;
    shelf?: string;
    productName?: string;
    quantity?: number;
    photo?: unknown;
    member?: unknown;
    memberSearch?: string;
    ownerReason?: string;
    billingCategory?: string;
    boxesChanged?: boolean;
  },
  original: { remark?: string | null; shelf?: string | null } = {}
): boolean {
  return (
    (current.remark ?? "") !== (original.remark ?? "") ||
    (current.shelf ?? "") !== (original.shelf ?? "") ||
    !!current.productName ||
    (current.quantity !== undefined && current.quantity !== 1) ||
    !!current.photo ||
    !!current.member ||
    !!current.memberSearch ||
    !!current.ownerReason ||
    !!current.billingCategory ||
    !!current.boxesChanged
  );
}

export function WarehouseIntakeRecord({
  title,
  summary,
  verify,
  details,
  confirmation,
  action,
  feedback,
  dirty = false,
  blocked = false,
  onBack,
  backLabel = "返回入庫查詢",
}: {
  title: ReactNode;
  summary: ReactNode;
  verify: ReactNode;
  details: ReactNode;
  confirmation: ReactNode;
  action: ReactNode;
  feedback?: ReactNode;
  dirty?: boolean;
  blocked?: boolean;
  onBack: () => void;
  backLabel?: string;
}) {
  const [step, setStep] = useState<IntakeWorkStep>("verify");
  return (
    <AdminRecordShell
      title={title}
      summary={summary}
      onBack={onBack}
      backLabel={backLabel}
      dirty={dirty}
      blocked={blocked}
      actions={
        <>
          {step === "verify" ? (
            <Button
              type="button"
              disabled={blocked}
              onClick={() => setStep("details")}
            >
              下一步：照片、分箱與貨架
            </Button>
          ) : step === "details" ? (
            <Button
              type="button"
              disabled={blocked}
              onClick={() => setStep("confirm")}
            >
              下一步：確認本件資料
            </Button>
          ) : (
            action
          )}
          {step !== "verify" && (
            <Button
              type="button"
              variant="outline"
              disabled={blocked}
              onClick={() => setStep(step === "confirm" ? "details" : "verify")}
            >
              上一步
            </Button>
          )}
        </>
      }
    >
      {feedback}
      <AdminWorkSections
        label="本件入庫工作"
        active={step}
        onSelect={id => setStep(id as IntakeWorkStep)}
        disabled={blocked}
        sections={[
          { id: "verify", label: "1 核對單號與會員", content: verify },
          { id: "details", label: "2 照片、分箱與貨架", content: details },
          { id: "confirm", label: "3 確認本件資料", content: confirmation },
        ]}
      />
      <AdminRuleHelp title="到貨入庫核對說明">
        辨識或查到單號不代表入庫成功。請核對實物、會員與作業倉，再確認本件資料；設備辨識照片不是到貨證據。結果待確認時請查原包裹紀錄，不可重送。未預報件只登記待認領，仍沿原認領審核流程處理。
      </AdminRuleHelp>
    </AdminRecordShell>
  );
}
