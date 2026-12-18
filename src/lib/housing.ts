// 청약·공공주택 공용 함수 (순수 함수만. 빌드와 브라우저 양쪽에서 쓴다)
import { daysLeft } from './deadline.ts';
import { sidoMatches } from './region.ts';
import type { Profile } from './match.ts';

export const HOUSING_KINDS = ['공공임대', '공공분양', '신혼희망타운', '민간분양', '무순위·잔여', '민간임대', '오피스텔 등'] as const;
export type HousingKind = (typeof HOUSING_KINDS)[number];
export type HousingSource = 'myhome' | 'lh' | 'applyhome';

export const SOURCE_LABEL: Record<HousingSource, string> = { myhome: '마이홈', lh: 'LH청약플러스', applyhome: '청약홈' };
/** 모든 청약 화면에 보이는 문구 (기획서) */
export const HOUSING_NOTICE = '청약 자격과 일정의 최종 확인은 청약홈·LH·마이홈 공고문에서 하세요';

export interface Period {
  start?: string; // YYYY-MM-DD
  end?: string;
}
export interface Schedule {
  notice?: string; // 공고일
  start?: string; // 접수 시작
  end?: string; // 접수 마감
  special?: Period; // 특별공급
  rank1?: Period;
  rank2?: Period;
  docs?: Period; // 서류 접수
  winner?: string; // 당첨자 발표
  contract?: Period;
  /** 단지마다 일정이 다른 공고 */
  parts?: Array<{ name: string; start?: string; end?: string; winner?: string }>;
}
export interface Housing {
  id: string; // lh-… / myhome-… / apt-…
  source: HousingSource;
  name: string;
  agency: string;
  kind: HousingKind;
  detailKind: string; // 행복주택, 국민임대, 오피스텔 …
  regions: Array<{ sido: string; sigungu: string }>; // 비어 있으면 전국 또는 확인 안 됨
  sido: string;
  sigungu: string;
  address: string;
  units?: number;
  schedule: Schedule;
  url: string; // 공고 원문
  links: Array<{ source: HousingSource; url: string }>;
  contact: string;
  corrected: boolean; // 정정공고
  updatedAt: { original?: string; collected: string }; // 원본 수정일(정정공고일), 수집일
  /** 출처끼리 접수일·발표일이 다름 → 원문 확인 안내 */
  mismatch?: boolean;
}

/** 목록용 (키를 짧게) */
export interface HousingItem {
  i: string;
  n: string;
  a: string;
  k: HousingKind;
  dk: string;
  r: string[]; // "경기 의정부시"
  nd?: string;
  st?: string;
  de?: string;
  wd?: string;
  u?: number;
}

const ID = /^(lh|myhome|apt)-[\w-]+$/;
export const isHousingId = (id: string) => ID.test(id);

export type HousingStatus = '접수 예정' | '접수 중' | '마감' | '일정 확인';
export function housingStatus(s: Period, today: string): HousingStatus {
  if (s.end && s.end < today) return '마감';
  if (s.start && s.start > today) return '접수 예정';
  if (s.start && s.end) return '접수 중';
  return '일정 확인';
}

/** 화면에 보이는 상태 글자. 예정은 시작까지, 접수 중은 마감까지 남은 날 */
export function statusText(s: Period, today: string): string {
  const st = housingStatus(s, today);
  const d = (x: string) => (daysLeft(x, today) === 0 ? 'D-day' : `D-${daysLeft(x, today)}`);
  if (st === '접수 예정') return `접수 시작 ${d(s.start!)}`;
  if (st === '접수 중') return `접수 중, 마감 ${d(s.end!)}`;
  return st === '마감' ? '접수 마감' : '일정은 원문 확인';
}

export const md = (d: string) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일`;
/** 올해가 아니면 연도를 붙인다 */
export const dayText = (d: string | undefined, today: string) => (!d ? '원문 확인' : d.slice(0, 4) === today.slice(0, 4) ? md(d) : `${d.slice(0, 4)}년 ${md(d)}`);

/** 접수 기간. 하루면 한 번만, 해가 걸치면 양쪽에 연도를 적는다 */
export function rangeText(p: { start?: string; end?: string } | undefined, today: string): string {
  if (!p || (!p.start && !p.end)) return '원문 확인';
  const full = (d: string) => `${d.slice(0, 4)}년 ${md(d)}`;
  if (!p.end) return `${dayText(p.start, today)}부터, 마감은 원문 확인`;
  if (!p.start) return `시작은 원문 확인, ${dayText(p.end, today)} 마감`;
  if (p.start === p.end) return `${dayText(p.start, today)} 하루`;
  return p.start.slice(0, 4) === p.end.slice(0, 4) ? `${dayText(p.start, today)} ~ ${md(p.end)}` : `${full(p.start)} ~ ${full(p.end)}`;
}

export interface HousingEvent {
  type: 'start' | 'end' | 'winner';
  label: string;
  date: string;
  /** 단지마다 다를 때 단지 이름 */
  part?: string;
}
const LABEL = { start: '청약 접수 시작', end: '청약 접수 마감', winner: '당첨자 발표' } as const;

/** 캘린더에 넣을 일정. 단지마다 날짜가 다르면 날짜별로 나눈다 (늦은 날짜 하나만 넣으면 먼저 끝나는 단지를 놓친다) */
export function housingEvents(s: Schedule): HousingEvent[] {
  const out: HousingEvent[] = [];
  for (const type of ['start', 'end', 'winner'] as const) {
    const byDate = new Map<string, string[]>();
    for (const p of s.parts ?? []) if (p[type]) byDate.set(p[type]!, [...(byDate.get(p[type]!) ?? []), p.name]);
    if (byDate.size > 1) {
      for (const [date, names] of [...byDate].sort()) {
        const uniq = [...new Set(names)];
        out.push({ type, label: LABEL[type], date, part: uniq.length > 2 ? `${uniq[0]} 외 ${uniq.length - 1}곳` : uniq.join(', ') });
      }
    } else if (s[type]) out.push({ type, label: LABEL[type], date: s[type]! });
  }
  return out;
}

export type HousingSort = 'deadline' | 'start' | 'recent';
export function sortHousing<T extends HousingItem>(items: T[], sort: HousingSort, today: string): T[] {
  const rank = (it: T): [number, string] => {
    const st = housingStatus({ start: it.st, end: it.de }, today);
    if (st === '마감') return [9, it.de!];
    if (sort === 'start') return st === '접수 예정' ? [0, it.st!] : it.de ? [1, it.de] : [2, ''];
    return it.de ? [0, it.de] : [2, ''];
  };
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return items
    .map((it) => ({ it, k: rank(it) }))
    .sort((a, b) => {
      if (sort === 'recent') return cmp(b.it.nd ?? '', a.it.nd ?? '') || cmp(a.it.i, b.it.i);
      if (a.k[0] !== b.k[0]) return a.k[0] - b.k[0];
      return (a.k[0] === 9 ? cmp(b.k[1], a.k[1]) : cmp(a.k[1], b.k[1])) || cmp(a.it.i, b.it.i);
    })
    .map((x) => x.it);
}

/** 고른 시도의 공고인지. 지역이 비어 있으면(전국 공고) 늘 보인다 */
export const inSido = (it: Pick<HousingItem, 'r'>, sido: string) => !sido || !it.r.length || it.r.some((r) => sidoMatches(r.split(' ')[0], sido));

const CHIP_WORDS: Record<string, RegExp> = {
  student: /대학생|청년|기숙사|행복주택/,
  jobseeker: /청년|행복주택/,
  newlywed: /신혼/,
  pregnant: /신혼|신생아/,
  parenting: /신혼|신생아|다자녀/,
  singleparent: /한부모|영구임대/,
  disabled: /주거약자|장애/,
  lowincome: /영구임대|국민임대|통합공공임대|매입임대|전세임대/,
  elderly: /고령자/,
};
/** 내 조건과 관련 있어 보이는 정도. 순서만 바꾸는 데 쓰고 자격은 판단하지 않는다 */
export function interest(it: HousingItem, p: Profile): number {
  let n = 0;
  if (p.sido && it.r.length && inSido(it, p.sido)) n += 2 + (p.sigungu && it.r.some((r) => r.split(' ')[1] === p.sigungu) ? 1 : 0);
  const text = `${it.n} ${it.dk} ${it.k}`;
  if (p.chips.some((c) => CHIP_WORDS[c]?.test(text)) || (p.age != null && p.age >= 19 && p.age <= 39 && /청년/.test(text))) n += 1;
  return n;
}

export const regionText = (regions: Housing['regions'], max = 2) => {
  const t = [...new Set(regions.map((r) => `${r.sido} ${r.sigungu}`.trim()))];
  if (!t.length) return '전국 또는 원문 확인';
  return t.length > max ? `${t.slice(0, max).join(', ')} 외 ${t.length - max}곳` : t.join(', ');
};

export function toItem(h: Housing): HousingItem {
  return {
    i: h.id,
    n: h.name,
    a: h.agency,
    k: h.kind,
    dk: h.detailKind,
    r: [...new Set(h.regions.map((r) => `${r.sido} ${r.sigungu}`.trim()))],
    ...(h.schedule.notice ? { nd: h.schedule.notice } : {}),
    ...(h.schedule.start ? { st: h.schedule.start } : {}),
    ...(h.schedule.end ? { de: h.schedule.end } : {}),
    ...(h.schedule.winner ? { wd: h.schedule.winner } : {}),
    ...(h.units ? { u: h.units } : {}),
  };
}

/** 접수 마감 뒤 90일까지만 목록·사이트맵에 둔다. 그 뒤엔 상세만 "지난 공고"로 남는다 */
export const isOld = (h: Pick<Housing, 'schedule'>, today: string) => !!h.schedule.end && daysLeft(h.schedule.end, today) < -90;

export interface HousingMeta {
  fetchedAt: string;
  dataDate: string;
  count: number;
  sources: Record<HousingSource, { ok: boolean; fetchedAt?: string; count: number; error?: string }>;
  /** 날마다 수집 결과. 공개 전 "7일 연속 성공" 확인에 쓴다 */
  /** 마지막 점검 결과 (housing-check.ts) */
  check?: { date: string; dateFail: number; links?: { total: number; broken: number; uncertain: number } };
  /** last: 그날 마지막 수집이 성공했는지 (12-19 부터 기록. 없으면 fail 0 으로 판단) */
  history: Array<{ date: string; ok: number; fail: number; count: number; errors: string[]; last?: boolean }>;
}

/**
 * 오늘(또는 어제)부터 거꾸로 센 연속 성공일. 그날 마지막 수집이 성공했으면 성공한 날이다
 * (하루 4번 중 잠깐 실패했다가 회복한 날은 성공. 운영자 결정 2026-12-19)
 */
export function successStreak(history: HousingMeta['history'], today: string): number {
  const by = new Map(history.map((h) => [h.date, h]));
  const back = (n: number) => new Date(Date.parse(today) - n * 86400e3).toISOString().slice(0, 10);
  const good = (d: string) => {
    const h = by.get(d);
    return !!h && h.ok > 0 && h.count > 0 && (h.last ?? h.fail === 0);
  };
  let i = by.has(today) ? 0 : 1;
  let n = 0;
  while (good(back(i++))) n++;
  return n;
}
