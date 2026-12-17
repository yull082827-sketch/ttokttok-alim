// 빌드할 때 청약 데이터를 읽는다. 스위치가 꺼졌거나 데이터가 없거나 깨졌으면 빈 목록 (지원금 빌드를 멈추지 않는다)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { housingOn } from './features.ts';
import { todayKST } from './deadline.ts';
import { HOUSING_KINDS, isHousingId, isOld, SOURCE_LABEL, type Housing, type HousingMeta, type HousingSource } from './housing.ts';

const read = <T>(name: string): T | null => {
  try {
    return JSON.parse(readFileSync(resolve(process.cwd(), process.env.HOUSING_DATA_DIR || 'data', name), 'utf8')) as T;
  } catch {
    return null;
  }
};
const valid = (h: Housing) =>
  !!h && typeof h === 'object' && isHousingId(String(h.id)) && typeof h.name === 'string' && !!h.name && HOUSING_KINDS.includes(h.kind) && Array.isArray(h.regions) && Array.isArray(h.links) && !!h.schedule && !!h.updatedAt && /^https:\/\//.test(h.url);

let cache: { all: Housing[]; listed: Housing[]; meta: HousingMeta | null } | null = null;
export function getHousing() {
  if (cache) return cache;
  if (!housingOn()) return (cache = { all: [], listed: [], meta: null });
  const raw = read<Housing[]>('housing.json');
  const all = (Array.isArray(raw) ? raw : []).filter(valid);
  if (!all.length) console.warn('[청약] data/housing.json 이 없거나 비어 있어요. npm run housing:fetch 로 받으세요.');
  const today = todayKST();
  return (cache = { all, listed: all.filter((h) => !isOld(h, today)), meta: read<HousingMeta>('housing-meta.json') });
}

/** 화면에 적는 출처별 데이터 기준 시각 (수집에 실패한 출처는 마지막으로 성공한 날) */
export function sourceDates(): Array<{ label: string; date: string }> {
  const s = getHousing().meta?.sources;
  if (!s) return [];
  return (Object.keys(SOURCE_LABEL) as HousingSource[]).flatMap((k) => (s[k]?.fetchedAt ? [{ label: SOURCE_LABEL[k], date: todayKST(new Date(s[k].fetchedAt!)) }] : []));
}

export const HOUSING_DATA_SOURCES = [
  { name: '국토교통부 마이홈포털 공공주택 모집공고', url: 'https://www.data.go.kr/data/15108420/openapi.do' },
  { name: '한국토지주택공사 분양임대공고문', url: 'https://www.data.go.kr/data/15058530/openapi.do' },
  { name: '한국부동산원 청약홈 분양정보', url: 'https://www.data.go.kr/data/15098547/openapi.do' },
];
