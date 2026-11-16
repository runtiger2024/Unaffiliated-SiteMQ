import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { mallAdminInputs, type MallPaymentDTO } from "@shared/mall";
import {
  paymentLabels,
  paymentReviewBlock,
  dateTime,
  money,
  errorMessage,
} from "./helpers";
import { Field, actionClass } from "./ui";

export function PaymentReview({
  payment,
  refresh,
}: {
  payment: MallPaymentDTO;
  refresh: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const mutation = trpc.mallAdmin.reviewPayment.useMutation({
    onSuccess: async () => {
      toast.success("核款結果已記錄");
      setDecision(null);
      setReason("");
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const block = paymentReviewBlock(payment);
  return (
    <Card className="min-w-0 rounded-2xl">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">
            {payment.purpose === "BASE" ? "訂單全額款項" : "附加費補款"} ·{" "}
            {money(payment.amount)}
          </CardTitle>
          <Badge
            variant={
              payment.status === "REVIEWING" ? "destructive" : "secondary"
            }
          >
            {paymentLabels[payment.status]}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {payment.proofUrl ? (
          <a
            href={payment.proofUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-xl border p-2 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img
              src={payment.proofUrl}
              alt="轉帳憑證，點選查看原圖"
              loading="lazy"
              className="h-40 max-w-full rounded-lg object-contain"
            />
            <span className="mt-2 block text-sm text-primary">
              查看原始憑證
            </span>
          </a>
        ) : (
          <p className="text-sm text-muted-foreground">尚未上傳付款憑證</p>
        )}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">帳號末五碼</dt>
            <dd>{payment.bankLastFive || "未提供"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">憑證提交時間</dt>
            <dd>{dateTime(payment.submittedAt)}</dd>
          </div>
          {payment.note && (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">客戶付款備註</dt>
              <dd className="whitespace-pre-wrap break-words">
                {payment.note}
              </dd>
            </div>
          )}
          {payment.reviewedAt && (
            <div>
              <dt className="text-muted-foreground">核款時間</dt>
              <dd>{dateTime(payment.reviewedAt)}</dd>
            </div>
          )}
          {payment.reviewReason && (
            <div>
              <dt className="text-muted-foreground">審核理由</dt>
              <dd className="whitespace-pre-wrap break-words">
                {payment.reviewReason}
              </dd>
            </div>
          )}
        </dl>
        {!block && (
          <>
            <div className="flex flex-wrap gap-3">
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
            </div>
            {decision && (
              <form
                className="space-y-4 rounded-xl border border-primary/20 p-4"
                onSubmit={event => {
                  event.preventDefault();
                  try {
                    mutation.mutate(
                      mallAdminInputs.reviewPayment.parse({
                        paymentId: payment.id,
                        approved: decision === "approve",
                        reason: reason.trim() || undefined,
                      })
                    );
                  } catch (error) {
                    toast.error(errorMessage(error));
                  }
                }}
              >
                <p className="font-medium">
                  {decision === "approve"
                    ? "確認已核對銀行實收與訂單金額"
                    : "請說明拒絕原因，供客戶重新提交"}
                </p>
                <Field
                  label={
                    decision === "approve" ? "核款說明（可選）" : "拒絕原因"
                  }
                  value={reason}
                  onChange={setReason}
                  multiline
                  required={decision === "reject"}
                  disabled={mutation.isPending}
                />
                <div className="flex flex-wrap gap-3">
                  <Button
                    type="submit"
                    className={actionClass}
                    disabled={mutation.isPending}
                  >
                    {mutation.isPending
                      ? "處理中…"
                      : decision === "approve"
                        ? "確認核准"
                        : "確認拒絕"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className={actionClass}
                    disabled={mutation.isPending}
                    onClick={() => setDecision(null)}
                  >
                    取消
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
