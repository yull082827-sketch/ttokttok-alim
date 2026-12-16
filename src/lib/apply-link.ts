// 상세 페이지 신청 버튼이 갈 곳을 정한다.
// 한국에서 열어 봐도 안 열리는 것이 확인된 신청 주소(config/dead-links.json)만 정부24 상세로 바꾼다.
// 목록은 scripts/confirm-dead-links.ts 가 만든다. 원본이 주소를 고치면 목록과 달라져 저절로 새 주소를 쓴다.
import deadList from '../../config/dead-links.json' with { type: 'json' };
import type { Service } from './types.ts';

export type DeadLink = { url: string; code: string; checkedAt: string };

const DEAD = new Set((deadList as DeadLink[]).map((d) => d.url));

export function applyLink(s: Pick<Service, 'applyUrl' | 'detailUrl'>, dead: ReadonlySet<string> = DEAD): { href: string; replaced: boolean } {
  if (s.applyUrl && s.detailUrl && dead.has(s.applyUrl)) return { href: s.detailUrl, replaced: true };
  return { href: s.applyUrl || s.detailUrl, replaced: false };
}
