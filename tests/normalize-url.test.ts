import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeUrl, decodeEntities } from '../scripts/normalize.ts';

test('원본 주소의 &amp; 를 풀어서 저장한다', () => {
  assert.equal(safeUrl('https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A01&amp;CappBizCD=123'), 'https://www.gov.kr/mw/AA020InfoCappView.do?HighCtgCD=A01&CappBizCD=123');
  assert.equal(safeUrl('https://x.kr/a?b=1&amp;amp;c=2'), 'https://x.kr/a?b=1&c=2');
  assert.equal(safeUrl('https://x.kr/a?b=1&#38;c=2&#x26;d=3'), 'https://x.kr/a?b=1&c=2&d=3');
});

test('엔티티가 없는 주소와 이상한 주소는 그대로/거부', () => {
  assert.equal(safeUrl('https://x.kr/a?b=1&c=2'), 'https://x.kr/a?b=1&c=2');
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('&#106;avascript:alert(1)'), ''); // 풀어도 http(s) 아니면 거부
  assert.equal(decodeEntities('a&unknown;b'), 'a&unknown;b');
});
