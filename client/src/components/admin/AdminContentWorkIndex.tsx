import { trpc } from '@/lib/trpc';
import { visibleAdminContentOwners } from '@/lib/adminContentNavigation';
import { visibleAdminPolicyOwners } from '@/lib/adminPolicyNavigation';

/** Navigation and ownership explanation only. No content or financial writer. */
export function AdminContentWorkIndex({ role }: { role?: string } = {}) {
  const permissionRead = trpc.adminRoles.myPermissions.useQuery(undefined, { retry: 2 });
  if (permissionRead.isLoading || permissionRead.isError || permissionRead.isFetching || !permissionRead.data) return null;
  const items = [...visibleAdminContentOwners(permissionRead.data), ...visibleAdminPolicyOwners(permissionRead.data, role)];
  if (!items.length) return null;
  return <details className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4">
    <summary className="cursor-pointer text-sm font-medium text-primary">內容工作索引與設定來源</summary>
    <p className="mt-2 text-sm leading-6 text-muted-foreground">各入口沿原權限與專用格式保存；首頁公告、新聞、FAQ、條款與教學不互相覆寫。功能開關不代表金融或外部服務已核准。</p>
    <ul className="mt-3 grid gap-3 md:grid-cols-2">{items.map(item => <li key={item.key} className="min-w-0 rounded-xl border bg-white p-3">
      <a href={item.path} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4">{item.label}</a>
      <p className="break-words text-xs leading-5 text-muted-foreground">{item.owner}</p>
    </li>)}</ul>
  </details>;
}
