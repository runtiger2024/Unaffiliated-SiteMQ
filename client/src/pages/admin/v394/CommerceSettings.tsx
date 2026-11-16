import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { mallAdminInputs, type MallSettingsDTO } from "@shared/mall";
import { integer, errorMessage } from "./helpers";
import { Field, Check, Loading, Failure, actionClass } from "./ui";

export function CommerceSettings() {
  const utils = trpc.useUtils();
  const query = trpc.mallAdmin.settings.useQuery();
  const mutation = trpc.mallAdmin.saveSettings.useMutation({
    onSuccess: async () => {
      toast.success("商城設定已儲存");
      await utils.mallAdmin.settings.invalidate();
      await utils.mall.config.invalidate();
    },
    onError: error => toast.error(error.message),
  });
  if (query.isLoading) return <Loading label="載入商城設定" />;
  if (query.error)
    return (
      <Failure
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return null;
  return (
    <SettingsForm
      key={query.data.revision}
      settings={query.data}
      busy={mutation.isPending}
      save={input => mutation.mutate(input)}
    />
  );
}
function SettingsForm({
  settings,
  busy,
  save,
}: {
  settings: MallSettingsDTO;
  busy: boolean;
  save: (data: {
    enabled: boolean;
    paymentWindowHours: number | null;
    notices: string[];
    expectedRevision: number;
  }) => void;
}) {
  const [enabled, setEnabled] = useState(settings.enabled);
  const [hours, setHours] = useState(
    settings.paymentWindowHours === null
      ? ""
      : String(settings.paymentWindowHours)
  );
  const [notices, setNotices] = useState(settings.notices.join("\n"));
  return (
    <details className="rounded-2xl border border-primary/10 bg-card text-card-foreground">
      <summary className="cursor-pointer px-5 py-4 text-lg font-semibold text-primary">
        商城營業與付款期限設定
      </summary>
      <Card className="border-0 shadow-none">
        <CardHeader>
          <CardTitle className="text-base">設定僅影響後續新訂單</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={e => {
              e.preventDefault();
              try {
                save(
                  mallAdminInputs.saveSettings.parse({
                    enabled,
                    paymentWindowHours: integer(hours, "付款期限", true),
                    notices: notices
                      .split("\n")
                      .map(s => s.trim())
                      .filter(Boolean),
                    expectedRevision: settings.revision,
                  })
                );
              } catch (error) {
                toast.error(errorMessage(error));
              }
            }}
          >
            <fieldset disabled={busy} className="space-y-4">
              <Check
                label="開放商城瀏覽與新訂單"
                checked={enabled}
                onChange={setEnabled}
              />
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
            <p className="text-sm leading-6 text-muted-foreground">
              銀行帳戶沿用「系統設定 →
              銀行帳戶」，此處不另建帳戶資料。關閉商城不影響既有訂單紀錄。
            </p>
            <Button type="submit" disabled={busy} className={actionClass}>
              {busy ? "儲存中…" : "儲存商城設定"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </details>
  );
}
