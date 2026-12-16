import { UiText } from "@/components/UiText";
import { formatMoneyCents } from "@/lib/money";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { PiggyBank } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type {
  CashCreditResult,
  CashOperationReceipt,
} from "@shared/cashWallet";
import {
  AdminRecordShell,
  AdminRuleHelp,
  AdminWorkSections,
} from "@/components/admin/AdminWorkspaces";
import {
  canSelectWalletStep,
  type WalletStep,
  type WalletWorkspaceState,
} from "@/components/admin/workspace-16-wallet";
import {
  previewResolvedOverpaymentInputSchema,
  creditResolvedOverpaymentInputSchema,
  type PreviewResolvedOverpaymentInput,
  type CreditResolvedOverpaymentInput,
  type ResolvedOverpaymentSource,
  type ResolveOverpaymentResult,
  type ResolvedOverpaymentPreview,
  type UploadOverpaymentAttachmentInput,
  type OverpaymentAttachmentResult,
  type OverpaymentAttachmentReadResult,
} from "@shared/cashWalletOverpayment";
import type { WebSession } from "@/lib/v402W0/session";
import {
  ADMIN_CASH_JOURNAL_KEY,
  ADMIN_CASH_JOURNAL_V2_KEY,
  readOverpaymentJournal,
  writeOverpaymentJournal,
  difference,
  sameSource,
  journalAmount,
  journalSnapshot,
  resolvedMembersSchema,
  resolvedPreviewSchema,
  validateResolvedPreview,
  validateOverpaymentResult,
  type OverpaymentJournalRow,
  type V2JournalRow,
} from "./adminCashOverpaymentJournal";
export {
  ADMIN_CASH_JOURNAL_KEY,
  ADMIN_CASH_JOURNAL_V2_KEY,
} from "./adminCashOverpaymentJournal";

export interface AdminCashOverpaymentAPI {
  resolveOverpayment(input: {
    query: string;
  }): Promise<ResolveOverpaymentResult>;
  uploadOverpaymentAttachment(
    input: UploadOverpaymentAttachmentInput
  ): Promise<OverpaymentAttachmentResult>;
  previewResolvedOverpayment(
    input: PreviewResolvedOverpaymentInput
  ): Promise<ResolvedOverpaymentPreview>;
  creditResolvedOverpayment(
    input: CreditResolvedOverpaymentInput
  ): Promise<CashCreditResult>;
  readOverpaymentAttachment(input: {
    operationId: string;
  }): Promise<OverpaymentAttachmentReadResult>;
  adminOperationReceipt(input: {
    actorId: number;
    operationKey: string;
  }): Promise<CashOperationReceipt>;
}
export interface AdminCashOverpayment1211Props {
  actor: { id: number; role: string; isActive: boolean };
  sessionScope: WebSession;
  isCurrentSession(expected: WebSession): boolean;
  api: AdminCashOverpaymentAPI;
  onWorkspaceStateChange?(state: WalletWorkspaceState): void;
  onReturnToHistory?(): void;
}
/** Cash values never pass through Number, parseFloat, rounding, or locale floats. */
export function parseOverpaymentTwd(value: string): string {
  const text = value.trim();
  if (!/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(text))
    throw Error("台幣請填非負十進位金額，最多兩位小數；空白不是零。");
  const [whole, fraction = ""] = text.split(".");
  const cents = BigInt(whole) * BigInt("100") + BigInt(fraction.padEnd(2, "0"));
  if (cents > BigInt("999999999999"))
    throw Error("金額超過現金帳戶可承載範圍。");
  return cents.toString();
}
export function formatOverpaymentCents(value: string | null): string {
  if (value === null) return "待查證（不是零）";
  if (!/^-?(0|[1-9]\d*)$/.test(value)) return "金額待查證";
  const n = BigInt(value),
    sign = n < BigInt("0") ? "−" : "",
    magnitude = n < BigInt("0") ? -n : n;
  return `${sign}NT$ ${formatMoneyCents(magnitude)}`;
}
function describeError(error: unknown): string {
  if (error instanceof z.ZodError)
    return "資料尚未完整或已變更，請重新搜尋來源、核對金額、原因與上傳憑證。";
  const message = error instanceof Error ? error.message : "";
  return /[\u3400-\u9fff]/.test(message) && !/[A-Za-z_]{12,}/.test(message)
    ? message
    : "操作未能確認，請檢查連線與操作權限後再查核；若已送出結轉，請只查原收據。";
}
const MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;
const attachmentSchema = z
  .object({
    attachmentToken: z.string().min(40).max(4096),
    fileName: z.string().min(1).max(160),
  })
  .strict();
const attachmentReadSchema = z
  .object({
    fileName: z.string().min(1).max(160),
    mimeType: z.enum(MIME_TYPES),
    base64: z
      .string()
      .min(4)
      .max(13981016)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
  })
  .strict();
function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new window.FileReader();
    reader.onerror = () => reject(Error("無法讀取檔案，請重新選擇轉帳憑證。"));
    reader.onabort = () => reject(Error("讀取已中止，請重新選擇憑證。"));
    reader.onload = () => {
      const data =
        typeof reader.result === "string" ? reader.result.split(",")[1] : "";
      if (!data) reject(Error("檔案內容為空，請重新選擇憑證。"));
      else resolve(data);
    };
    reader.readAsDataURL(file);
  });
}
const buttonClass =
  "min-h-11 h-auto whitespace-normal rounded-xl py-3 text-base";
const fieldClass = "block min-w-0 space-y-1.5";
const inputClass = "min-h-11 rounded-xl text-base md:text-base";

export function AdminCashOverpayment1211({
  actor,
  sessionScope,
  isCurrentSession,
  api,
  onWorkspaceStateChange,
  onReturnToHistory,
}: AdminCashOverpayment1211Props) {
  const [query, setQuery] = useState(""),
    [members, setMembers] = useState<
      ResolveOverpaymentResult["members"] | null
    >(null);
  const [source, setSource] = useState<ResolvedOverpaymentSource | null>(null);
  const [received, setReceived] = useState(""),
    [reason, setReason] = useState("");
  const [attachment, setAttachment] =
      useState<OverpaymentAttachmentResult | null>(null),
    [fileEpoch, setFileEpoch] = useState(0);
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [pending, setPending] = useState<OverpaymentJournalRow | null>(null),
    [result, setResult] = useState<CashCreditResult | null>(null);
  const [confirmedRow, setConfirmedRow] =
    useState<OverpaymentJournalRow | null>(null);
  const [review, setReview] = useState<{
    input: PreviewResolvedOverpaymentInput;
    preview: ResolvedOverpaymentPreview;
    source: ResolvedOverpaymentSource;
  } | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [localAttachment, setLocalAttachment] = useState<{
    url: string;
    fileName: string;
    mimeType: string;
  } | null>(null);
  const [step, setStep] = useState<WalletStep>("source");
  const blobUrl = useRef<string | null>(null),
    busyRef = useRef(false),
    mounted = useRef(true),
    sequence = useRef(0);
  const fullAdmin =
    actor.role === "admin" &&
    actor.isActive &&
    sessionScope.accountId === actor.id;
  const authority = useRef({
    fullAdmin,
    actorId: actor.id,
    scope: sessionScope,
  });
  authority.current = { fullAdmin, actorId: actor.id, scope: sessionScope };
  const current = () =>
    mounted.current &&
    authority.current.fullAdmin &&
    authority.current.actorId === actor.id &&
    authority.current.scope.accountId === sessionScope.accountId &&
    authority.current.scope.epoch === sessionScope.epoch &&
    isCurrentSession(sessionScope);
  function closeAttachment() {
    if (blobUrl.current) window.URL.revokeObjectURL(blobUrl.current);
    blobUrl.current = null;
    setLocalAttachment(null);
  }
  function resetDraft() {
    setQuery("");
    setMembers(null);
    setSource(null);
    setReceived("");
    setReason("");
    setAttachment(null);
    setFileEpoch(n => n + 1);
    setReview(null);
    setAcknowledged(false);
    setStep("source");
  }
  useEffect(() => {
    mounted.current = true;
    sequence.current++;
    busyRef.current = false;
    setBusy(false);
    setReady(false);
    resetDraft();
    setResult(null);
    setPending(null);
    setConfirmedRow(null);
    setMessage("");
    closeAttachment();
    if (fullAdmin) {
      try {
        const rows = readOverpaymentJournal();
        const original = rows.find(
          row => row.actorId === actor.id && row.state !== "CONFIRMED"
        );
        setPending(original ?? null);
        setReady(true);
        if (original) setMessage("已恢復原操作紀錄；只查原收據，不重新入帳。");
      } catch {
        setMessage(
          "無法可靠讀取原操作紀錄；所有入帳鎖定，請由完整管理員查證，勿清除紀錄。"
        );
      }
    }
    const storage = (event: StorageEvent) => {
      if (
        event.key !== ADMIN_CASH_JOURNAL_KEY &&
        event.key !== ADMIN_CASH_JOURNAL_V2_KEY &&
        event.key !== null
      )
        return;
      sequence.current++;
      busyRef.current = false;
      setBusy(false);
      setReview(null);
      setAcknowledged(false);
      try {
        const rows = readOverpaymentJournal();
        setPending(
          previous =>
            previous ??
            rows.find(
              row => row.actorId === actor.id && row.state !== "CONFIRMED"
            ) ??
            null
        );
      } catch {
        setReady(false);
        setMessage("原來源紀錄無法確認，停止新入帳；請保留紀錄查證。");
      }
    };
    window.addEventListener("storage", storage);
    return () => {
      mounted.current = false;
      sequence.current++;
      if (blobUrl.current) window.URL.revokeObjectURL(blobUrl.current);
      blobUrl.current = null;
      window.removeEventListener("storage", storage);
    };
  }, [actor.id, fullAdmin, sessionScope.epoch]);
  const locked = !ready || busy || !!pending || !!result;
  const dirty =
    fullAdmin &&
    !pending &&
    !result &&
    !!(received || reason || attachment || review);
  useEffect(() => {
    if (pending || result) setStep("result");
  }, [pending, result]);
  useEffect(() => {
    onWorkspaceStateChange?.({ dirty, busy, pending: !!pending });
  }, [dirty, busy, pending, onWorkspaceStateChange]);
  function invalidate() {
    sequence.current++;
    setReview(null);
    setAcknowledged(false);
    setMessage("");
  }
  function finish(request: number) {
    if (current() && request === sequence.current) {
      busyRef.current = false;
      setBusy(false);
    }
  }
  function sourceLock(value: ResolvedOverpaymentSource) {
    const original = readOverpaymentJournal().find(row =>
      sameSource(row, value)
    );
    if (original) {
      setPending(original);
      throw Error(
        "此原來源已有操作紀錄，可能尚未確認；不能換管理員或另建操作再次入帳，請查原收據。"
      );
    }
  }
  async function search() {
    if (!current() || locked || busyRef.current) return;
    invalidate();
    setMembers(null);
    setSource(null);
    setAttachment(null);
    setFileEpoch(n => n + 1);
    const request = sequence.current;
    busyRef.current = true;
    setBusy(true);
    try {
      if (query.trim().length < 2 || query.trim().length > 80)
        throw Error("請輸入至少兩個字的會員 RP 編號或姓名後搜尋。");
      const response = resolvedMembersSchema.parse(
        await api.resolveOverpayment({ query: query.trim() })
      );
      if (!current() || request !== sequence.current) return;
      setMembers(response.members);
      setMessage(
        response.members.length
          ? "請在會員區選擇原訂單來源，再填寫銀行實收。"
          : "找不到會員，請核對 RP 編號或改用完整姓名搜尋。"
      );
    } catch (error) {
      if (current() && request === sequence.current)
        setMessage(describeError(error));
    } finally {
      finish(request);
    }
  }
  async function upload(file: File | undefined) {
    if (!current() || locked || busyRef.current) return;
    invalidate();
    setAttachment(null);
    if (!file) return;
    const request = sequence.current;
    busyRef.current = true;
    setBusy(true);
    try {
      if (!source) throw Error("請先搜尋會員並選擇原訂單來源，再上傳憑證。");
      if (!source.eligible)
        throw Error(source.reason || "此原來源尚不可結轉，請先處理原單。");
      sourceLock(source);
      if (!(MIME_TYPES as readonly string[]).includes(file.type))
        throw Error("憑證只接受 JPG、PNG、WebP 或 PDF，請重新選檔。");
      if (file.size === 0 || file.size > 10 * 1024 * 1024)
        throw Error("憑證須有內容且不超過 10 MiB，請壓縮或重新選檔。");
      if (!file.name.trim() || file.name.length > 160)
        throw Error("檔名須在 160 字以內，請重新命名後上傳。");
      const base64 = await readFile(file);
      if (!current() || request !== sequence.current) return;
      const response = attachmentSchema.parse(
        await api.uploadOverpaymentAttachment({
          sourceId: source.sourceId,
          sourceToken: source.sourceToken,
          fileName: file.name,
          mimeType: file.type as UploadOverpaymentAttachmentInput["mimeType"],
          base64,
        })
      );
      if (!current() || request !== sequence.current) return;
      if (response.fileName !== file.name)
        throw Error("上傳憑證的檔名不符，請重新上傳核對。");
      setAttachment(response);
      setMessage("轉帳憑證已上傳；請另行核對銀行實收，附件不代表已入帳。");
    } catch (error) {
      if (current() && request === sequence.current) {
        setAttachment(null);
        setFileEpoch(n => n + 1);
        setMessage(describeError(error));
      }
    } finally {
      finish(request);
    }
  }
  async function preview() {
    if (!current() || locked || busyRef.current) return;
    invalidate();
    const request = sequence.current;
    busyRef.current = true;
    setBusy(true);
    try {
      if (!source)
        throw Error("請先以 RP 編號或姓名搜尋會員，並選擇原訂單來源。");
      if (!source.eligible)
        throw Error(source.reason || "原來源尚不符合結轉資格，請先核對原單。");
      sourceLock(source);
      const receivedCents = parseOverpaymentTwd(received);
      const amount = difference(receivedCents, source);
      if (amount === null || BigInt(amount) <= BigInt(0))
        throw Error(
          "銀行實收扣除訂單應收與已退金額後，須有正數溢繳才能結轉，請重新核對。"
        );
      if (!reason.trim()) throw Error("請填寫溢繳原因。");
      if (!attachment) throw Error("請先選檔並成功上傳轉帳憑證，再核對預覽。");
      const input = previewResolvedOverpaymentInputSchema.parse({
        sourceId: source.sourceId,
        sourceToken: source.sourceToken,
        receivedCents,
        reason,
        attachmentToken: attachment.attachmentToken,
        adminReconciled: true,
      });
      const response = resolvedPreviewSchema.parse(
        await api.previewResolvedOverpayment(input)
      );
      if (!current() || request !== sequence.current) return;
      setReview({ input, preview: response, source });
      setStep("preview");
      validateResolvedPreview(response, input, source);
      setMessage(
        "已取得唯讀預覽，尚未入帳；請核對原來源與全部金額，再明確確認。"
      );
    } catch (error) {
      if (current() && request === sequence.current)
        setMessage(describeError(error));
    } finally {
      finish(request);
    }
  }
  function accept(response: CashCreditResult, original: OverpaymentJournalRow) {
    validateOverpaymentResult(response, original);
    const rows = readOverpaymentJournal();
    const index = rows.findIndex(
      row =>
        row.version === original.version &&
        row.actorId === original.actorId &&
        row.input.operationKey === original.input.operationKey
    );
    if (index < 0 || journalSnapshot(rows[index]) !== journalSnapshot(original))
      throw Error("本機原操作紀錄不一致，維持鎖定，請查證原收據。");
    rows[index] = { ...original, state: "CONFIRMED" };
    writeOverpaymentJournal(rows, original.version);
    setResult(response);
    setConfirmedRow(original);
    setPending(null);
    setReview(null);
    setAcknowledged(false);
    setMessage(
      "原不可變收據已確認，溢繳已結轉現金；原應收、付款與發票金額不變。此來源仍防重。"
    );
  }
  async function send() {
    if (!current() || locked || busyRef.current || !review || !acknowledged)
      return;
    const request = ++sequence.current;
    busyRef.current = true;
    setBusy(true);
    let original: V2JournalRow;
    try {
      validateResolvedPreview(review.preview, review.input, review.source);
      const rows = readOverpaymentJournal();
      if (rows.some(row => sameSource(row, review.source)))
        throw Error("此原來源已被另一操作鎖住，不能建立新操作。");
      original = {
        version: 2,
        actorId: actor.id,
        state: "PENDING",
        source: review.source,
        amountCents: review.preview.amountCents!,
        input: creditResolvedOverpaymentInputSchema.parse({
          ...review.input,
          confirmationToken: review.preview.confirmationToken,
          operationKey: window.crypto.randomUUID(),
        }),
      };
      writeOverpaymentJournal([...rows, original], 2); // Durable write + exact readback before mutation.
      setPending(original);
    } catch (error) {
      if (current() && request === sequence.current) {
        setReady(false);
        setMessage(`${describeError(error)} 未送出入帳，請查證本機原紀錄。`);
      }
      finish(request);
      return;
    }
    try {
      const response = await api.creditResolvedOverpayment(original.input);
      if (current() && request === sequence.current) accept(response, original);
    } catch (error) {
      if (current() && request === sequence.current)
        setMessage(
          `${describeError(error)} 原結果尚未確認；只查原收據，不能更換來源或重送。`
        );
    } finally {
      finish(request);
    }
  }
  async function receipt() {
    if (!current() || busyRef.current || !pending) return;
    const request = ++sequence.current;
    busyRef.current = true;
    setBusy(true);
    const original = pending;
    try {
      const response = await api.adminOperationReceipt({
        actorId: original.actorId,
        operationKey: original.input.operationKey,
      });
      if (!current() || request !== sequence.current) return;
      if (
        response.state !== "CONFIRMED" ||
        response.retryAllowed !== false ||
        !response.result ||
        !("kind" in response.result) ||
        response.result.kind !== "OVERPAYMENT_CREDIT"
      )
        setMessage(
          "原收據查無／仍待確認，不代表未入帳。原管理員、操作與來源持續鎖定；不能重送或自行清除。"
        );
      else accept(response.result, original);
    } catch (error) {
      if (current() && request === sequence.current)
        setMessage(
          `${describeError(error)} 讀取失敗不是零或未入帳，維持原來源鎖。`
        );
    } finally {
      finish(request);
    }
  }
  async function readAttachment() {
    if (!current() || busyRef.current || !result || confirmedRow?.version !== 2)
      return;
    const request = ++sequence.current;
    busyRef.current = true;
    setBusy(true);
    closeAttachment();
    try {
      const response = attachmentReadSchema.parse(
        await api.readOverpaymentAttachment({ operationId: result.operationId })
      );
      if (!current() || request !== sequence.current) return;
      const binary = window.atob(response.base64);
      if (!binary.length || binary.length > 10 * 1024 * 1024)
        throw Error("憑證內容不完整，請重新查核原附件。");
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      const url = window.URL.createObjectURL(
        new window.Blob([bytes], { type: response.mimeType })
      );
      blobUrl.current = url;
      setLocalAttachment({
        url,
        fileName: response.fileName,
        mimeType: response.mimeType,
      });
    } catch (error) {
      if (current() && request === sequence.current)
        setMessage(describeError(error));
    } finally {
      finish(request);
    }
  }
  if (!fullAdmin)
    return (
      <section
        className="rounded-2xl border border-primary/10 p-5 text-base leading-7"
        aria-label="溢繳結轉權限"
      >
        <h2 className="text-xl font-bold">溢繳結轉現金</h2>
        <p>僅限目前有效的完整管理員。請由有權限的管理員登入後操作。</p>
      </section>
    );
  let amount: string | null = null;
  try {
    if (source && received.trim())
      amount = difference(parseOverpaymentTwd(received), source);
  } catch {
    /* Input error is shown on preview; no guessed cash amount. */
  }
  let canConfirm = false;
  if (review) {
    try {
      validateResolvedPreview(review.preview, review.input, review.source);
      canConfirm = true;
    } catch {
      /* Keep mismatched preview read-only. */
    }
  }
  const readonlyField = (label: string, value: string) => (
    <label className={fieldClass}>
      <span className="font-semibold">{label}</span>
      <Input className={inputClass} aria-label={label} value={value} readOnly />
    </label>
  );
  const sourceName = source
    ? `${source.memberNo || "會員編號尚未建立"} ${source.name || "姓名未登錄"} ／ ${source.shipmentNo || "原單單號未登錄"}`
    : "";
  const sourceContent = (
    <fieldset disabled={locked} className="min-w-0 space-y-4">
      <legend className="mb-3 text-lg font-bold">核對原付款</legend>
      <div className="min-w-0 space-y-2 sm:col-span-2" data-field="會員編號">
        <label className={fieldClass}>
          <span className="font-semibold">會員編號</span>
          <Input
            aria-label="搜尋會員編號或姓名"
            className={inputClass}
            value={query}
            maxLength={80}
            autoComplete="off"
            placeholder="輸入 RP 編號或姓名搜尋"
            onChange={event => {
              if (locked) return;
              invalidate();
              setQuery(event.target.value);
              setMembers(null);
              setSource(null);
              setAttachment(null);
              setFileEpoch(n => n + 1);
            }}
            onKeyDown={event => {
              if (event.key === "Enter") {
                event.preventDefault();
                void search();
              }
            }}
          />
        </label>
        {members === null && (
          <p className="text-muted-foreground">
            <UiText
              id="copy.7f393be453b7fbfd4104"
              fallback={"先搜尋會員，再選擇要核對的原訂單來源。"}
            />
          </p>
        )}
        {members?.length === 0 && (
          <p>
            <UiText
              id="copy.c038228110cafc69db8f"
              fallback={"找不到會員，請核對 RP 編號或姓名後重試。"}
            />
          </p>
        )}
        {members?.map(member => (
          <div
            key={member.userId}
            className="space-y-2 rounded-xl border border-primary/10 p-3"
          >
            <p className="font-semibold">
              {member.memberNo || "會員編號尚未建立"}{" "}
              {member.name || "姓名未登錄"}
            </p>
            {member.sources.length === 0 ? (
              <p>
                <UiText
                  id="copy.cdb37315dacbba9c4132"
                  fallback={
                    "此會員沒有可核對的銀行轉帳原單，請先回原訂單確認付款與轉帳紀錄。"
                  }
                />
              </p>
            ) : (
              member.sources.map(item => (
                <div key={item.sourceId} className="space-y-1">
                  <Button
                    className={`${buttonClass} w-full justify-start text-left`}
                    variant={
                      source?.sourceId === item.sourceId ? "default" : "outline"
                    }
                    aria-pressed={source?.sourceId === item.sourceId}
                    disabled={locked || !item.eligible}
                    onClick={() => {
                      if (locked || source?.sourceId === item.sourceId) return;
                      if (
                        dirty &&
                        !window.confirm("尚有未儲存內容，確定改選原訂單？")
                      )
                        return;
                      invalidate();
                      setSource(item);
                      setAttachment(null);
                      setFileEpoch(n => n + 1);
                    }}
                  >
                    {item.shipmentNo || "原單單號未登錄"}・應收{" "}
                    {formatOverpaymentCents(item.orderReceivableCents)}
                    {source?.sourceId === item.sourceId ? "（已選取）" : ""}
                  </Button>
                  {!item.eligible && (
                    <p>{item.reason || "原來源尚待核對，請先回原訂單處理。"}</p>
                  )}
                </div>
              ))
            )}
          </div>
        ))}
      </div>
      {source && (
        <div className="rounded-xl border p-3">
          <p className="font-semibold">{sourceName}</p>
          <p>
            訂單應收 {formatOverpaymentCents(source.orderReceivableCents)}；已退{" "}
            {formatOverpaymentCents(source.alreadyReturnedCents)}
          </p>
          <p>
            原發票 {source.invoiceNumber || "尚未開立或待查證"}；
            {formatOverpaymentCents(source.invoiceAmountCents)}
          </p>
          <p>請核對此會員與銀行轉帳原單；選取不會入帳或變更原付款。</p>
        </div>
      )}
    </fieldset>
  );
  const dataContent = (
    <fieldset
      disabled={locked}
      className="grid min-w-0 gap-4 sm:grid-cols-2"
      data-testid="overpayment-eight-fields"
    >
      <legend className="mb-3 text-lg font-bold">8 項溢繳資料</legend>
      {readonlyField("會員編號", source?.memberNo || "會員編號尚未建立")}
      <label className={fieldClass}>
        <span className="font-semibold">銀行實收金額</span>
        <Input
          aria-label="銀行實收金額"
          className={inputClass}
          inputMode="decimal"
          maxLength={32}
          autoComplete="off"
          placeholder="請輸入台幣金額"
          value={received}
          onChange={event => {
            if (!locked) {
              invalidate();
              setReceived(event.target.value);
            }
          }}
        />
      </label>
      {readonlyField(
        "訂單應收金額",
        source
          ? formatOverpaymentCents(source.orderReceivableCents)
          : "請先選擇原訂單"
      )}
      <div>
        {readonlyField(
          "溢繳金額",
          source && received
            ? formatOverpaymentCents(amount)
            : "請先選原單並填實收"
        )}
        {source && (
          <p className="mt-1 text-muted-foreground">
            <UiText
              id="copy.3d2e23da6c44ced9aef2"
              fallback={"實收 − 原應收 − 已退 "}
            />
            {formatOverpaymentCents(source.alreadyReturnedCents)}
          </p>
        )}
      </div>
      <label className={fieldClass}>
        <span className="font-semibold">溢繳原因</span>
        <Textarea
          aria-label="溢繳原因"
          className="min-h-24 rounded-xl text-base md:text-base"
          maxLength={500}
          value={reason}
          placeholder="請說明合併、取消或運送方式變更等差額原因"
          onChange={event => {
            if (!locked) {
              invalidate();
              setReason(event.target.value);
            }
          }}
        />
      </label>
      <div className="min-w-0 space-y-1.5 sm:col-span-2">
        <label className={fieldClass}>
          <span className="font-semibold">轉帳憑證</span>
          <Input
            key={fileEpoch}
            aria-label="轉帳憑證"
            className={`${inputClass} h-auto py-2`}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            disabled={locked || !source?.eligible}
            onChange={event => void upload(event.target.files?.[0])}
          />
        </label>
        <p className="text-muted-foreground">
          <UiText
            id="copy.0ab24b2b0525a182715b"
            fallback={
              "JPG、PNG、WebP 或 PDF，最大 10 MiB。上傳後仍須人工核對銀行實收。"
            }
          />
        </p>
        {attachment && <p role="status">已上傳：{attachment.fileName}</p>}
      </div>
      {readonlyField(
        "發票開立金額",
        source
          ? source.invoiceAmountCents === null
            ? source.invoiceNumber
              ? "原發票金額待查證"
              : "尚未開立"
            : formatOverpaymentCents(source.invoiceAmountCents)
          : "請先選擇原訂單"
      )}
      {readonlyField(
        "發票號碼",
        source
          ? source.invoiceNumber ||
              (source.invoiceAmountCents === null
                ? "尚未開立"
                : "原發票號碼待查證")
          : "請先選擇原訂單"
      )}
    </fieldset>
  );
  const previewContent = (review && (
    <section
      aria-label="原來源完整對照"
      className="space-y-3 rounded-2xl border border-primary/20 p-4"
    >
      <h3 className="text-xl font-bold">
        <UiText
          id="copy.9428f6c5ed23aedfc749"
          fallback={"原來源完整對照・尚未入帳"}
        />
      </h3>
      <p>{sourceName}</p>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <div>
          <dt>銀行實收</dt>
          <dd>{formatOverpaymentCents(review.preview.receivedCents)}</dd>
        </div>
        <div>
          <dt>訂單應收</dt>
          <dd>{formatOverpaymentCents(review.preview.orderReceivableCents)}</dd>
        </div>
        <div>
          <dt>實收與應收差額</dt>
          <dd>
            {review.preview.orderReceivableCents === null
              ? "待查證（不是零）"
              : formatOverpaymentCents(
                  (
                    BigInt(review.preview.receivedCents) -
                    BigInt(review.preview.orderReceivableCents)
                  ).toString()
                )}
          </dd>
        </div>
        <div>
          <dt>已退金額</dt>
          <dd>{formatOverpaymentCents(review.preview.alreadyReturnedCents)}</dd>
        </div>
        <div>
          <dt>本次全部結轉</dt>
          <dd>{formatOverpaymentCents(review.preview.amountCents)}</dd>
        </div>
        <div>
          <dt>原因</dt>
          <dd>{review.input.reason}</dd>
        </div>
        <div>
          <dt>轉帳憑證</dt>
          <dd>{attachment?.fileName}</dd>
        </div>
        <div>
          <dt>核對資料時間</dt>
          <dd>{review.preview.readAt}</dd>
        </div>
      </dl>
      {!canConfirm && (
        <p role="alert">
          {review.preview.reason
            ? describeError(Error(review.preview.reason))
            : "原資料不一致或已更新，請重新搜尋核對；不能入帳。"}
        </p>
      )}
      {canConfirm && (
        <>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-primary/5 p-3">
            <input
              aria-label="我已完整核對並同意一次結轉"
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0"
              disabled={locked}
              checked={acknowledged}
              onChange={event => setAcknowledged(event.target.checked)}
            />
            <span>
              <UiText
                id="copy.6192b1539d3c8012b581"
                fallback={
                  "我已核對實收、原應收、已退款及歷史入帳，確認未重複，本次結轉現金而非銀行退款。送出後結果不明時只查原收據，不重新送出。"
                }
              />
            </span>
          </label>
        </>
      )}
    </section>
  )) || <p>請先完成 8 項資料，再按「先核對預覽（不入帳）」取得原資料預覽。</p>;
  const resultContent = (
    <>
      {pending && (
        <section
          aria-label="原待確認操作"
          className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4"
        >
          <h3 className="text-xl font-bold">原結果待確認・來源鎖定</h3>
          <p>
            {pending.version === 2
              ? `${pending.source.memberNo || "會員編號尚未建立"} ${pending.source.name || ""} ／ ${pending.source.shipmentNo || "原單單號未登錄"}`
              : "已保留既有原來源與原管理員的操作紀錄，請查原收據。"}
          </p>
          <p>
            本次 {formatOverpaymentCents(journalAmount(pending))}；原原因：
            {pending.input.reason}
          </p>
          <p>
            逾時、拒絕或查無收據，都不是「未入帳」。來源持續鎖定，禁止更換來源、管理員或新操作重送。
          </p>
        </section>
      )}
      {result && (
        <section
          aria-label="已確認溢繳收據"
          className="space-y-2 rounded-2xl border border-green-200 bg-green-50 p-4"
        >
          <h3 className="text-xl font-bold">原溢繳結轉收據已確認</h3>
          <p>本次結轉 {formatOverpaymentCents(result.amountCents)}</p>
          <p>
            結轉前 {formatOverpaymentCents(result.balanceBeforeCents)} → 結轉後{" "}
            {formatOverpaymentCents(result.balanceAfterCents)}
          </p>
          <p>
            原收據時間 {result.createdAt}；
            {result.replayed ? "查得原已保存結果，未再次入帳" : "已保存原結果"}
          </p>
          {confirmedRow?.version === 2 && (
            <Button
              className={buttonClass}
              variant="outline"
              disabled={busy}
              onClick={() => void readAttachment()}
            >
              查看已保存轉帳憑證
            </Button>
          )}
          {localAttachment && (
            <div className="space-y-2">
              <p>{localAttachment.fileName}</p>
              {localAttachment.mimeType.startsWith("image/") && (
                <img
                  src={localAttachment.url}
                  alt="已保存轉帳憑證"
                  className="max-h-96 max-w-full rounded-xl object-contain"
                />
              )}
              <a
                className="inline-flex min-h-11 items-center text-primary underline"
                href={localAttachment.url}
                download={localAttachment.fileName}
              >
                下載憑證
              </a>
              <Button
                className={buttonClass}
                variant="outline"
                onClick={closeAttachment}
              >
                關閉憑證
              </Button>
            </div>
          )}
        </section>
      )}
      {!pending && !result && <p>尚未送出結轉；請核對預覽後明確確認。</p>}
    </>
  );
  const actions = pending ? (
    <Button
      className={buttonClass}
      variant="outline"
      disabled={busy}
      onClick={() => void receipt()}
    >
      <UiText
        id="copy.ce7742d9a965b0852c8d"
        fallback={"只查原操作收據（不入帳）"}
      />
    </Button>
  ) : result ? (
    <Button
      className={buttonClass}
      variant="outline"
      disabled={busy}
      onClick={() => {
        invalidate();
        closeAttachment();
        resetDraft();
        setResult(null);
        setConfirmedRow(null);
      }}
    >
      <UiText
        id="copy.c56c96b6214a8a04e1e6"
        fallback={"建立另一來源草稿（此來源仍防重）"}
      />
    </Button>
  ) : step === "source" ? (
    source ? (
      <Button
        className={`${buttonClass} font-bold`}
        disabled={locked}
        onClick={() => setStep("data")}
      >
        下一步：核對 8 項資料
      </Button>
    ) : (
      <Button
        className={`${buttonClass} font-bold`}
        disabled={locked}
        onClick={() => void search()}
      >
        {busy ? "搜尋中，請稍候" : "搜尋會員與原單"}
      </Button>
    )
  ) : step === "data" ? (
    <Button
      className={`${buttonClass} font-bold`}
      disabled={locked}
      onClick={() => void preview()}
    >
      {busy ? "核對中，請稍候" : "先核對預覽（不入帳）"}
    </Button>
  ) : (
    <>
      <Button
        className={buttonClass}
        variant="outline"
        disabled={busy}
        onClick={() => setStep("data")}
      >
        返回修改資料
      </Button>
      <Button
        className={`${buttonClass} font-bold`}
        disabled={locked || !canConfirm || !acknowledged}
        onClick={() => void send()}
      >
        最後確認：一次結轉{" "}
        {formatOverpaymentCents(review?.preview.amountCents ?? null)} 入現金
      </Button>
    </>
  );
  return (
    <AdminRecordShell
      title={
        <span className="flex items-center gap-3">
          <PiggyBank
            aria-hidden="true"
            className="h-7 w-7 shrink-0 text-primary"
          />
          溢繳轉入錢包
        </span>
      }
      summary={
        sourceName ||
        (pending?.version === 2
          ? `${pending.source.memberNo || "會員編號尚未建立"} ／ ${pending.source.shipmentNo || "原單單號未登錄"}`
          : confirmedRow?.version === 2
            ? `${confirmedRow.source.memberNo || "會員編號尚未建立"} ／ ${confirmedRow.source.shipmentNo || "原單單號未登錄"}`
            : pending || result
              ? "已保留原來源與原操作紀錄，請核對原收據。"
              : "先搜尋會員，再選擇銀行轉帳原單。")
      }
      onBack={onReturnToHistory ?? (() => setStep("source"))}
      backLabel={onReturnToHistory ? "返回交易紀錄" : "返回核對原付款"}
      dirty={dirty}
      blocked={busy}
      actions={
        <div className="w-full space-y-2">
          <p role="status" aria-live="polite" className="font-medium">
            {message}
          </p>
          {actions}
        </div>
      }
    >
      <AdminRuleHelp title="溢繳結轉說明">
        <UiText
          id="copy.eb34b6310ab4333bf626"
          fallback={
            "核對原訂單的銀行溢繳，一次結轉現金供下次運費抵用；不辦理銀行退款，也不修改原付款與發票。"
          }
        />
      </AdminRuleHelp>
      {pending && (
        <p
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-3"
        >
          結果待確認：只查原收據；來源已鎖定，禁止重送。
        </p>
      )}
      <div>
        <AdminWorkSections
          label="溢繳單案工作"
          active={step}
          disabled={busy}
          onSelect={next => setStep(next as WalletStep)}
          beforeSelect={next =>
            canSelectWalletStep(next, {
              busy,
              hasSource: !!source,
              hasReview: !!review,
              hasPending: !!pending,
              hasResult: !!result,
            })
          }
          sections={[
            { id: "source", label: "核對原付款", content: sourceContent },
            { id: "data", label: "8 項資料", content: dataContent },
            { id: "preview", label: "預覽", content: previewContent },
            { id: "result", label: "確認結果", content: resultContent },
          ]}
        />
      </div>
    </AdminRecordShell>
  );
}
