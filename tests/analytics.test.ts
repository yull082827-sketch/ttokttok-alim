import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countUrl, referrerOrigin, ANALYTICS_ORIGIN } from '../src/lib/analytics.ts';
import { CSP } from '../src/lib/site.ts';

test('보내는 주소에는 경로·제목·이벤트 표시만 있다', () => {
  const u = new URL(countUrl({ path: '찜', title: '찜', event: true }, 'x'));
  assert.equal(u.origin, ANALYTICS_ORIGIN);
  assert.deepEqual([...u.searchParams.keys()].sort(), ['e', 'p', 'rnd', 't']);
  assert.equal(u.searchParams.get('p'), '찜');
});

test('들어온 곳은 다른 사이트의 origin 만 (같은 사이트·쿼리는 버림)', () => {
  const here = 'https://a.github.io/ttokttok-alim/list/';
  assert.equal(referrerOrigin('https://search.naver.com/search?query=내나이', here), 'https://search.naver.com');
  assert.equal(referrerOrigin('https://a.github.io/ttokttok-alim/?q=1', here), undefined);
  assert.equal(referrerOrigin('', here), undefined);
});

test('CSP 는 통계 이미지만 허용하고 외부 스크립트·연결은 막는다', () => {
  assert.match(CSP, new RegExp(`img-src 'self' data: ${ANALYTICS_ORIGIN};`));
  assert.match(CSP, /script-src 'self';/);
  assert.match(CSP, /connect-src 'self';/);
});
