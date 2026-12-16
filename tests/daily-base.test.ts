import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baselineFor, nextBase, type DailyBase } from '../scripts/daily-base.ts';

const none = { snap: null, ops: null };
const S = (o: Record<string, string>) => o;

test('처음: 지금 배포본과 비교하고 기준을 만든다', () => {
  const dep = { snap: S({ a: '1' }), ops: null };
  assert.deepEqual(baselineFor(null, '2026-12-17', dep).prev, { a: '1' });
  const b = nextBase('full', null, '2026-12-17', S({ a: '1', b: '1' }), null, dep)!;
  assert.deepEqual(b, { date: '2026-12-17', prev: { a: '1' }, cur: { a: '1', b: '1' }, prevOps: null, curOps: null });
});

test('12·18·24시(light) 실행은 기준을 바꾸지 않는다', () => {
  const base: DailyBase = { date: '2026-12-17', prev: S({ a: '1' }), cur: S({ a: '1', b: '1' }), prevOps: null, curOps: null };
  assert.equal(nextBase('light', base, '2026-12-18', S({ x: '9' }), null, none), base);
});

test('다음 날 06시: 전날 리포트 시점 목록과 비교 → 낮 사이 바뀐 것도 빠지지 않음', () => {
  const base: DailyBase = { date: '2026-12-17', prev: S({ a: '1' }), cur: S({ a: '1', b: '1' }), prevOps: null, curOps: null };
  // 배포본은 18시 실행 결과라 c 가 이미 들어 있어도, 비교는 전날 리포트 시점(cur)으로
  const dep = { snap: S({ a: '1', b: '1', c: '1' }), ops: null };
  assert.deepEqual(baselineFor(base, '2026-12-18', dep).prev, { a: '1', b: '1' });
});

test('같은 날 리포트를 다시 써도 비교 기준이 같다 (덮어써서 숫자가 줄지 않음)', () => {
  const base: DailyBase = { date: '2026-12-18', prev: S({ a: '1' }), cur: S({ a: '1', b: '1' }), prevOps: null, curOps: null };
  assert.deepEqual(baselineFor(base, '2026-12-18', none).prev, { a: '1' });
  const b = nextBase('full', base, '2026-12-18', S({ a: '2', b: '1' }), null, none)!;
  assert.deepEqual(b.prev, { a: '1' });
  assert.deepEqual(b.cur, { a: '2', b: '1' });
});
