// 하루 여러 번 수집해도 "하루치 비교"가 맞도록 비교 기준을 사이트에 함께 올려 둔다 (dist/daily-base.json).
//
//   base = { date, prev, cur, prevOps, curOps }
//     date     이 기준으로 리포트를 쓴 날 (KST)
//     prev     그날 리포트가 비교한 목록 (전날 리포트 시점의 목록)
//     cur      그날 마지막 리포트 시점의 목록 → 다음 날 리포트의 비교 기준
//     prevOps / curOps  같은 방식의 운영 로그 숫자
//
// 리포트를 쓰는 실행(06시·수동·코드 변경)만 기준을 바꾸고, 12·18·24시 실행은 받은 기준을 그대로 다시 올린다.
// 그래서 같은 날 리포트를 다시 써도 비교 기준이 같고(덮어써도 숫자가 줄지 않음), 다음 날은 빠짐없이 이어진다.
//
//   node scripts/daily-base.ts prepare <받은 base.json|-> <배포본 snapshot.json|-> <배포본 ops-stats.json|->
//        → data/prev-snapshot.json, data/prev-ops.json
//   node scripts/daily-base.ts publish full|light <받은 base.json|-> <오늘 snapshot.json> <오늘 ops.json|-> <out.json>
import { readFile, writeFile, rm } from 'node:fs/promises';
import type { Snapshot } from './report.ts';
import type { OpsStats } from './ops-log.ts';
import { todayKST } from '../src/lib/deadline.ts';

export type DailyBase = {
  date: string;
  prev: Snapshot | null;
  cur: Snapshot;
  prevOps: OpsStats | null;
  curOps: OpsStats | null;
};

/** 오늘 리포트가 비교할 기준 */
export function baselineFor(
  base: DailyBase | null,
  today: string,
  deployed: { snap: Snapshot | null; ops: OpsStats | null },
): { prev: Snapshot | null; prevOps: OpsStats | null } {
  if (base?.date === today) return { prev: base.prev, prevOps: base.prevOps };
  if (base) return { prev: base.cur, prevOps: base.curOps };
  // 기준 파일이 아직 없을 때(처음 한 번): 지금 배포본과 비교
  return { prev: deployed.snap, prevOps: deployed.ops };
}

/** 이번 실행 뒤 사이트에 올릴 기준. light 실행은 받은 것을 그대로 */
export function nextBase(
  mode: 'full' | 'light',
  base: DailyBase | null,
  today: string,
  cur: Snapshot,
  curOps: OpsStats | null,
  deployed: { snap: Snapshot | null; ops: OpsStats | null },
): DailyBase | null {
  if (mode === 'light') return base;
  const { prev, prevOps } = baselineFor(base, today, deployed);
  return { date: today, prev, cur, prevOps, curOps };
}

const readJson = async <T>(p: string | undefined): Promise<T | null> => {
  if (!p || p === '-') return null;
  try {
    return JSON.parse(await readFile(p, 'utf8')) as T;
  } catch {
    return null;
  }
};

const isMain = process.argv[1]?.endsWith('daily-base.ts');
if (isMain) {
  const [cmd, ...a] = process.argv.slice(2);
  const today = todayKST();
  const DATA = new URL('../data/', import.meta.url);
  const save = async (name: string, v: unknown) => {
    const u = new URL(name, DATA);
    if (v == null) await rm(u, { force: true });
    else await writeFile(u, JSON.stringify(v));
  };
  if (cmd === 'prepare') {
    const base = await readJson<DailyBase>(a[0]);
    const deployed = { snap: await readJson<Snapshot>(a[1]), ops: await readJson<OpsStats>(a[2]) };
    const { prev, prevOps } = baselineFor(base, today, deployed);
    // publish 단계가 같은 기준을 다시 계산할 수 있게 받아 둔다
    await save('deployed-snapshot.json', deployed.snap);
    await save('deployed-ops.json', deployed.ops);
    await save('prev-snapshot.json', prev);
    await save('prev-ops.json', prevOps);
    const from = base?.date === today ? `오늘 앞선 리포트와 같은 기준(${base.prev ? '전날 목록' : '없음'})` : base ? `${base.date} 리포트 시점 목록` : '지금 배포본';
    console.log(`비교 기준: ${from}`);
  } else if (cmd === 'publish' && (a[0] === 'full' || a[0] === 'light') && a[4]) {
    const base = await readJson<DailyBase>(a[1]);
    const cur = await readJson<Snapshot>(a[2]);
    if (!cur) throw new Error(`${a[2]} 를 읽지 못함`);
    const deployed = {
      snap: await readJson<Snapshot>(new URL('deployed-snapshot.json', DATA).pathname),
      ops: await readJson<OpsStats>(new URL('deployed-ops.json', DATA).pathname),
    };
    const next = nextBase(a[0], base, today, cur, await readJson<OpsStats>(a[3]), deployed);
    if (next) await writeFile(a[4], JSON.stringify(next));
    console.log(next ? `비교 기준 ${next.date} 올림` : '비교 기준 없음 (다음 리포트 실행에서 만들어짐)');
  } else {
    console.error('사용법: prepare <base|-> <snapshot|-> <ops|->  또는  publish full|light <base|-> <snapshot> <ops|-> <out>');
    process.exit(1);
  }
}
