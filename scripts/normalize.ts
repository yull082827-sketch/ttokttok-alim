// 공공서비스(혜택) API 원본 → 정규화 스키마(Service) 변환
import type { Service, Conditions } from '../src/lib/types.ts';
import { parseDeadline } from '../src/lib/deadline.ts';
import { extractRegion } from '../src/lib/region.ts';

type Raw = Record<string, unknown>;

const str = (v: unknown) => (v == null ? '' : String(v).trim());

export function toDate(v: unknown): string {
  const d = str(v).replace(/\D/g, '');
  if (d.length < 8) return '';
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

function splitList(v: unknown): string[] {
  const s = str(v);
  if (!s || s === '-' || s === '해당없음') return [];
  return s
    .split(/\r?\n|(?=○)|(?=\s-\s)|(?=\d+\.\s)/)
    .map((x) => x.replace(/^[\s○\-·•]+/, '').trim())
    .filter((x) => x && x !== '-');
}

/**
 * 구비서류 원문 정리: 체크리스트로 쓸 수 있게 머리말·"없음"·번호만 있는 줄을 빼고 글머리표를 지운다.
 * ("ㅇ 신청인 제출서류", "공무원 확인가능 서류(신청인 미제출 서류)", "해당없음", "1", "※ …" 등)
 */
export function cleanDocs(items: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (let raw of items) {
    let t = raw
      .replace(/^[\sㅇ○◦●•·∙▪■□◇◆▶►\-–—*]+/, '')
      .replace(/^(?:\(?\d{1,2}[.)]|[①-⑳]|[가-하][.)])\s*/, '')
      .replace(/^[\sㅇ○◦●•·\-]+/, '')
      .replace(/^(?:제출\s*서류|구비\s*서류|공통\s*서류)\s*[:：]\s*/, '')
      .trim();
    if (!t || /^\d+$/.test(t) || t.startsWith('※')) continue;
    if (/^(?:없음|해당\s*(?:사항\s*)?없음|구비\s*서류\s*없음|공통|공통\s*서류|구비\s*서류|제출\s*서류|-|\.|기타)\.?$/.test(t)) continue;
    if (/[:：]\s*(?:해당\s*(?:사항\s*)?없음|없음)$/.test(t)) continue;
    // 머리말: "신청인 제출서류", "공무원 확인가능 서류(신청인 미제출 서류)", "신청인 구비서류" 등
    if (t.length <= 40 && /^(?:\[?(?:신청인|공무원|담당\s*공무원|본인|공통|개인|가구)[^:：]{0,20}(?:제출|미제출|확인|구비|준비)[^:：]{0,6}서류[^:：]*\]?|(?:\(?공통\)?|\[공통\]))$/.test(t)) continue;
    if (t.length > 200) t = t.slice(0, 200) + '…';
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

const INCOME = ['JA0201', 'JA0202', 'JA0203', 'JA0204', 'JA0205'];

export function toConditions(c: Raw | undefined): Conditions {
  if (!c) return { codes: [], hasIncome: false, known: false };
  const codes: string[] = [];
  for (const [k, v] of Object.entries(c)) {
    if (/^JA\d{4}$/.test(k) && str(v).toUpperCase() === 'Y') codes.push(k);
  }
  const num = (v: unknown) => {
    const n = parseInt(str(v), 10);
    return Number.isFinite(n) && n >= 0 && n < 150 ? n : undefined;
  };
  const ageMin = num(c['JA0110']);
  let ageMax = num(c['JA0111']);
  if (ageMax === 0) ageMax = undefined;
  const out: Conditions = {
    codes: codes.sort(),
    hasIncome: codes.some((x) => INCOME.includes(x)),
    known: codes.length > 0 || ageMin != null || ageMax != null,
  };
  if (ageMin != null && ageMin > 0) out.ageMin = ageMin;
  if (ageMax != null) out.ageMax = ageMax;
  return out;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** 원본 데이터에 HTML 엔티티(&amp; 등)가 섞여 오는 경우가 있어 풀어 준다. &amp;amp; 처럼 겹친 것도 처리 */
export function decodeEntities(s: string): string {
  for (let i = 0; i < 3; i++) {
    const next = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    });
    if (next === s) break;
    s = next;
  }
  return s;
}

export function safeUrl(u: unknown): string {
  const s = decodeEntities(str(u));
  if (!/^https?:\/\//i.test(s)) return '';
  try {
    return new URL(s).toString();
  } catch {
    return '';
  }
}

export function normalize(list: Raw, detail: Raw | undefined, cond: Raw | undefined, today: string): Service {
  const d = detail ?? {};
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = str(d[k]) || str(list[k]);
      if (v) return v;
    }
    return '';
  };
  const agencyName = pick('소관기관명');
  const agencyType = str(list['소관기관유형']);
  const region = extractRegion(agencyName, agencyType);
  const deadlineRaw = pick('신청기한');

  return {
    id: str(list['서비스ID']),
    name: pick('서비스명'),
    summary: str(list['서비스목적요약']) || str(d['서비스목적']),
    field: str(list['서비스분야']) || '기타',
    supportType: pick('지원유형'),
    target: pick('지원대상'),
    criteria: pick('선정기준'),
    content: pick('지원내용'),
    howToApply: pick('신청방법'),
    deadlineRaw,
    deadline: parseDeadline(deadlineRaw, today),
    agency: { name: agencyName, type: agencyType, dept: str(list['부서명']), ...region },
    receiver: str(d['접수기관명']) || str(list['접수기관']),
    contact: str(d['문의처']) || str(list['전화문의']),
    applyUrl: safeUrl(d['온라인신청사이트URL']),
    detailUrl: safeUrl(list['상세조회URL']),
    documents: cleanDocs(splitList(d['구비서류'])),
    documentsSelf: cleanDocs(splitList(d['본인확인필요구비서류'])),
    documentsOfficial: cleanDocs(splitList(d['공무원확인구비서류'])),
    laws: [d['법령'], d['자치법규'], d['행정규칙']].flatMap(splitList),
    userType: str(list['사용자구분']),
    views: Number(list['조회수']) || 0,
    conditions: toConditions(cond),
    createdAt: toDate(list['등록일시']),
    updatedAt: toDate(list['수정일시']) || toDate(d['수정일시']),
    detailFetched: !!detail,
  };
}

/** 개인·가구 대상 서비스만 남긴다 (법인·시설·단체 전용 제외) */
export function isForPeople(s: Service): boolean {
  if (!s.userType) return true;
  return /개인|가구/.test(s.userType);
}

/**
 * 정부 원본에 섞여 들어온 시험용 자료인지.
 * 이름만 보면 '임신테스트기 지원' 같은 진짜 지원금이 걸릴 수 있어, 이름과 본문이 둘 다 시험용일 때만 걸러낸다.
 */
export function isTestEntry(s: Pick<Service, 'name' | 'summary' | 'content' | 'howToApply'>): boolean {
  if (!/테스트|시연|\btest\b/i.test(s.name)) return false;
  return /테스트\s*(입니다|중)|\{\{.*?\}\}/.test([s.summary, s.content, s.howToApply].join('\n'));
}
