import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { appRouter } from './routers';
import { ALL_PERMISSIONS } from '../shared/permissions';
import { ADMIN_MENU_GROUPS } from '../client/src/lib/adminSidebarMemory';
import { ADMIN_CONTENT_OWNERS, ADMIN_SETTINGS_TABS, ADMIN_STATIC_CONTENT_TABS, readAdminContentTab, visibleAdminContentOwners } from '../client/src/lib/adminContentNavigation';
const app=fs.readFileSync(new URL('../client/src/App.tsx',import.meta.url),'utf8');
const layout=fs.readFileSync(new URL('../client/src/components/AdminDashboardLayout.tsx',import.meta.url),'utf8');
const routes=[...app.matchAll(/<Route path="(\/admin[^"]*)" component=\{(\w+)\}/g)].map(m=>m[1]);
const sidebar=[...layout.matchAll(/label: "([^"]+)", path: "([^"]+)", perm: "([^"]+)"/g)].map(m=>({label:m[1],path:m[2],permission:m[3]}));
const procedures=Object.keys(appRouter._def.procedures).filter(p=>p.startsWith('admin.'));
describe('actual candidate route/permission coverage',()=>{
 it('all sidebar entries resolve and retain declared permission modules',()=>{expect(new Set(routes).size).toBe(routes.length);expect(new Set(sidebar.map(x=>x.path)).size).toBe(sidebar.length);for(const item of sidebar){expect(routes).toContain(item.path);expect(ALL_PERMISSIONS).toContain(item.permission);}});
 it('FAQ has one true lazy route and original faq permission',()=>{expect(app).toContain('const AdminFaq = lazy(() => import("./pages/admin/AdminFaq"))');expect(routes.filter(x=>x==='/admin/faq')).toHaveLength(1);expect(sidebar.filter(x=>x.path==='/admin/faq')).toEqual([{label:'FAQ 常見問題',path:'/admin/faq',permission:'faq'}]);expect(ADMIN_MENU_GROUPS.filter(g=>(g.paths as readonly string[]).includes('/admin/faq')).map(g=>g.id)).toEqual(['content']);for(const api of ['admin.faqs.list','admin.faqs.upsert','admin.faqs.delete'])expect(procedures).toContain(api);});
 it('only archived or strict historical/candidate paths lack sidebar',()=>{expect(routes.filter(p=>!sidebar.some(x=>x.path===p)).sort()).toEqual(['/admin/notes','/admin/transport-protection','/admin/transport-protection-candidate','/admin/transport-protection-operations']);expect(layout).toContain('!archivedAdminPaths.has(item.path)');expect(layout).toContain('strictAdminPaths.has(item.path)');});
 it('owner keys are unique and settings cannot inherit FAQ/news/broadcast',()=>{expect(new Set(ADMIN_CONTENT_OWNERS.map(x=>x.key)).size).toBe(ADMIN_CONTENT_OWNERS.length);expect(visibleAdminContentOwners(undefined)).toEqual([]);expect(visibleAdminContentOwners(['faq']).map(x=>x.key)).toEqual(['faqs']);expect(visibleAdminContentOwners(['settings']).some(x=>['faqs','news','line_broadcast'].includes(x.key))).toBe(false);for(const item of ADMIN_CONTENT_OWNERS)expect(routes).toContain(item.path.split('#')[0]);});
 it.each(ADMIN_SETTINGS_TABS)('settings fragment %s remains allowlisted',tab=>expect(readAdminContentTab('#'+tab,ADMIN_SETTINGS_TABS,'company')).toBe(tab));
 it.each(ADMIN_STATIC_CONTENT_TABS)('static fragment %s remains allowlisted',tab=>expect(readAdminContentTab('#'+tab,ADMIN_STATIC_CONTENT_TABS,'about')).toBe(tab));
 it.each(['#https://example.invalid','#//evil.invalid','#%61nnouncement','#<script>','#unknown',''])('rejects untrusted fragment %s',hash=>expect(readAdminContentTab(hash,ADMIN_SETTINGS_TABS,'company')).toBe('company'));
 it('real pages bind tested hook and retain separate writers',()=>{const settings=fs.readFileSync(new URL('../client/src/pages/admin/AdminSettings.tsx',import.meta.url),'utf8'),content=fs.readFileSync(new URL('../client/src/pages/admin/AdminStaticContent.tsx',import.meta.url),'utf8');expect(settings).toContain('useAdminContentTab(ADMIN_SETTINGS_TABS, "company")');expect(settings).toContain('<Tabs value={activeTab} onValueChange={setActiveTab}');expect(content).toContain('useAdminContentTab(ADMIN_STATIC_CONTENT_TABS, "about")');expect(content).toContain('/admin/settings#warehouse');expect(settings).toContain('saveStarBossFeatures.mutate(input)');expect(content).toContain('trpc.admin.staticContent.upsert.useMutation');});
});
describe('actual registered admin middleware: anonymous denied, no DB/provider mocks',()=>{
 const caller:any=appRouter.createCaller({user:null,req:{headers:{}},res:{}} as any);
 it.each(procedures)('%s denies before DB/provider access',async api=>{let fn=caller;for(const key of api.split('.'))fn=fn[key];await expect(fn({})).rejects.toMatchObject({code:'FORBIDDEN'});});
});

describe('machine-readable coverage reconciles the real router, not the legacy 140 count',()=>{
 const coverage=JSON.parse(fs.readFileSync(new URL('../../integration-0113/admin-coverage/coverage.json',import.meta.url),'utf8'));
 it('enumerates every runtime procedure once with a real candidate source location',()=>{
  expect(coverage.procedures.map((p:any)=>p.api).sort()).toEqual(Object.keys(appRouter._def.procedures).sort());
  for(const entry of coverage.procedures){expect(entry.source).not.toBeNull();expect(entry.source.line).toBeGreaterThan(0);expect(fs.existsSync(new URL('../../'+entry.source.source,import.meta.url))).toBe(true);}
  expect(coverage.counts.allApplicationProcedureSourceUnresolved).toBe(0);
 });
 it('reconciles exact route/sidebar/permission denominators and preserves every old record',()=>{
  expect(coverage.counts.adminRoutes).toBe(routes.length);expect(coverage.counts.sidebarEntries).toBe(sidebar.length);expect(coverage.counts.permissionModules).toBe(ALL_PERMISSIONS.length);expect(coverage.records).toHaveLength(140);
  expect(coverage.routes.map((r:any)=>r.path).sort()).toEqual([...routes].sort());expect(coverage.diff.sidebarWithoutRoute).toEqual([]);
  expect(coverage.diff.routesWithoutSidebar.map((r:any)=>r.path).sort()).toEqual(routes.filter(p=>!sidebar.some(s=>s.path===p)).sort());
 });
 it('each absent API and feature reference is traceable rather than silently counted complete',()=>{
  expect(coverage.managementProcedures).toHaveLength(coverage.counts.managementProcedures);
  expect(coverage.diff.adminApisNotExplicitIn140.map((p:any)=>p.api).sort()).toEqual(coverage.procedures.filter((p:any)=>p.api.startsWith('admin.')&&!p.inventoryRecords.length).map((p:any)=>p.api).sort());
  for(const feature of coverage.features){expect(feature.source.length).toBeGreaterThan(0);expect(feature.verification).toContain('NOT_LIVE_CONFIG');}
  expect(coverage.diff.featureKeysNotExplicitIn140.map((f:any)=>f.key).sort()).toEqual(coverage.features.filter((f:any)=>!f.inventoryRecords.length).map((f:any)=>f.key).sort());
 });
});
