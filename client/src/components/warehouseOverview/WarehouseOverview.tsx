import { UiText } from "@/components/UiText";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  isCurrentWebSession,
  registerWebSessionCleaner,
  type WebSession,
} from "@/lib/v402W0/session";
import { warehouseOverviewTrpc } from "./overviewTrpc";
import {
  WarehouseCapacityCard,
  WarehouseRecentCard,
  type OverviewCardState,
} from "./WarehouseOverviewCards";
import type {
  OverviewWarehouse,
  WarehouseInventory,
  WarehouseRecentRow,
} from "../../../../server/services/warehouseOverview";

/** Can be mounted on /admin and the existing scan/find landing pages.
 * controlledWarehouseId follows the parent's already-selected actual warehouse (no second selector).
 * Omit it for the full-admin selector; 'all' always means authorized warehouses only. */
export function WarehouseOverview({
  controlledWarehouseId,
}: {
  controlledWarehouseId?: number | null;
}) {
  const { user, loading, error, sessionScope } = useAuth();
  if (loading)
    return (
      <div className="warehouse-overview" role="status">
        正在確認倉庫登入…
      </div>
    );
  if (error || !user)
    return (
      <div className="warehouse-overview" role="alert"><UiText id="copy.f408b6e386277b4dd2d6" fallback={"請重新登入以讀取倉庫總覽。"} /></div>
    );
  if (controlledWarehouseId === null)
    return (
      <div className="warehouse-overview" role="status"><UiText id="copy.6f8d22e6a73376e3f30a" fallback={"請先選擇實際作業倉庫，再讀取入庫歷史與在庫統計。"} /></div>
    );
  return (
    <OverviewSession
      key={`${user.id}:${sessionScope.epoch}:${controlledWarehouseId ?? "selector"}`}
      actorId={user.id}
      session={sessionScope}
      controlledWarehouseId={controlledWarehouseId}
    />
  );
}
function OverviewSession({
  actorId,
  session,
  controlledWarehouseId,
}: {
  actorId: number;
  session: WebSession;
  controlledWarehouseId?: number;
}) {
  const utils = warehouseOverviewTrpc.useUtils();
  const client = useQueryClient();
  const [warehouses, setWarehouses] = useState<OverviewWarehouse[] | null>(
    null
  );
  const [scopeError, setScopeError] = useState(false);
  const [choice, setChoice] = useState("all");
  const [scopeRevision, setScopeRevision] = useState(0);
  const [summary, setSummary] = useState<OverviewCardState<WarehouseInventory>>(
    { loading: true }
  );
  const [recent, setRecent] = useState<OverviewCardState<WarehouseRecentRow[]>>(
    { loading: true }
  );
  const [summaryRevision, setSummaryRevision] = useState(0);
  const [recentRevision, setRecentRevision] = useState(0);
  useEffect(() => {
    const clear = async () => {
      const filters = {
        predicate: (q: { queryKey: readonly unknown[] }) =>
          Array.isArray(q.queryKey[0]) &&
          q.queryKey[0][0] === "warehouseOverview",
      };
      try {
        await client.cancelQueries(filters);
      } finally {
        client.removeQueries(filters);
      }
    };
    const unregister = registerWebSessionCleaner(clear);
    return () => {
      unregister();
      void clear();
    };
  }, [client]);
  useEffect(() => {
    let alive = true;
    setWarehouses(null);
    setScopeError(false);
    setSummary({ loading: true });
    setRecent({ loading: true });
    const filters = {
      predicate: (q: { queryKey: readonly unknown[] }) =>
        Array.isArray(q.queryKey[0]) &&
        q.queryKey[0][0] === "warehouseOverview",
    };
    client
      .cancelQueries(filters)
      .then(() => {
        client.removeQueries(filters);
        if (!alive || !isCurrentWebSession(session))
          throw Error("SESSION_CHANGED");
        return utils.warehouseOverview.warehouses.fetch(undefined, {
          staleTime: 0,
        });
      })
      .then(value => {
        if (!alive || !isCurrentWebSession(session)) return;
        if (value.actorId !== actorId) throw Error("ACCOUNT_SCOPE_MISMATCH");
        setWarehouses(value.warehouses);
      })
      .catch(() => {
        if (alive && isCurrentWebSession(session)) {
          setWarehouses(null);
          setScopeError(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [actorId, session, scopeRevision, utils, client]);
  const selectedId =
    controlledWarehouseId ??
    (warehouses?.length === 1
      ? warehouses[0].id
      : choice === "all"
        ? undefined
        : Number(choice));
  const selectionValid =
    warehouses !== null &&
    !scopeError &&
    (selectedId === undefined || warehouses.some(w => w.id === selectedId));
  const scopeKey = `${selectedId ?? "all"}:${scopeRevision}`;
  // Both requests are independent. Local state never accepts results from an earlier warehouse/session.
  useEffect(() => {
    let alive = true;
    setSummary({ loading: true });
    if (!selectionValid)
      return () => {
        alive = false;
      };
    utils.warehouseOverview.summary
      .fetch({ warehouseId: selectedId }, { staleTime: 0 })
      .then(value => {
        if (!alive || !isCurrentWebSession(session)) return;
        if (
          value.actorId !== actorId ||
          value.warehouseId !== (selectedId ?? null)
        )
          throw Error("WAREHOUSE_SCOPE_MISMATCH");
        setSummary({ data: value.inventory });
      })
      .catch(() => {
        if (alive && isCurrentWebSession(session)) setSummary({ error: true });
      });
    return () => {
      alive = false;
    };
  }, [
    actorId,
    session,
    selectedId,
    selectionValid,
    scopeKey,
    summaryRevision,
    utils,
  ]);
  useEffect(() => {
    let alive = true;
    setRecent({ loading: true });
    if (!selectionValid)
      return () => {
        alive = false;
      };
    utils.warehouseOverview.recent
      .fetch({ warehouseId: selectedId, limit: 10 }, { staleTime: 0 })
      .then(value => {
        if (!alive || !isCurrentWebSession(session)) return;
        if (
          value.actorId !== actorId ||
          value.warehouseId !== (selectedId ?? null)
        )
          throw Error("WAREHOUSE_SCOPE_MISMATCH");
        setRecent({ data: value.rows });
      })
      .catch(() => {
        if (alive && isCurrentWebSession(session)) setRecent({ error: true });
      });
    return () => {
      alive = false;
    };
  }, [
    actorId,
    session,
    selectedId,
    selectionValid,
    scopeKey,
    recentRevision,
    utils,
  ]);
  const denied = scopeError || (warehouses !== null && !selectionValid);
  return (
    <div className="warehouse-overview" aria-label="倉庫作業總覽">
      <div className="warehouse-overview-controls">
        {warehouses === null && !scopeError ? (
          <p role="status">正在確認授權倉庫…</p>
        ) : denied ? (
          <p role="alert">無法確認目前倉庫權限，舊資料已清除。</p>
        ) : warehouses?.length === 0 ? (
          <p><UiText id="copy.308d3799d812ba600cbd" fallback={"目前沒有已授權的啟用倉庫。"} /></p>
        ) : controlledWarehouseId !== undefined || warehouses?.length === 1 ? (
          <p>目前倉庫：{warehouses?.find(w => w.id === selectedId)?.name}</p>
        ) : (
          <label>
            作業倉庫
            <select
              aria-label="總覽作業倉庫"
              value={choice}
              onChange={event => {
                setSummary({ loading: true });
                setRecent({ loading: true });
                setChoice(event.target.value);
              }}
            >
              <option value="all">全部已授權倉庫</option>
              {warehouses?.map(w => (
                <option key={w.id} value={w.id}>
                  {w.name}（{w.code}）
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          onClick={() => {
            setWarehouses(null);
            setSummary({ loading: true });
            setRecent({ loading: true });
            setScopeRevision(v => v + 1);
          }}
        >
          更新倉庫總覽
        </button>
      </div>
      <div className="warehouse-overview-grid">
        <WarehouseRecentCard
          {...recent}
          error={denied || recent.error}
          data={denied ? undefined : recent.data}
          onRetry={() => setRecentRevision(v => v + 1)}
        />
        <WarehouseCapacityCard
          {...summary}
          error={denied || summary.error}
          data={denied ? undefined : summary.data}
          onRetry={() => setSummaryRevision(v => v + 1)}
        />
      </div>
    </div>
  );
}
