import { UiText } from "@/components/UiText";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  AdminActionBar,
  AdminRecordShell,
  AdminRuleHelp,
  AdminWorkSections,
} from "@/components/admin/AdminWorkspaces";
import {
  coinReviewDue,
  coinReviewDueLabel,
  coinReviewEvidenceValid,
  type CoinReviewTask,
} from "@/lib/coinAdminReview";
import { coinStatusLabel } from "@/lib/coinAdminForms";
import { taiwanDateTime } from "@/lib/adminPolicyControls";
import { coinPromotionActivityTitle } from "@shared/coinPromotionActivities";

type Action = "APPROVE" | "REJECT" | "VERIFY" | "STOP";
export function CoinReviewWorkspace({
  rows,
  selected,
  evidence,
  onSelect,
  onEvidence,
  onReview,
  onReload,
  disabled,
  unavailable,
  busy,
  activities,
  children,
}: {
  rows: CoinReviewTask[];
  selected: CoinReviewTask | null;
  evidence: string;
  onSelect: (row: CoinReviewTask | null) => void;
  onEvidence: (value: string) => void;
  onReload: () => void;
  onReview: (row: CoinReviewTask, action: Action) => void;
  disabled: boolean;
  unavailable: boolean;
  busy: boolean;
  activities?: Parameters<typeof coinPromotionActivityTitle>[1];
  children?: React.ReactNode;
}) {
  const row = selected;
  const locked = disabled || unavailable || !coinReviewEvidenceValid(evidence);
  const actions = row ? (
    <AdminActionBar
      status={
        unavailable
          ? "申請資料尚未確認，請重新讀取後再核實。"
          : "僅處理目前選定的申請；每次送出仍重新核對原申請。"
      }
    >
      {row.status === "PENDING" && (
        <>
          <Button disabled={locked} onClick={() => onReview(row, "APPROVE")}>
            核實通過／發首期
          </Button>
          <Button
            variant="outline"
            disabled={locked}
            onClick={() => onReview(row, "REJECT")}
          >
            審核未通過
          </Button>
        </>
      )}
      {row.status === "ACTIVE" && (
        <>
          <Button
            disabled={locked || !coinReviewDue(row)}
            onClick={() => onReview(row, "VERIFY")}
          >
            本期重新核實並發放
          </Button>
          <Button
            variant="outline"
            disabled={locked}
            onClick={() => onReview(row, "STOP")}
          >
            已刪文／停止後續
          </Button>
        </>
      )}
      {!["PENDING", "ACTIVE"].includes(row.status) && (
        <p className="text-sm">本案僅供查閱，沒有待處理動作。</p>
      )}
    </AdminActionBar>
  ) : null;
  return (
    <div className="space-y-4">
      <div hidden={!!row} inert={row ? true : undefined} className="space-y-3">
        {children}
        {rows.map(item => (
          <section key={item.id} className="rounded-xl border p-4 space-y-2">
            <h3 className="font-semibold">
              {coinPromotionActivityTitle(item.activityId, activities)} ·{" "}
              {coinStatusLabel(item.status)}
            </h3>
            <p className="text-sm">
              申請會員：{item.memberNo?.trim() || "會員編號未設定"} ·{" "}
              {item.memberName?.trim() || "會員姓名未設定"}（帳號 #{item.userId}
              ）
            </p>
            <p className="text-sm break-all">申請編號：{item.id}</p>
            <Button
              variant="outline"
              disabled={busy || unavailable}
              onClick={() => onSelect(item)}
            >
              查看並核對申請
            </Button>
          </section>
        ))}
      </div>
      {row && (
        <AdminRecordShell
          title={coinPromotionActivityTitle(row.activityId, activities)}
          summary={
            <>
              <p>
                申請會員：{row.memberNo?.trim() || "會員編號未設定"} ·{" "}
                {row.memberName?.trim() || "會員姓名未設定"}（帳號 #{row.userId}
                ）
              </p>
              <p>
                申請編號：{row.id} · {coinStatusLabel(row.status)}
              </p>
            </>
          }
          onBack={() => onSelect(null)}
          dirty={!!evidence.trim()}
          blocked={busy}
        >
          <Button variant="outline" disabled={busy} onClick={onReload}>
            重新讀取本案
          </Button>
          <AdminWorkSections
            initial="evidence"
            label="選擇本案核對內容"
            disabled={busy}
            sections={[
              {
                id: "evidence",
                label: "作品證據與當前核對",
                content: (
                  <div className="space-y-3">
                    {row.activityId === "ambassador_launch" && (
                      <p className="text-sm">
                        專屬口令：{row.phrase ?? "—"} · 文章字數：
                        {row.wordCount ?? "—"} · 影片秒數：
                        {row.durationSeconds ?? "—"}
                      </p>
                    )}
                    {row.url && (
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline text-sm break-all"
                      >
                        人工開啟核實原貼文
                      </a>
                    )}
                    <p className="whitespace-pre-wrap text-sm">
                      {row.evidence}
                    </p>
                    <label
                      className="block text-sm font-medium"
                      htmlFor={`coin-evidence-${row.id}`}
                    >
                      <UiText
                        id="copy.24d793b2245c94a39fab"
                        fallback="管理核實證據／理由（所有核實必填）"
                      />
                    </label>
                    <Textarea
                      id={`coin-evidence-${row.id}`}
                      value={evidence}
                      maxLength={4000}
                      disabled={disabled}
                      onChange={event => onEvidence(event.target.value)}
                      placeholder="請記錄人工查驗時間、內容與證據"
                    />
                    {!coinReviewEvidenceValid(evidence) && (
                      <p className="text-sm">
                        核實證據／理由須為 3 至 4,000 字。
                      </p>
                    )}
                  </div>
                ),
              },
              {
                id: "history",
                label: "已發期次與核實紀錄",
                content: (
                  <div className="space-y-3">
                    <p className="text-sm whitespace-pre-wrap">
                      上次管理核實：{row.verificationEvidence || "未記錄"}
                    </p>
                    <p>
                      已發 {row.periodsPaid}/{row.periods} 期 · 下期{" "}
                      {row.nextDueAt
                        ? taiwanDateTime(row.nextDueAt).replace("T", " ")
                        : "—"}
                      （台灣時間） · {coinReviewDueLabel(row)}
                    </p>
                  </div>
                ),
              },
            ]}
          />
          {actions}
          <AdminRuleHelp title="核實與發放規則">
            {row.activityId === "ambassador_launch"
              ? "申請提交本身不發幣。本人原創作品須有公開網址，文章至少 500 字或影片至少 180 秒，人工核實後才發首發 10,000 幣。"
              : "Threads 每期 1,000 幣，共 3 期；小紅書每期 1,000 幣，共 6 期。每月重新人工核實有效才發一期，刪文僅停止後續，不追扣已發。"}
          </AdminRuleHelp>
        </AdminRecordShell>
      )}
    </div>
  );
}
