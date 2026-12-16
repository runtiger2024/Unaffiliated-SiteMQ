import { type ReactNode } from "react";
import { AdminRuleHelp, AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import { UiText } from "@/components/UiText";
import { Switch } from "@/components/ui/switch";
import { lineNotificationGroups } from "@shared/lineNotificationEvents";

type NotificationGroup = ReturnType<typeof lineNotificationGroups>[number];
type NotificationProps = {
  settings: Record<string, boolean>;
  disabled?: boolean;
  onToggle: (key: string, enabled: boolean) => void;
  onToggleGroup: (events: { key: string }[], enabled: boolean) => void;
};

export function isLineReminderDays(value: string) {
  return /^([1-9]|[12][0-9]|30)$/.test(value);
}

export function canSendLineTest({ ready, saveState, pending, result, userId }: {
  ready: boolean;
  saveState: string;
  pending: boolean;
  result: string;
  userId: string;
}) {
  return ready && saveState === "idle" && !pending && result !== "unknown" && result !== "sending" && !!userId.trim();
}

export function LineNotificationWork({ settings, disabled = false, onToggle, onToggleGroup }: NotificationProps) {
  return <AdminWorkSections label="通知對象" sections={[
    { id: "customer", label: "客戶通知", content: <NotificationAudience groups={lineNotificationGroups(false)} settings={settings} disabled={disabled} onToggle={onToggle} onToggleGroup={onToggleGroup} /> },
    { id: "admin", label: "管理員通知", content: <><p className="text-sm text-muted-foreground"><UiText id="copy.dc23923b506f46091c54" fallback="管理員推播會發送給所有已綁定 LINE 的管理員帳號（角色為 admin 的會員）" /></p><NotificationAudience groups={lineNotificationGroups(true)} settings={settings} disabled={disabled} onToggle={onToggle} onToggleGroup={onToggleGroup} /></> },
  ]} />;
}

export function NotificationAudience({ groups, ...props }: NotificationProps & { groups: NotificationGroup[] }) {
  return <AdminWorkSections label="通知分類" sections={groups.map(group => ({ id: group.events[0].key + "-group", label: group.group, content: <NotificationGroupWork group={group} {...props} /> }))} />;
}

function NotificationGroupWork({ group, settings, disabled = false, onToggle, onToggleGroup }: NotificationProps & { group: NotificationGroup }) {
  const groupEnabled = group.events.every(event => settings[event.key]);
  const groupPartial = group.events.some(event => settings[event.key]) && !groupEnabled;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
      <div><p className="font-medium">{group.group}整組開關</p><p className="text-sm text-muted-foreground">{groupPartial ? "部分啟用" : groupEnabled ? "全部啟用" : "全部停用"}；變更後仍需儲存全部通知開關。</p></div>
      <Switch aria-label={`${group.group}整組開關`} checked={groupEnabled} disabled={disabled} onCheckedChange={enabled => onToggleGroup(group.events, enabled)} className="data-[state=checked]:bg-[#06C755]" />
    </div>
    <AdminWorkSections label="通知種類" sections={group.events.map(event => ({ id: event.key, label: event.label, content: <div className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">{event.label}</h3>
      <div className="flex flex-wrap items-center justify-between gap-3"><span>{(settings[event.key] ?? true) ? "已啟用" : "未啟用"}（尚未儲存的變更不會生效）</span><Switch aria-label={`${event.label}通知開關`} checked={settings[event.key] ?? true} disabled={disabled} onCheckedChange={enabled => onToggle(event.key, enabled)} className="data-[state=checked]:bg-[#06C755]" /></div>
      <AdminRuleHelp title={`${event.label}通知規則`}><p>{event.description}</p><p>{group.description}</p></AdminRuleHelp>
    </div> }))} />
  </div>;
}

export function LineSettingsWork({ active, onSelect, settings, push, scheduler, logs, broadcast }: {
  active: string;
  onSelect: (id: string) => void;
  settings: ReactNode;
  push: ReactNode;
  scheduler: ReactNode;
  logs: ReactNode;
  broadcast: ReactNode;
}) {
  return <AdminWorkSections label="LINE 管理工作" active={active} onSelect={onSelect} sections={[
    { id: "settings", label: "連線資料", content: settings },
    { id: "push", label: "通知開關", content: push },
    { id: "scheduler", label: "自動提醒", content: scheduler },
    { id: "logs", label: "發送與排程紀錄", content: logs },
    { id: "broadcast", label: "群發入口", content: broadcast },
  ]} />;
}
