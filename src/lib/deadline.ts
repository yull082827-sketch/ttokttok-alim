// F-06 신청기한 원문 해석.
// 원문을 always(상시) / range(기간) / budget(예산 소진 시) / unknown(확인 필요) 중 하나로 분류하고,
// 날짜를 뽑을 수 있으면 start/end(YYYY-MM-DD)를 채운다. 애매하면 unknown으로 둔다.
import type { Deadline } from './types.ts';

interface Tok {
  y?: number;
  m: number;
  d?: number; // 없으면 월 단위 ("2026년 12월까지")
  pos: number;
  len: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

function daysIn(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function valid(y: number, m: number, d: number) {
  return y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
}

function normalize(raw: string) {
  return raw
    .replace(/[～∼〜~﹏]/g, '~')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[．]/g, '.')
    .replace(/\s+/g, ' ');
}

function tokenize(s: string): Tok[] {
  const toks: Tok[] = [];
  const taken: Array<[number, number]> = [];
  const free = (a: number, b: number) => taken.every(([x, y]) => b <= x || a >= y);
  const push = (t: Tok) => {
    if (!free(t.pos, t.pos + t.len)) return;
    taken.push([t.pos, t.pos + t.len]);
    toks.push(t);
  };
  let m: RegExpExecArray | null;

  // 2026.03.02 / 2026-03-02 / 2026/3/2 / 2026년 3월 2일 / 2026. 3. 2.
  const full = /(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})(?!\d)\s*(?:일|\.)?/g;
  while ((m = full.exec(s))) push({ y: +m[1], m: +m[2], d: +m[3], pos: m.index, len: m[0].length });

  // '26.3.2.
  const short = /['‘’](\d{2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})(?!\d)\.?/g;
  while ((m = short.exec(s))) push({ y: 2000 + +m[1], m: +m[2], d: +m[3], pos: m.index, len: m[0].length });

  // 2026년 12월 (일 없음)
  const ym = /(\d{4})\s*년\s*(\d{1,2})\s*월(?!\s*\d{1,2}\s*일)/g;
  while ((m = ym.exec(s))) push({ y: +m[1], m: +m[2], pos: m.index, len: m[0].length });

  // 3월 31일 (연도 없음)
  const md = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/g;
  while ((m = md.exec(s))) push({ m: +m[1], d: +m[2], pos: m.index, len: m[0].length });

  // ~ 3.31. (물결 바로 뒤의 연도 없는 월.일)
  const afterTilde = /~\s*(\d{1,2})\s*\.\s*(\d{1,2})(?!\d)(?!\s*\.\s*\d)\.?/g;
  while ((m = afterTilde.exec(s))) {
    const off = m[0].indexOf(m[1]);
    push({ m: +m[1], d: +m[2], pos: m.index + off, len: m[0].length - off });
  }

  return toks.sort((a, b) => a.pos - b.pos);
}

function toIso(t: Tok, year: number, asEnd: boolean): string | null {
  const d = t.d ?? (asEnd ? daysIn(year, t.m) : 1);
  if (!valid(year, t.m, d)) return null;
  return `${year}-${pad(t.m)}-${pad(d)}`;
}

interface Pair {
  start?: string;
  end?: string;
}

/**
 * @param raw 신청기한 원문
 * @param today 기준일 YYYY-MM-DD (연도 없는 날짜 추정, 여러 기간 중 고르기에 쓴다)
 */
export function parseDeadline(raw: string | null | undefined, today: string): Deadline {
  const text = normalize(String(raw ?? '')).trim();
  if (!text) return { kind: 'unknown' };

  const refYear = +today.slice(0, 4);
  const toks = tokenize(text);
  const pairs: Pair[] = [];

  let lastYear = refYear;
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i];
    const ay = a.y ?? lastYear;
    lastYear = ay;
    const next = toks[i + 1];
    // 요일 "(수)", 시각 "09:00" 은 무시하고 사이 글자를 본다
    const strip = (x: string) => x.replace(/\([^)]{0,4}\)/g, '').replace(/\d{1,2}\s*:\s*\d{2}/g, '');
    const between = next ? strip(text.slice(a.pos + a.len, next.pos)) : '';
    const after = strip(text.slice(a.pos + a.len, a.pos + a.len + 12));

    if (next && /^\s*[~\-–—]\s*$|^\s*부터\s*~?\s*$/.test(between)) {
      let by = next.y ?? ay;
      const start = toIso(a, ay, false);
      let end = toIso(next, by, true);
      if (start && end && end < start && next.y === undefined) {
        by += 1;
        end = toIso(next, by, true);
      }
      lastYear = by;
      if (start || end) pairs.push({ start: start ?? undefined, end: end ?? undefined });
      i++;
      continue;
    }
    if (/^\s*(까지|이전|마감)/.test(after)) {
      const end = toIso(a, ay, true);
      if (end) pairs.push({ end });
      continue;
    }
    if (/^\s*(부터|~)/.test(after)) {
      const start = toIso(a, ay, false);
      if (start) pairs.push({ start });
      continue;
    }
    // 단독 날짜: 문맥상 마감일로 본다 ("신청기한: 2026.12.31.")
    if (toks.length === 1) {
      const end = toIso(a, ay, true);
      if (end) pairs.push({ end });
    }
  }

  const withEnd = pairs.filter((p) => p.end);
  if (withEnd.length) {
    // 여러 기간이면 아직 지나지 않은 가장 이른 마감, 모두 지났으면 마지막 마감
    const upcoming = withEnd.filter((p) => p.end! >= today).sort((a, b) => a.end!.localeCompare(b.end!));
    const pick = upcoming[0] ?? withEnd.sort((a, b) => a.end!.localeCompare(b.end!))[withEnd.length - 1];
    // "매년 3월 1일 ~ 3월 31일"처럼 해마다 반복되는 기간은 올해 날짜로 추정하면 틀리기 쉽다.
    // 연도가 안 적혔거나 고른 마감이 이미 지났으면 확인 필요로 둔다 (원문은 상세에 그대로 보인다).
    if (/매년|매해|해마다/.test(text) && (!/\d{4}\s*[.\-\/년]|['‘’]\d{2}\s*\./.test(text) || pick.end! < today)) {
      return { kind: 'unknown' };
    }
    const out: Deadline = { kind: 'range', end: pick.end };
    if (pick.start) out.start = pick.start;
    return out;
  }

  if (/예산\s*(?:이|범위\s*내\s*)?\s*소진|소진\s*시/.test(text)) return { kind: 'budget' };
  if (/상시|연중|수시\s*(?:신청|접수)|365일/.test(text)) return { kind: 'always' };
  // 신청하지 않아도 되는 서비스는 마감이 없다
  if (/신청\s*(?:이\s*)?(?:불필요|불요|필요\s*없)|(?:별도의?|개인)\s*신청\s*절차\s*(?:가\s*)?없/.test(text)) return { kind: 'always' };
  // 시작일만 있고 끝이 없으면 ("2026.1.1~") 상시로 본다
  if (pairs.length && pairs.every((p) => p.start && !p.end)) return { kind: 'always' };
  return { kind: 'unknown' };
}

/** 마감일까지 남은 날 수 (오늘 마감이면 0, 지났으면 음수) */
export function daysLeft(end: string, today: string): number {
  const a = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const b = Date.UTC(+end.slice(0, 4), +end.slice(5, 7) - 1, +end.slice(8, 10));
  return Math.round((b - a) / 86400000);
}

/** 한국 시간 기준 오늘 YYYY-MM-DD */
export function todayKST(now: Date = new Date()): string {
  const k = new Date(now.getTime() + 9 * 3600 * 1000);
  return k.toISOString().slice(0, 10);
}

/** 마감 표시 색. 3일 전~당일은 빨강, 4~7일 전은 주황, 그보다 멀면 초록 (화면마다 다르지 않게 여기서만 정한다) */
export function deadlineClass(n: number): string {
  if (n < 0) return 'tag tag-closed';
  if (n <= 3) return 'tag tag-urgent';
  return n <= 7 ? 'tag tag-soon' : 'tag tag-d';
}

export function deadlineLabel(kind: string, end: string | undefined, today: string): string {
  if (kind === 'range' && end) {
    const n = daysLeft(end, today);
    if (n < 0) return '마감됨';
    if (n === 0) return 'D-day';
    return `D-${n}`;
  }
  if (kind === 'always') return '상시';
  if (kind === 'budget') return '예산 소진 시';
  return '기한 확인 필요';
}
