import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSnapshot, renderReport, renderFailure } from '../scripts/report.ts';
import type { Service } from '../src/lib/types.ts';

const svc = (id: string, updatedAt: string, kind: Service['deadline']['kind'] = 'always') =>
  ({ id, name: `서비스${id}`, updatedAt, deadline: { kind }, agency: { name: '기관' } }) as unknown as Service;

test('신규·수정·삭제를 센다', () => {
  const d = diffSnapshot({ a: '2026-12-01', b: '2026-12-01', c: '2026-12-01' }, [svc('a', '2026-12-01'), svc('b', '2026-12-14'), svc('d', '2026-12-14')]);
  assert.deepEqual(d && { added: d.added.map((s) => s.id), modified: d.modified.map((s) => s.id), removed: d.removed }, {
    added: ['d'],
    modified: ['b'],
    removed: ['c'],
  });
});

test('전날 목록이 없으면 비교 불가', () => {
  assert.equal(diffSnapshot(null, [svc('a', 'x')]), null);
  const md = renderReport({ date: '2026-12-15', services: [svc('a', 'x')], fetch: { durationSec: 1, apiCalls: 3, rawCount: 1, prevCount: null }, prev: null, links: null });
  assert.match(md, /\| 신규 \| 비교 불가/);
  assert.match(md, /\| 신청 링크가 깨진 항목 \| 점검 안 됨 \|/);
});

test('신청기한 해석 비율과 깨진 링크 건수', () => {
  const services = [svc('a', 'x', 'range'), svc('b', 'x', 'always'), svc('c', 'x', 'always'), svc('d', 'x', 'unknown')];
  const md = renderReport({
    date: '2026-12-15',
    services,
    fetch: { durationSec: 30, apiCalls: 33, rawCount: 5, prevCount: 4 },
    prev: { a: 'x', b: 'x', c: 'x', d: 'x' },
    links: {
      urls: 3, ok: 1, broken: 1, uncertain: 1, brokenItems: 2, uncertainItems: 1, durationSec: 5,
      results: [{ url: 'https://gone.example/', status: 'broken', code: '404', ids: ['a', 'b'], names: ['서비스a', '서비스b'] }],
    },
  });
  assert.match(md, /\| 기간 \(마감일 있음\) \(range\) \| 1 \| 25\.0% \|/);
  assert.match(md, /\| 상시 \(always\) \| 2 \| 50\.0% \|/);
  assert.match(md, /\| 예산 소진 시 \(budget\) \| 0 \| 0\.0% \|/);
  assert.match(md, /\| 신청 링크가 깨진 항목 \| 2건 \(링크 1개\)/);
  assert.match(md, /\| 404 \| 서비스a 외 1건 \| https:\/\/gone\.example\/ \|/);
  assert.match(md, /\| 신규 \| 0건 \|/);
  assert.match(md, /\{\{TOTAL\}\}/); // 배포가 끝난 뒤 전체 실행 시간으로 채운다
});

test('실패 리포트에 사유가 들어간다', () => {
  assert.match(renderFailure('2026-12-15', '건수 급감: 이전 20000 → 이번 9882'), /결과: \*\*실패\*\*[\s\S]*건수 급감/);
});
