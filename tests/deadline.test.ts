import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDeadline, daysLeft, deadlineLabel, deadlineClass } from '../src/lib/deadline.ts';

const T = '2026-12-15';
// [원문, kind, start, end]
const cases: Array<[string, string, string?, string?]> = [
  ['상시', 'always'],
  ['상시 신청', 'always'],
  ['연중', 'always'],
  ['연중 수시 접수', 'always'],
  ['수시 신청', 'always'],
  ['365일 신청 가능', 'always'],
  ['예산 소진 시까지', 'budget'],
  ['예산소진시 마감', 'budget'],
  ['상시 (예산 범위 내 소진 시 조기 마감)', 'budget'],
  ['', 'unknown'],
  ['-', 'unknown'],
  ['문의처로 확인', 'unknown'],
  ['출생일로부터 60일 이내', 'unknown'],
  ['사유 발생 시', 'unknown'],
  ['공고문 참조', 'unknown'],
  ['2026.03.02 ~ 2026.03.31', 'range', '2026-03-02', '2026-03-31'],
  ['2026.3.2~2026.3.31', 'range', '2026-03-02', '2026-03-31'],
  ['2026-03-02 ~ 2026-03-31', 'range', '2026-03-02', '2026-03-31'],
  ['2026/03/02~2026/03/31', 'range', '2026-03-02', '2026-03-31'],
  ['2026년 3월 2일 ~ 2026년 3월 31일', 'range', '2026-03-02', '2026-03-31'],
  ['2026년 3월 2일 ~ 3월 31일', 'range', '2026-03-02', '2026-03-31'],
  ['2026. 3. 2. ~ 2026. 3. 31.', 'range', '2026-03-02', '2026-03-31'],
  ['2026.3.2.~3.31.', 'range', '2026-03-02', '2026-03-31'],
  ["'26.3.2.~3.31.", 'range', '2026-03-02', '2026-03-31'],
  ['2026.12.01 ～ 2027.01.15', 'range', '2026-12-01', '2027-01-15'],
  ['2026년 12월 1일 ~ 1월 15일', 'range', '2026-12-01', '2027-01-15'],
  ['2026.12.31.까지', 'range', undefined, '2026-12-31'],
  ['2026년 12월 31일까지', 'range', undefined, '2026-12-31'],
  ['~ 2026.12.31까지', 'range', undefined, '2026-12-31'],
  ['신청기한: 2026.12.31.', 'range', undefined, '2026-12-31'],
  ['12월 31일까지', 'range', undefined, '2026-12-31'],
  ['2026년 12월까지', 'range', undefined, '2026-12-31'],
  ['2026년 2월까지', 'range', undefined, '2026-02-28'],
  ['2026년 3월 ~ 2026년 5월', 'range', '2026-03-01', '2026-05-31'],
  ['2026.12.10 ~ 2027.01.29 (예산 소진 시 조기 마감)', 'range', '2026-12-10', '2027-01-29'],
  ['2026.12.18까지 (선착순)', 'range', undefined, '2026-12-18'],
  ['1차: 2026.11.05~2026.11.25, 2차: 2026.12.16~2027.01.04', 'range', '2026-12-16', '2027-01-04'],
  ['1차: 2026.03.01~2026.03.15, 2차: 2026.09.01~2026.09.15', 'range', '2026-09-01', '2026-09-15'],
  ['2026.02.30 ~ 2026.03.31', 'range', undefined, '2026-03-31'],
  ['2026.13.01 ~ 2026.13.31', 'unknown'],
  ['（２０２６．３．２～２０２６．３．３１）', 'range', '2026-03-02', '2026-03-31'],
  ['2026.1.1부터 상시', 'always'],
  ['2026.1.1~', 'always'],
  ['2026. 1. 1. 부터 2026. 6. 30. 까지', 'range', '2026-01-01', '2026-06-30'],
  ['매년 3월 1일 ~ 3월 31일', 'unknown'],
  ['매년 1.1. ~ 1. 31.', 'unknown'],
  ['매년 2월경, 2024년 8월경 추가모집 예정', 'unknown'],
  ['매년 접수, 2026.12.01~2026.12.31', 'range', '2026-12-01', '2026-12-31'],
  ['출산 예정일 40일 전부터 출산 후 30일까지', 'unknown'],
  ['2026.04.01 - 2026.04.30', 'range', '2026-04-01', '2026-04-30'],
  ['2026년 4월 1일(수) ~ 4월 30일(목)', 'range', '2026-04-01', '2026-04-30'],
  ['접수기간: 2026.05.01 09:00 ~ 2026.05.10 18:00', 'range', '2026-05-01', '2026-05-10'],
  ['상시(단, 2026.12.31. 종료)', 'range', undefined, '2026-12-31'],
  ['별도의 신청절차가 없음', 'always'],
  ['신청불필요', 'always'],
  ['신청 불필요', 'always'],
  ['개인 신청절차 없음', 'always'],
  ['접수기관 별 상이', 'unknown'],
  ['매년 1~2월', 'unknown'],
];

for (const [raw, kind, start, end] of cases) {
  test(`신청기한: ${raw || '(빈 값)'}`, () => {
    const d = parseDeadline(raw, T);
    assert.equal(d.kind, kind, JSON.stringify(d));
    assert.equal(d.start, start, JSON.stringify(d));
    assert.equal(d.end, end, JSON.stringify(d));
  });
}

test('D-day 계산', () => {
  assert.equal(daysLeft('2026-12-15', T), 0);
  assert.equal(daysLeft('2026-12-22', T), 7);
  assert.equal(daysLeft('2027-01-01', T), 17);
  assert.equal(deadlineLabel('range', '2026-12-15', T), 'D-day');
  assert.equal(deadlineLabel('range', '2026-12-20', T), 'D-5');
  assert.equal(deadlineLabel('range', '2026-12-01', T), '마감됨');
  assert.equal(deadlineLabel('always', undefined, T), '상시');
});

test('마감 표시 색: 3일 전부터 당일까지만 빨강', () => {
  assert.equal(deadlineClass(8), 'tag tag-d');
  assert.equal(deadlineClass(7), 'tag tag-soon');
  assert.equal(deadlineClass(4), 'tag tag-soon');
  for (const n of [3, 2, 1, 0]) assert.equal(deadlineClass(n), 'tag tag-urgent');
  assert.equal(deadlineClass(-1), 'tag tag-closed');
});
