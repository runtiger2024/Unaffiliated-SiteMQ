import { AdminActionBar } from "@/components/admin/AdminWorkspaces";
import { useOrderWorkSafety } from "@/components/admin/workspace-12-order-safety";
import { useAutomaticReconciliation } from "@/hooks/useAutomaticReconciliation";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { mallAdminInputs, type MallPaymentDTO } from "@shared/mall";
import type { ProofReason } from "@shared/paymentProof";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import {
  createProofAttempt,
  recoverProofAttempt,
  proofConditions,
  PaymentProofHistory,
} from "../../mall/WMProof";
import { Photo } from "../../mall/components";
import { paymentLabels, paymentReviewBlock, dateTime, money } from "./helpers";
import { Field, actionClass } from "./ui";
export function PaymentReview({
  payment,
  refresh,
  campaign = false,
}: {
  payment: MallPaymentDTO;
  refresh: () => Promise<void>;
  campaign?: boolean;
}) {
  const scope = getWebSession();
  const [recovered] = useState(() =>
    recoverProofAttempt(payment, "mall_review", scope)
  );
  const client = trpc.useUtils().client;
  const [checking, setChecking] = useState(false);
  const [bankReference, setBankReference] = useState("");
  const [reason, setReason] = useState("");
  const [reasonCode, setReasonCode] = useState<ProofReason>("UNREADABLE");
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const [message, setMessage] = useState(
    recovered.blocked
      ? "原操作查詢紀錄無法讀取，已保留鎖定；請只查看原付款紀錄。"
      : ""
  );
  const [unknown, setUnknown] = useState(
    !!recovered.attempt || recovered.blocked
  );
  const [complete, setComplete] = useState(false);
  const lock = useRef(false);
  const attempt = useRef<ReturnType<typeof createProofAttempt> | null>(
    recovered.attempt
  );
  useEffect(() => () => attempt.current?.invalidate(), []);
  const mutation = trpc.mallAdmin.reviewPayment.useMutation();
  let block = paymentReviewBlock(payment);
  try {
    proofConditions(payment);
  } catch {
    block = "請重新取得付款資料後再核對";
  }
  const submit = async () => {
    if (
      lock.current ||
      mutation.isPending ||
      unknown ||
      complete ||
      !decision ||
      block ||
      !isCurrentWebSession(scope)
    )
      return;
    if (
      decision === "approve" &&
      campaign &&
      payment.purpose === "BASE" &&
      !bankReference.trim()
    ) {
      setMessage("活動BASE全額人工核款須銀行核對reference");
      return;
    }
    if (decision === "reject" && !reason.trim()) {
      setMessage("請填寫公開拒絕原因與說明");
      return;
    }
    lock.current = true;
    try {
      const controller = createProofAttempt(
        payment,
        scope,
        crypto.randomUUID(),
        decision === "approve" ? "APPROVED" : "REJECTED"
      );
      attempt.current = controller;
      const result = await controller.dispatch((operationKey, expected) =>
        mutation.mutateAsync(
          mallAdminInputs.reviewPayment.parse({
            paymentId: payment.id,
            approved: decision === "approve",
            ...(decision === "approve" && campaign && payment.purpose === "BASE"
              ? { bankEvidenceReference: bankReference.trim() }
              : {}),
            ...expected,
            operationKey,
            ...(decision === "reject"
              ? {
                  reasonCode,
                  customerReason: reason.trim(),
                  reason: reason.trim(),
                }
              : { reason: reason.trim() || undefined }),
          })
        )
      );
      if (!isCurrentWebSession(scope)) return;
      if (!result) {
        setUnknown(true);
        setMessage("尚未確認本次核款結果，只查看原付款紀錄，勿重複處理。");
        return;
      }
      setComplete(true);
      setDecision(null);
      setReason("");
      setMessage(
        result.status === "APPROVED" ? "核款結果已記錄" : "憑證退回已記錄"
      );
      toast.success("核款處理已記錄");
      try {
        await refresh();
      } catch {
        setMessage("核款處理已記錄，訂單資料暫時無法更新；請只重讀紀錄。");
      }
    } catch {
      if (isCurrentWebSession(scope)) {
        setUnknown(true);
        setMessage("尚未確認處理結果，請只查看原紀錄。");
      }
    } finally {
      lock.current = false;
    }
  };
  const originalSubject = useRef(payment.id);
  const alive = useRef(true);
  const subject = useRef(payment.id);
  subject.current = payment.id;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const currentProof = () =>
    alive.current &&
    originalSubject.current === payment.id &&
    subject.current === payment.id &&
    isCurrentWebSession(scope);
  const confirmOriginal = async () => {
    if (lock.current || !attempt.current || !currentProof()) return;
    lock.current = true;
    setChecking(true);
    try {
      const own = attempt.current;
      await own.confirm(input => client.mallAdmin.reviewReceipt.query(input));
      if (!currentProof() || attempt.current !== own) return;
      if (own.state === "succeeded") {
        setUnknown(false);
        setComplete(true);
        setDecision(null);
        setReason("");
        setMessage(
          own.action === "APPROVED"
            ? "本次原核款紀錄已確認，不代表發票已完成。"
            : "本次原退回紀錄已確認。"
        );
        try {
          await refresh();
        } catch {
          setMessage(old => old + " 訂單資料暫時無法更新，請只重讀。");
        }
      } else setMessage("尚未確認本次核款結果；查無不代表未送出，勿重複處理。");
    } finally {
      lock.current = false;
      if (currentProof()) setChecking(false);
    }
  };
  useAutomaticReconciliation(
    unknown,
    attempt.current,
    confirmOriginal,
    checking
  );
  useOrderWorkSafety(
    !complete && (!!decision || !!reason.trim() || !!bankReference.trim()),
    mutation.isPending || checking || unknown
  );
  return (
    <Card className="min-w-0 rounded-2xl">
      <CardHeader>
        <CardTitle className="text-base">
          {payment.purpose === "BASE" ? "訂單全額款項" : "附加費補款"}・
          {money(payment.amount)}
        </CardTitle>
        <Badge
          variant={payment.status === "REVIEWING" ? "destructive" : "secondary"}
        >
          {paymentLabels[payment.status]}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {payment.proofUrl ? (
          <a href={payment.proofUrl} target="_blank" rel="noopener noreferrer">
            <Photo
              interactive={false}
              tier="preview"
              url={payment.proofUrl}
              alt="轉帳憑證"
              className="h-40 rounded"
            />
            查看原始憑證
          </a>
        ) : (
          <p>尚未上傳付款憑證</p>
        )}
        <dl className="space-y-2 text-sm">
          <div>帳號末五碼：{payment.bankLastFive || "未提供"}</div>
          <div>憑證提交時間：{dateTime(payment.submittedAt)}</div>
          <div>核款時間：{dateTime(payment.reviewedAt)}</div>
          {payment.note && <div>客戶付款備註：{payment.note}</div>}
        </dl>
        <PaymentProofHistory payment={payment} />
        {block && <p>{block}</p>}
        {!block && !unknown && !complete && (
          <>
            <AdminActionBar>
              <Button
                className={actionClass}
                disabled={mutation.isPending}
                onClick={() => setDecision("approve")}
              >
                核准款項
              </Button>
              <Button
                variant="outline"
                className={actionClass}
                disabled={mutation.isPending}
                onClick={() => setDecision("reject")}
              >
                拒絕／退回憑證
              </Button>
            </AdminActionBar>
            {decision && (
              <form
                className="space-y-3 rounded border p-4"
                onSubmit={e => {
                  e.preventDefault();
                  void submit();
                }}
              >
                <p>
                  {decision === "approve"
                    ? "二次確認：已核對銀行實收、付款識別與金額"
                    : "公開退回原因；不取消已付款業務或新增退款"}
                </p>
                {decision === "reject" && (
                  <label>
                    拒絕原因分類
                    <select
                      aria-label="拒絕原因分類"
                      value={reasonCode}
                      onChange={e =>
                        setReasonCode(e.target.value as ProofReason)
                      }
                      disabled={mutation.isPending}
                    >
                      <option value="UNREADABLE">憑證無法辨識</option>
                      <option value="DETAIL_MISMATCH">轉帳資料不符</option>
                      <option value="OTHER">其他需補充事項</option>
                    </select>
                  </label>
                )}
                {decision === "approve" &&
                  campaign &&
                  payment.purpose === "BASE" && (
                    <Field
                      label="銀行實收核對reference（活動BASE必填）"
                      value={bankReference}
                      onChange={setBankReference}
                      required
                      disabled={mutation.isPending}
                    />
                  )}
                <Field
                  label={
                    decision === "reject" ? "公開拒絕說明" : "核款說明（可選）"
                  }
                  value={reason}
                  onChange={setReason}
                  multiline
                  required={decision === "reject"}
                  disabled={mutation.isPending}
                />
                <AdminActionBar>
                  <Button
                    type="submit"
                    disabled={mutation.isPending}
                    className={actionClass}
                  >
                    {decision === "approve" ? "確認核准" : "確認拒絕"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={mutation.isPending}
                    onClick={() => setDecision(null)}
                  >
                    取消
                  </Button>
                </AdminActionBar>
              </form>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
        {unknown && (
          <p role="status" aria-busy={checking}>
            {checking
              ? "正在自動查核原核款。"
              : "原核款結果仍待確認；請查看原付款紀錄，勿重複處理。"}
          </p>
        )}
        <Button
          variant="outline"
          onClick={() => {
            if (isCurrentWebSession(scope))
              void refresh().catch(() => {
                if (isCurrentWebSession(scope))
                  setMessage("付款紀錄暫時無法更新，請只重新讀取。");
              });
          }}
        >
          查看原付款紀錄
        </Button>
      </CardContent>
    </Card>
  );
}
