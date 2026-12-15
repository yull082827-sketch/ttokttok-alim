import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decisionOf, deadlineOf, parseReport, renderWeekly, type Issue } from '../scripts/weekly.ts';

const issue = (number: number, body: string, bundle = '개발'): Issue => ({
  number, title: `안건${number}`, body, labels: [{ name: '결정요청' }, { name: `묶음:${bundle}` }], html_url: `https://x/${number}`, created_at: '2026-12-10T00:00:00Z',
});

test('운영자 체크박스와 결정 기한을 읽는다 (이슈 양식 형식)', () => {
  const body = '### 결정 기한\n\n2026-12-20\n\n### 운영자 결정\n\n- [ ] 승인\n- [x] 수정 후 승인\n- [ ] 보류\n- [ ] 반려';
  assert.equal(decisionOf(body), '수정 후 승인');
  assert.equal(deadlineOf(body), '2026-12-20');
  assert.equal(decisionOf('- [ ] 승인\n- [ ] 반려'), null);
  assert.equal(decisionOf('- [x] 승인'), '승인');
});

test('실제 일일 리포트에서 숫자를 읽는다', async () => {
  const md = await readFile(new URL('../reports/2026-12-15.md', import.meta.url), 'utf8');
  const r = parseReport('2026-12-15', md);
  assert.equal(r.ok, true);
  assert.ok(r.count && r.count > 9000);
  assert.equal(typeof r.added, 'number');
  assert.equal(typeof r.broken, 'number');
});

test('결정 대기는 기한 순, 결정된 것은 따로, 첫 월요일엔 월간 리뷰', () => {
  const open = [issue(3, '### 결정 기한\n\n2026-12-30'), issue(4, '### 결정 기한\n\n2026-12-18', '성장'), issue(5, '- [x] 승인')];
  const md = renderWeekly({ today: '2027-01-04', open, closed: [], days: [{ date: '2027-01-03', ok: true, count: 9800, added: 2, modified: 1, removed: 0, broken: 20 }], alertsOpened: 1, alertsOpen: 0, owner: 'me' });
  assert.match(md, /@me 이번 주 결정할 것 \*\*2건\*\*/);
  assert.ok(md.indexOf('#4 안건4') < md.indexOf('#3 안건3'));
  assert.match(md, /#5 안건5 — \*\*승인\*\*/);
  assert.match(md, /1일 중 1일 성공/);
  assert.match(md, /월간 리뷰/);
  assert.doesNotMatch(renderWeekly({ today: '2027-01-11', open: [], closed: [], days: [], alertsOpened: 0, alertsOpen: 0, owner: 'me' }), /월간 리뷰/);
});
