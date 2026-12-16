import { AdminActionBar } from "@/components/admin/AdminWorkspaces";
import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { RecoverableSection } from "@/components/RecoverableSection";
import { OperationFeedback } from "@/components/OperationFeedback";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { createWAAttempt, requestKey, useWARead, useWASession } from "./core";

/** Minimal entry only: active claims stay in their existing evidence/review panels. */
export function canRequestInformation(row: any) {
  return (
    !!row &&
    ["RECEIVED", "ARRIVED"].includes(row.status) &&
    Number.isSafeInteger(row.userId) &&
    row.userId > 0 &&
    row.shipmentId === null &&
    row.sourceOrderId === null &&
    row.sourceOrderItemId === null &&
    (row.claimReviewStatus == null || row.claimReviewStatus === "approved") &&
    Number.isSafeInteger(row.warehouseId) &&
    row.warehouseId > 0 &&
    Number.isSafeInteger(row.claimInfoRevision) &&
    row.claimInfoRevision >= 0 &&
    row.claimInfoRevision <= 2147483646
  );
}

type Payload = {
  packageId: number;
  requestId: string;
  expectedRevision: number;
};
export function PendingInformationPanel({
  packageId,
  expectedRevision,
  onCompleted,
  onLockChange,
}: {
  packageId: number;
  expectedRevision: number;
  onCompleted: () => void | Promise<void>;
  onLockChange: (locked: boolean) => void;
}) {
  const utils = trpc.useUtils(),
    scope = useWASession();
  const read = useWARead(`request-information:${packageId}`, () =>
    utils.admin.packages.getById.fetch(
      { id: packageId },
      { staleTime: 0, retry: false }
    )
  );
  const permissions = useWARead("request-information:permissions", () =>
    utils.adminRoles.myPermissions.fetch()
  );
  const warehouses = useWARead("request-information:warehouses", () =>
    utils.warehouse.selectableWarehouses.fetch()
  );
  const auth = trpc.auth.me.useQuery();
  const ready = (r: {
    hasConfirmedData: boolean;
    pending: boolean;
    failureKind?: string | null;
  }) => r.hasConfirmedData && !r.pending && !r.failureKind;
  const usable =
    ready(read) &&
    ready(permissions) &&
    ready(warehouses) &&
    !auth.isLoading &&
    !auth.isError &&
    scope.accountId !== null &&
    auth.data?.id === scope.accountId &&
    (auth.data.role === "admin" ||
      permissions.value?.includes("super_admin")) &&
    read.value?.id === packageId &&
    read.value.claimInfoRevision === expectedRevision &&
    canRequestInformation(read.value) &&
    !!warehouses.value?.some(row => row.id === read.value?.warehouseId);
  const attempt = useRef<ReturnType<typeof createWAAttempt<Payload>> | null>(
    null
  );
  const [, render] = useState(0);
  const alive = useRef(true),
    subject = useRef(packageId);
  subject.current = packageId;
  const latest = useRef({ usable });
  latest.current = { usable };
  const current = () =>
    alive.current &&
    subject.current === packageId &&
    isCurrentWebSession(scope);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      attempt.current?.invalidate();
    };
  }, []);
  const prepare = () => {
    if (!current() || !latest.current.usable || attempt.current) return;
    attempt.current = createWAAttempt(
      { packageId, expectedRevision, requestId: requestKey() },
      scope,
      value => {
        const result = value as {
          success?: boolean;
          packageId?: number;
          revision?: number;
          status?: string;
          activityId?: number;
          committedAt?: string;
        };
        return (
          result?.success === true &&
          result.packageId === packageId &&
          result.revision === expectedRevision + 1 &&
          result.status === "PENDING_INFO" &&
          Number.isSafeInteger(result.activityId) &&
          result.activityId! > 0 &&
          typeof result.committedAt === "string" &&
          /Z$/.test(result.committedAt) &&
          Number.isFinite(Date.parse(result.committedAt))
        );
      }
    );
    onLockChange(true);
    render(n => n + 1);
  };
  const completed = async () => {
    if (current()) await onCompleted();
  };
  const submit = async () => {
    const a = attempt.current;
    if (!current() || !latest.current.usable || !a || a.state !== "not_sent")
      return;
    const promise = a.submit(async input => {
      // Transport errors are not actor/key/subject-bound evidence of a zero-write rejection.
      try {
        return await utils.client.admin.packages.requestInformation.mutate(
          input
        );
      } catch (cause) {
        throw new Error("待補件結果尚未確認", { cause });
      }
    });
    render(n => n + 1);
    const success = await promise;
    if (!current() || a !== attempt.current) return;
    render(n => n + 1);
    if (success) await completed();
  };
  const confirm = async () => {
    const a = attempt.current;
    if (!current() || !a) return;
    const promise = a.confirm(async requestId => {
      const history = await utils.admin.packages.claimHistory.fetch(
        { packageId },
        { staleTime: 0, retry: false }
      );
      return (
        history.fullAudit &&
        history.packageId === packageId &&
        history.events.some(event => {
          if (
            !("targetId" in event) ||
            !("userId" in event) ||
            !("details" in event)
          )
            return false;
          if (
            event.action !== "REQUEST_PACKAGE_INFORMATION" ||
            event.targetId !== String(packageId) ||
            event.userId !== scope.accountId ||
            !Number.isSafeInteger(event.id) ||
            event.id <= 0
          )
            return false;
          try {
            const detail = JSON.parse(event.details ?? "");
            const result = detail.result;
            return (
              detail.requestId === requestId &&
              result?.packageId === packageId &&
              result.revision === a.payload.expectedRevision + 1 &&
              result.status === "PENDING_INFO" &&
              typeof result.committedAt === "string" &&
              /Z$/.test(result.committedAt) &&
              Number.isFinite(Date.parse(result.committedAt))
            );
          } catch {
            return false;
          }
        })
      );
    });
    render(n => n + 1);
    const success = await promise;
    if (!current() || a !== attempt.current) return;
    render(n => n + 1);
    if (success) await completed();
  };
  const back = () => {
    const a = attempt.current;
    if (!current() || !a || a.state !== "not_sent") return;
    a.invalidate();
    attempt.current = null;
    onLockChange(false);
    render(n => n + 1);
  };
  return (
    <section
      aria-label="標記待補充資訊"
      className="rounded border p-3 space-y-3"
    >
      <p>
        <UiText
          id="copy.5ee9fe695177426b0751"
          fallback={
            "只將此包裹標記為待補充資訊，不合併其他欄位更動；原會員、照片、倉庫與分箱保持不變。會員須補件送審，審核通過前不可付款或打包。"
          }
        />
      </p>
      <RecoverableSection
        hasConfirmedData={read.hasConfirmedData}
        phase={read.hasConfirmedData ? "refresh" : "initial"}
        pending={read.pending}
        failureKind={read.failureKind}
        onRetryRead={read.reload}
        resourceLabel="待補件包裹"
      >
        <p>
          {read.value?.trackingNumber} · 案件版本{" "}
          {read.value?.claimInfoRevision}
        </p>
      </RecoverableSection>
      {!usable && (
        <p role="alert">
          請確認最新包裹、案件版本、管理權限與原倉。僅無採購來源、無集運關聯的已歸戶一般已入庫包裹可標記待補件；資料變動請取消並重新開啟。
        </p>
      )}
      {!attempt.current ? (
        <AdminActionBar>
          <Button type="button" disabled={!usable} onClick={prepare}>
            預覽標記待補件
          </Button>
        </AdminActionBar>
      ) : (
        <>
          <p>
            確認包裹 #{packageId}
            <UiText
              id="copy.52ee532e8c7d97779086"
              fallback={"改為待補充資訊，案件版本 "}
            />
            {attempt.current.payload.expectedRevision}。
          </p>
          <AdminActionBar>
            {attempt.current.state === "not_sent" && (
              <>
                <Button type="button" disabled={!usable} onClick={submit}>
                  最後確認待補件
                </Button>
                <Button type="button" variant="outline" onClick={back}>
                  返回待補件確認
                </Button>
              </>
            )}
            <OperationFeedback
              operationIdentity={attempt.current}
              state={attempt.current.state}
              onConfirmResult={confirm}
              successLabel="已標記待補充資訊"
            />
          </AdminActionBar>
          {attempt.current.state === "unknown" && (
            <>
              <p role="alert">
                結果尚未確認，可能已保存。請查詢原操作紀錄，勿重送；查無紀錄不代表未送出。
              </p>
              <Button type="button" variant="outline" onClick={confirm}>
                查詢待補件原操作結果（不重送）
              </Button>
            </>
          )}
        </>
      )}
    </section>
  );
}
