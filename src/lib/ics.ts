// F-09 / F-11 캘린더(.ics) 생성. 브라우저(찜 1건·찜 전체)와 빌드 스크립트(분야별 구독) 양쪽에서 쓴다.

export interface IcsEvent {
  id: string; // 서비스ID → UID 고정으로 중복 방지
  name: string;
  end: string; // 마감일 YYYY-MM-DD
  summary?: string;
  howToApply?: string;
  url?: string;
  /** 제목 앞 [ ] 안의 말. 없으면 마감 */
  label?: string;
  /** 설명 끝에 붙는 확인 안내. 없으면 ICS_NOTICE */
  notice?: string;
}

export const ICS_NOTICE = '비공식 안내 서비스입니다. 최종 자격과 기한은 신청처에서 확인하세요.';

function esc(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

// RFC 5545: 한 줄 75옥텟 넘으면 접는다 (UTF-8 바이트 기준, 글자 중간에서 자르지 않음)
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + b > limit) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const ymd = (d: string) => d.replace(/-/g, '');

function nextDay(d: string) {
  const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + 1));
  return t.toISOString().slice(0, 10);
}

function firstLine(s = '', max = 120) {
  const l = s.split(/\r?\n/).map((x) => x.trim()).find(Boolean) ?? '';
  return l.length > max ? l.slice(0, max) + '…' : l;
}

function stamp(now: Date) {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

export function buildIcs(
  events: IcsEvent[],
  opts: { domain: string; calName?: string; now?: Date; refreshHours?: number },
): string {
  const now = opts.now ?? new Date();
  const L: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//jiwon-magam-note//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  if (opts.calName) {
    L.push(`X-WR-CALNAME:${esc(opts.calName)}`);
    L.push('X-WR-TIMEZONE:Asia/Seoul');
  }
  if (opts.refreshHours) {
    L.push(`REFRESH-INTERVAL;VALUE=DURATION:PT${opts.refreshHours}H`);
    L.push(`X-PUBLISHED-TTL:PT${opts.refreshHours}H`);
  }
  for (const e of events) {
    const label = e.label ?? '마감';
    const desc = [
      firstLine(e.summary),
      e.howToApply ? `신청 방법: ${firstLine(e.howToApply, 80)}` : '',
      e.url ?? '',
      e.notice ?? ICS_NOTICE,
    ]
      .filter(Boolean)
      .join('\n');
    L.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@${opts.domain}`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${ymd(e.end)}`,
      `DTEND;VALUE=DATE:${ymd(nextDay(e.end))}`,
      `SUMMARY:${esc(`[${label}] ${e.name}`)}`,
      `DESCRIPTION:${esc(desc)}`,
      'TRANSP:TRANSPARENT',
    );
    if (e.url) L.push(`URL:${e.url}`);
    // 하루 종일 일정은 0시 시작 → 3일 전 오전 9시 = -2일 15시간, 당일 오전 9시 = +9시간
    L.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(`3일 뒤 ${label}: ${e.name}`)}`,
      'TRIGGER;RELATED=START:-P2DT15H',
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(`오늘 ${label}: ${e.name}`)}`,
      'TRIGGER;RELATED=START:PT9H',
      'END:VALARM',
      'END:VEVENT',
    );
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
