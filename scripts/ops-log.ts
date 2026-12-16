// 운영 매뉴얼의 "매일 한 줄 보고"를 자동으로 만든다.
//   형식: 날짜 | 팀 | 정상/이상/확인 불가 | 내용과 조치
//
//   node scripts/ops-log.ts collect <out.json>            (build 작업) 오늘 데이터에서 숫자를 모은다
//   node scripts/ops-log.ts render <ops.json> <gh.json>   (report 작업) GitHub 정보(보안 알림·이슈)를 더해 마크다운 출력
//
// 숫자가 없어서 판단할 수 없는 항목은 "확인 불가"와 이유를 적는다. 추측으로 "정상"이라고 쓰지 않는다.
import { readFile, writeFile } from 'node:fs/promises';
import { diffSnapshot, type Snapshot } from './report.ts';
import type { Service } from '../src/lib/types.ts';
import { todayKST } from '../src/lib/deadline.ts';

const DATA_DIR = new URL('../data/', import.meta.url);

export type OpsStats = {
  date: string;
  dataDate: string;
  count: number;
  prevCount: number | null;
  unknownRatio: number;
  prevUnknownRatio: number | null;
  added: number | null;
  modified: number | null;
  removed: number | null;
  newNames: string[];
  links: { broken: number; brokenUrls: number; uncertain: number } | null;
  dueIn7: number;
  dueIn7Names: string[];
};

export type GhInfo = {
  dependabotHigh: number | null; // 높음·심각 열린 알림 (null = 토큰 권한 등으로 확인 불가)
  dependabotAll: number | null;
  secretAlerts: number | null;
  openDecisions: number | null;
  openAlerts: number | null; // 열린 경보 이슈
  openReports: number | null; // 열린 사용자 신고 이슈 (라벨: 신고)
};

type Status = '정상' | '이상' | '확인 불가';
export type Line = { team: string; status: Status; grade?: '긴급' | '높음' | '보통' | '낮음'; text: string };

const n = (v: number) => v.toLocaleString('ko-KR');
const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : 0);

export function buildLines(s: OpsStats, g: GhInfo): Line[] {
  const L: Line[] = [];

  // 개발팀: 실행 성공·건수·기준일·깨진 링크
  {
    const issues: string[] = [];
    let grade: Line['grade'];
    const change = s.prevCount ? pct(s.count, s.prevCount) : null;
    const changeTxt = change == null ? '어제 건수 없음' : `어제 대비 ${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
    if (change != null && Math.abs(change) > 5) {
      issues.push(`건수 변화가 ±5%를 넘음 → API 공지·원본 확인`);
      grade = '보통';
    }
    if (s.dataDate !== s.date) {
      issues.push(`데이터 기준일 ${s.dataDate} (오늘 아님) → 수동 재실행`);
      grade = '높음';
    }
    if (!s.links) issues.push('링크 점검 결과 없음 (점검 단계 실패) → 로그 확인');
    else if (s.links.broken > 0) {
      issues.push(`깨진 신청 링크 ${n(s.links.broken)}건 (해외 서버 오탐 포함, 판단 보류 ${n(s.links.uncertain)}건) → 정부24 원문 확인 후 상세조회 URL로 대체`);
      grade ??= '보통';
    }
    L.push({
      team: '개발팀',
      status: issues.length ? '이상' : '정상',
      grade,
      text: `수집·배포 성공, ${n(s.count)}건 (${changeTxt}), 기준일 ${s.dataDate}${issues.length ? '. ' + issues.join(' / ') : ''}`,
    });
  }

  // 보안팀: 비밀값·취약점 알림
  if (g.dependabotHigh == null || g.secretAlerts == null) {
    L.push({ team: '보안팀', status: '확인 불가', text: '자동 실행 토큰으로 보안 알림을 읽지 못함 → GitHub Security 탭에서 직접 확인' });
  } else {
    const bad = g.dependabotHigh > 0 || g.secretAlerts > 0;
    L.push({
      team: '보안팀',
      status: bad ? '이상' : '정상',
      grade: g.secretAlerts > 0 ? '긴급' : g.dependabotHigh > 0 ? '높음' : undefined,
      text:
        `비밀값 노출 경고 ${g.secretAlerts}건, 높음·심각 취약점 ${g.dependabotHigh}건 (전체 ${g.dependabotAll ?? '?'}건)` +
        (g.secretAlerts > 0 ? ' → 즉시 키 폐기·재발급 (OPERATIONS.md 사고 대응)' : g.dependabotHigh > 0 ? ' → 48시간 안에 업데이트 PR 반영' : ''),
    });
  }

  // 데이터분석팀: 신규·수정, 해석 실패, 퍼널
  {
    const diff = s.added == null ? '어제 목록 없음(비교 불가)' : `신규 ${n(s.added)} · 수정 ${n(s.modified!)} · 삭제 ${n(s.removed!)}`;
    const worse = s.prevUnknownRatio != null && s.unknownRatio > s.prevUnknownRatio + 0.0005;
    const ur = `신청기한 해석 실패 ${(s.unknownRatio * 100).toFixed(1)}%${s.prevUnknownRatio != null ? ` (어제 ${(s.prevUnknownRatio * 100).toFixed(1)}%)` : ''}`;
    L.push({
      team: '데이터분석팀',
      status: worse ? '이상' : '정상',
      grade: worse ? '보통' : undefined,
      text: `${diff}, ${ur}${worse ? ' → 새 원문 형식을 모아 개발팀에 전달' : ''}. 퍼널·방문자는 GoatCounter 화면(ttokttok-alim.goatcounter.com)에서 확인 (자동 집계 전)`,
    });
  }

  // 고객지원·검수팀: 밤사이 신고·문의
  if (g.openReports == null || g.openReports === 0) {
    L.push({ team: '고객지원·검수팀', status: '확인 불가', text: '신고 접수함이 아직 없음 (신고 버튼 결정 대기). 문의 메일함은 직접 확인' });
  } else {
    L.push({ team: '고객지원·검수팀', status: '이상', grade: '보통', text: `열린 신고 ${g.openReports}건 → 24시간 안에 답변` });
  }

  // 마케팅팀: 콘텐츠 감
  {
    const hasNew = (s.added ?? 0) > 0;
    const ok = s.dueIn7 > 0 || hasNew;
    const parts = [`7일 안 마감 ${n(s.dueIn7)}건${s.dueIn7Names.length ? `: ${s.dueIn7Names.join(' · ')}` : ''}`];
    if (hasNew) parts.push(`신규 ${n(s.added!)}건${s.newNames.length ? `: ${s.newNames.join(' · ')}` : ''}`);
    L.push({
      team: '마케팅팀',
      status: ok ? '정상' : '이상',
      grade: ok ? undefined : '낮음',
      text: `콘텐츠 감 — ${parts.join(' / ')}${ok ? '' : ' → 분야별 안내 콘텐츠로 대체'}`,
    });
  }

  // 기획팀: 결정 요청·경보 현황
  L.push({
    team: '기획팀',
    status: g.openDecisions == null ? '확인 불가' : (g.openAlerts ?? 0) > 0 ? '이상' : '정상',
    grade: (g.openAlerts ?? 0) > 0 ? '높음' : undefined,
    text: `열린 결정 요청 ${g.openDecisions ?? '?'}건, 열린 경보 이슈 ${g.openAlerts ?? '?'}건`,
  });

  // 수익전담팀
  L.push({ team: '수익전담팀', status: '확인 불가', text: '방문자 추이는 GoatCounter 화면에서 확인 (자동 집계 전). 광고 없음 (출시 후 1~2달 무광고 원칙)' });

  return L;
}

const RANK = { 긴급: 4, 높음: 3, 보통: 2, 낮음: 1 } as const;

export function renderOpsLog(s: OpsStats, g: GhInfo, runUrl?: string): string {
  const lines = buildLines(s, g);
  const bad = lines.filter((l) => l.status === '이상');
  const top = bad.reduce<Line['grade']>((a, l) => (l.grade && (!a || RANK[l.grade] > RANK[a]) ? l.grade : a), undefined);
  const unknown = lines.filter((l) => l.status === '확인 불가').length;
  const summary = bad.length
    ? `이상 ${bad.length}팀 (가장 높은 등급: ${top ?? '보통'}) — ${bad.map((l) => l.team).join(', ')}`
    : '모든 팀 정상';
  const need = top === '긴급' || top === '높음' ? '오늘 판단 필요' : '판단할 것 없음';
  return [
    `### ${s.date} 운영 한 줄 보고`,
    '',
    `**운영자 요약:** ${summary}${unknown ? ` · 확인 불가 ${unknown}팀` : ''} · ${need}`,
    '',
    '| 날짜 | 팀 | 상태 | 내용과 조치 |',
    '| --- | --- | --- | --- |',
    ...lines.map((l) => `| ${s.date} | ${l.team} | ${l.status}${l.grade ? ` (${l.grade})` : ''} | ${l.text.replace(/\|/g, '\\|')} |`),
    '',
    runUrl ? `실행 기록: ${runUrl} · 상세: reports/${s.date}.md` : `상세: reports/${s.date}.md`,
  ].join('\n');
}

async function readJson<T>(path: string | URL): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

function addDays(d: string, k: number) {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
}

export async function collect(): Promise<OpsStats> {
  const date = todayKST();
  const services = (await readJson<Service[]>(new URL('services.json', DATA_DIR))) ?? [];
  const report = await readJson<{ dataDate: string; count: number; prevCount: number | null; unknownDeadlineRatio: number }>(new URL('report.json', DATA_DIR));
  const prev = await readJson<Snapshot>(new URL('prev-snapshot.json', DATA_DIR));
  const prevOps = await readJson<OpsStats>(new URL('prev-ops.json', DATA_DIR));
  const links = await readJson<{ broken: number; brokenItems: number; uncertainItems: number }>(new URL('links.json', DATA_DIR));
  const d = diffSnapshot(prev, services);
  const until = addDays(date, 7);
  const due = services
    .filter((s) => s.deadline.kind === 'range' && s.deadline.end && s.deadline.end >= date && s.deadline.end <= until)
    .sort((a, b) => a.deadline.end!.localeCompare(b.deadline.end!));
  return {
    date,
    dataDate: report?.dataDate ?? '?',
    count: report?.count ?? services.length,
    // 하루치 비교: 전날 리포트 시점 건수 (없으면 직전 배포본 건수)
    prevCount: prevOps?.count ?? report?.prevCount ?? null,
    unknownRatio: report?.unknownDeadlineRatio ?? 0,
    prevUnknownRatio: prevOps?.unknownRatio ?? null,
    added: d ? d.added.length : null,
    modified: d ? d.modified.length : null,
    removed: d ? d.removed.length : null,
    newNames: d ? d.added.slice(0, 3).map((s) => s.name) : [],
    links: links ? { broken: links.brokenItems, brokenUrls: links.broken, uncertain: links.uncertainItems } : null,
    dueIn7: due.length,
    dueIn7Names: due.slice(0, 3).map((s) => s.name),
  };
}

const isMain = process.argv[1]?.endsWith('ops-log.ts');
if (isMain) {
  const [mode, a, b] = process.argv.slice(2);
  if (mode === 'collect' && a) {
    const s = await collect();
    await writeFile(a, JSON.stringify(s, null, 2));
    console.log(`운영 로그 재료: ${a}`);
  } else if (mode === 'render' && a && b) {
    const s = await readJson<OpsStats>(a);
    if (!s) throw new Error(`${a} 를 읽지 못함`);
    const g = (await readJson<GhInfo>(b)) ?? { dependabotHigh: null, dependabotAll: null, secretAlerts: null, openDecisions: null, openAlerts: null, openReports: null };
    process.stdout.write(renderOpsLog(s, g, process.env.RUN_URL) + '\n');
  } else {
    console.error('사용법: ops-log.ts collect <out.json> | render <ops.json> <gh.json>');
    process.exit(1);
  }
}
