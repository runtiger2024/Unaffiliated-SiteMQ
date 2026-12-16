import {
  AdminActionBar,
  AdminRuleHelp,
} from "@/components/admin/AdminWorkspaces";
import {
  packageAttemptBlocksLeave,
  type PackageWorkspaceSafety,
} from "@/components/admin/workspace-2-package";
import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { ImageUpload } from "@/components/ImageUpload";
import { PackagePhotoGroups } from "@/components/PackagePhoto";
import { RecoverableSection } from "@/components/RecoverableSection";
import { OperationFeedback } from "@/components/OperationFeedback";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import {
  evaluateV414ClaimEligibility,
  type V414ClaimPermission,
} from "@shared/v414ClaimEligibility";
import { getSafeHttpUrl, ensureHttps } from "@/lib/utils";
import { createWAAttempt, requestKey, useWARead, useWASession } from "./core";

type EvidenceDraft = {
  productName: string;
  quantity: string;
  spec: string;
  modelNumber: string;
  productUrl: string;
  productImages: string[];
  note: string;
  warehouseRemark: string;
  warehouseImages: string[];
  exceptionNote: string;
};
type EditPayload = Omit<EvidenceDraft, "quantity"> & {
  quantity: number;
  id: number;
  expectedRevision: number;
  requestId: string;
};
const emptyDraft: EvidenceDraft = {
  productName: "",
  quantity: "",
  spec: "",
  modelNumber: "",
  productUrl: "",
  productImages: [],
  note: "",
  warehouseRemark: "",
  warehouseImages: [],
  exceptionNote: "",
};

export function ActiveClaimEditPanel({
  packageId,
  onCompleted,
  onWorkspaceState,
}: {
  packageId: number;
  onCompleted?: () => void | Promise<void>;
  onWorkspaceState?: (state: PackageWorkspaceSafety) => void;
}) {
  const utils = trpc.useUtils();
  const scope = useWASession();
  const read = useWARead(`claim-edit:${packageId}`, () =>
    utils.admin.packages.getById.fetch(
      { id: packageId },
      { staleTime: 0, retry: false }
    )
  );
  const permissions = useWARead("claim-edit:permissions", () =>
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
  const eligibility = evaluateV414ClaimEligibility({
    mode: "edit",
    row: read.value,
    read,
    permission,
    warehouses: { hasConfirmedData: false, pending: false },
  });
  const usable = eligibility.eligible && read.value?.id === packageId;
  const [draft, setDraft] = useState<EvidenceDraft>(emptyDraft);
  const [draftRevision, setDraftRevision] = useState<number | null>(null);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const [, render] = useState(0);
  const attempt = useRef<ReturnType<
    typeof createWAAttempt<EditPayload>
  > | null>(null);
  useEffect(() => {
    setDraft(emptyDraft);
    setDraftRevision(null);
    setPreview(false);
    setError("");
    return () => {
      attempt.current?.invalidate();
      attempt.current = null;
    };
  }, [scope.accountId, scope.epoch, packageId]);
  const alive = useRef(true);
  const subject = useRef(packageId);
  subject.current = packageId;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const currentOperation = () =>
    alive.current &&
    subject.current === packageId &&
    isCurrentWebSession(scope);
  const latest = useRef({ usable, row: read.value, draft, draftRevision });
  latest.current = { usable, row: read.value, draft, draftRevision };
  const initialize = () => {
    const now = latest.current;
    const row = now.row;
    if (!currentOperation() || !now.usable || !row || attempt.current) return;
    setDraft({
      productName: row.productName ?? "",
      quantity: String(row.quantity ?? 1),
      spec: row.spec ?? "",
      modelNumber: row.modelNumber ?? "",
      productUrl: row.productUrl ?? "",
      productImages: [...(row.productImages ?? [])],
      note: row.note ?? "",
      warehouseRemark: row.warehouseRemark ?? "",
      warehouseImages: [...(row.warehouseImages ?? [])],
      exceptionNote: row.exceptionNote ?? "",
    });
    setDraftRevision(row.claimInfoRevision);
    setError("");
  };
  const change = <K extends keyof EvidenceDraft>(
    key: K,
    value: EvidenceDraft[K]
  ) => {
    if (!currentOperation() || !latest.current.usable || attempt.current)
      return;
    setDraft(previous => ({ ...previous, [key]: value }));
  };
  const prepare = () => {
    const now = latest.current;
    const row = now.row;
    const d = now.draft;
    if (!currentOperation() || !now.usable || !row || attempt.current) return;
    const quantity = Number(d.quantity);
    const productUrl = d.productUrl.trim()
      ? getSafeHttpUrl(ensureHttps(d.productUrl.trim()))
      : "";
    if (
      now.draftRevision !== row.claimInfoRevision ||
      !d.productName.trim() ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      productUrl === null ||
      d.productImages.length > 5 ||
      d.warehouseImages.length > 5
    ) {
      setError(
        "請載入最新內容，確認商品名稱、正整數數量、有效商品連結與照片上限。"
      );
      return;
    }
    const expectedRevision = row.claimInfoRevision;
    attempt.current = createWAAttempt(
      {
        ...d,
        productImages: Object.freeze([
          ...d.productImages,
        ]) as unknown as string[],
        warehouseImages: Object.freeze([
          ...d.warehouseImages,
        ]) as unknown as string[],
        id: packageId,
        productName: d.productName.trim(),
        quantity,
        productUrl,
        requestId: requestKey(),
        expectedRevision,
      },
      scope,
      value => {
        const result = value as {
          success?: boolean;
          packageId?: number;
          revision?: number;
        };
        return (
          result?.success === true &&
          result.packageId === packageId &&
          result.revision === expectedRevision + 1
        );
      }
    );
    setPreview(true);
    setError("");
  };
  const renderedAttempt = attempt.current;
  const originalDraft = read.value
    ? {
        productName: read.value.productName ?? "",
        quantity: String(read.value.quantity ?? 1),
        spec: read.value.spec ?? "",
        modelNumber: read.value.modelNumber ?? "",
        productUrl: read.value.productUrl ?? "",
        productImages: read.value.productImages ?? [],
        note: read.value.note ?? "",
        warehouseRemark: read.value.warehouseRemark ?? "",
        warehouseImages: read.value.warehouseImages ?? [],
        exceptionNote: read.value.exceptionNote ?? "",
      }
    : null;
  const dirty =
    draftRevision !== null &&
    JSON.stringify(draft) !== JSON.stringify(originalDraft);
  const blocked = packageAttemptBlocksLeave(renderedAttempt?.state);
  useEffect(() => {
    onWorkspaceState?.({ dirty, blocked });
  }, [dirty, blocked, onWorkspaceState]);
  const previewMatches = () =>
    latest.current.usable &&
    latest.current.row?.claimInfoRevision ===
      renderedAttempt?.payload.expectedRevision;
  const refreshAfterSuccess = async () => {
    await read.reload();
    if (currentOperation()) await onCompleted?.();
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
    const p = a.submit(async input => {
      // Generic transport errors are not actor/key/subject-bound proof of a zero-write rejection.
      try {
        return await utils.client.admin.packages.update.mutate(input);
      } catch (cause) {
        throw new Error("商品修改結果尚未確認", { cause });
      }
    });
    render(n => n + 1);
    const ok = await p;
    if (a !== attempt.current || !currentOperation()) return;
    render(n => n + 1);
    if (ok) await refreshAfterSuccess();
  };
  const confirm = async () => {
    const a = renderedAttempt;
    if (!a || a !== attempt.current || !currentOperation()) return;
    const p = a.confirm(async requestId => {
      const receipt = await utils.admin.packages.updateReceipt.fetch(
        { packageId, requestId },
        { staleTime: 0, retry: false }
      );
      return (
        receipt.state === "confirmed" &&
        receipt.packageId === packageId &&
        receipt.revision === a.payload.expectedRevision + 1 &&
        Number.isSafeInteger(receipt.activityId) &&
        receipt.activityId > 0 &&
        typeof receipt.confirmedAt === "string" &&
        /^\d{4}-.*Z$/.test(receipt.confirmedAt) &&
        Number.isFinite(Date.parse(receipt.confirmedAt))
      );
    });
    render(n => n + 1);
    const ok = await p;
    if (a !== attempt.current || !currentOperation()) return;
    render(n => n + 1);
    if (ok) await refreshAfterSuccess();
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
    setPreview(false);
  };
  return (
    <section
      className="border rounded p-3 space-y-3"
      aria-label="活動認領商品資料修改"
    >
      <h3 className="font-medium">活動認領商品資料修改</h3>
      <AdminRuleHelp title="活動認領修改範圍">
        <p className="text-sm">
          <UiText
            id="copy.b694536b859eb96f3982"
            fallback={
              "僅修改商品與照片證據，不經此入口歸戶、改貨態或計價；保存會更新案件版本，審核必須使用最新資料。"
            }
          />
        </p>
      </AdminRuleHelp>
      <RecoverableSection
        phase={read.hasConfirmedData ? "refresh" : "initial"}
        hasConfirmedData={read.hasConfirmedData}
        failureKind={read.failureKind}
        pending={read.pending}
        onRetryRead={read.reload}
        resourceLabel="認領商品資料"
      >
        <p>
          {read.value?.productName} · 案件版本 {read.value?.claimInfoRevision}
        </p>
      </RecoverableSection>
      {!usable && (
        <div role="status">
          {eligibility.reasons.map(message => (
            <p key={message}>{message}</p>
          ))}
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={read.pending}
        onClick={read.reload}
      >
        重新讀取最新商品資料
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
      {!preview ? (
        <>
          <Button type="button" disabled={!usable} onClick={initialize}>
            載入最新內容到編輯表單
          </Button>
          {draftRevision !== null && (
            <fieldset className="space-y-3" disabled={!usable}>
              {draftRevision !== read.value?.claimInfoRevision && (
                <p role="alert">
                  <UiText
                    id="copy.0202ec521757a4706282"
                    fallback={
                      "案件版本已改變，請載入最新內容；不可提交舊表單。"
                    }
                  />
                </p>
              )}
              <label className="block">
                商品名稱
                <input
                  className="border rounded p-2 w-full"
                  aria-label="認領商品名稱"
                  value={draft.productName}
                  onChange={e => change("productName", e.target.value)}
                />
              </label>
              <label className="block">
                數量
                <input
                  className="border rounded p-2 w-full"
                  aria-label="認領商品數量"
                  type="number"
                  min={1}
                  step={1}
                  value={draft.quantity}
                  onChange={e => change("quantity", e.target.value)}
                />
              </label>
              <label className="block">
                型號
                <input
                  className="border rounded p-2 w-full"
                  aria-label="認領商品型號"
                  value={draft.modelNumber}
                  onChange={e => change("modelNumber", e.target.value)}
                />
              </label>
              <label className="block">
                規格
                <textarea
                  className="border rounded p-2 w-full"
                  aria-label="認領商品規格"
                  value={draft.spec}
                  onChange={e => change("spec", e.target.value)}
                />
              </label>
              <label className="block">
                商品連結
                <input
                  className="border rounded p-2 w-full"
                  aria-label="認領商品連結"
                  value={draft.productUrl}
                  onChange={e => change("productUrl", e.target.value)}
                />
              </label>
              <ImageUpload
                label="商品照片"
                value={draft.productImages}
                onChange={urls => change("productImages", urls)}
                maxFiles={5}
              />
              <label className="block">
                備註
                <textarea
                  className="border rounded p-2 w-full"
                  aria-label="認領商品備註"
                  value={draft.note}
                  onChange={e => change("note", e.target.value)}
                />
              </label>
              <label className="block">
                倉庫備註
                <textarea
                  className="border rounded p-2 w-full"
                  aria-label="認領倉庫備註"
                  value={draft.warehouseRemark}
                  onChange={e => change("warehouseRemark", e.target.value)}
                />
              </label>
              <ImageUpload
                label="入庫照片"
                value={draft.warehouseImages}
                onChange={urls => change("warehouseImages", urls)}
                maxFiles={5}
              />
              <label className="block">
                異常說明（不改貨態）
                <textarea
                  className="border rounded p-2 w-full"
                  aria-label="認領異常說明"
                  value={draft.exceptionNote}
                  onChange={e => change("exceptionNote", e.target.value)}
                />
              </label>
              <AdminActionBar>
                <Button
                  type="button"
                  disabled={draftRevision !== read.value?.claimInfoRevision}
                  onClick={prepare}
                >
                  預覽認領商品修改
                </Button>
              </AdminActionBar>
            </fieldset>
          )}
        </>
      ) : (
        <div className="space-y-2">
          <h4>確認修改商品內容</h4>
          <p>
            {renderedAttempt?.payload.productName} · 數量{" "}
            {renderedAttempt?.payload.quantity} · 案件版本{" "}
            {renderedAttempt?.payload.expectedRevision}
          </p>
          <p>{renderedAttempt?.payload.productUrl || "未提供商品連結"}</p>
          <PackagePhotoGroups item={renderedAttempt?.payload ?? {}} />
          <AdminActionBar>
            {attempt.current?.state === "not_sent" && (
              <>
                <Button
                  type="button"
                  disabled={!previewMatches()}
                  onClick={submit}
                >
                  最後確認商品修改
                </Button>
                <Button type="button" variant="outline" onClick={back}>
                  返回商品修改
                </Button>
              </>
            )}
            <OperationFeedback
              operationIdentity={attempt.current}
              state={attempt.current?.state ?? "not_sent"}
              onConfirmResult={confirm}
              successLabel="商品資料已確認保存"
            />
          </AdminActionBar>
          {attempt.current?.state === "unknown" && (
            <p role="alert">
              結果尚未確認，請查詢原操作保存紀錄；不自動重送，也不把目前內容相同當作本次已成功。查無紀錄不代表未送出。
            </p>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
