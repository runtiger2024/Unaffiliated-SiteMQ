import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { PiggyBank, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  cashCreditOverpaymentInputSchema,
  cashPreviewOverpaymentInputSchema,
  type CashCreditOverpaymentInput,
  type CashCreditResult,
  type CashOperationReceipt,
  type CashOverpaymentPreview,
  type CashPreviewOverpaymentInput,
} from "@shared/cashWallet";
import type { WebSession } from "@/lib/v402W0/session";

export interface AdminCashOverpaymentAPI {
  previewOverpayment(
    input: CashPreviewOverpaymentInput
  ): Promise<CashOverpaymentPreview>;
  creditOverpayment(
    input: CashCreditOverpaymentInput
  ): Promise<CashCreditResult>;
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
  return `${sign}NT$ ${(magnitude / BigInt("100")).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${(magnitude % BigInt("100")).toString().padStart(2, "0")}`;
}
export const ADMIN_CASH_JOURNAL_KEY = "runpiggy-admin-cash-overpayment-1211-v1";
const journalRowSchema = z
  .object({
    version: z.literal(1),
    actorId: z.number().int().positive().max(2147483647),
    input: cashCreditOverpaymentInputSchema,
    state: z.enum(["PENDING", "CONFIRMED"]),
  })
  .strict();
const journalSchema = z.array(journalRowSchema);
type JournalRow = z.infer<typeof journalRowSchema>;
function sourceIdentity(input: CashPreviewOverpaymentInput): string {
  // Same source irrespective of owner, amount, actor, shipment or operation key.
  return JSON.stringify([
    input.source.kind,
    input.source.bankAccountScope.trim(),
    input.source.receiptReference.trim(),
  ]);
}
function readJournal(): JournalRow[] {
  const raw = window.localStorage.getItem(ADMIN_CASH_JOURNAL_KEY);
  return raw === null ? [] : journalSchema.parse(JSON.parse(raw));
}
function writeJournal(rows: JournalRow[]) {
  const raw = JSON.stringify(journalSchema.parse(rows));
  window.localStorage.setItem(ADMIN_CASH_JOURNAL_KEY, raw);
  if (window.localStorage.getItem(ADMIN_CASH_JOURNAL_KEY) !== raw)
    throw Error("原操作識別無法可靠保存，未送出。");
}
const initialForm = {
  userId: "",
  shipmentId: "",
  paymentId: "",
  bankTransferId: "",
  expectedShipmentRevision: "",
  bankAccountScope: "",
  receiptReference: "",
  received: "",
  allocated: "",
  returned: "",
  amount: "",
  evidenceReference: "",
  customerConsentReference: "",
  legacyCreditReviewReference: "",
  reason: "",
};
type Form = typeof initialForm;
function parseId(value: string): number {
  if (!/^[1-9]\d*$/.test(value.trim()))
    throw Error("原 owner、單號、付款、轉帳及版本都須填正整數。");
  const n = BigInt(value.trim());
  if (n > BigInt("2147483647")) throw Error("原資料編號超過範圍。");
  return Number(n); // IDs only; no cash conversion.
}
function formInput(form: Form): CashPreviewOverpaymentInput {
  const input = cashPreviewOverpaymentInputSchema.parse({
    userId: parseId(form.userId),
    expectedShipmentRevision: parseId(form.expectedShipmentRevision),
    source: {
      kind: "BANK_RECEIPT",
      bankAccountScope: form.bankAccountScope,
      receiptReference: form.receiptReference,
      shipmentId: parseId(form.shipmentId),
      paymentId: parseId(form.paymentId),
      bankTransferId: parseId(form.bankTransferId),
      receivedCents: parseOverpaymentTwd(form.received),
      allocatedToOriginalCents: parseOverpaymentTwd(form.allocated),
      alreadyReturnedCents: parseOverpaymentTwd(form.returned),
      evidenceReference: form.evidenceReference,
    },
    amountCents: parseOverpaymentTwd(form.amount),
    reason: form.reason,
    customerConsentReference: form.customerConsentReference,
    legacyCreditReviewReference: form.legacyCreditReviewReference,
  });
  const remaining =
    BigInt(input.source.receivedCents) -
    BigInt(input.source.allocatedToOriginalCents) -
    BigInt(input.source.alreadyReturnedCents);
  if (remaining <= BigInt("0") || remaining.toString() !== input.amountCents)
    throw Error(
      "本次須結轉全部可留存溢繳：實收 − 原應收 − 已退；不得部分分次入帳。"
    );
  return input;
}
function validatePreview(
  preview: CashOverpaymentPreview,
  input: CashPreviewOverpaymentInput
) {
  if (!preview.eligible || !preview.token)
    throw Error(preview.reason || "來源尚不符合結轉資格。");
  if (
    preview.sourceShipment.id !== input.source.shipmentId ||
    preview.sourceShipment.userId !== input.userId ||
    preview.sourceShipment.revision !== input.expectedShipmentRevision ||
    preview.sourcePayment?.id !== input.source.paymentId ||
    preview.sourcePayment.amountCents !==
      input.source.allocatedToOriginalCents ||
    preview.expectedAmountCents !== input.amountCents ||
    preview.receivedCents !== input.source.receivedCents ||
    preview.allocatedToOriginalCents !==
      input.source.allocatedToOriginalCents ||
    preview.alreadyReturnedCents !== input.source.alreadyReturnedCents ||
    !/^[a-f0-9]{64}$/.test(preview.token)
  )
    throw Error(
      "原 owner／付款／版本／精確金額與預覽不一致；不能入帳，請重新查證。"
    );
}
function validateResult(result: CashCreditResult, row: JournalRow) {
  const input = row.input;
  if (
    result.kind !== "OVERPAYMENT_CREDIT" ||
    result.operationKey !== input.operationKey ||
    result.userId !== input.userId ||
    result.sourceShipmentId !== input.source.shipmentId ||
    result.sourcePaymentId !== input.source.paymentId ||
    result.amountCents !== input.amountCents ||
    !/^[0-9a-f-]{36}$/i.test(result.operationId) ||
    !/^(0|[1-9]\d{0,11})$/.test(result.balanceBeforeCents) ||
    !/^(0|[1-9]\d{0,11})$/.test(result.balanceAfterCents) ||
    BigInt(result.balanceBeforeCents) + BigInt(result.amountCents) !==
      BigInt(result.balanceAfterCents)
  )
    throw Error("原收據身分或精確餘額不符，維持鎖定，不重送。");
}
function describeError(error: unknown): string {
  return error instanceof z.ZodError
    ? "請補齊全部原資料、可查證據、客戶同意、舊入帳核對與原因，並確認長度。"
    : error instanceof Error
      ? error.message
      : "結果未能確認。";
}

export function AdminCashOverpayment1211({
  actor,
  sessionScope,
  isCurrentSession,
  api,
}: AdminCashOverpayment1211Props) {
  const [form, setForm] = useState<Form>(initialForm);
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [pending, setPending] = useState<JournalRow | null>(null),
    [result, setResult] = useState<CashCreditResult | null>(null);
  const [review, setReview] = useState<{
    input: CashPreviewOverpaymentInput;
    preview: CashOverpaymentPreview;
  } | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const busyRef = useRef(false),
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
    authority.current.scope.epoch === sessionScope.epoch &&
    isCurrentSession(sessionScope);
  useEffect(() => {
    mounted.current = true;
    setReady(false);
    setReview(null);
    setAcknowledged(false);
    setForm(initialForm);
    setResult(null);
    setPending(null);
    if (!fullAdmin)
      return () => {
        mounted.current = false;
        sequence.current++;
      };
    try {
      const rows = readJournal();
      const original = rows.find(
        row => row.actorId === actor.id && row.state === "PENDING"
      );
      setPending(original ?? null);
      setReady(true);
      if (original) setMessage("已恢復原操作識別；只查原收據，不重新入帳。");
    } catch {
      setMessage("無法可靠讀取原操作紀錄；所有入帳鎖定，請由完整管理員查證。");
    }
    const storage = (event: StorageEvent) => {
      if (event.key !== ADMIN_CASH_JOURNAL_KEY && event.key !== null) return;
      sequence.current++;
      setReview(null);
      setAcknowledged(false);
      try {
        const rows = readJournal();
        setPending(
          previous =>
            previous ??
            rows.find(
              row => row.actorId === actor.id && row.state === "PENDING"
            ) ??
            null
        );
      } catch {
        setReady(false);
        setMessage("原來源紀錄無法確認，停止新入帳。");
      }
    };
    window.addEventListener("storage", storage);
    return () => {
      mounted.current = false;
      sequence.current++;
      window.removeEventListener("storage", storage);
    };
  }, [actor.id, fullAdmin, sessionScope.epoch]);

  const locked = !ready || busy || !!pending || !!result;
  function change(key: keyof Form, value: string) {
    if (locked) return;
    sequence.current++;
    setForm(previous => ({ ...previous, [key]: value }));
    setReview(null);
    setAcknowledged(false);
    setMessage("");
  }
  async function preview() {
    if (!fullAdmin || !current() || locked || busyRef.current) return;
    const request = ++sequence.current;
    busyRef.current = true;
    setBusy(true);
    setReview(null);
    setAcknowledged(false);
    setMessage("");
    try {
      const input = formInput(form);
      const original = readJournal().find(
        row => sourceIdentity(row.input) === sourceIdentity(input)
      );
      if (original) {
        setPending(original);
        throw Error(
          "此銀行來源已有原操作識別（可能尚未確認）；不可換 owner、管理員或新 key 再入帳。請查原收據。"
        );
      }
      const response = await api.previewOverpayment(input);
      if (!current() || request !== sequence.current) return;
      setReview({ input, preview: response });
      validatePreview(response, input);
      setMessage(
        "已核對只讀預覽，尚未入帳；請完整核對以下原資料，再明確確認。"
      );
    } catch (error) {
      if (current() && request === sequence.current)
        setMessage(describeError(error));
    } finally {
      busyRef.current = false;
      if (current()) setBusy(false);
    }
  }
  function accept(response: CashCreditResult, original: JournalRow) {
    validateResult(response, original);
    const rows = readJournal(),
      index = rows.findIndex(
        row =>
          row.actorId === original.actorId &&
          row.input.operationKey === original.input.operationKey
      );
    if (
      index < 0 ||
      JSON.stringify(rows[index].input) !== JSON.stringify(original.input)
    )
      throw Error("本機原操作紀錄不一致，維持鎖定。");
    rows[index] = { ...original, state: "CONFIRMED" };
    writeJournal(rows);
    setResult(response);
    setPending(null);
    setReview(null);
    setAcknowledged(false);
    setMessage(
      "原不可變收據已確認，溢繳已結轉現金；原應收、付款與發票金額不變。此來源仍防重。"
    );
  }
  async function send() {
    if (
      !fullAdmin ||
      !current() ||
      locked ||
      busyRef.current ||
      !review ||
      !acknowledged
    )
      return;
    busyRef.current = true;
    setBusy(true);
    let original: JournalRow | null = null;
    try {
      validatePreview(review.preview, review.input);
      const rows = readJournal();
      if (
        rows.some(
          row => sourceIdentity(row.input) === sourceIdentity(review.input)
        )
      )
        throw Error("此原來源已被另一操作鎖住，不能建立新 key。");
      original = {
        version: 1,
        actorId: actor.id,
        state: "PENDING",
        input: cashCreditOverpaymentInputSchema.parse({
          ...review.input,
          confirmationToken: review.preview.token,
          operationKey: window.crypto.randomUUID().replace(/-/g, ""),
        }),
      };
      writeJournal([...rows, original]); // Must succeed, including readback, BEFORE any mutation.
      setPending(original);
    } catch (error) {
      if (current()) {
        setReady(false);
        setMessage(`${describeError(error)} 未送出入帳，請查證本機原紀錄。`);
        setBusy(false);
      }
      busyRef.current = false;
      return;
    }
    try {
      const response = await api.creditOverpayment(original.input);
      if (current()) accept(response, original);
    } catch (error) {
      if (current())
        setMessage(
          `${describeError(error)} 原結果尚未確認；只查原 actor／key 收據，不能換來源或重送。`
        );
    } finally {
      busyRef.current = false;
      if (current()) setBusy(false);
    }
  }
  async function receipt() {
    if (!fullAdmin || !current() || busyRef.current || !pending) return;
    busyRef.current = true;
    setBusy(true);
    const original = pending;
    try {
      const response = await api.adminOperationReceipt({
        actorId: original.actorId,
        operationKey: original.input.operationKey,
      });
      if (!current()) return;
      if (
        response.state !== "CONFIRMED" ||
        !response.result ||
        !("kind" in response.result) ||
        response.result.kind !== "OVERPAYMENT_CREDIT"
      )
        setMessage(
          "原收據查无／仍 UNKNOWN，不代表未入帳。原 actor、key 與來源持續鎖定；不能重送或自行清除。"
        );
      else accept(response.result, original);
    } catch (error) {
      if (current())
        setMessage(
          `${describeError(error)} 讀取失敗不是零或未入帳，維持原來源鎖。`
        );
    } finally {
      busyRef.current = false;
      if (current()) setBusy(false);
    }
  }
  if (!fullAdmin)
    return (
      <section
        className="rounded-2xl border border-primary/10 p-5 text-base leading-7"
        aria-label="溢繳結轉權限"
      >
        <h2 className="text-xl font-bold">溢繳結轉現金</h2>
        <p>
          僅限目前有效的完整管理員。模組職務權限不能代替金融授權；伺服器會再次重驗身分。
        </p>
      </section>
    );
  const field = (
    key: keyof Form,
    label: string,
    maxLength?: number,
    money = false
  ) => (
    <label className="block min-w-0 space-y-1.5" key={key}>
      <span className="font-semibold">{label}</span>
      <Input
        aria-label={label}
        className="min-h-11 rounded-xl text-base md:text-base"
        value={form[key]}
        onChange={event => change(key, event.target.value)}
        maxLength={maxLength}
        inputMode={money ? "decimal" : undefined}
        autoComplete="off"
      />
    </label>
  );
  let canConfirm = false;
  if (review) {
    try {
      validatePreview(review.preview, review.input);
      canConfirm = true;
    } catch {
      /* Ineligible previews remain visible, never writable. */
    }
  }
  return (
    <section
      aria-label="溢繳結轉現金"
      className="min-w-0 space-y-5 rounded-[24px] border border-primary/15 bg-background p-4 text-base leading-7 shadow-sm sm:p-6"
      style={{ overflowWrap: "anywhere" }}
    >
      <header>
        <div className="flex items-center gap-3">
          <PiggyBank
            aria-hidden="true"
            className="h-7 w-7 shrink-0 text-primary"
          />
          <h2 className="text-2xl font-black">溢繳結轉現金</h2>
        </div>
        <p className="mt-2 text-muted-foreground">
          只處理一筆可查銀行實收對一張原來源單的全部剩餘溢繳。不是儲值、點數或任意調帳，不改原應收
          D、不補造付款／發票。
        </p>
        <p className="mt-2 flex items-start gap-2 text-primary">
          <ShieldCheck aria-hidden="true" className="mt-1 h-5 w-5 shrink-0" />
          目前操作管理員 #{actor.id}
          ；伺服器於原交易內重驗完整管理員與來源資格，不因畫面可見而放行。
        </p>
      </header>
      {!pending && !result && (
        <>
          <fieldset
            disabled={locked}
            className="grid min-w-0 gap-4 sm:grid-cols-2"
          >
            <legend className="mb-3 text-lg font-bold">
              原 owner 與 canonical 來源（全部必填）
            </legend>
            {field("userId", "原資產所有人 userId")}
            {field("shipmentId", "原來源 shipmentId")}
            {field("paymentId", "原來源 paymentId")}
            {field("bankTransferId", "原來源 bankTransferId")}
            {field("expectedShipmentRevision", "原集運單 revision")}
            {field("bankAccountScope", "管理方收款帳戶穩定 scope", 64)}
            {field(
              "receiptReference",
              "銀行唯一交易序號（非末五碼／截圖）",
              128
            )}
            {field("received", "銀行實收 NT$", 32, true)}
            {field("allocated", "原應收 D NT$（既有 points 後）", 32, true)}
            {field("returned", "已退回 NT$（未退明填 0）", 32, true)}
            {field("amount", "本次全部結轉 NT$", 32, true)}
            {field("evidenceReference", "原可查對帳證據 reference", 256)}
            {field("customerConsentReference", "客戶同意留存 reference", 256)}
            {field(
              "legacyCreditReviewReference",
              "舊入帳已核對且未重複 reference",
              256
            )}
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="font-semibold">溢繳結轉原因</span>
              <Textarea
                aria-label="溢繳結轉原因"
                className="min-h-24 rounded-xl text-base md:text-base"
                maxLength={500}
                value={form.reason}
                onChange={event => change("reason", event.target.value)}
              />
            </label>
          </fieldset>
          <p className="rounded-xl bg-primary/5 p-3">
            必須先核對是否曾透過舊調整／儲值入帳。銀行末五碼、客戶截圖或隨意備註不能當唯一收款來源。已入帳或無法查明時，不能再結轉。
          </p>
          <Button
            className="min-h-11 h-auto w-full whitespace-normal rounded-xl py-3 text-base font-bold sm:w-auto"
            disabled={locked}
            onClick={() => void preview()}
          >
            {busy ? "核對中，請稍候" : "先核對預覽（不入帳）"}
          </Button>
        </>
      )}
      {review && (
        <section
          aria-label="原來源完整對照"
          className="space-y-3 rounded-2xl border border-primary/20 p-4"
        >
          <h3 className="text-xl font-bold">原來源完整對照・尚未入帳</h3>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <div>
              <dt>原 owner／目前 actor</dt>
              <dd>
                #{review.input.userId} ／ #{actor.id}
              </dd>
            </div>
            <div>
              <dt>原單／付款／銀行轉帳／revision</dt>
              <dd>
                #{review.input.source.shipmentId} ／ #
                {review.input.source.paymentId} ／ #
                {review.input.source.bankTransferId} ／{" "}
                {review.input.expectedShipmentRevision}
              </dd>
            </div>
            <div>
              <dt>伺服器 canonical owner／revision／狀態</dt>
              <dd>
                #{review.preview.sourceShipment.userId} ／{" "}
                {review.preview.sourceShipment.revision} ／{" "}
                {review.preview.sourceShipment.status}
              </dd>
            </div>
            <div>
              <dt>伺服器原付款 ID／狀態</dt>
              <dd>
                {review.preview.sourcePayment
                  ? `#${review.preview.sourcePayment.id} ／ ${review.preview.sourcePayment.status}`
                  : "待查證（不是無付款）"}
              </dd>
            </div>
            <div>
              <dt>收款帳戶穩定 scope／银行唯一序號</dt>
              <dd>
                {review.input.source.bankAccountScope} ／{" "}
                {review.input.source.receiptReference}
              </dd>
            </div>
            <div>
              <dt>原應收 D（伺服器 canonical）</dt>
              <dd>
                {formatOverpaymentCents(
                  review.preview.sourcePayment?.amountCents ?? null
                )}
              </dd>
            </div>
            <div>
              <dt>銀行實收（管理員有證據聲明）</dt>
              <dd>
                {formatOverpaymentCents(review.input.source.receivedCents)}
              </dd>
            </div>
            <div>
              <dt>實收 − 原應收 D 差額</dt>
              <dd>
                {formatOverpaymentCents(
                  review.preview.sourcePayment
                    ? (
                        BigInt(review.input.source.receivedCents) -
                        BigInt(review.preview.sourcePayment.amountCents)
                      ).toString()
                    : null
                )}
              </dd>
            </div>
            <div>
              <dt>已退回</dt>
              <dd>
                {formatOverpaymentCents(
                  review.input.source.alreadyReturnedCents
                )}
              </dd>
            </div>
            <div>
              <dt>本次全部結轉／伺服器重算可結轉</dt>
              <dd>
                {formatOverpaymentCents(review.input.amountCents)} ／{" "}
                {formatOverpaymentCents(review.preview.expectedAmountCents)}
              </dd>
            </div>
            <div>
              <dt>原可查證據</dt>
              <dd>{review.input.source.evidenceReference}</dd>
            </div>
            <div>
              <dt>客戶同意</dt>
              <dd>{review.input.customerConsentReference}</dd>
            </div>
            <div>
              <dt>舊入帳已核對且未重複</dt>
              <dd>{review.input.legacyCreditReviewReference}</dd>
            </div>
            <div>
              <dt>原因</dt>
              <dd>{review.input.reason}</dd>
            </div>
            <div>
              <dt>資料讀取時間（不保證現在仍符合）</dt>
              <dd>{review.preview.readAt}</dd>
            </div>
          </dl>
          {!canConfirm && (
            <p role="alert">
              {review.preview.reason ||
                "原資料不一致或確認 token 無效；不能入帳。"}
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
                  我已完整核對原 owner、來源、銀行實收、原應收
                  D、已退、客戶同意與舊入帳，确认無重複；此筆只結轉一次，送出後不明只查原收據，不換
                  key 重送。
                </span>
              </label>
              <Button
                className="min-h-11 h-auto w-full whitespace-normal rounded-xl py-3 text-base font-bold"
                disabled={locked || !acknowledged}
                onClick={() => void send()}
              >
                最後確認：一次結轉{" "}
                {formatOverpaymentCents(review.input.amountCents)} 入現金
              </Button>
            </>
          )}
        </section>
      )}
      {pending && (
        <section
          aria-label="原待確認操作"
          className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4"
        >
          <h3 className="text-xl font-bold">原結果待確認・來源鎖定</h3>
          <p>
            原 actor #{pending.actorId} ／ key {pending.input.operationKey}
          </p>
          <p>
            原 owner #{pending.input.userId}；單 #
            {pending.input.source.shipmentId}、付款 #
            {pending.input.source.paymentId}、轉帳 #
            {pending.input.source.bankTransferId}、revision{" "}
            {pending.input.expectedShipmentRevision}
          </p>
          <p>
            來源 {pending.input.source.bankAccountScope} ／{" "}
            {pending.input.source.receiptReference}；本次{" "}
            {formatOverpaymentCents(pending.input.amountCents)}
          </p>
          <p>
            原實收 {formatOverpaymentCents(pending.input.source.receivedCents)}
            ；原應收 D{" "}
            {formatOverpaymentCents(
              pending.input.source.allocatedToOriginalCents
            )}
            ；實收差額{" "}
            {formatOverpaymentCents(
              (
                BigInt(pending.input.source.receivedCents) -
                BigInt(pending.input.source.allocatedToOriginalCents)
              ).toString()
            )}
            ；已退{" "}
            {formatOverpaymentCents(pending.input.source.alreadyReturnedCents)}
          </p>
          <p>
            原可查證據 {pending.input.source.evidenceReference}；客戶同意{" "}
            {pending.input.customerConsentReference}；舊入帳核對{" "}
            {pending.input.legacyCreditReviewReference}
          </p>
          <p>原原因：{pending.input.reason}</p>
          <p>
            逾時、拒絕或查無收據，都不是「未入帳」。禁止更換來源、人或 key
            重送。
          </p>
          <Button
            className="min-h-11 h-auto whitespace-normal rounded-xl py-3 text-base"
            variant="outline"
            disabled={busy}
            onClick={() => void receipt()}
          >
            只查原 actor／key 收據（不入帳）
          </Button>
        </section>
      )}
      {result && (
        <section
          aria-label="已確認溢繳收據"
          className="space-y-2 rounded-2xl border border-green-200 bg-green-50 p-4"
        >
          <h3 className="text-xl font-bold">原溢繳結轉收據已確認</h3>
          <p>
            operation {result.operationId} ／ key {result.operationKey}
          </p>
          <p>
            原 owner #{result.userId}；來源單 #{result.sourceShipmentId}、付款 #
            {result.sourcePaymentId}；結轉{" "}
            {formatOverpaymentCents(result.amountCents)}
          </p>
          <p>
            結轉前 {formatOverpaymentCents(result.balanceBeforeCents)} → 結轉後{" "}
            {formatOverpaymentCents(result.balanceAfterCents)}
          </p>
          <p>
            原收據時間 {result.createdAt}；
            {result.replayed ? "查得原已保存結果，未再次入帳" : "已保存原結果"}
          </p>
          <Button
            className="min-h-11 h-auto whitespace-normal rounded-xl py-3 text-base"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setForm(initialForm);
              setResult(null);
              setMessage("");
            }}
          >
            建立另一來源草稿（此來源仍防重）
          </Button>
        </section>
      )}
      <p role="status" aria-live="polite" className="font-medium">
        {message}
      </p>
    </section>
  );
}
