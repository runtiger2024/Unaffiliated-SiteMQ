import { AdminActionBar } from "@/components/admin/AdminWorkspaces";
import { useOrderWorkSafety } from "@/components/admin/workspace-12-order-safety";
import { UiText } from "@/components/UiText";
import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { MallAdminOrderDTO, MallReturnDTO } from "@shared/mall";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
const labels: Record<string, string> = {
  REQUESTED: "待審核",
  APPROVED: "已核准／待退回商品",
  RECEIVED: "商品已全部實收",
  REJECTED: "已駁回",
  REFUNDED: "退款已完成",
};
export function MallReturnWorkflow({
  order,
  refresh,
  reviewAllowed = false,
}: {
  order: MallAdminOrderDTO;
  refresh: () => Promise<void>;
  reviewAllowed?: boolean;
}) {
  const scope = useRef(getWebSession()).current;
  if (!isCurrentWebSession(scope)) return null;
  return (
    <section className="space-y-4" aria-label="退貨申請管理">
      <h3 className="text-lg font-semibold">退貨申請與實收</h3>
      <p>
        <UiText
          id="copy.cdd2606e491661df392c"
          fallback={
            "核准不等於已退款。已出貨商品須逐件實收，發票須 NONE 或有原商家確認整張作廢證據；部分退款、多付款及活動商品仍按原限制。"
          }
        />
      </p>
      {!order.returns.length && <p>本單尚無退貨申請。</p>}
      {order.returns.map(r => (
        <ReturnReview
          key={r.id}
          order={order}
          request={r}
          refresh={refresh}
          reviewAllowed={reviewAllowed}
        />
      ))}
    </section>
  );
}
function ReturnReview({
  order,
  request: r,
  refresh,
  reviewAllowed,
}: {
  order: MallAdminOrderDTO;
  request: MallReturnDTO;
  refresh: () => Promise<void>;
  reviewAllowed: boolean;
}) {
  const [saved, setSaved] = useState(false);
  const [reason, setReason] = useState("");
  const [received, setReceived] = useState<number[]>([]);
  const [message, setMessage] = useState("");
  const [unknown, setUnknown] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false),
    scope = useRef(getWebSession()).current;
  const client = trpc.useUtils().client;
  async function review(approved: boolean) {
    if (
      !reviewAllowed ||
      r.orderId !== order.id ||
      lock.current ||
      busy ||
      unknown ||
      !reason.trim() ||
      !isCurrentWebSession(scope)
    )
      return;
    if (
      !window.confirm(
        approved
          ? "核准退貨並登記勾選的真實收件？此操作不代表退款完成。"
          : "確認駁回此退貨申請？"
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    // MallReturnDTO has no owner field: the original order/return identity is checked here;
    // the authenticated backend remains responsible for the locked order's owner guard.
    try {
      const result = await client.mallAdmin.reviewReturn.mutate({
        returnId: r.id,
        approved,
        reason: reason.trim(),
        ...(approved && received.length ? { receivedItemIds: received } : {}),
      });
      if (!isCurrentWebSession(scope)) return;
      if (
        result.id !== r.id ||
        result.orderId !== r.orderId ||
        result.orderId !== order.id ||
        !(approved
          ? ["APPROVED", "RECEIVED"].includes(result.status)
          : result.status === "REJECTED")
      )
        throw Error("退貨審核回覆未完成核對");
      setSaved(true);
      setMessage(
        approved
          ? "退貨核准已確認，請依原付款查核／派送退款。"
          : "退貨駁回已確認。"
      );
      await refresh();
    } catch {
      if (isCurrentWebSession(scope)) {
        setUnknown(true);
        setMessage("尚未確認審核結果；只重新讀取原申請，不重複送出。");
      }
    } finally {
      lock.current = false;
      if (isCurrentWebSession(scope)) setBusy(false);
    }
  }
  useOrderWorkSafety(
    !saved && (!!reason.trim() || received.length > 0),
    busy || unknown
  );
  if (!isCurrentWebSession(scope)) return null;
  const reviewable =
    reviewAllowed &&
    r.orderId === order.id &&
    order.status === "RETURN_REQUESTED" &&
    ["REQUESTED", "APPROVED", "RECEIVED"].includes(r.status);
  return (
    <div className="space-y-3 rounded-xl border p-4">
      <h4>
        申請 #{r.id}｜{labels[r.status] ?? r.status}
      </h4>
      <p className="whitespace-pre-wrap">客戶原因：{r.reason}</p>
      {r.reviewReason && <p>審核說明：{r.reviewReason}</p>}
      {r.refundedAmount && (
        <p>
          退款紀錄：{r.bankReference}｜{r.refundedAt}
        </p>
      )}
      {!reviewAllowed && (
        <p>退貨審核須目前有效的商城訂單管理權限；請重新讀取權限與原訂單。</p>
      )}
      {reviewable && (
        <>
          <label>
            審核／實收說明
            <Textarea
              value={reason}
              maxLength={2000}
              onChange={e => {
                setSaved(false);
                setReason(e.target.value);
              }}
              disabled={busy || unknown}
            />
          </label>
          <fieldset disabled={busy || unknown}>
            <legend>
              <UiText
                id="copy.4f1ce8337a1d5e022ef4"
                fallback={"只勾選已真實收到的原出貨品項"}
              />
            </legend>
            {order.items
              .filter(i => i.fulfilledAt)
              .map(i => (
                <label key={i.id} className="block min-h-11 py-2">
                  <input
                    type="checkbox"
                    checked={!!i.receivedBackAt || received.includes(i.id)}
                    disabled={!!i.receivedBackAt}
                    onChange={e => {
                      setSaved(false);
                      setReceived(v =>
                        e.target.checked
                          ? [...v, i.id]
                          : v.filter(id => id !== i.id)
                      );
                    }}
                  />{" "}
                  {i.snapshot.productName}／{i.snapshot.skuCode} × {i.quantity}
                  {i.receivedBackAt ? "（原已實收）" : ""}
                </label>
              ))}
          </fieldset>
          <AdminActionBar>
            <Button
              disabled={busy || unknown || !reason.trim()}
              onClick={() => void review(true)}
            >
              核准／保存實收
            </Button>
            {r.status === "REQUESTED" && (
              <Button
                variant="destructive"
                disabled={busy || unknown || !reason.trim()}
                onClick={() => void review(false)}
              >
                駁回申請
              </Button>
            )}
          </AdminActionBar>
        </>
      )}
      {message && <p role="status">{message}</p>}
      {unknown && (
        <Button
          variant="outline"
          onClick={() => {
            if (isCurrentWebSession(scope)) void refresh();
          }}
        >
          重新讀取原退貨申請
        </Button>
      )}
    </div>
  );
}
