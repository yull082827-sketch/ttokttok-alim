// 운영 매뉴얼의 "월요일 12:00 결정 요청서 묶음 + 한 주 요약 5줄"을 GitHub 이슈로 만든다.
//
//   GH_TOKEN=... GITHUB_REPOSITORY=owner/repo node scripts/weekly.ts          이슈 생성
//   ... node scripts/weekly.ts --dry-run                                      출력만
//
// - 결정 요청 = 라벨 '결정요청' 이 붙은 열린 이슈. 묶음은 '묶음:*' 라벨, 기한은 본문의 "결정 기한".
// - 운영자 결정 = 본문 체크박스(- [x] 승인 / 수정 후 승인 / 보류 / 반려). 결정 후 이슈를 닫으면 결정 기록이 된다.
// - 한 주 요약은 reports/YYYY-MM-DD.md 에서 숫자를 읽는다 (추측하지 않음).
import { readFile, readdir } from 'node:fs/promises';
import { todayKST } from '../src/lib/deadline.ts';

const REPO = process.env.GITHUB_REPOSITORY ?? '';
const TOKEN = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? '';
const OWNER = process.env.OWNER ?? REPO.split('/')[0];
const REPORTS_DIR = new URL('../reports/', import.meta.url);

export type Issue = { number: number; title: string; body: string | null; labels: { name: string }[]; html_url: string; closed_at?: string | null; created_at: string };
export type DayReport = { date: string; ok: boolean; count?: number; added?: number; modified?: number; removed?: number; broken?: number };

const DECISIONS = ['수정 후 승인', '승인', '보류', '반려'] as const;

export function decisionOf(body: string | null): (typeof DECISIONS)[number] | null {
  for (const d of DECISIONS) if (new RegExp(`- \\[[xX]\\]\\s*${d}`).test(body ?? '')) return d;
  return null;
}

export function deadlineOf(body: string | null): string | null {
  const m = (body ?? '').match(/결정 기한[^\n]*\n+\s*(\d{4}-\d{2}-\d{2})/) ?? (body ?? '').match(/결정 기한[:\s]*(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

export const bundleOf = (i: Issue) => i.labels.find((l) => l.name.startsWith('묶음:'))?.name.slice(3) ?? '미분류';

const num = (s: string | undefined) => (s ? Number(s.replace(/,/g, '')) : undefined);

export function parseReport(date: string, md: string): DayReport {
  const cell = (k: string) => md.match(new RegExp(`\\| ${k} \\| ([^|\\n]+)`))?.[1];
  return {
    date,
    ok: /결과: \*\*성공\*\*/.test(md),
    count: num(cell('총 건수')?.match(/([\d,]+)건/)?.[1]),
    added: num(cell('신규')?.match(/([\d,]+)건/)?.[1]),
    modified: num(cell('수정')?.match(/([\d,]+)건/)?.[1]),
    removed: num(cell('삭제')?.match(/([\d,]+)건/)?.[1]),
    broken: num(cell('신청 링크가 깨진 항목')?.match(/([\d,]+)건/)?.[1]),
  };
}

export function renderWeekly(o: { today: string; open: Issue[]; closed: Issue[]; days: DayReport[]; alertsOpened: number; alertsOpen: number; owner: string }): string {
  const firstMonday = Number(o.today.slice(8, 10)) <= 7;
  const pending = o.open
    .map((i) => ({ i, due: deadlineOf(i.body), dec: decisionOf(i.body) }))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.i.number - b.i.number);
  const waiting = pending.filter((p) => !p.dec);
  const decided = pending.filter((p) => p.dec);

  const ok = o.days.filter((d) => d.ok).length;
  const withCount = o.days.filter((d) => d.count != null);
  const first = withCount[0]?.count;
  const last = withCount.at(-1)?.count;
  const sum = (k: 'added' | 'modified' | 'removed') => o.days.reduce((a, d) => a + (d[k] ?? 0), 0);
  const lastBroken = [...o.days].reverse().find((d) => d.broken != null)?.broken;

  const out = [
    `@${o.owner} 이번 주 결정할 것 **${waiting.length}건**입니다. 각 요청서의 "운영자 결정" 체크박스에 표시하고, 실행이 끝나면 담당 팀이 이슈를 닫아요.`,
    '',
    '## 결정 요청 (결정 기한 순)',
    '',
  ];
  if (!waiting.length) out.push('결정을 기다리는 요청이 없어요.');
  else {
    out.push('| 순위 | 묶음 | 안건 | 결정 기한 |', '| --- | --- | --- | --- |');
    waiting.forEach((p, k) => out.push(`| ${k + 1} | ${bundleOf(p.i)} | [#${p.i.number} ${p.i.title.replace(/\|/g, '\\|')}](${p.i.html_url}) | ${p.due ?? '없음'} |`));
    out.push('', '_순위는 결정 기한 순으로 자동 정렬했어요. 기획 묶음 회의에서 바꾸면 이 표에 댓글로 남겨 주세요._');
  }
  if (decided.length) {
    out.push('', '## 결정됨 · 실행 중', '');
    decided.forEach((p) => out.push(`- #${p.i.number} ${p.i.title} — **${p.dec}**`));
  }
  out.push('', '## 지난 7일 결정 기록', '');
  if (!o.closed.length) out.push('없음');
  else o.closed.forEach((i) => out.push(`- #${i.number} ${i.title} — ${decisionOf(i.body) ?? '결정 표시 없이 닫힘'}`));

  out.push(
    '',
    '## 한 주 요약 5줄',
    '',
    `1. 자동 수집·배포: ${o.days.length}일 중 ${ok}일 성공${o.days.length < 7 ? ` (리포트 ${o.days.length}일분)` : ''}`,
    `2. 지원금 건수: ${first != null && last != null ? `${first.toLocaleString('ko-KR')} → ${last.toLocaleString('ko-KR')}건` : '확인 불가'}`,
    `3. 신규 ${sum('added')} · 수정 ${sum('modified')} · 삭제 ${sum('removed')}건 (일일 리포트 합계)`,
    `4. 깨진 신청 링크: 최근 ${lastBroken ?? '확인 불가'}${lastBroken != null ? '건 (해외 서버 오탐 포함)' : ''}`,
    `5. 경보 이슈: 이번 주 새로 ${o.alertsOpened}건, 지금 열린 것 ${o.alertsOpen}건`,
  );
  if (firstMonday) {
    out.push(
      '',
      '## 월간 리뷰 (이번 달 첫 월요일, 1시간)',
      '',
      '- [ ] 성공 지표 추이 (조건 입력 완료율·찜 비율·캘린더 추가율 — 통계 도구 도입 후)',
      '- [ ] 비용·무료 한도 (API 호출, Actions, Pages 용량·전송량)',
      '- [ ] 보안 점검 (Security 탭, 2단계 인증, CLI 앱 권한)',
      '- [ ] 다음 달 목표',
    );
  }
  return out.join('\n');
}

async function gh<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { authorization: `Bearer ${TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status} ${path}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  if (!REPO || !TOKEN) throw new Error('GITHUB_REPOSITORY 와 GH_TOKEN 이 필요해요.');
  const today = todayKST();
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();

  const isPR = (i: any) => 'pull_request' in i;
  const open = (await gh<Issue[]>(`/repos/${REPO}/issues?state=open&labels=${encodeURIComponent('결정요청')}&per_page=100`)).filter((i) => !isPR(i));
  const closed = (await gh<Issue[]>(`/repos/${REPO}/issues?state=closed&labels=${encodeURIComponent('결정요청')}&since=${weekAgo}&per_page=100`)).filter(
    (i) => !isPR(i) && i.closed_at && i.closed_at >= weekAgo,
  );
  const alerts = (await gh<Issue[]>(`/repos/${REPO}/issues?state=all&since=${weekAgo}&per_page=100`)).filter(
    (i) => !isPR(i) && i.labels.some((l) => l.name.startsWith('경보:')),
  );
  const alertsOpened = alerts.filter((i) => i.created_at >= weekAgo).length;
  const alertsOpen = (await gh<Issue[]>(`/repos/${REPO}/issues?state=open&per_page=100`)).filter(
    (i) => !isPR(i) && i.labels.some((l) => l.name.startsWith('경보:')),
  ).length;

  const files = (await readdir(REPORTS_DIR).catch(() => [] as string[])).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort();
  const since = new Date(Date.now() - 7 * 864e5 + 9 * 36e5).toISOString().slice(0, 10);
  const days: DayReport[] = [];
  for (const f of files) {
    const d = f.slice(0, 10);
    if (d > since && d <= today) days.push(parseReport(d, await readFile(new URL(f, REPORTS_DIR), 'utf8')));
  }

  const body = renderWeekly({ today, open, closed, days, alertsOpened, alertsOpen, owner: OWNER });
  const title = `[기획 묶음] 주간 결정 요청 묶음 ${today}`;
  if (dry) {
    console.log(`# ${title}\n\n${body}`);
    return;
  }
  // 지난주 주간 보고는 닫는다 (한 번에 하나만 열려 있게)
  for (const old of (await gh<Issue[]>(`/repos/${REPO}/issues?state=open&labels=${encodeURIComponent('주간보고')}&per_page=20`)).filter((i) => !isPR(i))) {
    await gh(`/repos/${REPO}/issues/${old.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `새 주간 보고로 넘어가요: ${title}` }) });
    await gh(`/repos/${REPO}/issues/${old.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
  }
  const made = await gh<Issue>(`/repos/${REPO}/issues`, { method: 'POST', body: JSON.stringify({ title, body, labels: ['주간보고', '묶음:기획'] }) });
  console.log(`주간 보고: ${made.html_url}`);
}

if (process.argv[1]?.endsWith('weekly.ts')) {
  main().catch((e) => {
    console.error(String(e?.message ?? e));
    process.exit(1);
  });
}
