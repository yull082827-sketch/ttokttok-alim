import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanDocs } from '../scripts/normalize.ts';

test('구비서류 정리: 머리말·없음·번호 빼고 글머리표 지우기', () => {
  const raw = [
    'ㅇ 신청인 제출서류', '지원신청서 및 증빙서류 등', 'ㅇ 신청인 미제출서류', '해당없음',
    '공무원 확인가능 서류(신청인 미제출 서류)', '1. 신청서', '① 공통서류', '1', '없음', '구비서류 없음',
    '※ 행정정보공동이용 사전 동의 필요', '제출서류: 국가보훈등록증', '대리 신청: 해당없음', '3. 통장사본',
    '신분증', '신분증', '해당 없음', '공통', '주민등록등본 1부', '(2) 가족관계증명서',
  ];
  assert.deepEqual(cleanDocs(raw), ['지원신청서 및 증빙서류 등', '신청서', '국가보훈등록증', '통장사본', '신분증', '주민등록등본 1부', '가족관계증명서']);
});

test('너무 긴 서류 설명은 200자로 자른다', () => {
  const [d] = cleanDocs(['가'.repeat(300)]);
  assert.equal(d.length, 201);
});
