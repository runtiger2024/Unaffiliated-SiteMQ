import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import {
  failureKind,
  recoveryMessage,
  saveOperationIndex,
} from "@/lib/operationFeedback";
import { RecoverableSection } from "@/components/RecoverableSection";
import { OperationFeedback } from "@/components/OperationFeedback";
import { TrackingNumberCopy } from "@/components/TrackingNumberCopy";
import { MemberPackageImageUpload } from "./MemberPackageImageUpload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  supplementDrafts,
  type DraftScope,
  type SafeDraft,
} from "@/lib/packageSupplementDraft";
import {
  packageAttempt,
  packageBase,
  packageForm,
  samePackageBase,
  supplementMissing,
  supplementMode,
  billingCategories,
  type SupplementForm,
  type SupplementPackage,
} from "@/lib/v402WP/controller";
import { ClaimProgress } from "./ClaimProgress";

export function SupplementDialog({
  packageId,
  onClose,
}: {
  packageId: number;
  onClose: () => void;
}) {
  const { user, sessionScope } = useAuth();
  const [closeRequested, requestClose] = useState(false);
  const valid = !!user && user.id === sessionScope.accountId;
  return (
    <Dialog
      open={valid}
      onOpenChange={open => {
        if (!open) requestClose(true);
      }}
    >
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>補充包裹資訊</DialogTitle>
        </DialogHeader>
        {valid && (
          <SupplementEditor
            key={`${sessionScope.accountId}:${sessionScope.epoch}:${packageId}`}
            packageId={packageId}
            onClose={onClose}
            closeRequested={closeRequested}
            onContinue={() => requestClose(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
export function SupplementEditor({
  packageId,
  onClose,
  closeRequested = false,
  onContinue,
}: {
  packageId: number;
  onClose: () => void;
  closeRequested?: boolean;
  onContinue?: () => void;
}) {
  const { user, sessionScope } = useAuth();
  const utils = trpc.useUtils();
  const current = () =>
    !!user &&
    user.id === sessionScope.accountId &&
    isCurrentWebSession(sessionScope) &&
    alive.current;
  const alive = useRef(true),
    turn = useRef(0),
    busy = useRef(false);
  const query = trpc.packages.getById.useQuery(
    { id: packageId },
    {
      enabled: !!user && user.id === sessionScope.accountId,
      retry: false,
      trpc: { abortOnUnmount: true },
      placeholderData: () => undefined,
    }
  );
  const [base, setBase] = useState<SupplementPackage | null>(null);
  const [form, setForm] = useState<SupplementForm | null>(null);
  const [draft, setDraft] = useState<SafeDraft | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [draftStatus, setDraftStatus] = useState("");
  const [message, setMessage] = useState("");
  const [summary, setSummary] = useState<ReturnType<
    typeof packageAttempt
  > | null>(null);
  const [attempt, setAttempt] = useState<ReturnType<
    typeof packageAttempt
  > | null>(null);
  const [, render] = useState(0);
  const [preparing, setPreparing] = useState(false),
    [leave, setLeave] = useState(false);
  const [uploading, setUploading] = useState(false);
  const uploadBusy = useRef(false);
  const update = trpc.packages.update.useMutation({ retry: false });
  const claim = trpc.packages.submitClaimInfo.useMutation({ retry: false });
  const mode = base ? supplementMode(base) : null;
  const draftScope: DraftScope | null =
    mode && user
      ? { memberId: user.id, packageId, mode, session: sessionScope }
      : null;
  const baseKey = base
    ? JSON.stringify([packageBase(base), base.claimInfoRevision, mode])
    : "";
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;
  useEffect(() => {
    if (closeRequested) setLeave(true);
  }, [closeRequested]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      ++turn.current;
      attemptRef.current?.controller.invalidate();
    };
  }, []);
  useEffect(() => {
    const pkg = query.data;
    if (!current() || !pkg || pkg.userId !== sessionScope.accountId || base)
      return;
    setBase(pkg);
    setForm(packageForm(pkg));
    const nextMode = supplementMode(pkg);
    if (!nextMode || !user) {
      setDraftLoaded(true);
      return;
    }
    const scope: DraftScope = {
      memberId: user.id,
      packageId,
      mode: nextMode,
      session: sessionScope,
    };
    void supplementDrafts.load(scope).then(saved => {
      if (current()) {
        setDraftLoaded(true);
        setDraft(saved);
        if (saved)
          setDraftStatus(
            "找到本機草稿，尚未送審。未送出的照片與備註不保留，請重新確認。"
          );
      }
    });
  }, [query.data, base]);
  useEffect(() => {
    if (
      !current() ||
      !draftLoaded ||
      !dirty ||
      !draftScope ||
      !form ||
      draft ||
      summary ||
      attempt
    )
      return;
    const timer = setTimeout(() => {
      void supplementDrafts.save(draftScope, form, baseKey).then(ok => {
        if (current())
          setDraftStatus(
            ok
              ? "草稿已保存，尚未送審（24 小時內可恢復）。"
              : "草稿未保存；當次內容仍保留，請勿直接關閉。"
          );
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [form, baseKey, draft, summary, attempt, draftLoaded, dirty]);
  const patch = (field: keyof SupplementForm, value: string | string[]) => {
    if (!current() || busy.current || attempt || !form) return;
    setSummary(null);
    setDirty(true);
    setForm({ ...form, [field]: value });
  };
  const savedLeave = async (keep: boolean) => {
    if (!current() || busy.current || uploadBusy.current) return;
    busy.current = true;
    try {
      if (draftScope && form && attempt?.controller.state !== "succeeded") {
        if (keep) {
          const ok = await supplementDrafts.save(draftScope, form, baseKey);
          if (!ok) {
            if (current())
              setDraftStatus("草稿未保存；請繼續編輯或選擇不保留離開。");
            return;
          }
        } else await supplementDrafts.remove(draftScope);
      }
      if (current()) {
        ++turn.current;
        onClose();
      }
    } catch {
      if (current()) setDraftStatus("草稿清理未完成，請重試。");
    } finally {
      busy.current = false;
    }
  };
  const prepare = async () => {
    if (!current() || busy.current || uploadBusy.current || !base || !form || attempt) return;
    const missing = supplementMissing(base, form);
    if (missing.length) {
      setMessage(`請補齊：${missing.join("、")}`);
      return;
    }
    busy.current = true;
    setPreparing(true);
    const ticket = ++turn.current;
    try {
      const latest = await utils.packages.getById.fetch(
        { id: packageId },
        { staleTime: 0 }
      );
      if (!current() || ticket !== turn.current) return;
      if (!samePackageBase(base, latest)) {
        setMessage(
          "此包裹資料已更新，請先查看最新資料並重新確認。已保留目前輸入。"
        );
        setBase(latest);
        setSummary(null);
        return;
      }
      setSummary(packageAttempt(latest, form, sessionScope));
      setMessage("");
    } catch (error) {
      if (current())
        setMessage(recoveryMessage(failureKind(error), "initial", "包裹資料"));
    } finally {
      if (current() && ticket === turn.current) {
        busy.current = false;
        setPreparing(false);
      }
    }
  };
  const completed = async (operation: ReturnType<typeof packageAttempt>) => {
    if (!current()) return;
    let cleaned = true;
    if (draftScope)
      await supplementDrafts.remove(draftScope).catch(() => {
        cleaned = false;
        if (current())
          setDraftStatus("操作已完成，但草稿清理未完成，請重新整理。");
      });
    if (!current()) return;
    setDraft(null);
    if (cleaned) setDraftStatus("");
    try {
      await utils.packages.list.invalidate();
      if (!current()) return;
      const read = await query.refetch();
      if (current() && read.error)
        setMessage("操作已完成，包裹資料暫時未更新；請重新整理。");
    } catch {
      if (current()) setMessage("操作已完成，清單暫時未更新；請重新整理。");
    }
    if (current()) render(n => n + 1);
  };
  const submit = async () => {
    if (
      !current() ||
      busy.current ||
      uploadBusy.current ||
      !summary ||
      attempt ||
      !summary.controller.dispatch()
    )
      return;
    busy.current = true;
    const operation = summary;
    setAttempt(operation);
    setSummary(null);
    if (user) saveOperationIndex(user.id, operation.lookup);
    render(n => n + 1);
    try {
      const result =
        operation.mode === "claim"
          ? await claim.mutateAsync(operation.claim)
          : await update.mutateAsync(operation.update);
      const evidence =
        result?.success === true &&
        (operation.mode !== "claim" ||
          ("revision" in result &&
            typeof result.revision === "number" &&
            Number.isSafeInteger(result.revision) &&
            result.revision > operation.claim.expectedRevision));
      operation.controller.success(evidence);
      if (current() && operation.controller.state === "succeeded")
        await completed(operation);
    } catch (error) {
      const conflict =
        (error as { data?: { code?: string } } | null)?.data?.code ===
        "CONFLICT";
      operation.controller.fail({ rejectedBeforeWrite: conflict });
      if (current())
        setMessage(recoveryMessage(failureKind(error), "initial", "送出結果"));
    } finally {
      busy.current = false;
      if (current()) render(n => n + 1);
    }
  };
  const reloadRejected = async () => {
    if (!current() || busy.current || attempt?.controller.state !== "rejected")
      return;
    busy.current = true;
    try {
      const latest = await utils.packages.getById.fetch(
        { id: packageId },
        { staleTime: 0 }
      );
      if (!current()) return;
      setBase(latest);
      setAttempt(null);
      setSummary(null);
      setMessage(
        "資料已更新，已保留您的輸入。請比較最新資料，修改後重新查看摘要。"
      );
    } catch (error) {
      if (current())
        setMessage(recoveryMessage(failureKind(error), "initial", "包裹資料"));
    } finally {
      busy.current = false;
      if (current()) render(n => n + 1);
    }
  };
  const confirm = async () => {
    if (!current() || !attempt || busy.current) return;
    busy.current = true;
    const checking = attempt.controller.confirm(input =>
      utils.operationResults.get.fetch(input, { staleTime: 0, retry: false })
    );
    render(n => n + 1);
    await checking;
    if (current() && attempt.controller.state === "succeeded")
      await completed(attempt);
    busy.current = false;
    if (current()) render(n => n + 1);
  };
  const missing = base && form ? supplementMissing(base, form) : [];
  const denied =
    query.isError &&
    ["unauthenticated", "forbidden", "not_found"].includes(
      failureKind(query.error)
    );
  return (
    <RecoverableSection
      resourceLabel="包裹資料"
      resetKey={`${sessionScope.epoch}:${packageId}`}
      phase={base ? "refresh" : "initial"}
      hasConfirmedData={!!base && !denied}
      pending={query.isFetching && !base}
      failureKind={query.isError ? failureKind(query.error) : null}
      onRetryRead={() => query.refetch()}
    >
      {base && form && !denied && (
        <div className="space-y-4">
          <TrackingNumberCopy
            value={base.trackingNumber}
            recordKey={`supplement-${packageId}`}
            dataScope={sessionScope}
          />
          <ClaimProgress pkg={(query.data ?? base) as SupplementPackage} />
          {!mode ? (
            <p role="alert"><UiText id="copy.32a846bd994aabbbc8f8" fallback={"目前不能補交資料，請返回重新確認。"} /></p>
          ) : (
            <>
              <p role="status">{draftStatus}</p>
              {draft && (
                <div className="rounded-lg border p-3 space-y-2">
                  <p>
                    {draft.base === baseKey
                      ? "可選擇恢復安全文字草稿。"
                      : "包裹資料已更新；以下草稿不會自動覆蓋新資料，請逐欄選擇並重新確認。"}
                  </p>
                  {Object.entries(draft.fields).map(([field, value]) => (
                    <div key={field}>
                      <span>
                        {
                          (
                            {
                              trackingNumber: "物流編號",
                              productName: "商品名稱",
                              quantity: "數量",
                              productUrl: "商品連結",
                              modelNumber: "型號",
                              spec: "規格",
                              billingCategory: "計費類型",
                            } as Record<string, string>
                          )[field]
                        }
                        ：{value}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          patch(field as keyof SupplementForm, value)
                        }
                      >
                        採用此欄
                      </Button>
                    </div>
                  ))}
                  <Button
                    variant="outline"
                    onClick={() => {
                      setDraft(null);
                      setDraftStatus("草稿比較已完成，尚未送審。");
                    }}
                  >
                    完成比較並繼續
                  </Button>
                </div>
              )}
              <p className="text-sm"><UiText id="copy.cfeb0431ae76fa02603f" fallback={"未送出的照片與備註僅保留本次畫面，不存入草稿。商品型號與規格選填；不承諾審核時間。"} /></p>
              <fieldset
                disabled={!!attempt || preparing || busy.current || uploading}
                className="space-y-3"
              >
                {mode === "evidence" ? (
                  <div>
                    <p>商品名稱：{base.productName || "未提供"}</p>
                    <p>數量：{base.quantity ?? "未提供"}</p>
                    <p><UiText id="copy.ca1068c1cb92428fca48" fallback={"僅可補交商品照片與連結。"} /></p>
                  </div>
                ) : (
                  <>
                    {mode === "edit" && (
                      <label className="block">
                        物流編號
                        <Input
                          aria-label="補件物流編號"
                          value={form.trackingNumber}
                          onChange={e =>
                            patch("trackingNumber", e.target.value)
                          }
                        />
                        <TrackingNumberCopy
                          value={form.trackingNumber}
                          recordKey={`edit-${packageId}`}
                          dataScope={sessionScope}
                        />
                      </label>
                    )}
                    <label className="block">
                      商品名稱
                      <Input
                        aria-label="補件商品名稱"
                        value={form.productName}
                        maxLength={256}
                        onChange={e => patch("productName", e.target.value)}
                      />
                    </label>
                    <label className="block">
                      數量
                      <Input
                        aria-label="補件數量"
                        type="number"
                        min="1"
                        step="1"
                        value={form.quantity}
                        onChange={e => patch("quantity", e.target.value)}
                      />
                    </label>
                    <label className="block">
                      商品型號（選填）
                      <Input
                        value={form.modelNumber}
                        maxLength={128}
                        onChange={e => patch("modelNumber", e.target.value)}
                      />
                    </label>
                    <label className="block">
                      商品規格（選填）
                      <Input
                        value={form.spec}
                        maxLength={mode === "claim" ? 512 : 256}
                        onChange={e => patch("spec", e.target.value)}
                      />
                    </label>
                    {mode === "claim" && (
                      <label className="block">
                        計費類型
                        <select
                          aria-label="補件計費類型"
                          value={form.billingCategory}
                          onChange={e =>
                            patch("billingCategory", e.target.value)
                          }
                        >
                          {billingCategories.map((category, i) => (
                            <option key={category} value={category}>
                              {
                                [
                                  "一般傢俱",
                                  "特殊傢俱A",
                                  "特殊傢俱B",
                                  "特殊傢俱C",
                                  "特殊設備",
                                ][i]
                              }
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </>
                )}
                <label className="block">
                  商品連結
                  <Input
                    aria-label="補件商品連結"
                    value={form.productUrl}
                    maxLength={512}
                    onChange={e => patch("productUrl", e.target.value)}
                  />
                </label>
                <MemberPackageImageUpload
                  value={form.productImages}
                  onChange={images => patch("productImages", images)}
                  isCurrent={current}
                  disabled={!!attempt || preparing || busy.current}
                  onBusyChange={value => { uploadBusy.current = value; setUploading(value); if (value) setSummary(null); }}
                />
                {mode !== "evidence" && (
                  <label className="block"><UiText id="copy.e64643d6ad665baa328c" fallback={"備註（選填，不保存在草稿）"} /><Textarea
                      value={form.note}
                      maxLength={500}
                      onChange={e => patch("note", e.target.value)}
                    />
                  </label>
                )}
              </fieldset>
              <section aria-label="補件缺口" role="status">
                <h3>送出前檢查</h3>
                {missing.length ? (
                  <ul>
                    {missing.map(field => (
                      <li key={field}>{field}</li>
                    ))}
                  </ul>
                ) : (
                  <p><UiText id="copy.3fd665c047734a96a270" fallback={"目前資料已齊，可確認送出；尚未送審。"} /></p>
                )}
              </section>
              {message && (
                <div role="alert">
                  <p>{message}</p>
                  <p>
                    最新商品名稱：{base.productName || "未提供"}；數量：
                    {base.quantity ?? "未提供"}；商品連結：
                    {base.productUrl || "未提供"}
                  </p>
                </div>
              )}
              {summary && (
                <section
                  aria-label="補件送出摘要"
                  className="border rounded-lg p-3 space-y-2"
                >
                  <h3>請確認送出摘要</h3>
                  {summary.mode !== "evidence" && (
                    <>
                      <p>商品名稱：{form.productName}</p>
                      <p>數量：{form.quantity}</p>
                      <p>型號：{form.modelNumber || "未提供"}</p>
                      <p>規格：{form.spec || "未提供"}</p>
                    </>
                  )}
                  <p>商品連結：{form.productUrl || "未提供"}</p>
                  <p>照片：{form.productImages.length} 張</p>
                  {form.productImages.map((url, index) => (
                    <img
                      key={url}
                      src={url}
                      alt={`將送出商品照片 ${index + 1}`}
                      className="h-20 w-20 object-cover"
                    />
                  ))}
                  {summary.mode === "claim" && (
                    <p>
                      計費類型：
                      {
                        [
                          "一般傢俱",
                          "特殊傢俱A",
                          "特殊傢俱B",
                          "特殊傢俱C",
                          "特殊設備",
                        ][billingCategories.indexOf(form.billingCategory)]
                      }
                    </p>
                  )}
                  <p>
                    備註：
                    {summary.mode === "evidence"
                      ? "不變更"
                      : form.note || "未提供"}
                  </p>
                  <Button variant="outline" onClick={() => setSummary(null)}>
                    返回修改
                  </Button>
                  <Button onClick={() => void submit()} disabled={busy.current}>
                    確認送出
                  </Button>
                </section>
              )}
              {attempt?.controller.state === "rejected" && (
                <Button variant="outline" onClick={() => void reloadRejected()}>
                  重新讀取並重新確認
                </Button>
              )}
              {attempt ? (
                <OperationFeedback
                  state={attempt.controller.state}
                  successLabel={
                    attempt.mode === "claim"
                      ? "已送審，等待審核。"
                      : "補交資料已保存。"
                  }
                  operationIdentity={attempt.controller}
                  onConfirmResult={confirm}
                  onViewRecord={() => {
                    void query.refetch();
                  }}
                />
              ) : (
                !summary && (
                  <Button
                    onClick={() => void prepare()}
                    disabled={preparing || uploading || missing.length > 0 || !!draft}
                  >
                    {preparing ? "正在確認資料…" : "查看送出摘要"}
                  </Button>
                )
              )}
            </>
          )}
          {!leave ? (
            <Button
              variant="outline"
              onClick={() => setLeave(true)}
              disabled={busy.current || uploading}
            >
              離開補件
            </Button>
          ) : (
            <div role="group" aria-label="離開草稿選擇">
              <Button
                onClick={() => void savedLeave(true)}
                disabled={busy.current || uploading}
              >
                保留草稿離開
              </Button>
              <Button
                variant="outline"
                onClick={() => void savedLeave(false)}
                disabled={busy.current || uploading}
              >
                不保留離開
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setLeave(false);
                  onContinue?.();
                }}
              >
                繼續編輯
              </Button>
            </div>
          )}
        </div>
      )}
    </RecoverableSection>
  );
}
