import { UiText } from "@/components/UiText";
import { useState } from "react";
import {
  AdminActionBar,
  AdminRuleHelp,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import { Switch } from "@/components/ui/switch";
import {
  useWorkspace11State,
  workspace11Changed,
  type Workspace11StateChange,
} from "@/components/admin/workspace-11-state";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { mallAdminInputs, type MallSettingsDTO } from "@shared/mall";
import { integer, errorMessage } from "./helpers";
import { Field, Loading, Failure, actionClass } from "./ui";

export function CommerceSettings({
  onStateChange,
}: {
  onStateChange?: Workspace11StateChange;
}) {
  const utils = trpc.useUtils();
  const query = trpc.mallAdmin.settings.useQuery();
  const [generation, setGeneration] = useState(0);
  const [saved, setSaved] = useState(false);
  const mutation = trpc.mallAdmin.saveSettings.useMutation({
    onSuccess: async () => {
      toast.success("商城設定已儲存");
      setSaved(true);
      await utils.mallAdmin.settings.invalidate();
      await utils.mall.config.invalidate();
      setGeneration(current => current + 1);
    },
    onError: error => toast.error(error.message),
  });
  if (query.isLoading) return <Loading label="載入商城設定" />;
  if (query.error && !query.data)
    return (
      <Failure
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return null;
  return (
    <section className="space-y-3">
      {saved && (
        <p role="status" className="rounded-lg border p-3">
          商城營業設定已儲存。
        </p>
      )}
      <SettingsForm
        key={generation}
        settings={query.data}
        onStateChange={onStateChange}
        error={mutation.error?.message}
        busy={mutation.isPending}
        save={input => mutation.mutate(input)}
      />
    </section>
  );
}
function SettingsForm({
  settings,
  busy,
  save,
  onStateChange,
  error,
}: {
  settings: MallSettingsDTO;
  onStateChange?: Workspace11StateChange;
  error?: string;
  busy: boolean;
  save: (data: {
    enabled: boolean;
    paymentWindowHours: number | null;
    notices: string[];
    expectedRevision: number;
  }) => void;
}) {
  const [snapshot] = useState(settings);
  const [enabled, setEnabled] = useState(snapshot.enabled);
  const [hours, setHours] = useState(
    snapshot.paymentWindowHours === null
      ? ""
      : String(snapshot.paymentWindowHours)
  );
  const [notices, setNotices] = useState(snapshot.notices.join("\n"));
  const dirty = workspace11Changed(
    { enabled, hours, notices },
    {
      enabled: snapshot.enabled,
      hours:
        snapshot.paymentWindowHours === null
          ? ""
          : String(snapshot.paymentWindowHours),
      notices: snapshot.notices.join("\n"),
    }
  );
  useWorkspace11State(onStateChange, dirty, busy);
  useAdminLeaveGuard(dirty, busy);
  return (
    <section className="rounded-2xl border border-primary/10 bg-card text-card-foreground">
      <h2 className="px-5 py-4 text-lg font-semibold text-primary">
        商城營業與付款期限設定
      </h2>
      <Card className="border-0 shadow-none">
        <CardHeader>
          <CardTitle className="text-base">設定僅影響後續新訂單</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={e => {
              e.preventDefault();
              if (busy) return;
              try {
                save(
                  mallAdminInputs.saveSettings.parse({
                    enabled,
                    paymentWindowHours: integer(hours, "付款期限", true),
                    notices: notices
                      .split("\n")
                      .map(s => s.trim())
                      .filter(Boolean),
                    expectedRevision: snapshot.revision,
                  })
                );
              } catch (error) {
                toast.error(errorMessage(error));
              }
            }}
          >
            <fieldset disabled={busy} className="space-y-4">
              <label className="flex min-h-11 items-center gap-3">
                <Switch
                  aria-label="開放商城瀏覽與新訂單"
                  checked={enabled}
                  onCheckedChange={setEnabled}
                />
                <span>
                  開放商城瀏覽與新訂單 · {enabled ? "已開啟" : "已關閉"}
                  （儲存後生效）
                </span>
              </label>
              <Field
                label="付款期限（小時，可留白）"
                type="number"
                value={hours}
                onChange={setHours}
                hint="尚未核定請留白：不啟用自動到期。設定 1–8760 小時才套用到新訂單，既有訂單期限不會改動。"
              />
              <Field
                label="商城服務提醒（每行一則）"
                multiline
                value={notices}
                onChange={setNotices}
                hint="最多 20 則；僅填寫對客戶必要的營業與配送提醒。"
              />
            </fieldset>
            <AdminRuleHelp title="設定影響範圍">
              <UiText
                id="copy.3f64f30000e5db4e6b1c"
                fallback={
                  "銀行帳戶沿用「系統設定 → 銀行帳戶」，此處不另建帳戶資料。關閉商城不影響既有訂單紀錄。"
                }
              />
            </AdminRuleHelp>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <AdminActionBar
              status={
                dirty
                  ? "尚有未儲存設定；本次儲存營業開放、付款期限與服務提醒。"
                  : "本次儲存營業開放、付款期限與服務提醒；既有訂單不變。"
              }
            >
              <Button type="submit" disabled={busy} className={actionClass}>
                {busy ? "儲存中…" : "儲存商城設定"}
              </Button>
            </AdminActionBar>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
