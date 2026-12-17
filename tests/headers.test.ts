import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CSP, CSP_ADS, ADSENSE_CLIENT } from '../src/lib/site.ts';

test('_headers 의 CSP 가 애드센스 페이지의 meta CSP(site.ts)와 같다', async () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const line = headers.split('\n').find((l) => l.trim().startsWith('Content-Security-Policy:'))!;
  assert.equal(line.split(':').slice(1).join(':').trim(), `${CSP_ADS}; frame-ancestors 'none'`);
  assert.match(CSP, /script-src 'self'(;|$)/, '외부·인라인 스크립트를 허용하면 안 된다');
  assert.match(CSP_ADS, /script-src 'self' https:\/\/pagead2\.googlesyndication\.com;/, '애드센스 주소 하나만 더 허용한다');
});

test('ads.txt 의 게시자 번호가 애드센스 코드와 같다', () => {
  const ads = readFileSync(new URL('../public/ads.txt', import.meta.url), 'utf8');
  assert.equal(ads.trim(), `google.com, ${ADSENSE_CLIENT.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0`);
});
