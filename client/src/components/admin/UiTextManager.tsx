import { useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, Loader2, Search } from "lucide-react";
import {
  useAdminUiTextRead,
  useUiTextAccess,
  type UiTextEntry,
  type UiTextSnapshot,
} from "@/components/UiText";

type Draft = {
  entry: UiTextEntry;
  revision: UiTextSnapshot["revision"];
  title: string;
  body: string;
};
type Recovery = { entry: UiTextEntry; revision: UiTextSnapshot["revision"] };
const PAGE_SIZE = 20;
const LEAVE_MESSAGE = "文字尚未儲存或正在處理，確定要離開並放棄草稿嗎？";
const sameText = (
  a: { title: string; body: string },
  b: { title: string; body: string }
) => a.title === b.title && a.body === b.body;
const validEntry = (
  entry: UiTextEntry | undefined,
  id: string
): entry is UiTextEntry =>
  !!entry &&
  entry.id === id &&
  typeof entry.title === "string" &&
  typeof entry.body === "string" &&
  typeof entry.defaultTitle === "string" &&
  typeof entry.defaultBody === "string" &&
  entry.mode === "editable";
const validRevision = (revision: unknown) =>
  typeof revision === "number" &&
  Number.isSafeInteger(revision) &&
  revision >= 0;
const unsafeText =
  /[<>\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]|(?:javascript|vbscript)\s*:|data\s*:\s*text\/html/i;
function inputError(value: { title: string; body: string }) {
  if (value.title.length > 120) return "標題最多 120 字，請縮短後儲存。";
  if (value.body.length > 4000) return "內容最多 4000 字，請縮短後儲存。";
  if (unsafeText.test(value.title) || unsafeText.test(value.body))
    return "請使用純文字，不要加入 HTML 標籤、程式或控制字元。";
  return "";
}

/** The key discards drafts synchronously whenever actor, role, permissions or session epoch changes. */
export function UiTextManager({
  onDirtyChange,
}: { onDirtyChange?: (dirty: boolean) => void } = {}) {
  const access = useUiTextAccess();
  if (!access.canManage)
    return (
      <Card>
        <CardContent className="py-6 text-sm text-muted-foreground">
          請使用有系統設定權限的帳號管理文字。
        </CardContent>
      </Card>
    );
  return (
    <UiTextManagerSession
      key={access.identity}
      access={access}
      onDirtyChange={onDirtyChange}
    />
  );
}

function UiTextManagerSession({
  access,
  onDirtyChange,
}: {
  access: ReturnType<typeof useUiTextAccess>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const read = useAdminUiTextRead(access);
  const utils = trpc.useUtils();
  const save = trpc.admin.uiText.save.useMutation({ retry: false });
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("all");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const mounted = useRef(true);
  const operation = useRef(false);
  const live = useRef(access);
  live.current = access;
  const current = () =>
    mounted.current &&
    live.current.canManage &&
    live.current.identity === access.identity &&
    live.current.isCurrentSession(access.sessionScope);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const entries = !read.isError ? (read.data?.entries ?? []) : [];
  const selected =
    entries.find(entry => entry.id === selectedId) ?? draft?.entry;
  const dirty = !!draft && !sameText(draft, draft.entry);
  const validation = draft ? inputError(draft) : "";
  const guarded = dirty || pending || !!failure;
  useEffect(() => {
    onDirtyChange?.(guarded);
    return () => onDirtyChange?.(false);
  }, [guarded, onDirtyChange]);

  useEffect(() => {
    if (!guarded) return;
    let safeUrl =
      window.location.pathname + window.location.search + window.location.hash;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor =
        event.target instanceof Element
          ? (event.target.closest("a[href]") as HTMLAnchorElement | null)
          : null;
      if (
        !anchor ||
        anchor.target === "_blank" ||
        anchor.hasAttribute("download") ||
        anchor.href === window.location.href
      )
        return;
      if (!window.confirm(LEAVE_MESSAGE)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const history = (event: Event) => {
      const next =
        window.location.pathname +
        window.location.search +
        window.location.hash;
      if (next === safeUrl) return;
      if (!window.confirm(LEAVE_MESSAGE)) {
        window.history.replaceState(null, "", safeUrl);
        event.stopImmediatePropagation();
      } else safeUrl = next;
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    window.addEventListener("hashchange", history, true);
    window.addEventListener("popstate", history, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
      window.removeEventListener("hashchange", history, true);
      window.removeEventListener("popstate", history, true);
    };
  }, [guarded]);

  // Background refresh never overwrites a selected draft or advances its expected revision.
  useEffect(() => {
    if (!draft && selectedId && read.data && !read.isError) {
      const entry = read.data.entries.find(item => item.id === selectedId);
      if (validEntry(entry, selectedId) && validRevision(read.data.revision)) {
        setDraft({
          entry,
          revision: read.data.revision,
          title: entry.title,
          body: entry.body,
        });
      }
    }
  }, [draft, selectedId, read.data, read.isError]);

  const groups = useMemo(
    () => Array.from(new Set(entries.map(entry => entry.group))),
    [entries]
  );
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return entries.filter(
      entry =>
        (group === "all" || entry.group === group) &&
        (!needle ||
          [
            entry.id,
            entry.label,
            entry.group,
            entry.title,
            entry.body,
            entry.ownerPath ?? "",
          ]
            .join(" ")
            .toLocaleLowerCase()
            .includes(needle))
    );
  }, [entries, group, search]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visiblePage = Math.min(page, pages);
  const choose = (entry: UiTextEntry) => {
    if (entry.id === selectedId || operation.current) return;
    if (guarded && !window.confirm(LEAVE_MESSAGE)) return;
    setSelectedId(entry.id);
    setDraft(
      entry.mode === "editable" &&
        read.data &&
        validRevision(read.data.revision)
        ? {
            entry,
            revision: read.data.revision,
            title: entry.title,
            body: entry.body,
          }
        : null
    );
    setFailure("");
    setNotice("");
    setBlocked(false);
    setRecovery(null);
  };
  const returnToList = () => {
    if (operation.current || pending) return;
    if (guarded && !window.confirm(LEAVE_MESSAGE)) return;
    setSelectedId(null);
    setDraft(null);
    setFailure("");
    setNotice("");
    setBlocked(false);
    setRecovery(null);
  };

  const refreshLatest = async (
    original: Draft,
    requested?: { title: string; body: string }
  ) => {
    setBlocked(true);
    setRecovery(null);
    try {
      const result = await read.refetch({ cancelRefetch: true });
      if (!current()) return;
      const entry = result.data?.entries.find(
        item => item.id === original.entry.id
      );
      if (
        result.isError ||
        !result.data ||
        !validRevision(result.data.revision) ||
        !validEntry(entry, original.entry.id)
      ) {
        setFailure(
          previous =>
            `${previous ? previous + " " : ""}最新資料仍未確認，草稿已保留；請先查詢最新資料。`
        );
        return;
      }
      // Only an actual successful fresh read with matching entry can advance CAS safely.
      if (
        sameText(entry, original.entry) ||
        (requested && sameText(entry, requested))
      ) {
        setDraft(previous =>
          previous && previous.entry.id === entry.id
            ? { ...previous, revision: result.data!.revision }
            : previous
        );
        setBlocked(false);
        setNotice(
          requested && sameText(entry, requested)
            ? "最新文字與剛才送出的內容相同，但本次回應未確認；草稿保留，未自動重送。"
            : "已核對最新版本，草稿保留；請檢查後自行儲存，不會自動重送。"
        );
      } else {
        setRecovery({ entry, revision: result.data.revision });
        setNotice(
          "最新文字與編輯前不同。請先比較下方最新版本，再決定是否保留草稿繼續編輯。"
        );
      }
    } catch {
      if (current())
        setFailure(
          previous =>
            `${previous ? previous + " " : ""}最新資料仍未確認，草稿已保留；請先查詢最新資料。`
        );
    }
  };

  const persist = async (restoreDefault = false) => {
    if (
      !draft ||
      operation.current ||
      blocked ||
      read.isError ||
      !current() ||
      selected?.mode !== "editable"
    )
      return;
    if (
      restoreDefault &&
      !window.confirm("確定恢復這項文字的預設內容？未儲存的草稿將被替換。")
    )
      return;
    const original = draft;
    const requested = restoreDefault
      ? { title: original.entry.defaultTitle, body: original.entry.defaultBody }
      : { title: original.title, body: original.body };
    if (inputError(requested)) {
      setFailure(inputError(requested));
      return;
    }
    operation.current = true;
    setPending(true);
    setFailure("");
    setNotice("");
    setRecovery(null);
    try {
      const result = await save.mutateAsync({
        id: original.entry.id,
        expectedRevision: original.revision,
        title: requested.title,
        body: requested.body,
        ...(restoreDefault ? { restoreDefault: true } : {}),
      });
      if (!current()) return;
      if (
        !validRevision(result.revision) ||
        result.revision !== original.revision + 1 ||
        !validEntry(result.entry, original.entry.id) ||
        !sameText(result.entry, requested)
      ) {
        throw new Error("unconfirmed response");
      }
      setDraft({
        entry: result.entry,
        revision: result.revision,
        title: result.entry.title,
        body: result.entry.body,
      });
      setBlocked(false);
      setNotice(restoreDefault ? "已恢復預設文字。" : "文字已儲存。");
      void Promise.all([
        utils.admin.uiText.list.invalidate(),
        utils.public.uiText.invalidate(),
      ]).catch(() => {
        if (current()) setNotice("文字已儲存；其他位置更新稍後重試讀取。");
      });
    } catch (error) {
      if (!current()) return;
      const conflict =
        (error as { data?: { code?: string } })?.data?.code === "CONFLICT";
      setFailure(
        conflict
          ? "其他人已更新文字，本次未儲存。草稿已保留。"
          : "儲存回應未確認，草稿已保留，請勿重複送出。正在核對最新資料。"
      );
      await refreshLatest(original, requested);
    } finally {
      if (current()) {
        operation.current = false;
        setPending(false);
      }
    }
  };

  return (
    <div className="space-y-4">
      {!selectedId && (
        <Card>
          <CardHeader>
            <CardTitle>文字與規則管理</CardTitle>
            <CardDescription>
              修改說明、頁面描述與推廣規則文字。金額、費率、獎勵條件及功能開關，仍須到原設定修改；改文字不會改變實際規則。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="ui-text-group">分類</Label>
                <select
                  id="ui-text-group"
                  aria-label="文字分類"
                  className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={group}
                  onChange={event => {
                    setGroup(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">全部分類</option>
                  {groups.map(item => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="ui-text-search">搜尋文字</Label>
                <div className="relative mt-1">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="ui-text-search"
                    aria-label="搜尋文字"
                    className="pl-9"
                    value={search}
                    onChange={event => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                    placeholder="名稱、內容或使用位置"
                  />
                </div>
              </div>
            </div>
            {read.isLoading && (
              <p role="status" className="text-sm text-muted-foreground">
                文字載入中…
              </p>
            )}
            {read.isError ? (
              <div role="alert" className="space-y-2 text-sm text-destructive">
                <p>
                  文字清單讀取失敗，不代表沒有資料；暫時無法儲存，原草稿保留。
                </p>
                <Button
                  variant="outline"
                  onClick={() =>
                    draft ? void refreshLatest(draft) : void read.refetch()
                  }
                  disabled={pending || read.isFetching}
                >
                  查詢最新資料
                </Button>
              </div>
            ) : (
              <>
                <div
                  aria-label="文字項目清單"
                  className="grid gap-2 md:grid-cols-2"
                >
                  {filtered
                    .slice(
                      (visiblePage - 1) * PAGE_SIZE,
                      visiblePage * PAGE_SIZE
                    )
                    .map(entry => (
                      <button
                        type="button"
                        key={entry.id}
                        aria-label={`選擇 ${entry.label}`}
                        aria-pressed={selectedId === entry.id}
                        disabled={pending}
                        onClick={() => choose(entry)}
                        className={`rounded-xl border p-3 text-left text-sm transition-colors hover:bg-muted ${selectedId === entry.id ? "border-primary bg-primary/5" : "bg-card"}`}
                      >
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{entry.label}</span>
                          <span className="text-xs text-muted-foreground">
                            {entry.mode === "linked"
                              ? entry.ownerPath
                                ? "原設定管理"
                                : "固定操作規則"
                              : entry.customized
                                ? "已修改"
                                : "預設文字"}
                          </span>
                        </span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {entry.group}
                        </span>
                      </button>
                    ))}
                </div>
                {!read.isLoading && filtered.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    沒有符合條件的文字。
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    共 {filtered.length} 筆 · 第 {visiblePage} / {pages} 頁 ·
                    每頁 20 筆
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={visiblePage <= 1}
                      onClick={() => setPage(visiblePage - 1)}
                    >
                      上一頁文字
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={visiblePage >= pages}
                      onClick={() => setPage(visiblePage + 1)}
                    >
                      下一頁文字
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
      {!selectedId && (
        <p className="text-sm text-muted-foreground">
          請先選擇一項文字，再編輯或前往原設定。
        </p>
      )}
      {selectedId && (
        <>
          <Button variant="outline" disabled={pending} onClick={returnToList}>
            <ArrowLeft aria-hidden="true" className="mr-2 h-4 w-4" />
            返回文字清單
          </Button>
          {read.isError && (
            <div role="alert" className="space-y-2 text-sm text-destructive">
              <p>
                文字清單讀取失敗，不代表沒有資料；暫時無法儲存，原草稿保留。
              </p>
              <Button
                variant="outline"
                onClick={() =>
                  draft ? void refreshLatest(draft) : void read.refetch()
                }
                disabled={pending || read.isFetching}
              >
                查詢最新資料
              </Button>
            </div>
          )}
        </>
      )}
      {selected && (
        <Card>
          <CardHeader>
            <CardTitle>{selected.label}</CardTitle>
            <CardDescription>
              {selected.mode === "linked"
                ? selected.ownerPath
                  ? "此項由原設定管理，不能在這裡改文字代替修改費率或規則。"
                  : "此項是固定操作規則，只供查看；目前沒有可前往的原設定頁，也不提供文字編輯。"
                : "只接受純文字（標題最多 120 字、內容最多 4000 字），不支援 HTML 標籤。"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="break-words text-sm text-muted-foreground">
              使用位置：{selected.ownerPath ?? selected.label} ·{" "}
              {selected.mode === "linked"
                ? selected.ownerPath
                  ? "原設定管理"
                  : "固定操作規則"
                : selected.customized
                  ? "已修改"
                  : "預設文字"}
            </p>
            {selected.ownerPath &&
              selected.ownerPath.startsWith("/admin/") &&
              !selected.ownerPath.startsWith("//") && (
                <Button variant="outline" asChild>
                  <a href={selected.ownerPath}>前往原設定</a>
                </Button>
              )}
            {selected.mode === "linked" && !selected.ownerPath && (
              <p className="text-sm text-muted-foreground">
                固定操作規則不能用改文字取代；本頁不會變更金額、費率、獎勵條件或實際操作限制。
              </p>
            )}
            {selected.mode === "linked" && !selected.ownerPath && (
              <div
                aria-label="固定規則原文"
                className="rounded-xl border bg-muted/30 p-4"
              >
                <h3 className="mb-2 text-sm font-medium">原始說明（唯讀）</h3>
                <p className="whitespace-pre-wrap break-words text-sm">
                  {selected.defaultBody}
                </p>
                {selected.id === "copy.747200831a8998b825e2" && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    此為封存頁面的固定介紹；原費率設定不會自動改寫這段文字。
                  </p>
                )}
              </div>
            )}
            {selected.mode === "editable" && draft && (
              <>
                <div>
                  <Label htmlFor="ui-text-title">標題（純文字）</Label>
                  <Textarea
                    id="ui-text-title"
                    aria-label="文字標題"
                    rows={2}
                    value={draft.title}
                    disabled={pending}
                    onChange={event => {
                      setDraft({ ...draft, title: event.target.value });
                      setNotice("");
                    }}
                  />
                </div>
                <div>
                  <Label htmlFor="ui-text-body">內容（純文字）</Label>
                  <Textarea
                    id="ui-text-body"
                    aria-label="文字內容"
                    rows={8}
                    value={draft.body}
                    disabled={pending}
                    onChange={event => {
                      setDraft({ ...draft, body: event.target.value });
                      setNotice("");
                    }}
                  />
                </div>
                <div
                  aria-label="文字預覽"
                  className="rounded-xl border bg-muted/30 p-4"
                >
                  <h3 className="mb-2 text-sm font-medium">預覽</h3>
                  <p className="whitespace-pre-wrap break-words font-semibold">
                    {draft.title}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                    {draft.body}
                  </p>
                </div>
                {validation && (
                  <p role="alert" className="text-sm text-destructive">
                    {validation}
                  </p>
                )}
                {failure && (
                  <p role="alert" className="text-sm text-destructive">
                    {failure}
                  </p>
                )}
                {notice && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {notice}
                  </p>
                )}
                {recovery && (
                  <div
                    aria-label="最新版本比較"
                    className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4"
                  >
                    <h3 className="text-sm font-medium">
                      目前已儲存的最新文字
                    </h3>
                    <p className="whitespace-pre-wrap break-words text-sm font-medium">
                      {recovery.entry.title}
                    </p>
                    <p className="whitespace-pre-wrap break-words text-sm">
                      {recovery.entry.body}
                    </p>
                    <Button
                      variant="outline"
                      disabled={pending}
                      onClick={() => {
                        setDraft({ ...draft, revision: recovery.revision });
                        setRecovery(null);
                        setBlocked(false);
                        setNotice(
                          "已採用核對後的最新版本號，草稿未改；請檢查後自行儲存。"
                        );
                      }}
                    >
                      採用最新版本並保留草稿
                    </Button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    disabled={
                      pending ||
                      blocked ||
                      read.isError ||
                      !dirty ||
                      !!validation
                    }
                    onClick={() => void persist()}
                  >
                    {pending && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    儲存文字
                  </Button>
                  <Button
                    variant="outline"
                    disabled={
                      pending ||
                      blocked ||
                      read.isError ||
                      (!draft.entry.customized && !dirty)
                    }
                    onClick={() => void persist(true)}
                  >
                    恢復預設
                  </Button>
                  {(blocked || failure) && (
                    <Button
                      variant="outline"
                      disabled={pending || read.isFetching}
                      onClick={() => void refreshLatest(draft)}
                    >
                      查詢最新資料
                    </Button>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {pending
                      ? "正在儲存與核對，請稍候"
                      : dirty
                        ? "有未儲存變更"
                        : "目前沒有未儲存變更"}
                  </span>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
