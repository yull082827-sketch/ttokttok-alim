import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchItem, type Profile } from '../src/lib/match.ts';
import { extractRegion } from '../src/lib/region.ts';
import type { IndexItem } from '../src/lib/types.ts';

const base: IndexItem = { i: 'X', n: 'x', s: '', f: '', t: '', a: '', c: 1, sd: '', sg: '', dk: 'always', jc: [], k: 1, cr: '' };
const P = (p: Partial<Profile>): Profile => ({ chips: [], ...p });

test('지역: 중앙부처는 어디서나 보인다', () => {
  assert.equal(matchItem({ ...base, c: 1 }, P({ sido: '부산' })), 'match');
});
test('지역: 다른 시도 지자체는 숨긴다', () => {
  assert.equal(matchItem({ ...base, c: 0, sd: '서울' }, P({ sido: '부산' })), 'no');
});
test('지역: 같은 시도, 다른 시군구는 숨긴다', () => {
  assert.equal(matchItem({ ...base, c: 0, sd: '서울', sg: '강남구' }, P({ sido: '서울', sigungu: '마포구' })), 'no');
});
test('지역: 시도 단위 서비스는 그 시도 모든 시군구에 보인다', () => {
  assert.equal(matchItem({ ...base, c: 0, sd: '서울', sg: '' }, P({ sido: '서울', sigungu: '마포구' })), 'match');
});
test('지역: 지역을 안 골랐으면 다 보인다', () => {
  assert.equal(matchItem({ ...base, c: 0, sd: '서울', sg: '강남구' }, P({})), 'match');
});
test('나이: 범위 밖이면 숨긴다', () => {
  assert.equal(matchItem({ ...base, lo: 19, hi: 34 }, P({ age: 40 })), 'no');
  assert.equal(matchItem({ ...base, lo: 19, hi: 34 }, P({ age: 18 })), 'no');
  assert.equal(matchItem({ ...base, lo: 19, hi: 34 }, P({ age: 34 })), 'match');
});
test('나이: 상한 0은 제한 없음', () => {
  assert.equal(matchItem({ ...base, lo: 65, hi: 0 }, P({ age: 80 })), 'match');
});
test('상황: 특수 신분(장애)만 대상이면, 고르지 않은 사람에게 숨긴다', () => {
  assert.equal(matchItem({ ...base, jc: ['JA0328'] }, P({ chips: ['single'] })), 'no');
});
test('상황: 같은 갈래에서 하나라도 겹치면 보인다', () => {
  assert.equal(matchItem({ ...base, jc: ['JA0326', 'JA0327'] }, P({ chips: ['jobseeker'] })), 'match');
});
test('상황: 갈래끼리는 둘 다 맞아야 한다 (농업인 + 모든 가구 → 구직자에게 숨김)', () => {
  assert.equal(matchItem({ ...base, jc: ['JA0313', 'JA0401', 'JA0403', 'JA0404', 'JA0411', 'JA0412'] }, P({ chips: ['single'] })), 'no');
});
test('상황: 해당사항없음(JA0322/JA0410) 코드가 있으면 그 갈래는 제한 없음', () => {
  assert.equal(matchItem({ ...base, jc: ['JA0322', 'JA0328', 'JA0410'] }, P({ chips: ['single', 'jobseeker'] })), 'match');
});
test('상황: 가구 칩을 안 골랐으면 가구 조건으로 거르지 않는다', () => {
  assert.equal(matchItem({ ...base, jc: ['JA0327', 'JA0412'] }, P({ chips: ['jobseeker'] })), 'match');
});
test('상황: 가구 칩을 골랐는데 안 겹치면 숨긴다', () => {
  assert.equal(matchItem({ ...base, jc: ['JA0411'] }, P({ chips: ['single'] })), 'no');
});
test('지역: 전남광주통합특별시는 광주·전남 모두에게 보인다', () => {
  assert.equal(matchItem({ ...base, c: 0, sd: '전남광주' }, P({ sido: '광주' })), 'match');
  assert.equal(matchItem({ ...base, c: 0, sd: '전남광주' }, P({ sido: '전남' })), 'match');
  assert.equal(matchItem({ ...base, c: 0, sd: '전남광주' }, P({ sido: '서울' })), 'no');
});
test('상황: 상황을 안 골랐으면 코드로 거르지 않는다', () => {
  assert.equal(matchItem({ ...base, jc: ['JA0328'] }, P({ age: 30 })), 'match');
});
test('조건 정보가 없으면 확인 필요', () => {
  assert.equal(matchItem({ ...base, k: 0 }, P({ age: 30 })), 'check');
});
test('조건 정보가 없어도 지역이 다르면 숨긴다', () => {
  assert.equal(matchItem({ ...base, k: 0, c: 0, sd: '서울' }, P({ sido: '부산' })), 'no');
});

test('기관명에서 지역 추출', () => {
  assert.deepEqual(extractRegion('서울특별시 강남구'), { sido: '서울', sigungu: '강남구' });
  assert.deepEqual(extractRegion('경기도 수원시 장안구'), { sido: '경기', sigungu: '수원시' });
  assert.deepEqual(extractRegion('부산광역시'), { sido: '부산', sigungu: '' });
  assert.deepEqual(extractRegion('세종특별자치시'), { sido: '세종', sigungu: '' });
  assert.deepEqual(extractRegion('전라북도 전주시'), { sido: '전북', sigungu: '전주시' });
  assert.deepEqual(extractRegion('보건복지부', '중앙행정기관'), { sido: '', sigungu: '' });
  assert.deepEqual(extractRegion('경기도교육청'), { sido: '경기', sigungu: '' });
  assert.deepEqual(extractRegion('전남광주통합특별시'), { sido: '전남광주', sigungu: '' });
  assert.deepEqual(extractRegion('전남광주통합특별시 광양시', '시군구'), { sido: '전남', sigungu: '광양시' });
  assert.deepEqual(extractRegion('전남광주통합특별시 광산구', '시군구'), { sido: '광주', sigungu: '광산구' });
  assert.deepEqual(extractRegion('전남광주통합특별시교육청', '교육청'), { sido: '전남광주', sigungu: '' });
  assert.deepEqual(extractRegion('용산구시설관리공단', '지방공기업'), { sido: '서울', sigungu: '용산구' });
  assert.deepEqual(extractRegion('시흥도시공사', '지방공기업'), { sido: '경기', sigungu: '시흥시' });
  assert.deepEqual(extractRegion('(재)달성교육재단', '지방출자_출연기관'), { sido: '대구', sigungu: '달성군' });
  assert.deepEqual(extractRegion('인천교통공사', '지방공기업'), { sido: '인천', sigungu: '' });
  assert.deepEqual(extractRegion('재단법인전북특별자치도평생교육장학진흥원', '지방출자_출연기관'), { sido: '전북', sigungu: '' });
  assert.deepEqual(extractRegion('(재)충북문화재단', '지방출자_출연기관'), { sido: '충북', sigungu: '' });
  assert.deepEqual(extractRegion('한국주택금융공사', '공공기관'), { sido: '', sigungu: '' });
  assert.deepEqual(extractRegion('서울특별시 강서구', '시군구'), { sido: '서울', sigungu: '강서구' });
  assert.deepEqual(extractRegion('부산광역시 부산진구', '시군구'), { sido: '부산', sigungu: '부산진구' });
});
