import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../client/index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(row => row[1]);
const analytics = scripts.find(code => code.includes('var endpoint = "%VITE_ANALYTICS_ENDPOINT%"'));
function run(endpoint?: string, websiteId?: string) {
  expect(analytics).toBeDefined();
  const created: Record<string, unknown>[] = [];
  const appended: Record<string, unknown>[] = [];
  let code = analytics!;
  if (endpoint !== undefined) code = code.replace('%VITE_ANALYTICS_ENDPOINT%', endpoint);
  if (websiteId !== undefined) code = code.replace('%VITE_ANALYTICS_WEBSITE_ID%', websiteId);
  vm.runInNewContext(code, {
    URL,
    window: { location: { origin: 'https://synthetic.example.invalid' } },
    document: {
      createElement: (tag: string) => {
        const script: Record<string, unknown> = { tag };
        script.setAttribute = (key: string, value: string) => { script[key] = value; };
        created.push(script);
        return script;
      },
      head: { appendChild: (script: Record<string, unknown>) => appended.push(script) },
    },
  });
  return { created, appended };
}

describe('optional analytics does not request unresolved production placeholders', () => {
  it('has no static unresolved analytics script URL', () => {
    expect(html).not.toMatch(/<script\b[^>]*src=["']%VITE_ANALYTICS_ENDPOINT%/);
  });
  it('creates no request when both public settings are absent', () => {
    expect(run()).toEqual({ created: [], appended: [] });
  });
  it('creates no request for empty or partly unresolved settings', () => {
    for (const [endpoint, id] of [['', ''], ['', 'id'], ['https://analytics.example.invalid', '']]) {
      expect(run(endpoint, id)).toEqual({ created: [], appended: [] });
    }
    expect(run('https://analytics.example.invalid')).toEqual({ created: [], appended: [] });
    expect(run(undefined, 'id')).toEqual({ created: [], appended: [] });
  });
  it('preserves exactly one configured HTTPS analytics script and website identity', () => {
    const { created, appended } = run('https://analytics.example.invalid///', 'synthetic-website');
    expect(created).toHaveLength(1);
    expect(appended).toEqual(created);
    expect(appended[0]).toMatchObject({
      tag: 'script', defer: true,
      src: 'https://analytics.example.invalid/umami',
      'data-website-id': 'synthetic-website',
    });
  });
  it('rejects insecure external and executable URLs without creating requests', () => {
    for (const endpoint of ['http://analytics.example.invalid', 'javascript:alert(1)', 'data:text/javascript,alert(1)']) {
      expect(run(endpoint, 'id')).toEqual({ created: [], appended: [] });
    }
  });
});
