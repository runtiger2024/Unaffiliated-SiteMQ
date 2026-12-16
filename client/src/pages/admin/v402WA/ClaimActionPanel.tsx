import { AdminActionBar } from "@/components/admin/AdminWorkspaces";
import {
  packageAttemptBlocksLeave,
  type PackageWorkspaceSafety,
} from "@/components/admin/workspace-2-package";
import { UiText } from "@/components/UiText";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { RecoverableSection } from "@/components/RecoverableSection";
import { OperationFeedback } from "@/components/OperationFeedback";
import { PackagePhotoGroups } from "@/components/PackagePhoto";
import { assignClaimInput, reviewClaimInput } from "@shared/claimQueue";
import {
  evaluateV414ClaimEligibility,
  type V414ClaimPermission,
} from "@shared/v414ClaimEligibility";
import {
  createWAAttempt,
  claimReceiptMatches,
  requestKey,
  safeOperationError,
  useWARead,
  useWASession,
} from "./core";
import { ensureHttps, getSafeHttpUrl } from "@/lib/utils";
export function ClaimActionPanel({
  packageId,
  mode,
  onCompleted,
  onWorkspaceState,
}: {
  packageId: number;
  mode: "assign" | "review";
  onCompleted?: () => void | Promise<void>;
  onWorkspaceState?: (state: PackageWorkspaceSafety) => void;
}) {
  const utils = trpc.useUtils();
  const scope = useWASession();
  const snapshot = useWARead(`claim:${packageId}:${mode}`, () =>
    utils.admin.packages.getById.fetch(
      { id: packageId },
      { staleTime: 0, retry: false }
    )
  );
  const permissions = useWARead("claim:permissions", () =>
    utils.adminRoles.myPermissions.fetch()
  );
  const auth = trpc.auth.me.useQuery();
  const permission: V414ClaimPermission =
    permissions.failureKind || auth.isError
      ? "failure"
      : permissions.pending || !permissions.hasConfirmedData || auth.isLoading
        ? "pending"
        : scope.accountId !== null &&
            auth.data?.id === scope.accountId &&
            (auth.data?.role === "admin" ||
              permissions.value?.includes("super_admin"))
          ? "allowed"
          : "denied";
  const warehouses = useWARead(
    "claim:active-warehouses",
    () => utils.warehouse.selectableWarehouses.fetch(),
    mode === "assign"
  );
  const row = snapshot.value;
  const eligibility = evaluateV414ClaimEligibility({
    mode,
    row,
    read: snapshot,
    permission,
    warehouses: { ...warehouses, activeIds: warehouses.value?.map(w => w.id) },
  });
  const usable = eligibility.eligible && row?.id === packageId;
  const [search, setSearch] = useState("");
  const [userId, setUserId] = useState<number | null>(null);
  const members = useWARead(
    `claim-members:${packageId}:${mode}:${search.trim()}`,
    () => utils.admin.packages.searchUsers.fetch({ keyword: search.trim() }),
    mode === "assign" && usable && search.trim().length >= 2
  );
  const selected = members.value?.find(
    u => u.id === userId && !!u.memberNo?.trim()
  );
  // searchUsers has no active flag. Confirm using the existing read endpoint after explicit selection.
  // Projection limits local state only; the existing getById wire DTO remains unchanged.
  const target = useWARead(
    `claim-target:${packageId}:${mode}:${userId ?? ""}:${search.trim()}`,
    async () => {
      const value = await utils.admin.users.getById.fetch({ id: userId! });
      return value
        ? { id: value.id, memberNo: value.memberNo, isActive: value.isActive }
        : null;
    },
    mode === "assign" && usable && !!selected
  );
  const targetReady =
    !!selected &&
    members.hasConfirmedData &&
    !members.pending &&
    !members.failureKind &&
    target.hasConfirmedData &&
    !target.pending &&
    !target.failureKind &&
    target.value?.id === selected.id &&
    target.value?.memberNo === selected.memberNo &&
    target.value?.isActive === true;
  const config = useWARead(
    "claim:categories",
    () => utils.calculator.config.fetch(),
    mode === "review"
  );
  const [reason, setReason] = useState("");
  const [category, setCategory] = useState("");
  const [action, setAction] = useState<"approve" | "reject">("approve");
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [, render] = useState(0);
  // Display only: successful fresh reads may disable member readers. Never use this summary for eligibility or submission.
  const [previewMember, setPreviewMember] = useState<Readonly<
    Pick<NonNullable<typeof selected>, "id" | "memberNo" | "name">
  > | null>(null);
  type Attempt = ReturnType<typeof createWAAttempt<{ requestId: string }>>;
  const attempt = useRef<Attempt | null>(null);
  useEffect(() => {
    setSearch("");
    setUserId(null);
    setReason("");
    setCategory("");
    setAction("approve");
    setPreview(null);
    setPreviewMember(null);
    setError("");
    return () => {
      attempt.current?.invalidate();
      attempt.current = null;
    };
  }, [scope.accountId, scope.epoch, packageId, mode]);
  const alive = useRef(true);
  const subject = useRef({ packageId, mode });
  subject.current = { packageId, mode };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const currentOperation = () =>
    alive.current &&
    subject.current.packageId === packageId &&
    subject.current.mode === mode &&
    isCurrentWebSession(scope);
  const categories = config.value?.rates?.categories ?? {};
  // Retained callbacks must check the latest render, not their captured eligibility or draft.
  const latest = useRef({
    usable,
    row,
    targetReady,
    selected,
    userId,
    search,
    members,
    reason,
    category,
    action,
    preview,
    configReady: false,
    categories,
  });
  latest.current = {
    usable,
    row,
    targetReady,
    selected,
    userId,
    search,
    members,
    reason,
    category,
    action,
    preview,
    configReady:
      config.hasConfirmedData && !config.pending && !config.failureKind,
    categories,
  };
  const renderedAttempt = attempt.current;
  const dirty =
    !!search ||
    userId !== null ||
    !!reason ||
    !!category ||
    action !== "approve" ||
    !!preview;
  const blocked = packageAttemptBlocksLeave(renderedAttempt?.state);
  useEffect(() => {
    onWorkspaceState?.({ dirty, blocked });
  }, [dirty, blocked, onWorkspaceState]);
  const prepare = () => {
    const now = latest.current;
    if (
      !currentOperation() ||
      !now.usable ||
      !now.row ||
      attempt.current ||
      now.preview
    )
      return;
    try {
      const payload =
        mode === "assign"
          ? assignClaimInput.parse({
              packageId,
              userId: now.userId,
              reason: now.reason,
              warehouseId: now.row.warehouseId,
              requestId: requestKey(),
              expectedRevision: now.row.claimInfoRevision,
            })
          : reviewClaimInput.parse({
              packageId,
              action: now.action,
              billingCategory:
                now.action === "approve" ? now.category : undefined,
              rejectReason: now.action === "reject" ? now.reason : undefined,
              requestId: requestKey(),
              expectedRevision: now.row.claimInfoRevision,
            });
      if (mode === "assign" && !now.targetReady) throw new Error();
      if (
        mode === "review" &&
        now.action === "approve" &&
        (!now.configReady || !(now.category in now.categories))
      )
        throw new Error();
      attempt.current = createWAAttempt(payload, scope, value => {
        const r = value as {
          success?: boolean;
          packageId?: number;
          revision?: number;
        };
        return (
          r?.success === true &&
          r.packageId === packageId &&
          r.revision === payload.expectedRevision + 1
        );
      });
      setPreviewMember(
        mode === "assign" && now.selected
          ? Object.freeze({
              id: now.selected.id,
              memberNo: now.selected.memberNo,
              name: now.selected.name,
            })
          : null
      );
      setPreview(payload);
      setError("");
    } catch {
      setError(
        "請填妥原因、選取並確認可使用的會員或正式計費類別，並重新讀取案件。"
      );
    }
  };
  const previewMatches = () => {
    const now = latest.current;
    const p = now.preview;
    return (
      now.usable &&
      !!now.row &&
      !!p &&
      p.packageId === packageId &&
      p.expectedRevision === now.row.claimInfoRevision &&
      (mode === "assign"
        ? now.targetReady &&
          p.warehouseId === now.row.warehouseId &&
          p.userId === now.userId &&
          p.reason === now.reason.trim()
        : p.action === now.action &&
          (now.action === "approve"
            ? now.configReady &&
              now.category in now.categories &&
              p.billingCategory === now.category
            : p.rejectReason === now.reason.trim()))
    );
  };
  const submit = async () => {
    const a = renderedAttempt;
    if (
      !currentOperation() ||
      !a ||
      a !== attempt.current ||
      a.state !== "not_sent" ||
      !previewMatches()
    )
      return;
    const promise = a.submit(async payload => {
      // This endpoint has no actor/kind/subject/key-bound zero-write rejection proof.
      // A generic HTTP/tRPC rejection (including 404/409) must not unlock this attempt.
      try {
        return await (mode === "assign"
          ? utils.client.admin.packages.assignUser.mutate(
              assignClaimInput.parse(payload)
            )
          : utils.client.admin.packages.reviewClaim.mutate(
              reviewClaimInput.parse(payload)
            ));
      } catch (cause) {
        throw new Error("認領操作結果尚未確認", { cause });
      }
    });
    render(n => n + 1);
    const success = await promise;
    if (!currentOperation() || attempt.current !== a) return;
    render(n => n + 1);
    if (success) {
      await snapshot.reload();
      if (currentOperation() && a === attempt.current) await onCompleted?.();
    }
  };
  const back = () => {
    const a = renderedAttempt;
    if (
      !currentOperation() ||
      !a ||
      a !== attempt.current ||
      a.state !== "not_sent"
    )
      return;
    a.invalidate();
    attempt.current = null;
    setPreview(null);
    setPreviewMember(null);
  };
  const confirm = async () => {
    const a = renderedAttempt;
    if (!a || a !== attempt.current || !currentOperation()) return;
    const p = a.confirm(async key =>
      claimReceiptMatches(
        await utils.admin.packages.claimHistory.fetch(
          { packageId },
          { staleTime: 0, retry: false }
        ),
        key,
        packageId
      )
    );
    render(n => n + 1);
    const success = await p;
    if (!currentOperation() || a !== attempt.current) return;
    render(n => n + 1);
    if (success) {
      await snapshot.reload();
      if (currentOperation() && a === attempt.current) await onCompleted?.();
    }
  };
  const restartRejected = async () => {
    const a = renderedAttempt;
    if (
      !currentOperation() ||
      !a ||
      a !== attempt.current ||
      a.state !== "rejected"
    )
      return;
    await snapshot.reload();
    if (!currentOperation() || a !== attempt.current || a.state !== "rejected")
      return;
    a.invalidate();
    attempt.current = null;
    setPreview(null);
    setPreviewMember(null);
  };
  return (
    <section
      aria-label={mode === "assign" ? "認領指派作業" : "認領審核作業"}
      className="min-w-0 space-y-3 break-words [&_fieldset]:min-w-0 [&_label]:block [&_label]:min-w-0 [&_input]:min-w-0 [&_input]:w-full [&_textarea]:min-w-0 [&_textarea]:w-full [&_select]:block [&_select]:w-full [&_select]:min-w-0 [&_select]:max-w-full [&_button]:max-w-full"
    >
      {mode === "review" && (
        <p className="text-sm">
          <UiText
            id="copy.cb775259735b98b1ee5a"
            fallback={
              "計費審核與入庫：選擇正式計費類別後，完成計費審核並入庫；駁回會退回補充資料。待審核不等於已核准，不可直接打包。"
            }
          />
        </p>
      )}
      <RecoverableSection
        phase={snapshot.hasConfirmedData ? "refresh" : "initial"}
        hasConfirmedData={snapshot.hasConfirmedData}
        failureKind={snapshot.failureKind}
        pending={snapshot.pending}
        onRetryRead={snapshot.reload}
        resourceLabel="認領詳情"
      >
        {row && (
          <>
            <p>
              物流編號：{row.trackingNumber} · 原倉：
              {row.warehouseId ?? "未提供"} · 案件版本 {row.claimInfoRevision}
            </p>
            <p>
              商品：{row.productName} · 數量 {row.quantity}
            </p>
            <p>
              型號／規格：{row.modelNumber || "未提供"} · {row.spec || "未提供"}
            </p>
            <p>
              商品連結：
              {getSafeHttpUrl(ensureHttps(row.productUrl)) ? (
                <a
                  href={getSafeHttpUrl(ensureHttps(row.productUrl))!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  查看商品連結
                </a>
              ) : (
                "未提供有效商品連結"
              )}
            </p>
            <p>備註：{row.note || "未提供"}</p>
            <PackagePhotoGroups item={row} />
          </>
        )}
      </RecoverableSection>
      {!usable && (
        <div
          aria-label="認領操作限制"
          role={
            ["read_failure", "permission_failure"].includes(eligibility.state)
              ? "alert"
              : "status"
          }
          className="rounded-lg border bg-muted/20 p-3 text-sm space-y-1"
        >
          {eligibility.reasons.map(message => (
            <p key={message}>{message}</p>
          ))}
          {eligibility.eligible && (
            <p>
              <UiText
                id="copy.17f43d9e61c34d9f0ccf"
                fallback={"案件資料不符，請重新讀取最新案件。"}
              />
            </p>
          )}
        </div>
      )}
      {/* Read-only recovery remains outside the non-interactive business fieldset. */}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={snapshot.pending}
          onClick={snapshot.reload}
        >
          重新讀取最新案件
        </Button>
        {permission !== "allowed" && (
          <Button
            type="button"
            variant="outline"
            disabled={permissions.pending}
            onClick={permissions.reload}
          >
            重新讀取管理權限
          </Button>
        )}
        {mode === "assign" &&
          (!warehouses.hasConfirmedData ||
            warehouses.failureKind ||
            !usable) && (
            <Button
              type="button"
              variant="outline"
              disabled={warehouses.pending}
              onClick={warehouses.reload}
            >
              重新讀取原倉狀態
            </Button>
          )}
        {members.failureKind && (
          <Button
            type="button"
            variant="outline"
            disabled={members.pending}
            onClick={members.reload}
          >
            重試會員搜尋
          </Button>
        )}
        {mode === "assign" && selected && !targetReady && (
          <Button
            type="button"
            variant="outline"
            disabled={target.pending}
            onClick={target.reload}
          >
            重新讀取選定會員
          </Button>
        )}
        {mode === "review" && config.failureKind && (
          <Button
            type="button"
            variant="outline"
            disabled={config.pending}
            onClick={config.reload}
          >
            重新讀取正式費率
          </Button>
        )}
      </div>
      {!preview ? (
        <fieldset disabled={!usable} className="space-y-3">
          {usable && (
            <>
              {mode === "assign" ? (
                <>
                  <label>
                    會員編號或姓名
                    <input
                      aria-label="認領會員搜尋"
                      placeholder="輸入 RP 會員編號或姓名後選取會員"
                      className="border p-2 w-full"
                      value={search}
                      onChange={e => {
                        if (
                          !currentOperation() ||
                          !latest.current.usable ||
                          attempt.current
                        )
                          return;
                        setSearch(e.target.value);
                        setUserId(null);
                      }}
                    />
                  </label>
                  {members.pending && (
                    <p role="status">正在搜尋會員，請稍候。</p>
                  )}
                  {members.failureKind && (
                    <p role="alert">
                      <UiText
                        id="copy.f0d73b2efc9e8628d9e0"
                        fallback={"會員搜尋暫時無法完成，請重試。"}
                      />
                    </p>
                  )}
                  {!members.pending &&
                    !members.failureKind &&
                    members.hasConfirmedData &&
                    members.value?.map(u => (
                      <Button
                        type="button"
                        key={u.id}
                        disabled={!u.memberNo?.trim()}
                        variant={userId === u.id ? "default" : "outline"}
                        onClick={() => {
                          const now = latest.current;
                          if (
                            !currentOperation() ||
                            !now.usable ||
                            attempt.current ||
                            now.search !== search ||
                            now.members.pending ||
                            now.members.failureKind ||
                            !now.members.hasConfirmedData ||
                            !now.members.value?.some(
                              member =>
                                member.id === u.id &&
                                member.memberNo === u.memberNo
                            ) ||
                            !u.memberNo?.trim()
                          )
                            return;
                          setUserId(u.id);
                        }}
                      >
                        會員編號：{u.memberNo || "未提供"} · 姓名：
                        {u.name || "未提供"}
                      </Button>
                    ))}
                  {selected && (
                    <p
                      role={
                        target.failureKind ||
                        (target.hasConfirmedData && !targetReady)
                          ? "alert"
                          : "status"
                      }
                    >
                      {targetReady
                        ? `已確認會員編號：${selected.memberNo}`
                        : target.failureKind
                          ? "選定會員暫時無法確認，請重新讀取。"
                          : target.pending || !target.hasConfirmedData
                            ? "正在確認選定會員是否可使用，暫不可預覽。"
                            : "選定會員不可使用或資料已變更，請重新搜尋並選取。"}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <label>
                    審核動作
                    <select
                      aria-label="審核動作"
                      value={action}
                      onChange={e => {
                        if (
                          currentOperation() &&
                          latest.current.usable &&
                          !attempt.current
                        )
                          setAction(e.target.value as "approve" | "reject");
                      }}
                    >
                      <option value="approve">完成計費審核並入庫</option>
                      <option value="reject">要求重新補充資料</option>
                    </select>
                  </label>
                  {action === "approve" && (
                    <label>
                      正式計費類別
                      <select
                        aria-label="正式計費類別"
                        disabled={!latest.current.configReady}
                        value={category}
                        onChange={e => {
                          if (
                            currentOperation() &&
                            latest.current.usable &&
                            !attempt.current
                          )
                            setCategory(e.target.value);
                        }}
                      >
                        <option value="">請選擇</option>
                        {Object.entries(categories).map(([key, c]) => (
                          <option key={key} value={key}>
                            {(c as { name?: string }).name || key}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {action === "approve" && !latest.current.configReady && (
                    <p role="status">
                      <UiText
                        id="copy.e8eccf2b642b9e4c3ee6"
                        fallback={"正在確認正式計費設定，未確認前不能核准。"}
                      />
                    </p>
                  )}
                </>
              )}
              <label>
                {mode === "assign"
                  ? "歸戶原因（必填）"
                  : "會員可見補件原因（駁回必填，請勿填內部備註）"}
                <textarea
                  aria-label="認領操作原因"
                  className="border p-2 w-full"
                  maxLength={500}
                  value={reason}
                  onChange={e => {
                    if (
                      currentOperation() &&
                      latest.current.usable &&
                      !attempt.current
                    )
                      setReason(e.target.value);
                  }}
                />
              </label>
              <AdminActionBar>
                <Button
                  type="button"
                  disabled={mode === "assign" && !targetReady}
                  onClick={prepare}
                >
                  預覽認領操作
                </Button>
              </AdminActionBar>
            </>
          )}
        </fieldset>
      ) : (
        <div className="border rounded p-3 space-y-2">
          <h3>確認認領操作</h3>
          <p>
            包裹：{row?.trackingNumber} · 原倉：{row?.warehouseId ?? "未提供"}
          </p>
          <p>
            {mode === "assign"
              ? `會員編號：${previewMember?.memberNo || "未提供"} · 姓名：${previewMember?.name || "未提供"}`
              : action === "approve"
                ? `完成計費審核並入庫，類別：${(categories[category] as { name?: string } | undefined)?.name || "正式計費類別"}`
                : "退回補充資料"}
          </p>
          <p>原因：{reason || "未填寫"}</p>
          <p>
            <UiText
              id="copy.cb82194b03241d4109d6"
              fallback={"成功不等於 LINE 已送達或已讀。"}
            />
          </p>
          <AdminActionBar>
            {attempt.current?.state === "not_sent" && (
              <>
                <Button
                  type="button"
                  disabled={!previewMatches()}
                  onClick={submit}
                >
                  最後確認認領操作
                </Button>
                <Button type="button" variant="outline" onClick={back}>
                  返回修改
                </Button>
              </>
            )}
            <OperationFeedback
              operationIdentity={attempt.current}
              state={attempt.current?.state ?? "not_sent"}
              onConfirmResult={confirm}
              successLabel={
                mode === "assign"
                  ? "包裹已確認歸戶"
                  : action === "approve"
                    ? "已完成計費審核並入庫"
                    : "已退回補充資料"
              }
            />
          </AdminActionBar>
          {attempt.current?.state === "rejected" && (
            <>
              <p role="alert">
                {safeOperationError({ code: "CONFLICT" })}目前輸入仍保留。
              </p>
              <Button type="button" onClick={restartRejected}>
                讀取最新案件並重新確認
              </Button>
            </>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
