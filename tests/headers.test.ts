import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('_headers 의 CSP 가 페이지 meta CSP(site.ts)와 같다', async () => {
  const src = readFileSync(new URL('../src/lib/site.ts', import.meta.url), 'utf8');
  const csp = src.match(/export const CSP =\s*"([^"]+)"/)?.[1];
  assert.ok(csp, 'site.ts 에서 CSP 를 찾지 못함');
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const line = headers.split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:'))!;
  assert.equal(line.split(':').slice(1).join(':').trim(), `${csp}; frame-ancestors 'none'`);
  assert.match(csp, /script-src 'self'(;|$)/, '외부·인라인 스크립트를 허용하면 안 된다');
});
