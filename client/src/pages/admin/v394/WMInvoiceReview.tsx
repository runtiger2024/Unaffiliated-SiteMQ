import { AdminActionBar } from "@/components/admin/AdminWorkspaces";
import { useOrderWorkSafety } from "@/components/admin/workspace-12-order-safety";
import { UiText } from "@/components/UiText";
import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { RecoverableSection } from "@/components/RecoverableSection";
import { failureKind } from "@/lib/operationFeedback";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { useWMRead } from "../../mall/useWMRead";
export function WMInvoiceReview({
  invoiceId,
  orderId,
  onUpdated,
  reading = false,
}: {
  invoiceId: number;
  orderId: number;
  onUpdated: () => Promise<unknown>;
  reading?: boolean;
}) {
  const [savedReason, setSavedReason] = useState("");
  const client = trpc.useUtils().client;
  const scope = getWebSession();
  const read = useWMRead(JSON.stringify(["invoice-review", invoiceId]), () =>
    client.admin.invoices.review.query({ invoiceId })
  );
  const [reason, setReason] = useState("");
  const [ack, setAck] = useState(false);
  const [decision, setDecision] = useState<"CONFIRMED" | "HANDOFF">("HANDOFF");
  const [message, setMessage] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [resend, setResend] = useState(false);
  const lock = useRef(false);
  const record = trpc.admin.invoices.recordReview.useMutation();
  const retry = trpc.admin.invoices.retryMallSameKey.useMutation();
  const submit = async (retryOriginal = false) => {
    const data = read.data;
    if (
      reading ||
      lock.current ||
      unknown ||
      !data ||
      !ack ||
      !reason.trim() ||
      !isCurrentWebSession(scope)
    )
      return;
    if (
      retryOriginal &&
      (!["NOT_SENT", "REJECTED"].includes(data.originalIntentState ?? "") ||
        !data.expectedOrderRevision ||
        !data.expectedIntentRevision ||
        data.invoiceNumber ||
        data.differences.length)
    )
      return;
    lock.current = true;
    try {
      const result = retryOriginal
        ? await retry.mutateAsync({
            orderId,
            expectedRevision: data.expectedOrderRevision!,
            expectedIntentRevision: data.expectedIntentRevision!,
            reason: reason.trim(),
          })
        : await record.mutateAsync({
            invoiceId,
            operationKey: crypto.randomUUID(),
            expectedUpdatedAt: data.expectedUpdatedAt,
            reviewDigest: data.reviewDigest,
            expectedReviewRevision: data.expectedReviewRevision,
            expectedOrderRevision: data.expectedOrderRevision,
            expectedIntentRevision: data.expectedIntentRevision,
            decision,
            acknowledged: true,
            reason: reason.trim(),
          });
      if (!isCurrentWebSession(scope)) return;
      if (retryOriginal) {
        setMessage(
          result.status === "ISSUED" && result.invoiceNumber
            ? `原發票已配號：${result.invoiceNumber}`
            : "狀態已更新，發票結果仍待確認；不可盲目重送。"
        );
      } else {
        if (
          !("success" in result) ||
          result.success !== true ||
          !("invoiceId" in result) ||
          result.invoiceId !== invoiceId ||
          !("operation" in result) ||
          !["APPLIED", "REPLAYED"].includes(result.operation.outcome)
        )
          throw new Error("核對回執未確認");
        setMessage("核對／交接紀錄已追加，不代表開票或變更付款。");
      }
      setSavedReason(reason);
      setAck(false);
      setResend(false);
      try {
        const values = await Promise.all([read.reload(), onUpdated()]);
        if (values[0] === null) throw new Error("讀取未完成");
      } catch {
        if (isCurrentWebSession(scope))
          setMessage(old => old + " 資料暫時無法更新，請只重讀。");
      }
    } catch {
      if (isCurrentWebSession(scope)) {
        setUnknown(true);
        setMessage("尚未確認本次結果，只重新核對原發票資料，不重送或換識別。");
      }
    } finally {
      lock.current = false;
    }
  };
  useOrderWorkSafety(
    ack || resend || reason !== savedReason,
    record.isPending || retry.isPending || unknown
  );
  return (
    <section
      aria-label="原發票資料核對"
      className="space-y-3 rounded border p-4"
    >
      <h3 className="font-semibold">原發票資料核對</h3>
      <Button
        variant="outline"
        disabled={read.pending}
        onClick={() => {
          if (isCurrentWebSession(scope)) void read.reload();
        }}
      >
        重新核對原發票資料
      </Button>
      <RecoverableSection
        phase={read.data ? "refresh" : "initial"}
        hasConfirmedData={!!read.data}
        failureKind={read.error ? failureKind(read.error) : null}
        pending={read.pending}
        onRetryRead={() => read.reload()}
        resetKey={read.key}
      >
        {read.data && (
          <>
            <p>
              原號碼：{read.data.invoiceNumber ?? "尚未確認配號"}
              ・核對不代表已開票
            </p>
            <dl>
              <div>
                原統編：
                {String(read.data.originalFace.buyerIdentifier ?? "未提供")}
              </div>
              <div>
                原買方抬頭：
                {String(read.data.originalFace.buyerName ?? "未提供")}
              </div>
              <div>
                含稅金額：
                {String(read.data.originalFace.totalAmount ?? "待核對")}
              </div>
              <div>
                未稅／稅額：
                {String(read.data.originalFace.salesAmount ?? "未知")}／
                {String(read.data.originalFace.taxAmount ?? "未知")}
              </div>
            </dl>
            {read.data.originalFace.items.map((item, i) => (
              <p key={i}>
                {item.description ?? "未提供品名"}・{item.quantity ?? "未知"} ×{" "}
                {String(item.unitPrice ?? "未知")}／
                {String(item.amount ?? "未知")}
              </p>
            ))}
            {read.data.paymentBasis.map((payment, i) => (
              <p key={i}>
                付款識別 {String(payment.business)}:{String(payment.id)}・
                {String(payment.purpose ?? "物流付款")}・
                {String(payment.amount ?? "未知")}・核准依據{" "}
                {payment.approved === true ? "已確認" : "待核對"}
              </p>
            ))}
            {read.data.differences.map((difference, i) => (
              <p key={i}>{difference}</p>
            ))}
            <p>
              <UiText
                id="copy.e1ddd5890488cd091040"
                fallback={"歷史未完整記錄，不能還原缺失的派送結果。"}
              />
            </p>
            {!read.data.invoiceNumber && (
              <>
                <label>
                  核對動作
                  <select
                    aria-label="核對動作"
                    value={decision}
                    onChange={e =>
                      setDecision(e.target.value as "HANDOFF" | "CONFIRMED")
                    }
                    disabled={
                      reading || unknown || record.isPending || retry.isPending
                    }
                  >
                    <option value="HANDOFF">資料需交接</option>
                    {read.data.allowedActions.includes("CONFIRMED") && (
                      <option value="CONFIRMED">核對一致</option>
                    )}
                  </select>
                </label>
                <label>
                  核對／交接原因
                  <textarea
                    aria-label="核對／交接原因"
                    maxLength={500}
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    disabled={
                      reading || unknown || record.isPending || retry.isPending
                    }
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={ack}
                    onChange={e => setAck(e.target.checked)}
                    disabled={
                      reading || unknown || record.isPending || retry.isPending
                    }
                  />
                  <UiText
                    id="copy.5a21ce4cbf4c0e28f37b"
                    fallback={"已核對原票面與實際核款依據，確認以上原因"}
                  />
                </label>
                <AdminActionBar>
                  <Button
                    disabled={
                      reading ||
                      unknown ||
                      !ack ||
                      !reason.trim() ||
                      record.isPending ||
                      retry.isPending
                    }
                    onClick={() => void submit()}
                  >
                    追加核對／交接紀錄
                  </Button>
                </AdminActionBar>
                {["NOT_SENT", "REJECTED"].includes(
                  read.data.originalIntentState ?? ""
                ) &&
                  read.data.expectedOrderRevision &&
                  read.data.expectedIntentRevision &&
                  read.data.differences.length === 0 && (
                    <>
                      <Button
                        variant="outline"
                        disabled={reading || unknown || !ack || !reason.trim()}
                        onClick={() => setResend(true)}
                      >
                        核對後重送原發票申請
                      </Button>
                      {resend && (
                        <div role="group" aria-label="二次確認原發票重送">
                          <p>
                            只使用原商家、原識別與原內容；不改票面，不建立第二張。
                          </p>
                          <Button
                            disabled={reading || unknown || retry.isPending}
                            onClick={() => void submit(true)}
                          >
                            確認同筆受控重送
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => setResend(false)}
                          >
                            返回核對
                          </Button>
                        </div>
                      )}
                    </>
                  )}
              </>
            )}
          </>
        )}
      </RecoverableSection>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
