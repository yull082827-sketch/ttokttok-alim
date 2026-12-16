import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportFormUrl, REPORT_FORM, REPORT_KINDS } from '../src/lib/site.ts';

test('신고 폼 주소: 종류와 지원금 이름·ID·주소가 미리 채워진다', () => {
  const u = new URL(reportFormUrl('wrong', { id: '123', name: '청년 월세 & 지원', url: 'https://x.io/s/123/' }));
  assert.equal(u.origin + u.pathname, REPORT_FORM);
  assert.equal(u.searchParams.get('usp'), 'pp_url');
  assert.equal(u.searchParams.get('entry.276769699'), REPORT_KINDS.wrong);
  assert.equal(u.searchParams.get('entry.1971507881'), '청년 월세 & 지원 (서비스ID 123) https://x.io/s/123/');
});

test('종류 보기 글자는 폼의 보기와 정확히 같아야 한다 (다르면 선택이 안 됨)', () => {
  assert.equal(REPORT_KINDS.wrong, '지원금 정보가 틀려요');
  assert.equal(REPORT_KINDS.link, '신청 링크가 안열려요');
});
