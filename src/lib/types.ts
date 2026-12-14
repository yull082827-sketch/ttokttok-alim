// data/services.json 항목 하나 (PRD "정규화 스키마")
export type DeadlineKind = 'always' | 'range' | 'budget' | 'unknown';

export interface Deadline {
  kind: DeadlineKind;
  start?: string; // YYYY-MM-DD
  end?: string; // YYYY-MM-DD
}

export interface Agency {
  name: string;
  type: string; // 소관기관유형 원문 (중앙행정기관, 지방자치단체 등)
  dept: string;
  sido: string; // 추출한 시도 (없으면 '')
  sigungu: string; // 추출한 시군구 (없으면 '')
}

export interface Conditions {
  ageMin?: number;
  ageMax?: number;
  codes: string[]; // 값이 Y인 JA 코드
  hasIncome: boolean; // JA0201~0205 중 하나라도 Y
  known: boolean; // supportConditions 데이터가 있었는지
}

export interface Service {
  id: string;
  name: string;
  summary: string;
  field: string;
  supportType: string;
  target: string;
  criteria: string;
  content: string;
  howToApply: string;
  deadlineRaw: string;
  deadline: Deadline;
  agency: Agency;
  receiver: string; // 접수기관
  contact: string; // 전화문의 / 문의처
  applyUrl: string;
  detailUrl: string;
  documents: string[];
  documentsSelf: string[]; // 본인확인필요구비서류
  documentsOfficial: string[]; // 공무원확인구비서류
  laws: string[];
  userType: string; // 사용자구분
  views: number;
  conditions: Conditions;
  createdAt: string; // YYYY-MM-DD
  updatedAt: string; // YYYY-MM-DD
  detailFetched: boolean;
}

// public/index.json 항목 (목록용 경량, 키를 짧게 써서 용량을 줄인다)
export interface IndexItem {
  i: string; // id
  n: string; // name
  s: string; // summary (잘림)
  f: string; // field
  t: string; // supportType
  a: string; // agency name
  c: 1 | 0; // 1 = 중앙(전국), 0 = 지자체
  sd: string; // sido
  sg: string; // sigungu
  dk: DeadlineKind;
  de?: string; // deadline end
  ds?: string; // deadline start
  lo?: number; // ageMin
  hi?: number; // ageMax
  jc: string[]; // JA codes
  k: 1 | 0; // conditions known
  cr: string; // createdAt
}

export interface DataMeta {
  source: 'api' | 'sample';
  fetchedAt: string; // ISO
  dataDate: string; // YYYY-MM-DD (KST)
  count: number;
  fields: string[];
  conditionsKnownRatio: number;
}
