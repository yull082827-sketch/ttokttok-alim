import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLink } from '../src/lib/apply-link.ts';
import { brokenUrlsInReport, curlResult, nextList } from '../scripts/confirm-dead-links.ts';

const gov = 'https://www.gov.kr/portal/rcvfvrSvc/dtlEx/1';
const dead = new Set(['http://dead.kr/']);

test('안 열리는 것이 확인된 주소만 정부24 상세로 바꾼다', () => {
  assert.deepEqual(applyLink({ applyUrl: 'http://dead.kr/', detailUrl: gov }, dead), { href: gov, replaced: true });
  assert.deepEqual(applyLink({ applyUrl: 'http://live.kr/', detailUrl: gov }, dead), { href: 'http://live.kr/', replaced: false });
  assert.deepEqual(applyLink({ applyUrl: '', detailUrl: gov }, dead), { href: gov, replaced: false });
  // 갈 곳이 없으면 원래 주소를 남긴다
  assert.deepEqual(applyLink({ applyUrl: 'http://dead.kr/', detailUrl: '' }, dead), { href: 'http://dead.kr/', replaced: false });
});

test('리포트의 깨진 신청 링크 표에서 주소만 읽는다', () => {
  const md = '## 신규 (1건)\n\n- [a](https://x.kr/)\n\n## 깨진 신청 링크\n\n설명\n\n| 원인 | 서비스 | 링크 |\n| --- | --- | --- |\n| DNS | 가 외 1건 | http://a.kr/ |\n| 404 | 나 \\| 다 | https://b.kr/?q=1 |\n\n판단 보류';
  assert.deepEqual(brokenUrlsInReport(md), ['http://a.kr/', 'https://b.kr/?q=1']);
  assert.deepEqual(brokenUrlsInReport('## 요약'), []);
});

test('목록: 깨지면 넣고, 열리면 빼고, 애매하면 그대로 둔다', () => {
  const prev = ['http://back.kr/', 'http://slow.kr/', 'http://still.kr/'].map((url) => ({ url, code: '404', checkedAt: '2026-12-01' }));
  const checked = new Map([
    ['http://back.kr/', { status: 'ok' as const, code: '200' }],
    ['http://slow.kr/', { status: 'uncertain' as const, code: 'TimeoutError' }],
    ['http://still.kr/', { status: 'broken' as const, code: '404' }],
    ['http://new.kr/', { status: 'broken' as const, code: 'DNS' }],
    ['http://overseas.kr/', { status: 'ok' as const, code: '200' }],
  ]);
  assert.deepEqual(nextList(prev, checked, '2026-12-16'), [
    { url: 'http://new.kr/', code: 'DNS', checkedAt: '2026-12-16' },
    { url: 'http://slow.kr/', code: '404', checkedAt: '2026-12-01' },
    { url: 'http://still.kr/', code: '404', checkedAt: '2026-12-01' },
  ]);
});

test('curl 결과: 주소 없음·404·410 만 깨짐', () => {
  assert.deepEqual(curlResult(6, '000'), { status: 'broken', code: 'DNS' });
  assert.equal(curlResult(0, '404').status, 'broken');
  assert.equal(curlResult(0, '200').status, 'ok');
  assert.equal(curlResult(0, '403').status, 'uncertain');
  assert.equal(curlResult(28, '000').status, 'uncertain');
});
