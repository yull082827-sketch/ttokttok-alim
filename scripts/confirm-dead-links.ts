// 안 열리는 신청 주소를 한국에서 다시 확인해 config/dead-links.json 을 고친다.
//
//   npm run dead-links              확인하고 목록 저장
//   npm run dead-links -- --dry-run 확인 결과만 출력
//
// 꼭 한국에 있는 컴퓨터에서 실행한다. GitHub 서버(해외)에서는 멀쩡한 국내 사이트도 404 로 보인다.
// - 후보: 최신 점검 리포트의 "깨진 신청 링크" + 지금 목록에 있는 주소
// - 점검 프로그램과 curl 두 방식 모두 주소 없음(DNS)·404·410 이면 목록에 넣고, 하나라도 열리면 뺀다
//   (점검 프로그램의 접속만 404·410 으로 거절하는 사이트가 있다: 경기청년포털, 옹암체육센터. 2026-12-16)
// - 시간 초과·403·5xx 처럼 애매하면 지금 상태를 그대로 둔다
import { execFile } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { probe, type LinkResult } from './check-links.ts';
import { todayKST } from '../src/lib/deadline.ts';
import type { DeadLink } from '../src/lib/apply-link.ts';

const LIST = new URL('../config/dead-links.json', import.meta.url);
const REPORTS = new URL('../reports/', import.meta.url);
const CONTROLS = ['https://www.gov.kr/', 'https://www.naver.com/']; // 인터넷이 끊긴 것을 "전부 깨짐"으로 착각하지 않게

type Probe = { status: LinkResult['status']; code: string };

export function brokenUrlsInReport(md: string): string[] {
  const section = md.split(/^## 깨진 신청 링크$/m)[1]?.split(/^## /m)[0] ?? '';
  return [...section.matchAll(/^\| [^|]+ \| .+ \| (https?:\/\/\S+) \|$/gm)].map((m) => m[1].replace(/\\\|/g, '|'));
}

export function nextList(prev: DeadLink[], checked: Map<string, Probe>, today: string): DeadLink[] {
  const was = new Map(prev.map((d) => [d.url, d]));
  const out: DeadLink[] = [];
  for (const url of new Set([...was.keys(), ...checked.keys()])) {
    const r = checked.get(url);
    const old = was.get(url);
    if (r?.status === 'broken') out.push(old?.code === r.code ? old : { url, code: r.code, checkedAt: today });
    else if (r?.status !== 'ok' && old) out.push(old);
  }
  return out.sort((a, b) => a.url.localeCompare(b.url));
}

/** curl 결과 해석. 종료 코드 6 = 도메인 없음 */
export function curlResult(exit: number, http: string): Probe {
  if (exit === 6) return { status: 'broken', code: 'DNS' };
  if (exit !== 0) return { status: 'uncertain', code: `CURL_${exit}` };
  if (http === '404' || http === '410') return { status: 'broken', code: http };
  return /^[23]/.test(http) ? { status: 'ok', code: http } : { status: 'uncertain', code: http };
}

const probeCurl = (url: string) =>
  new Promise<Probe>((done) =>
    execFile('curl', ['-sL', '-m', '20', '-o', '/dev/null', '-w', '%{http_code}', '--proto', '=http,https', '--proto-redir', '=http,https', '--', url], (e, out) =>
      done(curlResult(e ? (typeof e.code === 'number' ? e.code : -1) : 0, out.trim())),
    ),
  );

async function main() {
  const dry = process.argv.includes('--dry-run');
  for (const c of CONTROLS) {
    const r = await probe(c);
    if (r.status !== 'ok') throw new Error(`${c} 가 안 열려요(${r.code}). 인터넷 연결을 확인하고 다시 실행하세요. 목록은 바꾸지 않았어요.`);
  }
  const prev = JSON.parse(await readFile(LIST, 'utf8')) as DeadLink[];
  const latest = (await readdir(REPORTS)).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().at(-1);
  const fromReport = latest ? brokenUrlsInReport(await readFile(new URL(latest, REPORTS), 'utf8')) : [];
  const urls = [...new Set([...prev.map((d) => d.url), ...fromReport])];
  const checked = new Map<string, Probe>();
  for (const url of urls) {
    let r = await probe(url);
    if (r.status === 'broken') {
      const again = await probeCurl(url);
      if (again.status !== 'broken') r = again;
    }
    checked.set(url, r);
    console.log(`${r.status}\t${r.code}\t${url}`);
  }
  const next = nextList(prev, checked, todayKST());
  const added = next.filter((d) => !prev.some((p) => p.url === d.url)).length;
  const removed = prev.filter((p) => !next.some((d) => d.url === p.url)).length;
  console.log(`\n리포트 ${latest ?? '없음'} · 확인 ${urls.length}개 → 목록 ${next.length}개 (새로 ${added}, 다시 열려서 뺌 ${removed})`);
  if (!dry) await writeFile(LIST, JSON.stringify(next, null, 2) + '\n');
}

if (process.argv[1]?.endsWith('confirm-dead-links.ts')) {
  main().then(
    () => process.exit(0),
    (e) => {
      console.error(String(e?.message ?? e));
      process.exit(1);
    },
  );
}
