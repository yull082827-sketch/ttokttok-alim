// 행정안전부 대한민국 공공서비스(혜택) 정보 수집 → data/services.json, data/meta.json, data/report.json
//
//   npm run fetch           .env 의 DATA_GO_KR_KEY 로 실제 수집
//   npm run renormalize     API 호출 없이 data/raw.json 으로 다시 변환 (규칙 수정 후)
//   npm run sample          API 키 없이 샘플 데이터로 채우기
//
// 원칙
// - API 키는 어디에도 출력하지 않는다. 오류 메시지에서도 가린다.
// - 하나라도 의심스러우면(일부 페이지 누락, 응답 형식 변경, 건수 급감, 상세·조건 매칭률 급락)
//   저장하지 않고 실패로 끝낸다. 그러면 배포가 멈추고 어제 사이트가 그대로 남는다.
// - 파일은 임시 파일에 쓴 뒤 rename 해서, 중간에 죽어도 반쯤 쓴 파일이 남지 않는다.
import { readFile, writeFile, mkdir, rename, appendFile } from 'node:fs/promises';
import { normalize, isForPeople, isTestEntry } from './normalize.ts';
import { todayKST } from '../src/lib/deadline.ts';
import type { Service, DataMeta } from '../src/lib/types.ts';
import { sampleRaw } from './sample.ts';

const BASE = process.env.DATA_GO_KR_BASE || 'https://api.odcloud.kr/api/gov24/v3';
const KEY = (process.env.DATA_GO_KR_KEY || '').trim();
const PER_PAGE = 1000;
const MAX_PAGES = 100; // 무한 루프 방지 (현재 약 11쪽)
const DATA_DIR = new URL('../data/', import.meta.url);

// 품질 관문 (환경 변수로 조절 가능)
const MIN_TOTAL = Number(process.env.MIN_TOTAL ?? 1000); // 이보다 적으면 API 이상으로 본다
const MAX_DROP = Number(process.env.MAX_DROP ?? 0.3); // 전날 대비 감소 허용 비율
const MIN_DETAIL_RATIO = Number(process.env.MIN_DETAIL_RATIO ?? 0.8); // 상세 정보 매칭률 하한
const MIN_COND_RATIO = Number(process.env.MIN_COND_RATIO ?? 0.5); // 지원조건 매칭률 하한

type Raw = Record<string, unknown>;

export class GateError extends Error {}
/** 수집 도중 원본이 바뀐 듯한 실패 (빈 페이지, 건수 불일치). 잠시 뒤 처음부터 다시 받으면 대개 풀린다 */
export class DataShiftError extends GateError {}

const RETRY_WAIT_MS = Number(process.env.RETRY_WAIT_MS ?? 120_000); // 재수집 전 대기 (기본 2분)

const hide = (s: string) => (KEY ? s.split(KEY).join('***').split(encodeURIComponent(KEY)).join('***') : s);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(endpoint: string, page: number): Promise<{ data: Raw[]; totalCount: number }> {
  // 포털에서 받은 키가 이미 인코딩된 값(% 포함)이면 그대로, 아니면 인코딩
  const key = KEY.includes('%') ? KEY : encodeURIComponent(KEY);
  const url = `${BASE}/${endpoint}?page=${page}&perPage=${PER_PAGE}&returnType=JSON&serviceKey=${key}`;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(90_000) });
      const text = await res.text();
      if (res.status === 401 || res.status === 403) {
        throw new GateError(`인증 실패(HTTP ${res.status}). 키가 틀렸거나, 활용신청 승인 전이거나, 키 반영(최대 1시간)이 아직 안 됐을 수 있어요.`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      let body: any;
      try {
        body = JSON.parse(text);
      } catch {
        // 공공데이터포털은 장애·한도 초과 때 XML 오류를 돌려주기도 한다
        const xmlMsg = text.match(/<returnAuthMsg>([^<]+)|<errMsg>([^<]+)/)?.slice(1).find(Boolean);
        throw new Error(`JSON 아님${xmlMsg ? ` (${xmlMsg})` : ''}: ${text.slice(0, 200)}`);
      }
      if (!Array.isArray(body.data)) throw new Error(`응답에 data 없음: ${text.slice(0, 200)}`);
      const totalCount = Number(body.totalCount);
      if (!Number.isFinite(totalCount)) throw new Error('응답에 totalCount 없음');
      return { data: body.data, totalCount };
    } catch (e) {
      if (e instanceof GateError) throw e;
      lastErr = e;
      const msg = hide(String((e as Error).message ?? e));
      console.warn(`  ${endpoint} p${page} 실패 (${attempt}/5): ${msg}`);
      if (/LIMITED_NUMBER_OF_SERVICE_REQUESTS|429/.test(msg)) {
        throw new GateError('일일 호출 한도를 넘었어요. 내일 다시 실행되면 복구돼요.');
      }
      await sleep(2000 * 2 ** (attempt - 1)); // 2, 4, 8, 16초
    }
  }
  throw new Error(hide(`${endpoint} p${page} 수집 실패: ${(lastErr as Error)?.message ?? lastErr}`));
}

/** 모든 페이지를 받는다. 하나라도 비거나 모자라면 실패. 서비스ID 중복은 마지막 것만 남긴다. */
async function fetchAll(endpoint: string): Promise<{ rows: Raw[]; total: number; calls: number }> {
  const byKey = new Map<string, Raw>();
  let page = 1;
  let total = 0;
  let received = 0;
  for (; page <= MAX_PAGES; page++) {
    const { data, totalCount } = await getJson(endpoint, page);
    if (page === 1) total = totalCount;
    received += data.length;
    for (const r of data) {
      const id = String(r['서비스ID'] ?? '').trim();
      if (id) byKey.set(id, r);
    }
    console.log(`  ${endpoint}: ${received} / ${total}`);
    if (received >= total) break;
    if (data.length === 0) throw new DataShiftError(`${endpoint}: ${page}쪽이 비어 있어요 (${received}/${total}). 수집 중 데이터가 바뀌었거나 API 이상이에요.`);
    await sleep(300); // 서버 부담 줄이기
  }
  if (page > MAX_PAGES) throw new GateError(`${endpoint}: ${MAX_PAGES}쪽을 넘었어요. 응답 페이징이 이상해요.`);
  const rows = [...byKey.values()];
  if (rows.length < total * 0.99) {
    throw new DataShiftError(`${endpoint}: 받은 건수(${rows.length})가 totalCount(${total})보다 1% 넘게 적어요.`);
  }
  return { rows, total, calls: page };
}

/** 응답 형식이 바뀌었는지 (필수 필드가 사라졌는지) 확인 */
function checkSchema(endpoint: string, rows: Raw[], required: string[]) {
  if (!rows.length) throw new GateError(`${endpoint}: 데이터가 0건이에요.`);
  const sample = rows.slice(0, 200);
  for (const f of required) {
    const has = sample.filter((r) => f in r).length;
    if (has < sample.length * 0.9) {
      throw new GateError(`${endpoint}: '${f}' 필드가 응답에서 사라졌어요. API 명세가 바뀌었는지 확인하세요.`);
    }
  }
}

/** DataShiftError 면 wait 만큼 쉬고 처음부터 한 번만 다시 시도. 다른 실패는 그대로 던진다 */
export async function withOneRetry<T>(run: () => Promise<T>, wait = RETRY_WAIT_MS, pause = sleep): Promise<{ value: T; retried: boolean }> {
  try {
    return { value: await run(), retried: false };
  } catch (e) {
    if (!(e instanceof DataShiftError)) throw e;
    console.warn(`\n수집 중 데이터가 바뀐 것 같아요: ${hide(e.message)}`);
    console.warn(`${Math.round(wait / 1000)}초 뒤 처음부터 한 번 더 받아요.`);
    await pause(wait);
    try {
      return { value: await run(), retried: true };
    } catch (e2) {
      if (e2 instanceof GateError) e2.message = `다시 받아도 실패: ${e2.message} (첫 시도: ${e.message})`;
      throw e2;
    }
  }
}

function byId(rows: Raw[]): Map<string, Raw> {
  const m = new Map<string, Raw>();
  for (const r of rows) {
    const id = String(r['서비스ID'] ?? '').trim();
    if (id) m.set(id, r);
  }
  return m;
}

async function readPrevCount(): Promise<number> {
  const fromEnv = Number(process.env.PREV_COUNT);
  if (fromEnv > 0) return fromEnv;
  try {
    const meta = JSON.parse(await readFile(new URL('meta.json', DATA_DIR), 'utf8')) as DataMeta;
    return meta.source === 'api' ? meta.count : 0;
  } catch {
    return 0;
  }
}

async function writeAtomic(name: string, content: string) {
  const target = new URL(name, DATA_DIR);
  const tmp = new URL(`${name}.tmp`, DATA_DIR);
  await writeFile(tmp, content);
  await rename(tmp, target);
}

export async function build(source: 'api' | 'sample' | 'cache') {
  const started = Date.now();
  const today = todayKST();
  let list: Raw[], details: Raw[], conds: Raw[];
  let calls = 0;

  if (source === 'api') {
    let tried = 0;
    const { value: { L, C, D }, retried } = await withOneRetry(async () => {
      tried++;
      console.log('공공서비스 목록 수집 중…');
      const L = await fetchAll('serviceList');
      console.log('지원조건 수집 중…');
      const C = await fetchAll('supportConditions');
      console.log('상세 정보 수집 중…');
      // serviceDetail 도 페이지 단위로 받을 수 있어, 바뀐 건만 건별로 부르는 것보다 호출 수가 훨씬 적다 (하루 약 33회)
      const D = await fetchAll('serviceDetail');
      return { L, C, D };
    });
    if (retried) console.log(`재수집 성공 (${tried}번째 시도)`);
    list = L.rows;
    conds = C.rows;
    details = D.rows;
    calls = L.calls + C.calls + D.calls;
    checkSchema('serviceList', list, ['서비스ID', '서비스명', '신청기한', '소관기관명', '서비스분야']);
    checkSchema('serviceDetail', details, ['서비스ID', '구비서류']);
    checkSchema('supportConditions', conds, ['서비스ID', 'JA0110', 'JA0111']);
  } else if (source === 'cache') {
    ({ list, details, conds } = JSON.parse(await readFile(new URL('raw.json', DATA_DIR), 'utf8')));
  } else {
    ({ list, details, conds } = sampleRaw(today));
  }

  const dMap = byId(details);
  const cMap = byId(conds);
  const all: Service[] = list.map((r) => normalize(r, dMap.get(String(r['서비스ID'])), cMap.get(String(r['서비스ID'])), today));
  const testEntries = all.filter(isTestEntry);
  if (testEntries.length) console.log(`  시험용 자료 ${testEntries.length}건 제외: ${testEntries.map((s) => `${s.id} ${s.name}`).join(', ')}`);
  const services = all.filter((s) => s.id && s.name && isForPeople(s) && !isTestEntry(s));

  // ── 품질 관문 ───────────────────────────────────────────────
  const detailRatio = services.length ? services.filter((s) => s.detailFetched).length / services.length : 0;
  const condRatio = services.length ? services.filter((s) => s.conditions.known).length / services.length : 0;
  const prev = source === 'sample' ? 0 : await readPrevCount();
  if (source !== 'sample') {
    if (services.length < MIN_TOTAL) throw new GateError(`건수가 너무 적어요: ${services.length}건 (최소 ${MIN_TOTAL}).`);
    if (prev > 0 && services.length < prev * (1 - MAX_DROP)) {
      throw new GateError(`건수 급감: 이전 ${prev} → 이번 ${services.length}. 저장·배포를 멈춥니다.`);
    }
    if (detailRatio < MIN_DETAIL_RATIO) throw new GateError(`상세 정보 매칭률이 낮아요: ${(detailRatio * 100).toFixed(1)}%.`);
    if (condRatio < MIN_COND_RATIO) throw new GateError(`지원조건 매칭률이 낮아요: ${(condRatio * 100).toFixed(1)}%.`);
  }

  // 원본 보관은 관문을 통과한 뒤에만 (나쁜 데이터로 좋은 캐시를 덮어쓰지 않게)
  await mkdir(DATA_DIR, { recursive: true });
  if (source === 'api') await writeAtomic('raw.json', JSON.stringify({ list, details, conds }));

  const fields = [...new Set(services.map((s) => s.field))].sort((a, b) => a.localeCompare(b, 'ko'));
  const meta: DataMeta = {
    source: source === 'sample' ? 'sample' : 'api',
    fetchedAt: new Date().toISOString(),
    dataDate: today,
    count: services.length,
    fields,
    conditionsKnownRatio: +condRatio.toFixed(3),
  };

  const tally = <T,>(f: (s: Service) => T) =>
    services.reduce<Record<string, number>>((a, s) => {
      const k = String(f(s));
      a[k] = (a[k] ?? 0) + 1;
      return a;
    }, {});
  const upcoming = services.filter((s) => s.deadline.kind === 'range' && s.deadline.end && s.deadline.end >= today).length;
  const report = {
    dataDate: today,
    source: meta.source,
    durationSec: Math.round((Date.now() - started) / 1000),
    apiCalls: calls,
    rawCount: list.length,
    count: services.length,
    prevCount: prev || null,
    deadlineKinds: tally((s) => s.deadline.kind),
    upcomingDeadlines: upcoming,
    unknownDeadlineRatio: +((tally((s) => s.deadline.kind).unknown ?? 0) / services.length).toFixed(3),
    detailRatio: +detailRatio.toFixed(3),
    conditionsRatio: +condRatio.toFixed(3),
    noRegionLocal: services.filter((s) => !s.agency.sido && !s.agency.sigungu && !/중앙행정|^공공기관$/.test(s.agency.type)).length,
    httpOnlyApplyUrls: services.filter((s) => s.applyUrl.startsWith('http:')).length,
  };

  await writeAtomic('services.json', JSON.stringify(services));
  await writeAtomic('report.json', JSON.stringify(report, null, 2));
  await writeAtomic('meta.json', JSON.stringify(meta, null, 2)); // 마지막에 써서 "완료 표시" 역할

  console.log(`\n완료: ${services.length}건 (전체 ${all.length}건 중 개인·가구 대상, API ${calls}회, ${report.durationSec}초)`);
  console.log(`  신청기한 분류: ${JSON.stringify(report.deadlineKinds)} · 다가오는 마감 ${upcoming}건`);
  console.log(`  상세 매칭 ${(detailRatio * 100).toFixed(1)}% · 지원조건 매칭 ${(condRatio * 100).toFixed(1)}% · 지역 미분류 지자체 ${report.noRegionLocal}건`);

  // GitHub Actions 실행 화면에 요약 표 남기기
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = Object.entries(report).map(([k, v]) => `| ${k} | ${typeof v === 'object' ? JSON.stringify(v) : v} |`);
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `## 수집 리포트\n\n| 항목 | 값 |\n| --- | --- |\n${rows.join('\n')}\n`);
  }
}

const isMain = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('fetch.ts');
if (isMain) {
  const wantSample = process.argv.includes('--sample');
  const fromCache = process.argv.includes('--from-cache');
  if (!wantSample && !fromCache && !KEY) {
    console.error('DATA_GO_KR_KEY 가 없습니다. .env 파일에 키를 넣거나, 샘플로 보려면 npm run sample 을 쓰세요.');
    process.exit(1);
  }
  build(wantSample ? 'sample' : fromCache ? 'cache' : 'api').catch((e) => {
    console.error(`\n수집 중단: ${hide(String(e?.message ?? e))}`);
    console.error('저장된 데이터는 바뀌지 않았어요 (어제 데이터 유지).');
    process.exit(e instanceof GateError ? 2 : 1);
  });
}
