// 방문 통계 (결정 #6: GoatCounter). 쿠키·localStorage 를 쓰지 않고 개인을 알아볼 수 있는 값은 보내지 않는다.
//
// - 외부 스크립트(count.js)를 불러오지 않고 이미지 요청 하나만 보낸다 → CSP 의 script-src 'self' 를 그대로 지킨다.
// - 주소는 경로만 보낸다. 목록 페이지 주소의 ?q=·조건 같은 쿼리는 보내지 않는다.
// - 이벤트에는 이름만 있다. 검색어·나이·지역 같은 값은 절대 붙이지 않는다.
// - 배포 주소(SITE_URL)가 아닌 곳(로컬·미리보기)에서는 보내지 않는다.
export const ANALYTICS_ORIGIN = 'https://ttokttok-alim.goatcounter.com';

export const EVENTS = {
  profileDone: '조건입력완료',
  save: '찜',
  calendar: '캘린더추가',
  apply: '신청클릭',
  searchEmpty: '검색0건',
} as const;
export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

/** 보낼 주소 (테스트용으로 분리) */
export function countUrl(p: { path: string; title?: string; event?: boolean; referrer?: string; width?: number }, rnd: string): string {
  const q = new URLSearchParams({ p: p.path });
  if (p.title) q.set('t', p.title);
  if (p.event) q.set('e', 'true');
  if (p.referrer) q.set('r', p.referrer);
  if (p.width) q.set('s', String(p.width));
  q.set('rnd', rnd);
  return `${ANALYTICS_ORIGIN}/count?${q}`;
}

/** 다른 사이트에서 왔을 때만, 그 사이트 주소(origin)만 남긴다 */
export function referrerOrigin(ref: string, here: string): string | undefined {
  try {
    const r = new URL(ref);
    return r.origin === new URL(here).origin ? undefined : r.origin;
  } catch {
    return undefined;
  }
}

function enabled(): boolean {
  if (typeof location === 'undefined') return false;
  try {
    return location.protocol === 'https:' && location.host === new URL(import.meta.env.SITE).host;
  } catch {
    return false;
  }
}

function send(p: Parameters<typeof countUrl>[0]) {
  if (!enabled()) return;
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.src = countUrl(p, Math.random().toString(36).slice(2));
}

export function trackPageview() {
  send({
    path: location.pathname,
    title: document.title,
    referrer: referrerOrigin(document.referrer, location.href),
    width: window.screen?.width,
  });
}

export function trackEvent(name: EventName) {
  send({ path: name, title: name, event: true });
}
