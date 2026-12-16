import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useWACurrent, useWASession, safeOperationError } from "./v402WA/core";

/** The user page is the sole assignment host. The role page edits definitions only. */
export function RoleAssignmentPanel({
  userId,
  onBlockedChange,
}: {
  userId: number;
  onBlockedChange?: (blocked: boolean) => void;
}) {
  const scope = useWASession();
  if (scope.accountId === null) return null;
  return (
    <RoleAssignmentContent
      key={`${scope.accountId}:${scope.epoch}:${userId}`}
      userId={userId}
      onBlockedChange={onBlockedChange}
    />
  );
}

export function RoleAssignmentContent({
  userId,
  onBlockedChange,
}: {
  userId: number;
  onBlockedChange?: (blocked: boolean) => void;
}) {
  const current = useWACurrent();
  const options = { retry: false as const, refetchOnMount: "always" as const };
  const roles = trpc.adminRoles.list.useQuery(undefined, options);
  const assigned = trpc.adminRoles.getUserRoles.useQuery({ userId }, options);
  const permissions = trpc.adminRoles.getUserPermissions.useQuery(
    { userId },
    options
  );
  const assign = trpc.adminRoles.assign.useMutation({ retry: false });
  const remove = trpc.adminRoles.remove.useMutation({ retry: false });
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    onBlockedChange?.(
      busy || unconfirmed || assign.isPending || remove.isPending
    );
  }, [busy, unconfirmed, assign.isPending, remove.isPending, onBlockedChange]);
  const flight = useRef(false);
  const queries = [roles, assigned, permissions];
  const failed = queries.some(q => q.isError);
  const ready =
    !failed &&
    queries.every(q => !q.isLoading && !q.isFetching && Array.isArray(q.data));
  const latest = useRef({
    ready,
    unconfirmed,
    roles: roles.data,
    assigned: assigned.data,
  });
  latest.current = {
    ready,
    unconfirmed,
    roles: roles.data,
    assigned: assigned.data,
  };

  async function readState() {
    if (!current() || flight.current) return;
    flight.current = true;
    setBusy(true);
    try {
      const results = await Promise.all(queries.map(q => q.refetch()));
      if (!current()) return;
      if (results.some(r => r.isError || !Array.isArray(r.data))) {
        setMessage("角色狀態尚未完整取得；保持停止指派。");
      } else {
        setUnconfirmed(false);
        setMessage("已核對目前角色與有效權限，請依現況選擇。");
      }
    } catch {
      if (current()) setMessage("角色狀態尚未確認；請只讀取現況，不重送。");
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  }

  async function change(roleId: number, wanted: boolean) {
    const state = latest.current;
    if (!current() || flight.current || !state.ready || state.unconfirmed)
      return;
    const role = state.roles?.find(r => r.id === roleId);
    const hasRole = state.assigned?.some(r => r.id === roleId) === true;
    if (!role || wanted === hasRole || (wanted && !role.isActive)) return;
    flight.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await (wanted ? assign : remove).mutateAsync({
        userId,
        roleId,
      });
      if (!current()) return;
      if (result.success !== true) throw new Error("角色操作結果尚未確認");
      const results = await Promise.all(queries.map(q => q.refetch()));
      if (!current()) return;
      if (results.some(r => r.isError || !Array.isArray(r.data))) {
        setUnconfirmed(true);
        setMessage("操作已回覆；現況未完整取得，先停止下一筆指派。");
      } else setMessage(wanted ? "角色已指派。" : "角色已移除。");
    } catch (error) {
      if (current()) {
        setUnconfirmed(true);
        setMessage(
          `${safeOperationError(error)} 請只讀取目前指派，不自動重送。`
        );
      }
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  }

  if (!current()) return null;
  const selected = new Set(assigned.data?.map(r => r.id));
  return (
    <section className="space-y-4" aria-label="指派管理角色">
      <h4 className="font-medium">指派管理角色</h4>
      <p className="text-xs text-muted-foreground">
        在用戶頁統一指派人員；角色權限頁只維護職務及指定倉庫範圍。
      </p>
      {failed ? (
        <p role="alert">角色、現有指派或有效權限讀取失敗，暫停所有指派。</p>
      ) : !ready ? (
        <p role="status">
          <UiText
            id="copy.318ec4b51727fe60c6da"
            fallback={"正在核對角色與目前指派…"}
          />
        </p>
      ) : null}
      {ready && !roles.data?.length && (
        <p>尚未建立角色。請先至角色權限頁建立。</p>
      )}
      {ready &&
        roles.data
          ?.filter(role => role.isActive || selected.has(role.id))
          .map(role => (
            <label
              key={role.id}
              className="flex items-start gap-3 rounded-lg border p-3"
            >
              <Checkbox
                checked={selected.has(role.id)}
                disabled={
                  busy || unconfirmed || assign.isPending || remove.isPending
                }
                onCheckedChange={value => void change(role.id, value === true)}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                  {role.name}
                  {!role.isActive && "（已停用，只可移除原指派）"}
                </span>
                {role.description && (
                  <span className="block text-xs text-muted-foreground">
                    {role.description}
                  </span>
                )}
              </span>
            </label>
          ))}
      {ready && (
        <div className="flex flex-wrap gap-1.5" aria-label="目前有效權限">
          {permissions.data?.map(p => (
            <Badge key={p} variant="secondary">
              {p === "super_admin" ? "超級管理員（全部權限）" : p}
            </Badge>
          ))}
        </div>
      )}
      {(failed || unconfirmed) && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void readState()}
        >
          只讀目前角色與指派
        </Button>
      )}
      {message && <p role="status">{message}</p>}
      <a
        className="inline-block text-sm text-primary underline"
        href="/admin/roles"
      >
        維護角色定義與倉庫範圍
      </a>
    </section>
  );
}
