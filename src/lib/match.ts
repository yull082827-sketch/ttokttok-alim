// F-02 조건 맞춤 필터, F-03 지역 필터.
// 자격을 "확정"하지 않는다. 내 조건과 명백히 충돌하는 항목만 숨기고, 조건 정보가 없으면 "조건 확인 필요"로 보여준다.
import type { IndexItem } from './types.ts';
import { sidoMatches } from './region.ts';

export interface Profile {
  age?: number;
  sido?: string;
  sigungu?: string;
  chips: string[];
}

export interface Chip {
  id: string;
  label: string;
  codes: string[]; // 이 상황에 해당하는 JA 코드 (없으면 필터에 쓰지 않음)
}

// PRD P2 상황 칩 + PRD 데이터 표의 JA 코드
export const CHIPS: Chip[] = [
  { id: 'student', label: '학생', codes: ['JA0317', 'JA0318', 'JA0319', 'JA0320'] },
  { id: 'jobseeker', label: '구직 중', codes: ['JA0327'] },
  { id: 'worker', label: '재직 중', codes: ['JA0326'] },
  { id: 'selfemployed', label: '자영업', codes: [] },
  { id: 'single', label: '1인 가구', codes: ['JA0404'] },
  { id: 'newlywed', label: '신혼', codes: [] },
  { id: 'pregnant', label: '임신·출산 준비', codes: ['JA0301', 'JA0302', 'JA0303'] },
  { id: 'parenting', label: '육아', codes: ['JA0303', 'JA0411'] },
  { id: 'singleparent', label: '한부모·조손', codes: ['JA0403'] },
  { id: 'disabled', label: '장애', codes: ['JA0328'] },
  { id: 'lowincome', label: '저소득', codes: [] },
  { id: 'elderly', label: '노인 부양', codes: [] },
  { id: 'homeless', label: '무주택', codes: ['JA0412'] },
  { id: 'multicultural', label: '다문화', codes: ['JA0401'] },
  { id: 'veteran', label: '국가보훈', codes: ['JA0329'] },
  { id: 'farmer', label: '농·어·축산·임업', codes: ['JA0313', 'JA0314', 'JA0315', 'JA0316'] },
];

/** 대상자 신분을 나타내는 코드 (충돌 판단에 쓰는 코드). 나이·소득·성별 코드는 제외. */
export const MEMBERSHIP_CODES = new Set(CHIPS.flatMap((c) => c.codes));

export function profileCodes(p: Profile): Set<string> {
  const s = new Set<string>();
  for (const id of p.chips) for (const c of CHIPS.find((x) => x.id === id)?.codes ?? []) s.add(c);
  return s;
}

export function hasProfile(p: Profile | null | undefined): p is Profile {
  return !!p && (p.age != null || !!p.sido || p.chips.length > 0);
}

export function regionOk(item: Pick<IndexItem, 'c' | 'sd' | 'sg'>, p: Profile): boolean {
  if (item.c === 1) return true; // 중앙부처: 모든 지역
  if (!p.sido) return true; // 지역을 안 골랐으면 전부
  if (item.sd && !sidoMatches(item.sd, p.sido)) return false;
  if (!item.sd && item.sg) {
    // 시도 없이 시군구만 있는 경우
    return !p.sigungu || item.sg === p.sigungu;
  }
  if (p.sigungu && item.sg && item.sg !== p.sigungu) return false;
  return true;
}

export function ageOk(item: Pick<IndexItem, 'lo' | 'hi'>, p: Profile): boolean {
  if (p.age == null) return true;
  if (item.lo != null && p.age < item.lo) return false;
  if (item.hi != null && item.hi > 0 && p.age > item.hi) return false;
  return true;
}

// 실데이터는 코드를 두 갈래로 표시한다: 개인 상태(JA03xx)와 가구 상태(JA04xx).
// 같은 갈래 안에서는 "하나라도 해당", 갈래끼리는 "둘 다 해당"으로 본다.
// JA0322(개인 해당사항없음), JA0410(가구 해당사항없음)이 있으면 그 갈래는 제한이 없는 것으로 본다.
const NONE_PERSONAL = 'JA0322';
const NONE_HOUSEHOLD = 'JA0410';
/** 본인이 고르지 않았으면 아니라고 봐도 되는 특수 신분 (장애·보훈·농어업·학생·임신출산) */
const SPECIAL = new Set(['JA0328', 'JA0329', 'JA0313', 'JA0314', 'JA0315', 'JA0316', 'JA0317', 'JA0318', 'JA0319', 'JA0320', 'JA0301', 'JA0302', 'JA0303']);

function groupOk(svc: string[], mine: Set<string>, judgeAlways: boolean): boolean {
  if (svc.length === 0) return true;
  if (svc.some((c) => mine.has(c))) return true;
  // 내가 이 갈래에서 아무것도 안 골랐으면: 특수 신분만 요구하는 경우에만 숨긴다
  if (!judgeAlways) return !svc.every((c) => SPECIAL.has(c));
  return false;
}

export function codesOk(item: Pick<IndexItem, 'jc'>, mine: Set<string>): boolean {
  if (mine.size === 0) return true; // 상황을 하나도 안 골랐으면 코드로 거르지 않는다
  const jc = item.jc;
  const minePersonal = [...mine].some((c) => c.startsWith('JA03'));
  const mineHousehold = [...mine].some((c) => c.startsWith('JA04'));
  const personal = jc.includes(NONE_PERSONAL) ? [] : jc.filter((c) => c.startsWith('JA03') && MEMBERSHIP_CODES.has(c));
  const household = jc.includes(NONE_HOUSEHOLD) ? [] : jc.filter((c) => c.startsWith('JA04') && MEMBERSHIP_CODES.has(c));
  return groupOk(personal, mine, minePersonal) && groupOk(household, mine, mineHousehold);
}

export type MatchResult = 'match' | 'check' | 'no';

/** match: 조건상 가능성 있음 / check: 조건 정보 없음(확인 필요) / no: 숨김 */
export function matchItem(item: IndexItem, p: Profile, mine = profileCodes(p)): MatchResult {
  if (!regionOk(item, p)) return 'no';
  if (!item.k) return 'check';
  if (!ageOk(item, p)) return 'no';
  if (!codesOk(item, mine)) return 'no';
  return 'match';
}
