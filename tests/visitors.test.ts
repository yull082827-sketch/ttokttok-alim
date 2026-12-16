import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periods, renderPeriod } from '../scripts/visitors.ts';

test('방문 통계 구간은 한국 날짜 기준', () => {
  const [today, yday, week] = periods('2026-12-16', Date.parse('2026-12-16T18:03:00+09:00'));
  assert.deepEqual([today.start, today.end], ['2026-12-15T15:00:00Z', '2026-12-16T09:00:00Z']);
  assert.deepEqual([yday.start, yday.end], ['2026-12-14T15:00:00Z', '2026-12-15T14:00:00Z']);
  assert.equal(week.start, '2026-12-08T15:00:00Z');
});

test('버튼 사용(이벤트)은 페이지 방문에서 뺀다', () => {
  const s = renderPeriod('어제', { total: 12, total_events: 2 }, [{ path: '/', title: '홈 | 똑똑알림', count: 10 }, { path: '찜', count: 2, event: true }], [{ name: '', count: 3 }]);
  assert.match(s, /페이지 방문 10 · 버튼 사용 2/);
  assert.match(s, /홈 10/);
  assert.match(s, /찜 2/);
});
