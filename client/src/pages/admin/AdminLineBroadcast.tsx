import { UiText } from "@/components/UiText";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  MessageCircle,
  Plus,
  Send,
  Trash2,
  Loader2,
  Users,
  Eye,
  AlertTriangle,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { PaginationBar } from "@/components/StatusBadge";
import { BROADCAST_STATUS_MAP } from "@/lib/statusMaps";
import {
  AdminActionBar,
  AdminRecordShell,
  AdminRuleHelp,
  AdminWorkSections,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import {
  encodeLinePending,
  estimateLineRecipients,
  LEGACY_LINE_LEVELS,
  linePendingStorageKey,
  linePreviewImage,
  lineTargetLabel,
  originalLineResult,
  readLinePending,
  type BroadcastResult,
  type BroadcastTarget,
  type LinkedLineUser,
} from "@/components/admin/workspace-27-line";

type BroadcastRecord = BroadcastTarget & {
  id: number;
  title: string;
  message: string;
  imageUrl?: string | null;
  status: string;
  sentAt?: string | Date | null;
  sentCount?: number | null;
  failedCount?: number | null;
};
type WorkStep = "target" | "content" | "confirm" | "result";
type BroadcastForm = {
  title: string;
  message: string;
  imageUrl: string;
  targetType: "all" | "specific" | "level";
  targetFilter: { level?: string; userIds?: string };
};

export default function AdminLineBroadcast() {
  const { user, sessionScope } = useAuth();
  return (
    <AdminDashboardLayout>
      <LineBroadcastContent
        key={`${user?.id ?? "loading"}:${sessionScope.accountId}:${sessionScope.epoch}`}
        accountId={user?.id ?? null}
      />
    </AdminDashboardLayout>
  );
}

export function LineBroadcastContent({
  accountId,
}: {
  accountId: number | null;
}) {
  const [work, setWork] = useState("drafts");
  const [showCreate, setShowCreate] = useState(false);
  const [selection, setSelection] = useState<{
    id: number;
    step: WorkStep;
  } | null>(null);
  const [results, setResults] = useState<Record<number, BroadcastResult>>({});
  const [pending, setPending] = useState<Record<number, true>>(() => {
    try {
      return accountId
        ? readLinePending(
            window.sessionStorage.getItem(linePendingStorageKey(accountId))
          )
        : {};
    } catch {
      return {};
    }
  });
  const pendingRef = useRef(pending);
  const requestSession = useRef(getWebSession());
  const [confirmSend, setConfirmSend] = useState<BroadcastRecord | null>(null);
  const utils = trpc.useUtils();
  const linkedUsers = trpc.admin.lineBroadcast.linkedUsers.useQuery();
  useAdminLeaveGuard(false, Object.keys(pending).length > 0);

  const rememberPending = (next: Record<number, true>): boolean => {
    pendingRef.current = next;
    setPending(next);
    try {
      if (!accountId) return false;
      window.sessionStorage.setItem(
        linePendingStorageKey(accountId),
        encodeLinePending(next)
      );
      return true;
    } catch {
      return false;
    }
  };
  const saveResult = (id: number, result: BroadcastResult) =>
    setResults(current => ({ ...current, [id]: result }));
  const resolveOriginal = (record: BroadcastRecord) => {
    const result = originalLineResult(record);
    if (!result) return;
    const next = { ...pendingRef.current };
    delete next[record.id];
    rememberPending(next);
    saveResult(record.id, result);
    utils.admin.lineBroadcast.list.invalidate();
  };
  const deleteMutation = trpc.admin.lineBroadcast.delete.useMutation({
    retry: false,
    onSuccess: () => {
      if (!isCurrentWebSession(requestSession.current)) return;
      toast.success("已刪除");
      utils.admin.lineBroadcast.list.invalidate();
    },
    onError: e => {
      if (isCurrentWebSession(requestSession.current)) toast.error(e.message);
    },
  });
  const sendMutation = trpc.admin.lineBroadcast.send.useMutation({
    retry: false,
    onSuccess: (r, input) => {
      if (!isCurrentWebSession(requestSession.current)) return;
      const next = { ...pendingRef.current };
      delete next[input.id];
      rememberPending(next);
      saveResult(input.id, {
        state: "sent",
        sentCount: r.sentCount,
        failedCount: r.failedCount,
      });
      toast.success(`推播完成：成功 ${r.sentCount}，失敗 ${r.failedCount}`);
      utils.admin.lineBroadcast.list.invalidate();
      utils.admin.lineBroadcast.getById.invalidate({ id: input.id });
      setSelection({ id: input.id, step: "result" });
      setConfirmSend(null);
    },
    onError: (e, input) => {
      if (!isCurrentWebSession(requestSession.current)) return;
      saveResult(input.id, { state: "unknown", message: e.message });
      setSelection({ id: input.id, step: "result" });
      setConfirmSend(null);
      toast.error("發送結果待確認，請查詢原推播紀錄，勿重新發送。");
    },
  });
  const openRecord = (id: number, step: WorkStep = "target") => {
    setSelection({ id, step });
  };
  const askSend = (record: BroadcastRecord) => {
    if (
      record.status !== "draft" ||
      results[record.id]?.state === "sent" ||
      pendingRef.current[record.id] ||
      sendMutation.isPending ||
      deleteMutation.isPending
    )
      return;
    if (
      estimateLineRecipients(
        record,
        linkedUsers.data,
        !!linkedUsers.error || linkedUsers.isFetching
      ) === null
    )
      return;
    setConfirmSend(record);
  };
  const sendConfirmed = () => {
    if (
      !confirmSend ||
      pendingRef.current[confirmSend.id] ||
      sendMutation.isPending
    )
      return;
    if (
      estimateLineRecipients(
        confirmSend,
        linkedUsers.data,
        !!linkedUsers.error || linkedUsers.isFetching
      ) === null
    )
      return;
    requestSession.current = getWebSession();
    const id = confirmSend.id;
    if (!accountId || requestSession.current.accountId !== accountId) return;
    if (!rememberPending({ ...pendingRef.current, [id]: true })) {
      const next = { ...pendingRef.current };
      delete next[id];
      rememberPending(next);
      toast.error(
        "無法保存原推播核對索引，尚未送出；請確認瀏覽器可保存工作紀錄。"
      );
      setConfirmSend(null);
      return;
    }
    setSelection({ id, step: "result" });
    sendMutation.mutate({ id });
  };
  const deleteDraft = (record: BroadcastRecord) => {
    if (
      record.status !== "draft" ||
      results[record.id]?.state === "sent" ||
      pendingRef.current[record.id] ||
      sendMutation.isPending ||
      deleteMutation.isPending
    )
      return;
    if (window.confirm("確定刪除此推播草稿？")) {
      requestSession.current = getWebSession();
      deleteMutation.mutate({ id: record.id });
    }
  };
  const count = confirmSend
    ? estimateLineRecipients(
        confirmSend,
        linkedUsers.data,
        !!linkedUsers.error || linkedUsers.isFetching
      )
    : null;
  const inRecord = showCreate || !!selection;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">LINE 推播管理</h1>
          <p className="text-muted-foreground">
            <UiText
              id="copy.565f35ca5a0f0050340d"
              fallback="管理 LINE 推播訊息，向綁定 LINE 的會員發送通知"
            />
          </p>
        </div>
        <Badge variant="outline" className="gap-1 whitespace-normal">
          <Users className="h-3.5 w-3.5" />
          已綁定 LINE：
          {linkedUsers.data && !linkedUsers.error && !linkedUsers.isFetching
            ? `${linkedUsers.data.length} 人`
            : "待確認"}
        </Badge>
      </div>
      {Object.keys(pending).length > 0 && (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-amber-300 p-3 text-sm"
        >
          <p>發送中或結果待確認，只能查詢原推播紀錄，不可重送或刪除。</p>
          <div className="flex flex-wrap gap-2">
            {Object.keys(pending).map(id => (
              <Button
                key={id}
                type="button"
                variant="outline"
                disabled={sendMutation.isPending || showCreate}
                onClick={() => openRecord(Number(id), "result")}
              >
                核對原推播 #{id}
              </Button>
            ))}
          </div>
        </div>
      )}
      <section
        aria-label="推播草稿與紀錄清單"
        hidden={inRecord}
        inert={inRecord ? true : undefined}
      >
        <AdminWorkSections
          active={work}
          onSelect={setWork}
          sections={[
            {
              id: "drafts",
              label: "草稿",
              content: (
                <>
                  <Button
                    type="button"
                    onClick={() => setShowCreate(true)}
                    className="min-h-11"
                  >
                    <Plus className="mr-1 h-4 w-4" />
                    新增推播草稿
                  </Button>
                  <BroadcastList
                    status="draft"
                    title="推播草稿"
                    pending={pending}
                    busy={sendMutation.isPending || deleteMutation.isPending}
                    onOpen={openRecord}
                    onDelete={deleteDraft}
                  />
                </>
              ),
            },
            {
              id: "history",
              label: "發送紀錄",
              content: (
                <BroadcastHistory
                  pending={pending}
                  busy={sendMutation.isPending || deleteMutation.isPending}
                  onOpen={openRecord}
                  onDelete={deleteDraft}
                />
              ),
            },
          ]}
        />
      </section>
      {showCreate && (
        <CreateBroadcastWorkspace
          linkedUsers={linkedUsers}
          onClose={() => setShowCreate(false)}
          onCreated={() => utils.admin.lineBroadcast.list.invalidate()}
          onOpen={id => {
            setShowCreate(false);
            openRecord(id, "confirm");
          }}
        />
      )}
      {selection && (
        <BroadcastRecordWorkspace
          key={selection.id}
          id={selection.id}
          initialStep={selection.step}
          requestedStep={selection.step}
          linkedUsers={linkedUsers}
          result={results[selection.id]}
          locked={!!pending[selection.id]}
          sending={sendMutation.isPending}
          onBack={() => setSelection(null)}
          onSend={askSend}
          onOriginal={resolveOriginal}
        />
      )}
      {confirmSend && (
        <Dialog
          open
          onOpenChange={open => {
            if (!open && !sendMutation.isPending) setConfirmSend(null);
          }}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-500" />
                確認發送推播
              </DialogTitle>
              <DialogDescription>
                <UiText
                  id="copy.ccbbff3ecce65e6523f2"
                  fallback="此操作無法撤銷，請確認以下資訊後再發送。"
                />
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <p className="break-words font-medium">{confirmSend.title}</p>
              <p>發送對象：{lineTargetLabel(confirmSend)}</p>
              <p>預計發送人數：{count === null ? "待確認" : `${count} 人`}</p>
              <p>訊息內容與圖片請在整頁預覽核對。這次只發送此筆已保存草稿。</p>
              {count === 0 && <ZeroRecipients />}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={sendMutation.isPending}
                onClick={() => setConfirmSend(null)}
              >
                取消
              </Button>
              <Button
                type="button"
                onClick={sendConfirmed}
                disabled={
                  sendMutation.isPending ||
                  count === null ||
                  !!pending[confirmSend.id]
                }
                className="bg-[#06C755] text-white hover:bg-[#05b34a]"
              >
                <Send className="mr-1 h-4 w-4" />
                確認發送（{count === null ? "人數待確認" : `${count} 人`}）
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function BroadcastHistory(props: {
  pending: Record<number, true>;
  busy: boolean;
  onOpen: (id: number, step?: WorkStep) => void;
  onDelete: (record: BroadcastRecord) => void;
}) {
  const [status, setStatus] = useState("sent");
  return (
    <div className="space-y-4">
      <Label htmlFor="line-history-status">紀錄狀態</Label>
      <select
        id="line-history-status"
        aria-label="紀錄狀態"
        value={status}
        onChange={e => setStatus(e.target.value)}
        className="min-h-11 max-w-full rounded-md border bg-background px-3"
      >
        <option value="sent">已發送</option>
        <option value="sending">發送中</option>
        <option value="failed">發送失敗</option>
        <option value="scheduled">排程中（原紀錄）</option>
        <option value="">全部原紀錄</option>
      </select>
      <BroadcastList
        key={status}
        {...props}
        status={status || undefined}
        title="發送紀錄"
      />
    </div>
  );
}
function BroadcastList({
  status,
  title,
  pending,
  busy,
  onOpen,
  onDelete,
}: {
  status?: string;
  title: string;
  pending: Record<number, true>;
  busy: boolean;
  onOpen: (id: number, step?: WorkStep) => void;
  onDelete: (record: BroadcastRecord) => void;
}) {
  const [page, setPage] = useState(1);
  const query = trpc.admin.lineBroadcast.list.useQuery({
    page,
    limit: 20,
    status,
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-[#06C755]" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>無法讀取推播清單：{query.error.message}</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => query.refetch()}
            >
              重新查詢清單
            </Button>
          </div>
        ) : !query.data?.data?.length ? (
          <div className="py-8 text-center text-muted-foreground">
            <UiText
              id="copy.da4a2f6ce201bf518104"
              fallback="尚無推播紀錄，點擊「新增推播」建立第一則推播訊息。"
            />
          </div>
        ) : (
          <div className="space-y-3">
            {query.data.data.map(b => {
              const display = BROADCAST_STATUS_MAP[b.status];
              return (
                <div
                  key={b.id}
                  className="flex min-w-0 flex-wrap items-start gap-3 rounded-lg border p-4 hover:bg-muted/30"
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-words font-medium">{b.title}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${display?.color ?? "bg-muted"}`}
                      >
                        {pending[b.id]
                          ? "結果待確認"
                          : (display?.label ?? b.status)}
                      </span>
                    </div>
                    <p className="break-words text-sm text-muted-foreground">
                      {b.message}
                    </p>
                    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                      <span>目標：{lineTargetLabel(b)}</span>
                      {b.sentAt && (
                        <span>
                          發送時間：{new Date(b.sentAt).toLocaleString("zh-TW")}
                        </span>
                      )}
                      {b.status === "sent" && (
                        <span>
                          成功 {b.sentCount ?? "待確認"} / 失敗{" "}
                          {b.failedCount ?? "待確認"}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() =>
                        onOpen(
                          b.id,
                          pending[b.id] || b.status !== "draft"
                            ? "result"
                            : "target"
                        )
                      }
                    >
                      <Eye className="mr-1 h-4 w-4" />
                      查看推播
                    </Button>
                    {b.status === "draft" && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          disabled={busy || !!pending[b.id]}
                          onClick={() => onOpen(b.id, "confirm")}
                        >
                          <Send className="mr-1 h-4 w-4" />
                          核對發送
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11 text-destructive"
                          disabled={busy || !!pending[b.id]}
                          onClick={() => onDelete(b)}
                        >
                          <Trash2 className="mr-1 h-4 w-4" />
                          刪除草稿
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
            <PaginationBar
              page={page}
              total={query.data.total}
              limit={20}
              onPageChange={setPage}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

type LinkedQuery = {
  data?: LinkedLineUser[];
  error?: { message: string } | null;
  isFetching: boolean;
  refetch: () => Promise<unknown>;
};
function CreateBroadcastWorkspace({
  linkedUsers,
  onClose,
  onCreated,
  onOpen,
}: {
  linkedUsers: LinkedQuery;
  onClose: () => void;
  onCreated: () => void;
  onOpen: (id: number) => void;
}) {
  const [step, setStep] = useState<WorkStep>("target");
  const [form, setForm] = useState<BroadcastForm>({
    title: "",
    message: "",
    imageUrl: "",
    targetType: "all",
    targetFilter: {},
  });
  const [savedId, setSavedId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const expected = useRef(getWebSession());
  const dirty =
    savedId === null &&
    !!(
      form.title ||
      form.message ||
      form.imageUrl ||
      form.targetType !== "all" ||
      form.targetFilter.level
    );
  const createMutation = trpc.admin.lineBroadcast.create.useMutation({
    retry: false,
    onSuccess: r => {
      if (!isCurrentWebSession(expected.current)) return;
      busyRef.current = false;
      setSavedId(r.id);
      setError("");
      setStep("result");
      toast.success("推播已建立（草稿）");
      onCreated();
    },
    onError: e => {
      if (!isCurrentWebSession(expected.current)) return;
      busyRef.current = false;
      setError(e.message);
      toast.error(e.message);
    },
  });
  const count = estimateLineRecipients(
    form,
    linkedUsers.data,
    !!linkedUsers.error || linkedUsers.isFetching
  );
  const targetReady =
    form.targetType === "all" ||
    (form.targetType === "level" && !!form.targetFilter.level);
  const contentReady =
    !!form.title.trim() &&
    !!form.message.trim() &&
    (!form.imageUrl || !!linePreviewImage(form.imageUrl));
  const save = () => {
    if (!targetReady || !contentReady || busyRef.current || savedId !== null)
      return;
    busyRef.current = true;
    expected.current = getWebSession();
    setError("");
    createMutation.mutate({
      ...form,
      imageUrl: form.imageUrl || undefined,
      targetFilter: form.targetType !== "all" ? form.targetFilter : undefined,
    });
  };
  const locked = createMutation.isPending || savedId !== null;
  return (
    <AdminRecordShell
      title="新增 LINE 推播草稿"
      summary={
        <>
          <UiText
            id="copy.a978f7e5021fbfa4db23"
            fallback="建立後為草稿狀態，確認內容後再手動發送。"
          />
          <p>
            發送對象：{lineTargetLabel(form)}；預計人數：
            {count === null ? "待確認" : `${count} 人`}
          </p>
        </>
      }
      onBack={onClose}
      dirty={dirty}
      blocked={createMutation.isPending}
      backLabel="返回推播清單"
    >
      <AdminWorkSections
        active={step}
        onSelect={id => setStep(id as WorkStep)}
        disabled={createMutation.isPending}
        sections={[
          {
            id: "target",
            label: "1 對象",
            content: (
              <div className="space-y-4">
                <Label htmlFor="line-target">發送對象</Label>
                <Select
                  value={form.targetType}
                  disabled={locked}
                  onValueChange={v =>
                    setForm(f => ({
                      ...f,
                      targetType: v as BroadcastForm["targetType"],
                    }))
                  }
                >
                  <SelectTrigger id="line-target" aria-label="發送對象">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      <UiText
                        id="copy.ea1b0257c284eb97ed7c"
                        fallback="全部已綁定 LINE 會員"
                      />
                    </SelectItem>
                    <SelectItem value="level">依會員等級</SelectItem>
                  </SelectContent>
                </Select>
                <div
                  hidden={form.targetType !== "level"}
                  inert={form.targetType !== "level" ? true : undefined}
                >
                  <Label htmlFor="line-level">會員等級</Label>
                  <Select
                    value={form.targetFilter.level ?? ""}
                    disabled={locked}
                    onValueChange={level =>
                      setForm(f => ({ ...f, targetFilter: { level } }))
                    }
                  >
                    <SelectTrigger id="line-level" aria-label="會員等級">
                      <SelectValue placeholder="選擇等級" />
                    </SelectTrigger>
                    <SelectContent>
                      {LEGACY_LINE_LEVELS.map(level => (
                        <SelectItem key={level} value={level}>
                          {level === "NORMAL" ? "一般會員" : level}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <AdminRuleHelp title="發送對象與人數">
                  <p>
                    只沿原已綁定 LINE
                    會員清單與原會員等級核對，不推算會員方案。指定會員僅保留原紀錄。
                  </p>
                  <p>
                    預計人數是目前查詢估算；保存草稿不會發送，實際結果以原推播紀錄為準。
                  </p>
                </AdminRuleHelp>
              </div>
            ),
          },
          {
            id: "content",
            label: "2 內容與預覽",
            content: (
              <div className="space-y-4">
                <div>
                  <Label htmlFor="line-title">標題</Label>
                  <Input
                    id="line-title"
                    aria-label="推播標題"
                    value={form.title}
                    maxLength={256}
                    disabled={locked}
                    onChange={e =>
                      setForm(f => ({ ...f, title: e.target.value }))
                    }
                    placeholder="推播標題"
                  />
                </div>
                <div>
                  <Label htmlFor="line-message">訊息內容</Label>
                  <Textarea
                    id="line-message"
                    aria-label="推播訊息內容"
                    value={form.message}
                    maxLength={5000}
                    disabled={locked}
                    onChange={e =>
                      setForm(f => ({ ...f, message: e.target.value }))
                    }
                    rows={8}
                  />
                </div>
                <div>
                  <Label htmlFor="line-image">
                    圖片網址（選填，需可公開讀取）
                  </Label>
                  <Input
                    id="line-image"
                    aria-label="圖片網址"
                    value={form.imageUrl}
                    disabled={locked}
                    onChange={e =>
                      setForm(f => ({ ...f, imageUrl: e.target.value }))
                    }
                    placeholder="https://..."
                  />
                  {form.imageUrl && !linePreviewImage(form.imageUrl) && (
                    <p role="alert" className="text-sm text-destructive">
                      請輸入有效的 http 或 https 圖片網址。
                    </p>
                  )}
                </div>
                <MessagePreview
                  title={form.title}
                  message={form.message}
                  imageUrl={form.imageUrl}
                />
              </div>
            ),
          },
          {
            id: "confirm",
            label: "3 人數確認",
            content: (
              <div className="space-y-4">
                <TargetSummary
                  target={form}
                  count={count}
                  onRefresh={() => linkedUsers.refetch()}
                />
                <MessagePreview
                  title={form.title}
                  message={form.message}
                  imageUrl={form.imageUrl}
                />
                <p className="text-sm">
                  這一步只保存草稿，不會發送
                  LINE。保存後仍須核對原草稿，再確認不可撤銷發送。
                </p>
                {!targetReady && (
                  <p role="alert" className="text-sm text-destructive">
                    請先選擇會員等級。
                  </p>
                )}
                {!contentReady && (
                  <p role="alert" className="text-sm text-destructive">
                    請填寫標題、訊息內容，並確認圖片網址。
                  </p>
                )}
              </div>
            ),
          },
          {
            id: "result",
            label: "4 發送結果",
            content: (
              <div role="status" className="space-y-3">
                <p>
                  {savedId === null
                    ? "尚未保存草稿，尚未發送。"
                    : `已保存草稿 #${savedId}，尚未發送。`}
                </p>
                {savedId !== null && (
                  <Button type="button" onClick={() => onOpen(savedId)}>
                    查看草稿並核對發送
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />
      <AdminActionBar
        status={
          error ? (
            <span role="alert" className="text-destructive">
              保存草稿未完成：{error}
            </span>
          ) : savedId !== null ? (
            `已保存草稿 #${savedId}，尚未發送。`
          ) : (
            "保存範圍：此筆推播的對象、內容與圖片。"
          )
        }
      >
        {step === "target" && (
          <Button
            type="button"
            disabled={!targetReady || createMutation.isPending}
            onClick={() => setStep("content")}
          >
            下一步：內容與預覽
          </Button>
        )}
        {step === "content" && (
          <Button
            type="button"
            disabled={!targetReady || !contentReady || createMutation.isPending}
            onClick={() => setStep("confirm")}
          >
            下一步：人數確認
          </Button>
        )}
        {step === "confirm" && (
          <Button
            type="button"
            disabled={
              !targetReady ||
              !contentReady ||
              createMutation.isPending ||
              savedId !== null
            }
            onClick={save}
          >
            {createMutation.isPending && (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            )}
            保存草稿（不發送）
          </Button>
        )}
        {step === "result" && savedId === null && (
          <Button type="button" onClick={() => setStep("confirm")}>
            返回確認草稿
          </Button>
        )}
      </AdminActionBar>
    </AdminRecordShell>
  );
}

function BroadcastRecordWorkspace({
  id,
  initialStep,
  requestedStep,
  linkedUsers,
  result,
  locked,
  sending,
  onBack,
  onSend,
  onOriginal,
}: {
  id: number;
  initialStep: WorkStep;
  requestedStep: WorkStep;
  linkedUsers: LinkedQuery;
  result?: BroadcastResult;
  locked: boolean;
  sending: boolean;
  onBack: () => void;
  onSend: (record: BroadcastRecord) => void;
  onOriginal: (record: BroadcastRecord) => void;
}) {
  const [localStep, setLocalStep] = useState<{
    step: WorkStep;
    requested: WorkStep;
  }>({ step: initialStep, requested: requestedStep });
  const step =
    localStep.requested === requestedStep ? localStep.step : requestedStep;
  const query = trpc.admin.lineBroadcast.getById.useQuery({ id });
  const record = query.data;
  const currentResult =
    result?.state === "sent"
      ? result
      : record
        ? (originalLineResult(record) ?? result)
        : result;
  const count = record
    ? estimateLineRecipients(
        record,
        linkedUsers.data,
        !!linkedUsers.error || linkedUsers.isFetching
      )
    : null;
  const choose = (value: string) =>
    setLocalStep({ step: value as WorkStep, requested: requestedStep });
  const refreshOriginal = async () => {
    const expected = getWebSession();
    const fresh = await query.refetch();
    if (isCurrentWebSession(expected) && !fresh.error && fresh.data)
      onOriginal(fresh.data);
  };
  const canSend =
    !!record &&
    record.status === "draft" &&
    !locked &&
    !sending &&
    !query.error &&
    !query.isFetching &&
    count !== null;
  return (
    <AdminRecordShell
      title={record?.title ?? `推播 #${id}`}
      summary={
        <>
          <p>
            原推播 #{id}；狀態：
            {locked
              ? "發送中或結果待確認"
              : currentResult?.state === "sent"
                ? "已發送"
                : record
                  ? (BROADCAST_STATUS_MAP[record.status]?.label ??
                    record.status)
                  : "待確認"}
          </p>
          {record && <p>發送對象：{lineTargetLabel(record)}</p>}
        </>
      }
      onBack={onBack}
      blocked={sending || locked}
      backLabel="返回推播清單"
    >
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <p role="alert" className="text-sm text-destructive">
          無法讀取原推播紀錄：{query.error.message}
        </p>
      ) : !record ? (
        <p className="text-muted-foreground">
          找不到這筆推播，可能已被刪除或無權查看。
        </p>
      ) : (
        <AdminWorkSections
          active={step}
          onSelect={choose}
          sections={[
            {
              id: "target",
              label: "1 對象",
              content: (
                <TargetSummary
                  target={record}
                  count={count}
                  onRefresh={() => linkedUsers.refetch()}
                />
              ),
            },
            {
              id: "content",
              label: "2 內容與預覽",
              content: (
                <MessagePreview
                  title={record.title}
                  message={record.message}
                  imageUrl={record.imageUrl}
                />
              ),
            },
            {
              id: "confirm",
              label: "3 人數確認",
              content: (
                <div className="space-y-4">
                  <TargetSummary
                    target={record}
                    count={count}
                    onRefresh={() => linkedUsers.refetch()}
                  />
                  <MessagePreview
                    title={record.title}
                    message={record.message}
                    imageUrl={record.imageUrl}
                  />
                  <p className="rounded-lg border border-amber-300 p-3 text-sm">
                    <UiText
                      id="copy.ccbbff3ecce65e6523f2"
                      fallback="此操作無法撤銷，請確認以下資訊後再發送。"
                    />
                  </p>
                  {record.status !== "draft" && (
                    <p role="alert" className="text-sm">
                      這筆不是草稿，只能查看原發送紀錄，不可重新發送。
                    </p>
                  )}
                </div>
              ),
            },
            {
              id: "result",
              label: "4 發送結果",
              content: (
                <div className="space-y-3">
                  <ResultSummary
                    result={currentResult}
                    locked={locked}
                    sending={sending}
                    status={record.status}
                  />
                  {record.sentAt && (
                    <p className="text-sm">
                      發送時間：
                      {new Date(record.sentAt).toLocaleString("zh-TW")}
                    </p>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
      <AdminActionBar
        status={
          <ResultSummary
            result={currentResult}
            locked={locked}
            sending={sending}
            status={record?.status}
          />
        }
      >
        {record && step === "target" && (
          <Button type="button" onClick={() => choose("content")}>
            下一步：內容與預覽
          </Button>
        )}
        {record && step === "content" && (
          <Button type="button" onClick={() => choose("confirm")}>
            下一步：人數確認
          </Button>
        )}
        {record && step === "confirm" && record.status === "draft" && (
          <Button
            type="button"
            disabled={!canSend || currentResult?.state === "sent"}
            onClick={() => onSend(record)}
            className="bg-[#06C755] text-white hover:bg-[#05b34a]"
          >
            <Send className="mr-1 h-4 w-4" />
            核對完成，確認發送
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={sending || query.isFetching}
          onClick={refreshOriginal}
        >
          查詢原推播紀錄（不重送）
        </Button>
      </AdminActionBar>
    </AdminRecordShell>
  );
}
function Loading() {
  return (
    <div className="flex items-center justify-center py-8 text-muted-foreground">
      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
      載入中...
    </div>
  );
}
function ZeroRecipients() {
  return (
    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
      <UiText
        id="copy.ed1f7f58f337b1218dff"
        fallback="目前沒有符合條件的已綁定 LINE 會員，發送後不會有人收到訊息。"
      />
    </p>
  );
}
function TargetSummary({
  target,
  count,
  onRefresh,
}: {
  target: BroadcastTarget;
  count: number | null;
  onRefresh: () => unknown;
}) {
  return (
    <div className="space-y-3 rounded-lg border p-4">
      <p>發送對象：{lineTargetLabel(target)}</p>
      <p>
        預計發送人數：
        <strong className="text-[#06C755]">
          {count === null ? "待確認" : `${count} 人`}
        </strong>
      </p>
      {count === null && (
        <p role="alert" className="text-sm text-amber-700">
          人數尚未確認，請查詢原已綁定會員資料；不能把待確認當成 0
          人，也不會改成全部會員。
        </p>
      )}
      {count === 0 && <ZeroRecipients />}
      <Button type="button" variant="outline" onClick={() => onRefresh()}>
        重新查詢已綁定會員人數
      </Button>
      <p className="text-xs text-muted-foreground">
        這是目前已綁定清單的估算，不代表實際送達；發送結果以原推播紀錄為準。
      </p>
    </div>
  );
}
function MessagePreview({
  title,
  message,
  imageUrl,
}: {
  title: string;
  message: string;
  imageUrl?: string | null;
}) {
  const image = linePreviewImage(imageUrl);
  return (
    <Card>
      <CardHeader>
        <CardTitle>訊息預覽</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="break-words whitespace-pre-wrap rounded-lg bg-muted/50 p-4">{`${title}\n\n${message}`}</p>
        {image && (
          <img
            src={image}
            alt="推播圖片預覽"
            className="h-auto max-w-full rounded-lg"
          />
        )}
        {imageUrl && !image && (
          <p role="alert" className="text-sm text-destructive">
            圖片網址無法安全預覽，請核對原網址。
          </p>
        )}
      </CardContent>
    </Card>
  );
}
function ResultSummary({
  result,
  locked,
  sending,
  status,
}: {
  result?: BroadcastResult | null;
  locked: boolean;
  sending: boolean;
  status?: string;
}) {
  if (sending)
    return <p role="status">發送中，請勿離開或重送；結果會保留於此筆推播。</p>;
  if (result?.state === "sent")
    return (
      <p role="status">
        已完成發送：成功 {result.sentCount ?? "待確認"}，失敗{" "}
        {result.failedCount ?? "待確認"}。不會重送失敗訊息。
      </p>
    );
  if (locked || result?.state === "unknown" || status === "sending")
    return (
      <div role="alert" className="text-amber-700">
        <p>發送結果待確認，請查詢原推播紀錄，勿重新發送。</p>
        {result?.message && (
          <p className="break-words">原回覆：{result.message}</p>
        )}
      </div>
    );
  if (status === "draft") return <p>已保存草稿，尚未發送。</p>;
  return (
    <p>
      原紀錄狀態：
      {status ? (BROADCAST_STATUS_MAP[status]?.label ?? status) : "待確認"}
      。只查詢原紀錄，不重新發送。
    </p>
  );
}
