// GoatCounter 방문 통계를 읽어 출력한다 (읽기만 함).
//
//   npm run visitors          오늘(지금까지)·어제·최근 7일(오늘 제외)
//   npm run visitors:token    읽기 전용 토큰 등록 (운영자가 직접)
//
// 토큰은 .env.goatcounter 에만 있고 출력하지 않는다. 숫자는 공개 저장소에 올리지 않는다.
import { ANALYTICS_ORIGIN } from '../src/lib/analytics.ts';
import { todayKST } from '../src/lib/deadline.ts';

const BASE = process.env.GOATCOUNTER_BASE || ANALYTICS_ORIGIN;
const TOKEN = (process.env.GOATCOUNTER_TOKEN || '').trim();

export type Hit = { path: string; title?: string; count: number; event?: boolean };
export type Period = { label: string; start: string; end: string };

const DAY = 864e5;
const hourIso = (ms: number) => new Date(ms).toISOString().slice(0, 13) + ':00:00Z';

/** 한국 날짜 기준 구간. API 는 정각 단위 */
export function periods(today: string, now: number): Period[] {
  const t0 = Date.parse(`${today}T00:00:00+09:00`);
  return [
    { label: '오늘(지금까지)', start: hourIso(t0), end: hourIso(now) },
    { label: '어제', start: hourIso(t0 - DAY), end: hourIso(t0 - 36e5) },
    { label: '최근 7일(오늘 제외)', start: hourIso(t0 - 7 * DAY), end: hourIso(t0 - 36e5) },
  ];
}

export function renderPeriod(label: string, total: { total: number; total_events: number }, hits: Hit[], refs: { name: string; count: number }[]): string {
  const pages = hits.filter((h) => !h.event).slice(0, 5);
  const events = hits.filter((h) => h.event);
  const out = [`[${label}] 페이지 방문 ${total.total - total.total_events} · 버튼 사용 ${total.total_events}`];
  if (events.length) out.push(`  버튼: ${events.map((e) => `${e.path} ${e.count}`).join(', ')}`);
  if (pages.length) out.push(`  많이 본 페이지: ${pages.map((p) => `${(p.title || p.path).split(' | ')[0]} ${p.count}`).join(', ')}`);
  if (refs.length) out.push(`  들어온 곳: ${refs.map((r) => `${r.name || '직접 방문·알 수 없음'} ${r.count}`).join(', ')}`);
  return out.join('\n');
}

async function api<T>(path: string, q: Record<string, string>): Promise<T> {
  await new Promise((r) => setTimeout(r, 300)); // 초당 4회 제한
  const res = await fetch(`${BASE}/api/v0/${path}?${new URLSearchParams(q)}`, {
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 401) throw new Error('토큰이 맞지 않아요(401). 다시 복사해 npm run visitors:token 으로 등록하세요.');
  if (res.status === 403) throw new Error("토큰에 권한이 없어요(403). GoatCounter 에서 'Read statistics' 를 켠 토큰을 만드세요.");
  if (!res.ok) throw new Error(`GoatCounter 응답 오류 HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function main() {
  if (!TOKEN) throw new Error('확인 불가: 토큰이 아직 없어요. 운영자가 npm run visitors:token 으로 등록해야 해요.');
  for (const p of periods(todayKST(), Date.now())) {
    const q = { start: p.start, end: p.end };
    const total = await api<{ total: number; total_events: number }>('stats/total', q);
    const { hits } = await api<{ hits: Hit[] | null }>('stats/hits', { ...q, limit: '50' });
    const { stats } = await api<{ stats: { name: string; count: number }[] | null }>('stats/toprefs', { ...q, limit: '5' });
    console.log(renderPeriod(p.label, total, hits ?? [], stats ?? []));
  }
}

if (process.argv[1]?.endsWith('visitors.ts')) {
  main().catch((e) => {
    console.error(String(e?.message ?? e));
    process.exitCode = 1;
  });
}
