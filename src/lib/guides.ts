// 가이드 글 공용 함수 (순수 함수만. 글을 읽어 오는 것은 guides.server.ts)
export const GUIDE_CATEGORIES = ['주간정리', '신청가이드', '대상별', '생애이벤트', '용어설명', '비교', '사기주의'] as const;
export type GuideCategory = (typeof GUIDE_CATEGORIES)[number];

export type BodyPart = { html: string } | { card: string };

// 마크다운은 모르는 태그를 그대로 내보낸다. 문단(<p>)으로 감싸였으면 함께 걷어 낸다.
// 코드 칸 안의 예시는 &lt; 로 바뀌어 있어 걸리지 않는다.
const CARD = /<SupportCard\s+id\s*=\s*["']([^"']+)["']\s*(?:\/>|>\s*<\/SupportCard>)/gi;

/** 글 HTML 을 <SupportCard id="…" /> 자리에서 나눈다 */
export function splitBody(html: string): BodyPart[] {
  const src = html.replace(new RegExp(`<p>\\s*(${CARD.source})\\s*</p>`, 'gi'), '$1');
  const out: BodyPart[] = [];
  let at = 0;
  for (const m of src.matchAll(CARD)) {
    const before = src.slice(at, m.index);
    if (before.trim()) out.push({ html: before });
    out.push({ card: m[1].trim() });
    at = m.index + m[0].length;
  }
  const rest = src.slice(at);
  if (rest.trim()) out.push({ html: rest });
  return out;
}

export function cardIds(html: string): string[] {
  return splitBody(html).flatMap((p) => ('card' in p ? [p.card] : []));
}

/**
 * 마크다운 규칙은 `**30%**를`처럼 닫는 별표 앞이 기호이고 뒤에 글자가 붙으면 굵게 바꾸지 않는다.
 * 한국어는 조사가 붙어 자주 생기므로 남은 별표를 굵게 바꾼다. 코드 안은 그대로 둔다.
 */
export function fixBold(html: string): string {
  return html
    .split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/)
    .map((x, i) => (i % 2 ? x : x.replace(/\*\*(?!\s)([^*<>\n]+?)(?<!\s)\*\*/g, '<strong>$1</strong>')))
    .join('');
}

/** 사이트 안 링크에는 하위 경로를 붙이고, 바깥 링크는 새 창 + noopener 로 연다 */
export function fixLinks(html: string, base: string): string {
  const b = base.replace(/\/$/, '');
  return html
    .replace(/(<(?:a|img)\b[^>]*?\s(?:href|src)=")\/(?!\/)/g, `$1${b}/`)
    .replace(/<a\b([^>]*?\shref="https?:\/\/[^"]*"[^>]*)>([\s\S]*?)<\/a>/g, '<a$1 target="_blank" rel="noopener noreferrer">$2<span class="sr-only"> (새 창)</span></a>');
}

/** 정부 데이터에서 빠진 지원금으로 가는 링크는 없는 화면이 열리므로 글자만 남긴다 */
export function dropDeadLinks(html: string, has: (id: string) => boolean): string {
  return html.replace(/<a href="\/s\/([^"/]+)\/?">([\s\S]*?)<\/a>/g, (m, id: string, text: string) => (has(decodeURIComponent(id)) ? m : text));
}

/** 유효 기한 다음 날부터 지난 글. today 는 한국 날짜 YYYY-MM-DD */
export const isPast = (expires: Date | undefined, today: string) => !!expires && isoDay(expires) < today;

export interface GuideLike {
  id: string;
  category: string;
  published: Date;
  services: string[];
}

/** 관련 글: 같은 분류, 같은 지원금을 다룬 글을 먼저. 모자라면 최근 글로 채운다 */
export function relatedGuides<T extends GuideLike>(me: GuideLike, all: T[], n = 3): T[] {
  const score = (g: T) => (g.category === me.category ? 2 : 0) + g.services.filter((s) => me.services.includes(s)).length;
  return all
    .filter((g) => g.id !== me.id)
    .sort((a, b) => score(b) - score(a) || +b.published - +a.published || a.id.localeCompare(b.id))
    .slice(0, n);
}

/** 첫 화면에 보일 글: 지난 글은 빼고, 기한이 있는 글(마감 정리)을 앞에. 분류마다 하나씩 먼저 고르고 모자라면 최근 글로 채운다. all 은 최근 글이 앞 */
export function homeGuides<T extends { category: string; published: Date; expires?: Date; past: boolean }>(all: T[], n = 4): T[] {
  const live = all.filter((g) => !g.past);
  const order = [...live.filter((g) => g.expires), ...live.filter((g) => !g.expires)];
  const first = order.filter((g, i) => order.findIndex((x) => x.category === g.category) === i);
  return [...first, ...order.filter((g) => !first.includes(g))].slice(0, n);
}

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** 공유 이미지 파일 이름. 제목이 바뀌면 이름도 바뀌어서 카카오톡 등에 예전 그림이 남지 않는다 */
export function ogFile(id: string, title: string): string {
  let h = 0x811c9dc5;
  for (const c of `${id}\n${title}`) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return `${id}-${h.toString(16).padStart(8, '0')}.png`;
}

export const xmlEsc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
