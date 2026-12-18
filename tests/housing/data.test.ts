// 청약 데이터 변환·합치기·품질 관문. 날짜를 고정해 언제 돌려도 같은 결과가 나온다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { day, fromApplyhome, fromLh, fromMyhome, mergeHousing, nameKey, parseLhDetail, phone } from '../../scripts/housing-normalize.ts';
import { collect, emptyStore, gate, retain, type Api } from '../../scripts/housing-fetch.ts';
import { dateFailRate } from '../../scripts/housing-check.ts';
import { housingEvents, housingStatus, interest, inSido, isHousingId, isOld, rangeText, sortHousing, statusText, successStreak, toItem, type HousingItem } from '../../src/lib/housing.ts';
import { housingIcsEvents } from '../../src/lib/housing-ics.ts';
import { buildIcs } from '../../src/lib/ics.ts';
import { readFeature } from '../../src/lib/features.ts';

const T = '2026-12-18';
const NOW = new Date('2026-12-18T01:00:00Z');
const my = (o = {}) => ({ pblancId: '100', houseSn: 1, sttusNm: '일반공고', pblancNm: '의정부 행복주택 예비입주자 모집', suplyInsttNm: 'LH', houseTyNm: '아파트', suplyTyNm: '행복주택', beforePblancId: '', rcritPblancDe: '20261210', przwnerPresnatnDe: '20270105', beginDe: '20261215', endDe: '20261220', refrnc: '1600-1004', url: 'https://apply.lh.or.kr/x?panId=777', pcUrl: 'https://www.myhome.go.kr/hws/a?pblancId=100', brtcNm: '경기도', signguNm: '의정부시', fullAdres: '경기도 의정부시 고산동', sumSuplyCo: 10, ...o });
const lh = (o = {}) => ({ PAN_ID: '777', PAN_NM: '의정부 행복주택 예비입주자 모집', PAN_SS: '공고중', CNP_CD_NM: '경기도', AIS_TP_CD: '10', AIS_TP_CD_NM: '행복주택', UPP_AIS_TP_CD: '06', PAN_NT_ST_DT: '2026.12.10', CLSG_DT: '2026.12.20', DTL_URL: 'https://apply.lh.or.kr/lhapply/a?panId=777', ...o });
const apt = (o = {}) => ({ HOUSE_MANAGE_NO: '2026000999', PBLANC_NO: '2026000999', HOUSE_NM: '행복마을 A1블록 공공분양주택 입주자모집공고', HOUSE_SECD: '01', HOUSE_DTL_SECD: '03', HOUSE_DTL_SECD_NM: '국민', SUBSCRPT_AREA_CODE_NM: '경기', HSSPLY_ADRES: '경기도 시흥시 거모동 1', TOT_SUPLY_HSHLDCO: 300, RCRIT_PBLANC_DE: '2026-12-11', RCEPT_BGNDE: '2026-12-21', RCEPT_ENDDE: '2026-12-24', SPSPLY_RCEPT_BGNDE: '2026-12-21', SPSPLY_RCEPT_ENDDE: '2026-12-21', GNRL_RNK1_CRSPAREA_RCPTDE: '2026-12-22', GNRL_RNK1_ETC_AREA_ENDDE: '2026-12-23', PRZWNER_PRESNATN_DE: '2027-01-08', BSNS_MBY_NM: '한국토지주택공사', MDHS_TELNO: '0315282224', PBLANC_URL: 'https://www.applyhome.co.kr/ai/a?x=1', ...o });

test('날짜 세 가지 모양을 읽고, 없는 날짜는 빈칸 + 기록', () => {
  assert.deepEqual(['2026-12-18', '20261218', '2026.12.18 10:00'].map((x) => day(x)), Array(3).fill(T));
  const bad: string[] = [];
  assert.equal(day('9999.12.31', bad), '');
  assert.equal(day('', bad), '');
  assert.equal(bad.length, 0);
  assert.equal(day('2026-02-30', bad) + day('추후 공지', bad), '');
  assert.equal(bad.length, 2);
});

test('전화번호는 숫자만 있을 때 끊고, 글이 섞이면 그대로', () => {
  assert.equal(phone('0315282224'), '031-528-2224');
  assert.equal(phone('0212345678'), '02-1234-5678');
  assert.equal(phone('16001004'), '1600-1004');
  assert.equal(phone('LH 콜센터 : 1600-1004'), 'LH 콜센터 : 1600-1004');
});

test('마이홈: 지역마다 나뉜 줄을 공고 하나로 묶는다', () => {
  const [r] = fromMyhome([my(), my({ houseSn: 2, signguNm: '양주시', sumSuplyCo: 5 })], 'rent', T);
  assert.equal(r.id, 'lh-777');
  assert.deepEqual(r.regions.map((x) => x.sigungu), ['의정부시', '양주시']);
  assert.equal(r.units, 15);
  assert.deepEqual([r.schedule.start, r.schedule.end, r.schedule.winner], ['2026-12-15', '2026-12-20', '2027-01-05']);
});

test('선착순처럼 발표일이 마감일과 같으면 발표일로 쓰지 않는다', () => {
  assert.equal(fromMyhome([my({ przwnerPresnatnDe: '20261220' })], 'rent', T)[0].schedule.winner, undefined);
});

test('공식 사이트가 아닌 주소는 버린다', () => {
  assert.equal(fromMyhome([my({ pcUrl: 'https://evil.example/x' })], 'rent', T)[0].url, '');
  assert.equal(fromLh([lh({ DTL_URL: 'javascript:alert(1)' })], {}, T)[0].url, '');
});

test('LH: 토지·상가·어린이집은 받지 않는다', () => {
  assert.equal(fromLh([lh({ UPP_AIS_TP_CD: '01' }), lh({ UPP_AIS_TP_CD: '22' }), lh({ AIS_TP_CD_NM: '가정어린이집' })], {}, T).length, 0);
});

test('LH 상세: 실제 접수 시각이 먼저, 단지마다 다르면 나눠 적는다', () => {
  const d = parseLhDetail([{ dsSplScdl: [
    { SBD_LGO_NM: '가단지', ACP_DTTM: '2026.12.21 10:00 ~ 2026.12.22 17:00', SBSC_ACP_ST_DT: '2026.12.01', SBSC_ACP_CLSG_DT: '2026.12.31', PZWR_ANC_DT: '2027.01.05' },
    { SBD_LGO_NM: '나단지', ACP_DTTM: '2026.12.23 10:00 ~ 2026.12.24 17:00', PZWR_ANC_DT: '2027.01.07' },
  ] }]);
  assert.deepEqual([d.start, d.end, d.winner, d.parts?.length], ['2026-12-21', '2026-12-24', undefined, 2]);
  assert.deepEqual(housingEvents(d).map((e) => [e.type, e.date, e.part]), [['start', '2026-12-21', '가단지'], ['start', '2026-12-23', '나단지'], ['end', '2026-12-22', '가단지'], ['end', '2026-12-24', '나단지'], ['winner', '2027-01-05', '가단지'], ['winner', '2027-01-07', '나단지']]);
});

test('LH 상세가 비어 있거나 모양이 달라도 멈추지 않는다', () => {
  for (const x of [null, {}, [], [{ dsSplScdl: 'x' }], 'x']) assert.equal(parseLhDetail(x).end, undefined);
});

test('목록과 상세의 마감일이 다르면 이른 쪽', () => {
  assert.equal(fromLh([lh()], { 777: { end: '2026-12-31' } }, T)[0].schedule.end, '2026-12-20');
});

test('청약홈: 유형, 특별공급·순위 기간', () => {
  const [a] = fromApplyhome([apt()], 'APT', T);
  assert.equal(a.kind, '공공분양');
  assert.deepEqual(a.schedule.rank1, { start: '2026-12-22', end: '2026-12-23' });
  assert.equal(fromApplyhome([apt({ HOUSE_DTL_SECD: '01' })], 'APT', T)[0].kind, '민간분양');
  assert.equal(fromApplyhome([apt()], 'UrbtyOfctl', T)[0].kind, '오피스텔 등');
  assert.equal(fromApplyhome([apt()], 'Remndr', T)[0].kind, '무순위·잔여');
});

test('세 출처의 같은 공고를 하나로 합친다', () => {
  const l = lh({ PAN_ID: '888', PAN_NM: '행복마을 A1블럭 공공분양주택 입주자모집공고', UPP_AIS_TP_CD: '05', AIS_TP_CD_NM: '분양주택', CLSG_DT: '2026.12.24' });
  const m = my({ pblancId: '200', pblancNm: '행복마을 A1블록 공공분양주택 입주자모집공고', suplyTyNm: '', url: 'https://apply.lh.or.kr/x?panId=888', signguNm: '시흥시' });
  const h = mergeHousing([...fromLh([l], {}, T), ...fromMyhome([m], 'sale', T), ...fromApplyhome([apt()], 'APT', T)], new Set());
  assert.equal(h.length, 1);
  assert.equal(h[0].links.length, 3);
  assert.equal(h[0].units, 300);
});

test('이름이 비슷해도 블록·잔여·추가가 다르면 합치지 않는다', () => {
  assert.notEqual(nameKey('행복마을 A1블록'), nameKey('행복마을 A2블록'));
  assert.notEqual(nameKey('행복마을 A1블록'), nameKey('행복마을 A1블록 잔여세대'));
  assert.equal(nameKey('[정정공고] 행복마을 A1블록 입주자모집공고'), nameKey('행복마을 A1 BL'));
});

test('정정공고는 원래 공고를 대신하고, 주소(id)는 이어진다', () => {
  const old = fromLh([lh({ PAN_SS: '정정공고중' })], {}, T);
  const neu = fromLh([lh({ PAN_ID: '779', PAN_NM: '[정정공고]의정부 행복주택 예비입주자 모집', PAN_NT_ST_DT: '2026.12.14', CLSG_DT: '2026.12.28', DTL_URL: 'https://apply.lh.or.kr/lhapply/a?panId=779' })], {}, T);
  const h = mergeHousing([...old, ...neu], new Set(['lh-777']));
  assert.equal(h.length, 1);
  assert.deepEqual([h[0].id, h[0].schedule.end, h[0].corrected, h[0].updatedAt.original], ['lh-777', '2026-12-28', true, '2026-12-14']);
  assert.ok(h[0].url.includes('779'));
});

test('품질 관문: 0건, 급감, 필수 항목 누락이면 막는다', () => {
  const many = (n: number, o = {}) => fromMyhome(Array.from({ length: n }, (_, i) => my({ pblancId: String(i), url: '', ...o })), 'rent', T);
  assert.throws(() => gate('x', [], [], T), /0건/);
  assert.throws(() => gate('x', many(9), many(20), T), /줄었어요/);
  assert.doesNotThrow(() => gate('x', many(10), many(20), T));
  assert.throws(() => gate('x', many(10, { endDe: '' }), [], T), /빠진 공고/);
  // 연말에 한꺼번에 마감돼 빠진 것은 급감이 아니다
  assert.doesNotThrow(() => gate('x', many(5), [...many(5), ...many(40, { endDe: '20261217' })], T));
});

test('응답에서 빠진 공고: 마감된 것만 1년 보관, 마감 전에 사라지면 버린다', () => {
  const r = (id: string, endDe: string) => fromMyhome([my({ pblancId: id, url: '', endDe })], 'rent', T)[0];
  assert.deepEqual(retain([r('1', '20261220')], [r('2', '20261217'), r('3', '20261230'), r('4', '20251201')], T).map((x) => x.id), ['myhome-1', 'myhome-2']);
});

const okApi: Api = { myhome: async (t) => (t === 'rent' ? [my()] : []), lhList: async () => [lh()], lhDetail: async () => [], applyhome: async (op) => (op === 'APT' ? [apt()] : []) };
const prev0 = () => ({ store: emptyStore(), housing: [], meta: null });

test('한 출처가 실패하면 그 출처만 어제 것, 나머지는 새로. 실패로 기록된다', async () => {
  const a = await collect(okApi, prev0(), NOW, () => {});
  assert.equal(a.errors.length, 0);
  assert.equal(a.housing.length, 2);
  assert.deepEqual(a.meta.history, [{ date: T, ok: 1, fail: 0, count: 2, errors: [], last: true }]);
  const b = await collect({ ...okApi, applyhome: async () => { throw new Error('HTTP 500'); } }, a, new Date('2026-12-19T01:00:00Z'), () => {});
  assert.equal(b.errors.length, 1);
  assert.equal(b.housing.length, 2);
  assert.equal(b.meta.sources.applyhome.fetchedAt, NOW.toISOString());
  assert.equal(b.meta.history.at(-1)!.fail, 1);
  assert.equal(b.meta.history.at(-1)!.last, false);
  const c = await collect(okApi, b, new Date('2026-12-19T07:00:00Z'), () => {});
  assert.deepEqual([c.meta.history.at(-1)!.ok, c.meta.history.at(-1)!.fail, c.meta.history.at(-1)!.last], [1, 1, true]);
  assert.equal(successStreak(c.meta.history, '2026-12-19'), 2);
});

test('모두 실패해도 어제 데이터가 그대로 남는다', async () => {
  const a = await collect(okApi, prev0(), NOW, () => {});
  const die = async () => { throw new Error('down'); };
  const b = await collect({ myhome: die, lhList: die, lhDetail: die, applyhome: die }, a, new Date('2026-12-19T01:00:00Z'), () => {});
  assert.deepEqual(b.housing, a.housing);
  assert.equal(b.errors.length, 3);
});

test('날짜 실패율', () => {
  const s = emptyStore();
  s.recs.myhome = [...fromMyhome([my()], 'rent', T), ...fromMyhome([my({ pblancId: '9', url: '', beginDe: '미정' })], 'rent', T)];
  assert.equal(dateFailRate(s).rate, 0.5);
});

test('연속 성공일: 빠진 날·실패한 날에서 끊기고, 오늘 아직이면 어제부터', () => {
  const h = (date: string, fail = 0) => ({ date, ok: 1, fail, count: 5, errors: [] });
  assert.equal(successStreak([h('2026-12-15'), h('2026-12-16'), h('2026-12-17')], T), 3);
  assert.equal(successStreak([h('2026-12-15'), h('2026-12-17'), h(T)], T), 2);
  assert.equal(successStreak([h('2026-12-16'), h('2026-12-17', 1), h(T)], T), 1);
  assert.equal(successStreak([], T), 0);
  // 중간에 실패했어도 그날 마지막 수집이 성공이면 이어진다. 마지막이 실패면 끊긴다
  assert.equal(successStreak([h('2026-12-16'), { ...h('2026-12-17', 1), last: true }, h(T)], T), 3);
  assert.equal(successStreak([h('2026-12-16'), { ...h('2026-12-17'), last: false }, h(T)], T), 1);
});

test('상태와 글자', () => {
  assert.equal(housingStatus({ start: '2026-12-19', end: '2026-12-20' }, T), '접수 예정');
  assert.equal(housingStatus({ start: T, end: T }, T), '접수 중');
  assert.equal(housingStatus({ start: '2026-12-01', end: '2026-12-17' }, T), '마감');
  assert.equal(housingStatus({ end: '2026-12-20' }, T), '일정 확인');
  assert.equal(statusText({ start: T, end: T }, T), '접수 중, 마감 D-day');
  assert.equal(rangeText({ start: '2025-12-30', end: T }, T), '2025년 12월 30일 ~ 2026년 12월 18일');
  assert.equal(rangeText({ start: T, end: T }, T), '12월 18일 하루');
  assert.equal(isOld({ schedule: { end: '2026-09-18' } }, T), true);
  assert.equal(isOld({ schedule: { end: '2026-09-19' } }, T), false);
});

test('정렬·지역·내 조건은 순서만 바꾼다', () => {
  const it = (i: string, o: Partial<HousingItem>): HousingItem => ({ i, n: i, a: '', k: '공공임대', dk: '', r: ['서울 강남구'], ...o });
  const xs = [it('a', { st: '2026-12-25', de: '2026-12-26', nd: '2026-12-01' }), it('b', { st: '2026-12-01', de: '2026-12-30', nd: '2026-12-10' }), it('c', { de: '2026-12-01', nd: '2026-11-01' }), it('d', {})];
  assert.deepEqual(sortHousing(xs, 'deadline', T).map((x) => x.i), ['a', 'b', 'd', 'c']);
  assert.deepEqual(sortHousing(xs, 'start', T).map((x) => x.i), ['a', 'b', 'd', 'c']);
  assert.deepEqual(sortHousing(xs, 'recent', T).map((x) => x.i), ['b', 'a', 'c', 'd']);
  assert.ok(inSido({ r: [] }, '서울') && inSido(xs[0], '서울') && !inSido(xs[0], '부산'));
  const p = { age: 25, sido: '서울', sigungu: '강남구', chips: [] } as unknown as Parameters<typeof interest>[1];
  assert.equal(interest(xs[0], p), 3);
});

test('캘린더: 일정마다 UID 와 제목이 다르고, 지원금 제목은 그대로', () => {
  const [h] = fromMyhome([my()], 'rent', T);
  const ics = buildIcs(housingIcsEvents({ ...h, url: 'https://x/housing/a/' }), { domain: 'x', calName: 'c', now: NOW });
  assert.equal(new Set(ics.match(/UID:[^\r\n]+/g)).size, 3);
  for (const s of ['[청약 접수 시작]', '[청약 접수 마감]', '[당첨자 발표]', '최종 확인은 청약홈']) assert.ok(ics.replace(/\r\n /g, '').includes(s), s);
  assert.ok(buildIcs([{ id: 'a', name: '월세', end: T }], { domain: 'x', now: NOW } as Parameters<typeof buildIcs>[1]).includes('[마감] 월세'));
});

test('id 모양, 목록 항목', () => {
  assert.ok(isHousingId('lh-777') && isHousingId('apt-2026000617') && !isHousingId('305000000131') && !isHousingId('lh-../x'));
  assert.equal(toItem(mergeHousing(fromMyhome([my()], 'rent', T), new Set())[0]).r[0], '경기 의정부시');
});

test('스위치: 파일이 없거나 깨지면 꺼짐, 환경 변수가 우선', () => {
  assert.equal(readFeature('housing', '/없음.json'), false);
  assert.equal(readFeature('housing', '/없음.json', '1'), true);
  assert.equal(readFeature('housing', 'package.json'), false);
});
