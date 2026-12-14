import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchNorm, queryWords, searchBody, hits } from '../src/lib/search.ts';

test('기호는 띄어쓰기로, 영문은 소문자로', () => {
  assert.equal(searchNorm('보건·의료 (KTX)'), '보건 의료 ktx');
  assert.deepEqual(queryWords('  청년, 월세 '), ['청년', '월세']);
  assert.deepEqual(queryWords('···'), []);
});

test('본문 뒷부분 낱말도 검색된다 (예전엔 앞 220자만)', () => {
  const body = '가'.repeat(300) + ' ○ 지원내용: 월세 최대 20만원 지원';
  const b = searchBody('청년 주거 지원', body);
  assert.ok(hits(b, queryWords('월세')));
  assert.ok(hits(b, queryWords('20만원')));
});

test('겹치는 낱말·이름에 있는 낱말·한 글자는 한 번만 또는 빠진다', () => {
  const b = searchBody('청년 월세 지원', '월세 월세 월세 무주택 무주택 청년 가 나');
  assert.equal(b, '무주택');
});

test('모든 낱말이 있어야 맞는다, 낱말 일부로도 맞는다', () => {
  const hay = searchNorm('청년월세 특별지원 국토교통부') + ' ' + '무주택자 19세';
  assert.ok(hits(hay, queryWords('월세 무주택')));
  assert.ok(!hits(hay, queryWords('월세 출산')));
});
