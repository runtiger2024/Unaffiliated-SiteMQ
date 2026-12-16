import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { warehouseCompletionTrpc as api } from "./completionTrpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AdminActionBar,
  AdminRuleHelp,
  AdminWorkSections,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import type { WarehouseWorkState } from "@/components/admin/workspace-10-state";
import { warehouseUiMessage } from "@/lib/warehouseUi";
import { useSoleWarehouseContext } from "@/lib/soleWarehouseContext";
import type { PickingWriteInput } from "@shared/warehouseCompletion";
export function PickingPanel({
  accountId,
  onStateChange,
}: {
  accountId: number;
  onStateChange?: (state: WarehouseWorkState) => void;
}) {
  return (
    <ScopedPickingPanel
      key={accountId}
      accountId={accountId}
      onStateChange={onStateChange}
    />
  );
}
function ScopedPickingPanel({
  accountId,
  onStateChange,
}: {
  accountId: number;
  onStateChange?: (state: WarehouseWorkState) => void;
}) {
  const warehouses = api.warehouseCompletion.warehouses.useQuery(undefined, {
    staleTime: 0,
    retry: false,
  });
  const context = useSoleWarehouseContext(warehouses);
  const { warehouseId } = context;
  const [shipmentText, setShipmentText] = useState("");
  const [loaded, setLoaded] = useState<{
    shipmentId: number;
    warehouseId: number;
    ticket: object;
  } | null>(null);
  const shipmentId =
    loaded?.ticket === context.ticket && loaded.warehouseId === warehouseId
      ? loaded.shipmentId
      : 0;
  const [savedNotes, setSavedNotes] = useState<Record<number, string>>({});
  const [codes, setCodes] = useState<Record<number, string>>({}),
    [notes, setNotes] = useState<Record<number, string>>({}),
    [physical, setPhysical] = useState<Record<number, boolean>>({});
  const storageKey = `warehouse_picking_pending_${accountId}`;
  type Pending = {
    warehouseId: number;
    shipmentId: number;
    operationKey: string;
  };
  const [pending, setPending] = useState<Pending | null>(() => {
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (!raw) return null;
        const v = JSON.parse(raw);
        if (
          !Number.isSafeInteger(v.warehouseId) ||
          v.warehouseId <= 0 ||
          !Number.isSafeInteger(v.shipmentId) ||
          v.shipmentId <= 0 ||
          !/^[A-Za-z0-9_-]{16,128}$/.test(v.operationKey)
        )
          throw Error("無法讀取");
        return v;
      } catch {
        return {
          warehouseId: 0,
          shipmentId: 0,
          operationKey: "unreadable_previous_operation",
        };
      }
    }),
    [message, setMessage] = useState("");
  const inFlight = useRef(false),
    alive = useRef(true),
    findTicket = useRef(0);
  const current = useRef(context);
  current.current = context;
  const utils = api.useUtils();
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      findTicket.current++;
      void utils.warehouseCompletion.invalidate();
      void utils.warehouseCompletion.pickingDetail.reset();
    };
  }, []);
  const detail = api.warehouseCompletion.pickingDetail.useQuery(
    { warehouseId, shipmentId },
    { enabled: warehouseId > 0 && shipmentId > 0, retry: false, staleTime: 0 },
  );
  // Never mix an old query result's revisions/boxes with the new warehouse ID.
  const validDetail =
    warehouseId > 0 &&
    shipmentId > 0 &&
    !detail.error &&
    !detail.isError &&
    !detail.isFetching &&
    !detail.isLoading &&
    !detail.isPending &&
    !detail.isPlaceholderData &&
    detail.isFetchedAfterMount !== false &&
    detail.data?.warehouseId === warehouseId &&
    detail.data.shipmentId === shipmentId
      ? detail.data
      : null;
  const write = api.warehouseCompletion.pickingWrite.useMutation({
    retry: false,
  });
  const safeMessage = (text: string) => {
    if (alive.current) setMessage(text);
  };
  const sameContext = (ticket: object) =>
    alive.current &&
    current.current.ticket === ticket &&
    current.current.warehouseId > 0;
  const send = async (action: PickingWriteInput["action"], boxId?: number) => {
    if (
      !alive.current ||
      inFlight.current ||
      pending ||
      !validDetail ||
      !sameContext(context.ticket)
    )
      return;
    const task = validDetail.task;
    if (action !== "CREATE" && (!task || task.state === "COMPLETED")) return;
    if (
      (action === "CREATE" && task) ||
      (boxId && !task?.boxes.some((b) => b.boxId === boxId))
    )
      return;
    if (
      action === "COMPLETE" &&
      (!task?.boxes.length || task.boxes.some((b) => b.state !== "CONFIRMED"))
    )
      return;
    const ticket = context.ticket;
    try {
      if (sessionStorage.getItem(storageKey)) {
        safeMessage("上次作業仍待確認，請先查原結果，不要重送。");
        return;
      }
    } catch {
      safeMessage("無法保留上次作業，尚未送出，請確認瀏覽器儲存功能。");
      return;
    }
    const body: PickingWriteInput = {
      warehouseId,
      shipmentId,
      operationKey: `pick_${crypto.randomUUID().replace(/-/g, "")}`,
      expectedRevision: validDetail.shipmentRevision,
      expectedTaskRevision: validDetail.task?.revision ?? 0,
      action,
      ...(boxId ? { boxId } : {}),
      ...(action === "SCAN" ? { scannedCode: codes[boxId!] } : {}),
      ...(action === "MANUAL_CONFIRM"
        ? {
            physicallyChecked: physical[boxId!] ? true : undefined,
            reason: notes[boxId!],
          }
        : {}),
      ...(action === "MISSING" ? { reason: notes[boxId!] } : {}),
    };
    if (action === "SCAN" && !body.scannedCode?.trim()) {
      safeMessage("請掃描或輸入原箱條碼");
      return;
    }
    if (
      (action === "MANUAL_CONFIRM" &&
        (!body.physicallyChecked || (body.reason?.trim().length ?? 0) < 4)) ||
      (action === "MISSING" && (body.reason?.trim().length ?? 0) < 4)
    ) {
      safeMessage("請填寫至少四字說明；人工核對還需明確勾選已找到實物。");
      return;
    }
    const reference: Pending = {
      warehouseId,
      shipmentId,
      operationKey: body.operationKey,
    };
    try {
      const encoded = JSON.stringify(reference);
      sessionStorage.setItem(storageKey, encoded);
      if (sessionStorage.getItem(storageKey) !== encoded) throw Error("未保存");
    } catch {
      safeMessage("無法保留本次作業，尚未送出，請確認瀏覽器儲存功能。");
      return;
    }
    inFlight.current = true;
    setPending(reference);
    safeMessage("保存中，請不要再次按下…");
    try {
      await write.mutateAsync(body);
      if (!alive.current) return;
      sessionStorage.removeItem(storageKey);
      setPending(null);
      setCodes({});
      setPhysical({});
      setSavedNotes(notes);
      safeMessage("本次作業已保存；這不是出庫或裝櫃放行。");
      if (sameContext(ticket)) await detail.refetch();
    } catch (e) {
      const code = (e as { data?: { code?: string } })?.data?.code;
      if (
        [
          "BAD_REQUEST",
          "PRECONDITION_FAILED",
          "FORBIDDEN",
          "CONFLICT",
          "NOT_FOUND",
        ].includes(code ?? "")
      ) {
        // Only explicit server rejection is known-not-committed. Timeout/network/5xx stay UNKNOWN.
        if (alive.current) {
          sessionStorage.removeItem(storageKey);
          setPending(null);
          setPhysical({});
          safeMessage(
            warehouseUiMessage(
              e,
              "本次已明確拒絕，未保存；請重新讀取並核對資料與權限。",
            ),
          );
          if (sameContext(ticket)) await detail.refetch();
        }
      } else safeMessage("結果尚未確認，請查詢上次操作結果，不要重新送出。");
    } finally {
      inFlight.current = false;
    }
  };
  const recover = async () => {
    if (!pending || inFlight.current) return;
    const ticket = context.ticket;
    if (!pending.warehouseId || !pending.shipmentId) {
      safeMessage("上次作業紀錄無法讀取，請聯絡管理員查原紀錄，不要重送。");
      return;
    }
    inFlight.current = true;
    try {
      const r = await utils.warehouseCompletion.pickingReceipt.fetch({
        warehouseId: pending.warehouseId,
        shipmentId: pending.shipmentId,
        operationKey: pending.operationKey,
      });
      if (r.state === "CONFIRMED") {
        if (alive.current) {
          sessionStorage.removeItem(storageKey);
          setPending(null);
          setPhysical({});
          safeMessage("已查到上次作業保存結果，未重送。");
          if (
            sameContext(ticket) &&
            shipmentId === pending.shipmentId &&
            warehouseId === pending.warehouseId
          )
            await detail.refetch();
        }
      } else
        safeMessage(
          "仍查不到確定結果，請保留此頁並聯絡管理員查原作業，不要重送。",
        );
    } catch (e) {
      safeMessage(
        warehouseUiMessage(e, "無法確認上次結果，請聯絡管理員，不要重送。"),
      );
    } finally {
      inFlight.current = false;
    }
  };
  const findShipment = async () => {
    if (
      !alive.current ||
      pending ||
      inFlight.current ||
      !warehouseId ||
      !shipmentText.trim()
    )
      return;
    const ticket = context.ticket,
      request = ++findTicket.current;
    setLoaded(null);
    inFlight.current = true;
    try {
      const found = await utils.warehouseCompletion.findPickingShipment.fetch({
        warehouseId,
        shipmentNo: shipmentText.trim(),
      });
      if (sameContext(ticket) && request === findTicket.current) {
        setLoaded({ shipmentId: found.shipmentId, warehouseId, ticket });
        setMessage("");
        setPhysical({});
        setCodes({});
        setNotes({});
        setSavedNotes({});
      }
    } catch (e) {
      if (sameContext(ticket) && request === findTicket.current) {
        setLoaded(null);
        safeMessage(
          warehouseUiMessage(e, "找不到此倉的集運單，請核對完整單號。"),
        );
      }
    } finally {
      inFlight.current = false;
    }
  };
  const dirty =
    Object.values(codes).some(Boolean) ||
    JSON.stringify(notes) !== JSON.stringify(savedNotes) ||
    Object.values(physical).some(Boolean);
  const blocked = !!pending || write.isPending;
  const canLeave = useAdminLeaveGuard(dirty, blocked);
  useEffect(() => {
    onStateChange?.({ dirty, blocked, message });
  }, [dirty, blocked, message, onStateChange]);
  const task = validDetail?.task;
  return (
    <section className="min-w-0 rounded-xl border p-4 space-y-3">
      <h2 className="font-semibold">逐箱揀貨核對</h2>
      <AdminRuleHelp title="揀貨與實物核對">
        <UiText
          id="copy.aab3f923e49e3943a523"
          fallback={
            "先核對實際作業倉與原集運單。只有已核款、尚未出庫的同倉原箱可作業。掃描器送出 Enter 可核對；人工確認一定要真的找到實物，不能只看畫面勾完。"
          }
        />
      </AdminRuleHelp>
      <fieldset
        hidden={shipmentId > 0}
        inert={shipmentId > 0 ? true : undefined}
        disabled={!!pending || write.isPending}
        className="flex min-w-0 flex-wrap items-center gap-2"
      >
        {context.sole ? (
          <p aria-label="揀貨目前作業倉" className="min-w-0 break-words">
            作業倉：{context.sole.name}
          </p>
        ) : (
          <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            作業倉
            <select
              aria-label="揀貨作業倉"
              className="min-w-0 max-w-full min-h-11 border rounded"
              value={warehouseId}
              disabled={!context.ready || context.options.length === 0}
              onChange={(e) => {
                context.selectWarehouse(Number(e.target.value));
                findTicket.current++;
                setLoaded(null);
                setPhysical({});
              }}
            >
              <option value={0}>請選擇</option>
              {context.options.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}（{w.code}）
                </option>
              ))}
            </select>
          </label>
        )}
        <Input
          aria-label="揀貨集運單"
          placeholder="輸入原集運單完整單號"
          className="min-w-0 max-w-xs"
          value={shipmentText}
          onChange={(e) => {
            setShipmentText(e.target.value);
            findTicket.current++;
            setLoaded(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void findShipment();
          }}
        />
        <Button
          disabled={!warehouseId || !shipmentText.trim()}
          onClick={() => void findShipment()}
        >
          讀取原單
        </Button>
      </fieldset>
      {!context.ready && !warehouses.error && (
        <p role="status">正在確認可作業倉…</p>
      )}
      {context.ready && context.options.length === 0 && (
        <p role="alert">目前沒有可作業倉。</p>
      )}
      {warehouses.error && (
        <p role="alert">{warehouseUiMessage(warehouses.error)}</p>
      )}
      {shipmentId > 0 && detail.error && (
        <p role="alert">{warehouseUiMessage(detail.error)}</p>
      )}
      {validDetail && (
        <>
          <Button
            type="button"
            variant="outline"
            disabled={blocked}
            onClick={() => {
              if (canLeave()) {
                setLoaded(null);
                setCodes({});
                setNotes({});
                setSavedNotes({});
                setPhysical({});
              }
            }}
          >
            返回揀貨查詢
          </Button>
          <h3>
            集運單 {validDetail.shipmentNo || "待確認"} · 原箱{" "}
            {validDetail.boxCount} 箱
          </h3>
          <p>
            <UiText
              id="copy.504a518f265f85948a44"
              fallback={"集運單資料 ID（開箱／海快查詢用）："}
            />
            <code>{validDetail.shipmentId}</code>
            <UiText
              id="copy.32cb52ee08780dd38bb5"
              fallback={"；這是本次授權查詢回傳的數字 ID，不是完整單號。"}
            />
          </p>
          {!task ? (
            <AdminActionBar status={message}>
              <Button disabled={!!pending} onClick={() => void send("CREATE")}>
                <UiText
                  id="copy.244199261a701793bf06"
                  fallback={"建立逐箱揀貨清單（不自動完成）"}
                />
              </Button>
            </AdminActionBar>
          ) : (
            <>
              <p>
                已核對{" "}
                {task.boxes.filter((b) => b.state === "CONFIRMED").length}／
                {task.boxes.length} 箱 ·{" "}
                {task.state === "COMPLETED" ? "揀貨完成" : "待逐箱核對"}
              </p>
              {
                <AdminWorkSections
                  label="選擇要核對的原箱"
                  sections={task.boxes.map((b) => ({
                    id: String(b.boxId),
                    label: `原箱 ${b.sourceBoxNumber} · ${b.state === "CONFIRMED" ? "已核對" : b.state === "MISSING" ? "缺件待查" : "尚未核對"}`,
                    content: (
                      <article
                        key={b.boxId}
                        className="border rounded p-3 space-y-2"
                      >
                        <h4>
                          物流單號 {b.trackingNumber} · 原箱 {b.sourceBoxNumber}
                        </h4>
                        <p>
                          原箱條碼：{b.label} ·{" "}
                          {b.state === "CONFIRMED"
                            ? "已核對實物"
                            : b.state === "MISSING"
                              ? "缺件，待查"
                              : "尚未核對"}
                        </p>
                        {b.reason && <p>說明：{b.reason}</p>}
                        <fieldset
                          disabled={
                            !!pending ||
                            write.isPending ||
                            task.state === "COMPLETED"
                          }
                          className="space-y-2"
                        >
                          <Input
                            aria-label={`原箱${b.sourceBoxNumber}條碼`}
                            value={codes[b.boxId] ?? ""}
                            placeholder="掃描或輸入這箱的完整條碼"
                            onChange={(e) =>
                              setCodes((v) => ({
                                ...v,
                                [b.boxId]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void send("SCAN", b.boxId);
                            }}
                          />
                          <Button
                            className="h-auto min-h-11 max-w-full whitespace-normal"
                            onClick={() => void send("SCAN", b.boxId)}
                          >
                            核對掃描原箱
                          </Button>
                          <Input
                            aria-label={`原箱${b.sourceBoxNumber}說明`}
                            placeholder="人工核對或缺件說明（至少四字）"
                            value={notes[b.boxId] ?? ""}
                            onChange={(e) =>
                              setNotes((v) => ({
                                ...v,
                                [b.boxId]: e.target.value,
                              }))
                            }
                          />
                          <label className="flex min-h-[44px] items-center gap-2">
                            <input
                              type="checkbox"
                              checked={!!physical[b.boxId]}
                              onChange={(e) =>
                                setPhysical((v) => ({
                                  ...v,
                                  [b.boxId]: e.target.checked,
                                }))
                              }
                            />
                            <UiText
                              id="copy.fc8e89828fc21be5b097"
                              fallback={
                                "我已在此倉找到這箱實物，並核對物流單號、原箱號與箱標"
                              }
                            />
                          </label>
                          <div className="flex min-w-0 flex-wrap gap-2">
                            <Button
                              className="h-auto min-h-11 max-w-full whitespace-normal"
                              onClick={() =>
                                void send("MANUAL_CONFIRM", b.boxId)
                              }
                            >
                              保存人工實物核對
                            </Button>
                            <Button
                              className="h-auto min-h-11 max-w-full whitespace-normal"
                              variant="outline"
                              onClick={() => void send("MISSING", b.boxId)}
                            >
                              登記缺件異常
                            </Button>
                          </div>
                        </fieldset>
                      </article>
                    ),
                  }))}
                />
              }
              <AdminActionBar status={message}>
                <Button
                  disabled={
                    !!pending ||
                    write.isPending ||
                    task.state === "COMPLETED" ||
                    task.boxes.some((b) => b.state !== "CONFIRMED")
                  }
                  onClick={() => void send("COMPLETE")}
                >
                  全部原箱核對完成
                </Button>
              </AdminActionBar>
            </>
          )}
        </>
      )}
      {pending && (
        <AdminActionBar status={message}>
          <Button
            className="h-auto min-h-11 max-w-full whitespace-normal"
            onClick={() => void recover()}
          >
            查詢上次操作結果（不重送）
          </Button>
        </AdminActionBar>
      )}
      {message && <p role="status">{message}</p>}
      <p>
        此紀錄只是倉作業證據，原出庫／裝櫃流程仍須再次核款、權限與同倉確認。
      </p>
      <a href="/admin/shipments" className="text-primary underline">
        <UiText
          id="copy.342d9d4cba314672964f"
          fallback={"回集運單管理辦理原出庫／裝櫃"}
        />
      </a>
    </section>
  );
}
