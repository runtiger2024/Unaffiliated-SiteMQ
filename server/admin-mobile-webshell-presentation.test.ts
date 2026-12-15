import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { isAdminPresentation } from '../client/src/lib/adminWebShell';
const read=(p:string)=>readFileSync(new URL('../client/src/'+p,import.meta.url),'utf8');
describe('management-only customer support suppression',()=>{
  it.each(['/admin','/admin/users','/admin/users?search=test','/admin/warehouse-scan'])('hides on management route %s',path=>expect(isAdminPresentation(path)).toBe(true));
  it.each(['/','/dashboard','/quote','/mall','/administrator','/administer'])('keeps public/customer route %s',path=>expect(isAdminPresentation(path)).toBe(false));
  it('hides all pages within the Android management shell only',()=>{
    expect(isAdminPresentation('/forgot-password','Mozilla/5.0 RunPiggyAdminWebShell/0.2.0')).toBe(true);
    expect(isAdminPresentation('/dashboard','Mozilla/5.0 RunPiggyClient/0.2.1')).toBe(false);
  });
  it('V2 mounts support on management and customer routes after every hook',()=>{
    const source=read('components/LineFloatingButton.tsx');
    expect(source).not.toContain('isAdminPresentation(');
    expect(source).not.toContain('isManagement');
    expect(source).toContain('if (!pos) return null');
    expect(source.indexOf('if (!pos)')).toBeGreaterThan(source.lastIndexOf('useCallback('));
    expect(source).toContain('https://lin.ee/Z7Tv87f');
  });
  it('shows warehouse account login while preserving server-owned auth and no retry',()=>{
    const s=read('components/ManagementPasswordLogin.tsx');
    expect(s).toContain('倉庫帳號登入');
    expect(s).toContain('trpc.public.managementPasswordLogin.useMutation');
    expect(s).toContain('retry: false');
    expect(s).toContain('verifiedManagementLanding(result, () => utils.client.auth.me.query(), identifier)');
    expect(s).toContain('window.location.assign(landing)');
    expect(s.indexOf('await verifiedManagementLanding')).toBeLessThan(s.indexOf('await resetWebSession()'));
    expect(s.indexOf('await resetWebSession()')).toBeLessThan(s.indexOf('window.location.assign(landing)'));
    expect(s).toContain('type="password"');
    expect(s).toContain('identifier: identifier.trim(), password, clientType: "web"');
    expect(s).not.toMatch(/localStorage\.setItem\([^\n]*(?:password|token)/);
  });
});
