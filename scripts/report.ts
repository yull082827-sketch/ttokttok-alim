// 매일 실행 후 점검 리포트 → reports/YYYY-MM-DD.md
//
// 입력 (없으면 그 칸은 "비교 불가"로 둔다)
//   data/services.json, data/report.json   오늘 수집 결과 (fetch.ts)
//   data/prev-snapshot.json                어제 배포본의 서비스ID → 수정일시 (워크플로가 사이트에서 받아 둠)
//   data/links.json                        신청 링크 점검 결과 (check-links.ts)
// 실패한 날은 `node scripts/report.ts --failed "사유"` 로 짧은 실패 리포트를 쓴다.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { DATA_DIR } from './data-io.ts';
import { todayKST } from '../src/lib/deadline.ts';
import type { Service } from '../src/lib/types.ts';

export const REPORTS_DIR = new URL('../reports/', import.meta.url);

export type Snapshot = Record<string, string>; // id → updatedAt

export function diffSnapshot(prev: Snapshot | null, cur: Service[]) {
  if (!prev) return null;
  const now = new Map(cur.map((s) => [s.id, s]));
  const added = cur.filter((s) => !(s.id in prev));
  const removed = Object.keys(prev).filter((id) => !now.has(id));
  const modified = cur.filter((s) => s.id in prev && prev[s.id] !== s.updatedAt);
  return { added, removed, modified };
}

const KINDS = [
  ['range', '기간 (마감일 있음)'],
  ['always', '상시'],
  ['budget', '예산 소진 시'],
  ['unknown', '확인 필요'],
] as const;

const pct = (n: number, total: number) => (total ? `${((n / total) * 100).toFixed(1)}%` : '-');
const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

type Links = {
  urls: number;
  ok: number;
  broken: number;
  uncertain: number;
  brokenItems: number;
  uncertainItems: number;
  durationSec: number;
  reasons?: Record<string, number>;
  results: { url: string; status: string; code: string; ids: string[]; names: string[] }[];
};

export type ReportInput = {
  date: string;
  services: Service[];
  fetch: { durationSec: number; apiCalls: number; rawCount: number; prevCount: number | null };
  prev: Snapshot | null;
  links: Links | null;
  runUrl?: string;
  siteUrl?: string;
};

export function renderReport(i: ReportInput): string {
  const total = i.services.length;
  const d = diffSnapshot(i.prev, i.services);
  const kinds: Record<string, number> = {};
  for (const s of i.services) kinds[s.deadline.kind] = (kinds[s.deadline.kind] ?? 0) + 1;
  const prevTotal = i.prev ? Object.keys(i.prev).length : i.fetch.prevCount;
  const change = prevTotal ? `${total - prevTotal >= 0 ? '+' : ''}${total - prevTotal} (${pct(total - prevTotal, prevTotal)})` : '비교 불가';
  const link = (s: Service) => (i.siteUrl ? `[${esc(s.name)}](${i.siteUrl}/s/${s.id}/)` : esc(s.name));
  const L: string[] = [];

  L.push(`# 점검 리포트 ${i.date}`, '');
  L.push(`- 결과: **성공** (수집·검증 통과 → 배포)`);
  if (i.runUrl) L.push(`- 실행 기록: ${i.runUrl}`);
  L.push('');
  L.push('## 요약', '', '| 항목 | 값 |', '| --- | --- |');
  L.push(`| 총 건수 | ${total.toLocaleString('ko-KR')}건 (API 전체 ${i.fetch.rawCount.toLocaleString('ko-KR')}건 중 개인·가구 대상) |`);
  L.push(`| 전날 대비 | ${change} |`);
  L.push(d ? `| 신규 | ${d.added.length}건 |` : '| 신규 | 비교 불가 (전날 목록 없음) |');
  L.push(d ? `| 수정 | ${d.modified.length}건 (수정일시가 바뀐 항목) |` : '| 수정 | 비교 불가 |');
  L.push(d ? `| 삭제 | ${d.removed.length}건 |` : '| 삭제 | 비교 불가 |');
  L.push(
    i.links
      ? `| 신청 링크가 깨진 항목 | ${i.links.brokenItems}건 (링크 ${i.links.broken}개). 판단 보류 ${i.links.uncertainItems}건 |`
      : '| 신청 링크가 깨진 항목 | 점검 안 됨 |',
  );
  L.push(`| 수집 시간 | ${i.fetch.durationSec}초 (API ${i.fetch.apiCalls}회) |`);
  if (i.links) L.push(`| 링크 점검 시간 | ${i.links.durationSec}초 (${i.links.urls}개) |`);
  L.push('| 전체 실행 시간 | {{TOTAL}} |');
  L.push('');

  L.push('## 신청기한 해석 비율', '', '| 분류 | 건수 | 비율 |', '| --- | --- | --- |');
  for (const [k, label] of KINDS) L.push(`| ${label} (${k}) | ${(kinds[k] ?? 0).toLocaleString('ko-KR')} | ${pct(kinds[k] ?? 0, total)} |`);
  L.push('');

  if (d) {
    const list = (title: string, xs: Service[]) => {
      if (!xs.length) return;
      L.push(`## ${title} (${xs.length}건)`, '');
      for (const s of xs.slice(0, 30)) L.push(`- ${link(s)} · ${esc(s.agency.name)}`);
      if (xs.length > 30) L.push(`- …외 ${xs.length - 30}건`);
      L.push('');
    };
    list('신규', d.added);
    list('수정', d.modified);
    if (d.removed.length) {
      L.push(`## 삭제 (${d.removed.length}건)`, '', `서비스ID: ${d.removed.slice(0, 50).join(', ')}${d.removed.length > 50 ? ' …' : ''}`, '');
    }
  }

  if (i.links) {
    const broken = i.links.results.filter((r) => r.status === 'broken');
    if (broken.length) {
      L.push('## 깨진 신청 링크', '', '도메인이 없거나 404·410으로 확실히 열리지 않는 링크예요.', '', '| 원인 | 서비스 | 링크 |', '| --- | --- | --- |');
      for (const r of broken) L.push(`| ${r.code} | ${esc(r.names[0])}${r.names.length > 1 ? ` 외 ${r.names.length - 1}건` : ''} | ${esc(r.url)} |`);
      L.push('');
    }
    L.push(
      `판단 보류·깨짐 원인별 링크 수: ${Object.entries(i.links.reasons ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ') || '없음'}`,
      '',
      `판단 보류 ${i.links.uncertain}개는 시간 초과·접속 차단(403)·인증서 오류처럼 GitHub 서버(해외)에서만 막혔을 수 있어 깨짐으로 세지 않았어요.`,
      '',
    );
  }
  return L.join('\n');
}

export function renderFailure(date: string, reason: string, runUrl?: string) {
  return [
    `# 점검 리포트 ${date}`,
    '',
    '- 결과: **실패** (배포 안 함, 사이트는 이전 데이터로 유지)',
    `- 사유: ${reason || '로그 확인 필요'}`,
    ...(runUrl ? [`- 실행 기록: ${runUrl}`] : []),
    '',
  ].join('\n');
}

const readJson = async <T,>(name: string): Promise<T | null> => {
  const u = new URL(name, DATA_DIR);
  if (!existsSync(u)) return null;
  try {
    return JSON.parse(await readFile(u, 'utf8')) as T;
  } catch {
    return null;
  }
};

const isMain = process.argv[1]?.endsWith('report.ts');
if (isMain) {
  const date = todayKST();
  const runUrl = process.env.RUN_URL;
  await mkdir(REPORTS_DIR, { recursive: true });
  const out = new URL(`${date}.md`, REPORTS_DIR);
  const failIdx = process.argv.indexOf('--failed');
  let md: string;
  if (failIdx > 0) {
    md = renderFailure(date, process.argv[failIdx + 1] ?? '', runUrl);
    // 같은 날 성공 리포트가 이미 있으면 덮지 않고 뒤에 붙인다
    if (existsSync(out)) md = (await readFile(out, 'utf8')) + '\n---\n\n' + md.split('\n').slice(2).join('\n');
  } else {
    const services = (await readJson<Service[]>('services.json')) ?? [];
    const fetch = (await readJson<ReportInput['fetch']>('report.json')) ?? { durationSec: 0, apiCalls: 0, rawCount: 0, prevCount: null };
    const site = process.env.SITE_URL ? `${process.env.SITE_URL.replace(/\/$/, '')}${(process.env.BASE_PATH ?? '').replace(/\/$/, '')}` : undefined;
    md = renderReport({
      date,
      services,
      fetch,
      prev: await readJson<Snapshot>('prev-snapshot.json'),
      links: await readJson<Links>('links.json'),
      runUrl,
      siteUrl: site,
    });
  }
  await writeFile(out, md);
  console.log(`리포트: reports/${date}.md`);
  if (process.env.GITHUB_STEP_SUMMARY) await writeFile(process.env.GITHUB_STEP_SUMMARY, md, { flag: 'a' });
}
