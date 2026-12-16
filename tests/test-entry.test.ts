import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTestEntry } from '../scripts/normalize.ts';

const base = { name: '', summary: '', content: '', howToApply: '' };

test('정부 원본의 시험용 자료를 걸러낸다', () => {
  assert.equal(isTestEntry({ ...base, name: '온라인 신청 시연 테스트(운영)', summary: '내용요약', content: '신청 테스트 입니다.test \n{{7*7}}', howToApply: '테스트입니다 테스트입니다' }), true);
});

test('이름이나 본문 한쪽에만 테스트가 있는 진짜 지원금은 남긴다', () => {
  assert.equal(isTestEntry({ ...base, name: '임신테스트기 지원', content: '임신테스트기 2개 지급' }), false);
  assert.equal(isTestEntry({ ...base, name: '신제품 현장 테스트 지원', content: '시험 비용의 50% 지원' }), false);
  assert.equal(isTestEntry({ ...base, name: '사과원 방제 부착기 지원', content: '사전 테스트 중 교육 실시' }), false);
});
