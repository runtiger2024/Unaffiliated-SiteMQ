import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Checkbox } from "./ui/checkbox";
import {
  AdminRecordShell,
  AdminWorkSections,
  AdminActionBar,
  AdminRuleHelp,
} from "./admin/AdminWorkspaces";
import { warehouseAccountValidity } from "./admin/workspace-13-user-record";

/** Only display known validation/authorization failures; never echo SQL or secrets. */
export function warehouseAccountError(
  error: unknown,
  operation: "lookup" | "save" | "scopes" | "seed" = "save"
) {
  const code =
    (error as { data?: { code?: string }; code?: string } | null)?.data?.code ??
    (error as { code?: string } | null)?.code;
  if (code === "UNAUTHORIZED") return "登入已失效，請重新登入後再操作。";
  if (code === "FORBIDDEN")
    return operation === "scopes"
      ? "沒有讀取倉庫範圍的權限，請聯絡完整系統管理員。"
      : operation === "lookup"
        ? "沒有核對會員的權限，請聯絡完整系統管理員。"
        : operation === "seed"
          ? "只有啟用的完整系統管理員可建立倉庫員工角色；用戶或角色管理權限不足。"
          : "只有啟用的完整系統管理員可設定倉庫登入帳號；用戶或角色管理權限不足。";
  if (code === "NOT_FOUND")
    return operation === "lookup"
      ? "找不到此會員編號，請確認 RP 編號；不會自動另建會員。"
      : "指定資料不存在，請重新核對會員及倉庫範圍。";
  if (code === "CONFLICT")
    return operation === "seed"
      ? "角色資料已變更，請重新載入角色列表確認。"
      : "登入帳號已被使用，請沿用正確會員或改用其他帳號；不會另建重複身份。";
  if (code === "BAD_REQUEST")
    return "輸入資料無效，請核對姓名、登入帳號、密碼及啟用的倉庫範圍；不可覆寫完整管理員。";
  return operation === "lookup"
    ? "會員核對暫時無法完成，請重試；不會自動另建會員。"
    : operation === "scopes"
      ? "倉庫範圍暫時無法讀取，請重試。"
      : operation === "seed"
        ? "角色建立結果尚未確認，請重新載入角色列表後再試。"
        : "帳號設定結果尚未確認，請重新載入用戶列表確認；勿立即重複建立。";
}

type Mode = "new" | "reuse";
export default function WarehouseAccountDialog({
  onWorkspaceChange,
}: {
  onWorkspaceChange?: (open: boolean) => void;
}) {
  const { user, loading: authLoading } = useAuth();
  const grants = trpc.adminRoles.myPermissions.useQuery(undefined, {
    retry: false,
  });
  const fullManager =
    !authLoading &&
    !!user &&
    (user.role === "admin" ||
      (!grants.isError &&
        !grants.isLoading &&
        !!grants.data?.includes("super_admin")));
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("new");
  useEffect(() => {
    onWorkspaceChange?.(open);
  }, [open, onWorkspaceChange]);
  const [memberNo, setMemberNo] = useState("");
  const [selected, setSelected] = useState<{
    id: number;
    memberNo: string;
  } | null>(null);
  const [lookupPending, setLookupPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [account, setAccount] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [ids, setIds] = useState<number[]>([]);
  const lookupTicket = useRef(0);
  const inFlight = useRef(false);
  const alive = useRef(true);
  const currentActor = useRef(user?.id);
  currentActor.current = user?.id;
  const attemptedActor = useRef<number | undefined>(undefined);
  const utils = trpc.useUtils();
  const scopes = trpc.adminRoles.warehouseScopeOptions.useQuery(undefined, {
    enabled: open && fullManager,
    retry: false,
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      lookupTicket.current++;
    };
  }, []);
  const invalidateLookup = () => {
    lookupTicket.current++;
    setSelected(null);
    setLookupPending(false);
  };
  const clear = () => {
    invalidateLookup();
    setMemberNo("");
    setPassword("");
    setAccount("");
    setName("");
    setIds([]);
    setFeedback("");
  };
  useEffect(() => {
    lookupTicket.current++;
    setSelected(null);
    setPassword("");
    setOpen(false);
  }, [fullManager, user?.id]);
  const save = trpc.admin.users.provisionWarehouseAccount.useMutation({
    retry: false,
    onSuccess: result => {
      inFlight.current = false;
      if (
        !alive.current ||
        attemptedActor.current !== currentActor.current ||
        !fullManager
      )
        return;
      setPassword("");
      setSavedMessage(
        `已${result.reusedIdentity ? "設定原會員" : "新增"}倉庫帳號：${result.memberNo ?? result.account}`
      );
      toast.success(
        `已${result.reusedIdentity ? "設定原會員" : "新增"}倉庫帳號：${result.memberNo ?? result.account}`
      );
      setOpen(false);
      utils.admin.users.list.invalidate();
    },
    onError: error => {
      inFlight.current = false;
      if (
        !alive.current ||
        attemptedActor.current !== currentActor.current ||
        !fullManager
      )
        return;
      setPassword("");
      const message = warehouseAccountError(error);
      setFeedback(message);
      toast.error(message);
    },
  });
  const lookup = async () => {
    const normalized = memberNo.trim().toUpperCase();
    if (
      !fullManager ||
      mode !== "reuse" ||
      !/^RP[0-9]+$/.test(normalized) ||
      lookupPending
    )
      return;
    const ticket = ++lookupTicket.current;
    setSelected(null);
    setLookupPending(true);
    setFeedback("");
    try {
      const row = await utils.admin.users.getByMemberNo.fetch({
        memberNo: normalized,
      });
      if (!alive.current || ticket !== lookupTicket.current) return;
      if (
        row.memberNo?.toUpperCase() !== normalized ||
        row.isActive === false ||
        row.role === "admin"
      ) {
        setFeedback("請選擇啟用的一般會員並確認 RP 編號；不可覆寫完整管理員。");
        return;
      }
      setSelected({ id: row.id, memberNo: normalized });
      setName(row.name ?? "");
      toast.success(`已選擇原會員 ${row.memberNo}，不另建身份`);
    } catch (error) {
      if (alive.current && ticket === lookupTicket.current)
        setFeedback(warehouseAccountError(error, "lookup"));
    } finally {
      if (alive.current && ticket === lookupTicket.current)
        setLookupPending(false);
    }
  };
  const { normalizedAccount, validAccount, validScope, validIdentity } =
    warehouseAccountValidity({
      account,
      mode,
      memberNo,
      selected,
      ids,
      scopes: scopes.data,
      loading: scopes.isLoading,
      error: scopes.isError,
    });
  // The button and its explanation use the same gates, so a disabled action is never silent.
  const blockedReasons = [
    !fullManager
      ? "目前登入帳號沒有新增倉庫帳號的權限，請使用完整系統管理員登入。"
      : null,
    save.isPending ? "正在確認帳號設定結果，請勿重複送出。" : null,
    lookupPending ? "正在核對會員，請等核對完成。" : null,
    !validAccount
      ? "登入帳號須為 3–64 位，以英文字母開頭，只能使用英數字、底線或連字號。"
      : null,
    !name.trim()
      ? "請填寫員工姓名。"
      : name.trim().length > 50
        ? "員工姓名不可超過 50 字元。"
        : null,
    password.length < 8
      ? `頁面目前讀到的密碼為 ${password.length} 字元，至少需要 8 字元。`
      : password.length > 128
        ? "密碼不可超過 128 字元。"
        : null,
    !validScope
      ? scopes.isLoading
        ? "倉庫資料還在載入，請等載入完成。"
        : scopes.isError
          ? "倉庫資料讀取失敗，請按上方「重新讀取倉庫範圍」。"
          : ids.length === 0
            ? "頁面目前沒有讀到已選倉庫，請選擇可操作的倉庫。"
            : ids.length > 50
              ? "一次最多可選擇 50 個倉庫。"
              : "已選倉庫的資料已變更或停用，請重新讀取後再選擇。"
      : null,
    !validIdentity ? "沿用會員前，請先按「核對會員」並確認 RP 編號。" : null,
  ].filter((reason): reason is string => reason !== null);
  const canSave = blockedReasons.length === 0;
  const submit = () => {
    if (!canSave || inFlight.current) return;
    // Reuse never falls back to creation, even if lookup fails or selection is invalidated.
    if (mode === "reuse" && !selected) return;
    inFlight.current = true;
    attemptedActor.current = currentActor.current;
    setFeedback("");
    save.mutate({
      ...(mode === "reuse" ? { existingUserId: selected!.id } : {}),
      account: normalizedAccount,
      name: name.trim(),
      password,
      warehouseIds: ids,
    });
  };
  const dirty = !!(memberNo || account || name || password || ids.length);
  return (
    <>
      <Button
        hidden={open}
        variant="outline"
        disabled={!fullManager}
        title={!fullManager ? "僅完整系統管理員可操作" : undefined}
        onClick={() => {
          clear();
          setSavedMessage("");
          setMode("new");
          setOpen(true);
        }}
      >
        新增／沿用倉庫帳號
      </Button>
      {!open && savedMessage && (
        <p role="status" className="rounded-lg border p-3 text-sm">
          {savedMessage}
        </p>
      )}
      {!authLoading && !fullManager && (
        <p className="text-xs text-muted-foreground">
          倉庫登入帳號由完整系統管理員設定；用戶管理權限不包含此授權。
        </p>
      )}
      {open && (
        <AdminRecordShell
          title={
            <UiText
              id="copy.41fd780f61f212962d72"
              fallback={"設定不用 LINE 的倉庫登入帳號"}
            />
          }
          summary={
            <UiText
              id="copy.b4d2c81d6936f0345d5e"
              fallback={"選擇新增員工或沿用會員，再明確指定倉庫作業範圍。"}
            />
          }
          onBack={() => {
            lookupTicket.current++;
            setLookupPending(false);
            setOpen(false);
            clear();
          }}
          dirty={dirty}
          blocked={save.isPending}
          backLabel="返回會員清單"
        >
          <div className="min-w-0 space-y-4 [&_input]:min-h-11 [&_button]:min-h-11">
            <AdminRuleHelp title="倉庫帳號授權說明">
              <p className="text-sm text-muted-foreground">
                僅完整系統管理員可操作。新帳號保留一般會員身份，僅新增到貨入庫、倉庫查件及指定倉庫範圍；可在原倉做開箱驗貨與海快報價，不授予全站包裹管理、集運單管理／核款或完整管理員權限。
              </p>
            </AdminRuleHelp>
            <AdminWorkSections
              active={mode}
              disabled={save.isPending}
              label="選擇倉庫帳號方式"
              onSelect={value => {
                setMode(value as Mode);
              }}
              sections={[
                {
                  id: "new",
                  label: "新增倉庫員工（不需會員編號）",
                  content: (
                    <>
                      <p className="font-medium">
                        <UiText
                          id="copy.f294f52ea90bb817ab33"
                          fallback={"新增倉庫員工（不需會員編號）"}
                        />
                      </p>
                      <p className="text-sm text-muted-foreground">
                        不需輸入 RP 會員編號，系統會自動產生；不會修改或補發舊
                        runpiggy 帳號的編號，也不會自動提升其權限。
                      </p>
                    </>
                  ),
                },
                {
                  id: "reuse",
                  label: "沿用現有會員",
                  content: (
                    <div className="space-y-2">
                      <Label htmlFor="warehouse-existing">
                        <UiText
                          id="copy.3d43476876fc23d4b99e"
                          fallback={"現有 RP 會員編號（必須先核對成功）"}
                        />
                      </Label>
                      <div className="flex gap-2">
                        <Input
                          id="warehouse-existing"
                          placeholder="RP…"
                          value={memberNo}
                          onChange={e => {
                            setMemberNo(e.target.value);
                            invalidateLookup();
                            setFeedback("");
                          }}
                          disabled={save.isPending}
                        />
                        <Button
                          variant="outline"
                          onClick={lookup}
                          disabled={
                            !/^RP[0-9]+$/i.test(memberNo.trim()) ||
                            save.isPending ||
                            lookupPending
                          }
                        >
                          {lookupPending ? "核對中…" : "核對會員"}
                        </Button>
                      </div>
                      {selected && (
                        <p className="text-sm text-primary">
                          將沿用原會員 {selected.memberNo}
                          ，不建立第二個帳號。原有其他權限及職務不會撤銷，包含既有倉庫範圍；此操作不會將原會員縮減為最小權限，請先核對其既有授權。
                        </p>
                      )}
                    </div>
                  ),
                },
              ]}
            />
            {feedback && (
              <p role="alert" className="text-sm text-destructive">
                {feedback}
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="warehouse-account">登入帳號</Label>
              <Input
                id="warehouse-account"
                autoComplete="off"
                value={account}
                onChange={e => setAccount(e.target.value)}
                disabled={save.isPending}
                maxLength={64}
              />
              <p className="text-xs text-muted-foreground">
                <UiText
                  id="copy.a8fd74bf21b52c600b7a"
                  fallback={
                    "3–64 位，以英文字母開頭，可用英數字、底線或連字號。"
                  }
                />
              </p>
              {account && !validAccount && (
                <p className="text-sm text-destructive">
                  <UiText
                    id="copy.75289304a4564eb99fed"
                    fallback={"登入帳號格式不符，請勿輸入空白或中文。"}
                  />
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="warehouse-name">姓名</Label>
              <Input
                id="warehouse-name"
                value={name}
                onChange={e => setName(e.target.value)}
                disabled={save.isPending}
                maxLength={50}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="warehouse-new-password">
                <UiText
                  id="copy.e7d95e7cd62c9c0da990"
                  fallback={"新密碼（至少 8 字元，請安全交付本人）"}
                />
              </Label>
              <Input
                id="warehouse-new-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                disabled={save.isPending}
                maxLength={128}
              />
              <p className="text-xs text-muted-foreground">
                <UiText
                  id="copy.73d8d901503bce6f991a"
                  fallback={
                    "不提供固定預設密碼，不顯示儲存內容。沿用會員時會更換該會員登入密碼，請先確認本人。"
                  }
                />
              </p>
            </div>
            <fieldset disabled={save.isPending}>
              <legend className="mb-2 text-sm font-medium">
                <UiText
                  id="copy.67c2f0ed04a082274e6d"
                  fallback={"可操作的倉庫範圍（至少選擇一個）"}
                />
              </legend>
              {scopes.isError ? (
                <div role="alert" className="text-sm text-destructive">
                  {warehouseAccountError(scopes.error, "scopes")}
                  <Button variant="outline" onClick={() => scopes.refetch()}>
                    重新讀取倉庫範圍
                  </Button>
                </div>
              ) : scopes.isLoading ? (
                <p role="status">載入倉庫中…</p>
              ) : !scopes.data?.some(w => w.isActive) ? (
                <p role="status">
                  <UiText
                    id="copy.81610c38d471383ccaac"
                    fallback={"沒有啟用的倉庫，請先由管理員設定。"}
                  />
                </p>
              ) : (
                scopes.data
                  .filter(w => w.isActive)
                  .map(w => (
                    <label
                      key={w.id}
                      className="flex min-h-11 items-center gap-2 py-2"
                    >
                      <Checkbox
                        aria-label={`${w.code} · ${w.name}`}
                        checked={ids.includes(w.id)}
                        onCheckedChange={checked =>
                          setIds(current =>
                            checked === true
                              ? Array.from(new Set([...current, w.id]))
                              : current.filter(id => id !== w.id)
                          )
                        }
                      />
                      {w.code} · {w.name}
                    </label>
                  ))
              )}
            </fieldset>
            <div
              id="warehouse-submit-status"
              role="status"
              aria-live="polite"
              className="rounded-md border p-3 text-sm"
            >
              {canSave ? (
                <p className="text-primary">
                  資料已填齊，可以
                  {mode === "reuse" ? "設定原會員倉庫登入" : "新增倉庫帳號"}。
                </p>
              ) : (
                <>
                  <p className="font-medium">目前無法送出：</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                    {blockedReasons.map(reason => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            {!validScope &&
              !scopes.isLoading &&
              !scopes.isError &&
              ids.length > 0 && (
                <Button
                  variant="outline"
                  disabled={save.isPending || scopes.isFetching}
                  onClick={() => scopes.refetch()}
                >
                  重新讀取倉庫範圍
                </Button>
              )}
            <AdminActionBar
              status={
                feedback ||
                (save.isPending
                  ? "正在確認帳號設定結果，請勿重複送出。"
                  : "只儲存本次帳號、密碼與已選倉庫；職務仍依原授權處理。")
              }
            >
              <Button
                disabled={!canSave}
                aria-describedby="warehouse-submit-status"
                onClick={submit}
              >
                {save.isPending
                  ? "設定結果確認中…"
                  : mode === "reuse"
                    ? "確認設定原會員倉庫登入"
                    : "確認新增倉庫帳號"}
              </Button>
            </AdminActionBar>
          </div>
        </AdminRecordShell>
      )}
    </>
  );
}
