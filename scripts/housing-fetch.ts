// 청약·공공주택 공고 수집 → data/housing.json, data/housing-meta.json, data/housing-raw.json(출처별 보관)
//
//   npm run housing:fetch
//
// - 지원금 수집(fetch.ts)과 완전히 따로 돈다. 여기서 실패해도 지원금 수집·배포는 계속된다.
// - 출처(마이홈·LH·청약홈)마다 따로 품질을 확인한다. 이상하면 그 출처만 어제 데이터를 그대로 두고 실패로 끝낸다(알림).
// - API 키는 어디에도 출력하지 않는다. 오류 메시지에서도 가린다.
import { readFile, writeFile, mkdir, rename, appendFile } from 'node:fs/promises';
import { todayKST, daysLeft } from '../src/lib/deadline.ts';
import type { Housing, HousingMeta, HousingSource, Schedule } from '../src/lib/housing.ts';
import { fromMyhome, fromLh, fromApplyhome, parseLhDetail, mergeHousing, LH_TYPES, type ApplyOp, type Raw, type Rec } from './housing-normalize.ts';

const KEY = (process.env.DATA_GO_KR_KEY || '').trim();
const DATA_DIR = new URL('../data/', import.meta.url);
const MAX_DROP = Number(process.env.HOUSING_MAX_DROP ?? 0.5); // 전날 대비 감소 허용 비율
const KEEP_DAYS = 365; // 접수 마감 뒤 보관 기간
const SOURCES: HousingSource[] = ['myhome', 'lh', 'applyhome'];

export type LhDetail = Schedule & { address?: string; badDates?: string[] };
export interface Store {
  recs: Record<HousingSource, Rec[]>;
  /** LH 상세 (공고ID → 받은 시각, 목록 줄의 내용, 일정) */
  lhDetail: Record<string, { at: string; sig: string; d: LhDetail }>;
}
export interface Api {
  myhome(type: 'rent' | 'sale'): Promise<Raw[]>;
  lhList(from: string, to: string): Promise<Raw[]>;
  lhDetail(row: Raw): Promise<unknown>;
  applyhome(op: ApplyOp, from: string): Promise<Raw[]>;
}

class GateError extends Error {}

const forms = KEY ? [...new Set([KEY, encodeURIComponent(KEY), safeDecode(KEY)])].filter(Boolean) : [];
function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
const hide = (s: string) => forms.reduce((t, k) => t.split(k).join('***'), s).replace(/serviceKey=[^&\s"']+/gi, 'serviceKey=***');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 86400e3).toISOString().slice(0, 10);
const ymd = (d: string) => d.replace(/-/g, '');

// ── 실제 API ─────────────────────────────────────────────────
let calls = 0;
async function getJson(url: string, tries = 4): Promise<any> {
  const key = KEY.includes('%') ? KEY : encodeURIComponent(KEY);
  let last = '';
  for (let i = 1; i <= tries; i++) {
    calls++;
    try {
      const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}serviceKey=${key}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(60_000) });
      const text = await res.text();
      const msg = text.match(/"?(?:returnAuthMsg|errMsg|msg)"?\s*[>:]\s*"?([^"<]+)/)?.[1] ?? '';
      if (res.status === 401 || res.status === 403) throw new GateError(`인증 실패(HTTP ${res.status} ${msg}). 활용신청 승인이나 키를 확인하세요.`);
      if (res.status === 429 || /LIMITED_NUMBER_OF_SERVICE_REQUESTS/.test(text)) throw new GateError('하루 호출 한도를 넘었어요.');
      if (!res.ok) throw new Error(`HTTP ${res.status} ${msg}`);
      try {
        return JSON.parse(text);
      } catch {
        throw new Error(`JSON 아님 ${msg || text.slice(0, 80)}`);
      }
    } catch (e) {
      // 'fetch failed' 만으로는 원인을 알 수 없어서 연결 오류 코드(시간 초과·거절 등)를 같이 남긴다
      const code = (e as { cause?: { code?: string } })?.cause?.code ?? ((e as Error)?.name === 'TimeoutError' ? '60초 응답 없음' : '');
      last = hide(String((e as Error).message ?? e)) + (code ? ` (${code})` : '');
      if (e instanceof GateError) throw new GateError(last);
      if (i < tries) await sleep(1500 * 2 ** (i - 1));
    }
  }
  throw new Error(last);
}

/** 모든 쪽을 받는다. total 보다 1% 넘게 모자라면 실패 */
async function pages(get: (page: number) => Promise<{ rows: Raw[]; total: number }>, what: string): Promise<Raw[]> {
  const out: Raw[] = [];
  for (let p = 1; p <= 50; p++) {
    const { rows, total } = await get(p);
    if (!Number.isFinite(total)) throw new GateError(`${what}: 전체 건수가 없어요. 응답 형식이 바뀌었을 수 있어요.`);
    out.push(...rows);
    if (out.length >= total || !rows.length) {
      if (out.length < total * 0.99) throw new GateError(`${what}: ${total}건 중 ${out.length}건만 받았어요.`);
      return out;
    }
  }
  throw new GateError(`${what}: 쪽수가 너무 많아요.`);
}

export const liveApi: Api = {
  myhome: (type) =>
    pages(async (p) => {
      const b = (await getJson(`https://apis.data.go.kr/1613000/HWSPR02/${type === 'rent' ? 'rsdtRcritNtcList' : 'ltRsdtRcritNtcList'}?numOfRows=1000&pageNo=${p}`))?.response;
      if (b?.header?.resultCode !== '00') throw new GateError(`마이홈 응답 오류: ${String(b?.header?.resultMsg ?? '형식 변경').slice(0, 80)}`);
      const item = b.body?.item ?? [];
      return { rows: Array.isArray(item) ? item : [item], total: Number(b.body?.totalCount) };
    }, `마이홈 ${type}`),
  lhList: async (from, to) => {
    const out: Raw[] = [];
    for (const c of LH_TYPES)
      out.push(
        ...(await pages(async (p) => {
          const b = await getJson(`https://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1?PG_SZ=1000&PAGE=${p}&PAN_ST_DT=${ymd(from)}&PAN_ED_DT=${ymd(to)}&UPP_AIS_TP_CD=${c}`);
          const o = Object.assign({}, ...(Array.isArray(b) ? b : []));
          if (!Array.isArray(o.dsList)) throw new GateError('LH 목록 응답 형식이 바뀌었어요.');
          return { rows: o.dsList, total: o.dsList.length ? Number(o.dsList[0].ALL_CNT) : 0 };
        }, `LH 목록 ${c}`)),
      );
    return out;
  },
  lhDetail: (r) =>
    getJson(
      `https://apis.data.go.kr/B552555/lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1?${new URLSearchParams(Object.fromEntries(['PAN_ID', 'SPL_INF_TP_CD', 'CCR_CNNT_SYS_DS_CD', 'UPP_AIS_TP_CD', 'AIS_TP_CD'].map((k) => [k, String(r[k] ?? '')])))}`,
      2,
    ),
  applyhome: (op, from) =>
    pages(async (p) => {
      // 이 두 가지만 날짜가 20261218 모양이라, 조건도 같은 모양으로 보내야 맞게 걸러진다
      const since = op === 'OPT' || op === 'PblPvtRent' ? ymd(from) : from;
      const b = await getJson(`https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/get${op}LttotPblancDetail?page=${p}&perPage=1000&${encodeURIComponent('cond[RCRIT_PBLANC_DE::GTE]')}=${since}`);
      if (!Array.isArray(b?.data)) throw new GateError(`청약홈 ${op} 응답 형식이 바뀌었어요.`);
      return { rows: b.data, total: Number(b.matchCount) };
    }, `청약홈 ${op}`),
};

// ── 품질 관문 ────────────────────────────────────────────────
const open = (r: Rec, today: string) => !r.schedule.end || r.schedule.end >= today;

/** 0건, 필수 항목 누락, 급감이면 GateError. 마감돼서 자연히 빠진 공고는 급감으로 세지 않는다 (연말에 한꺼번에 끝나는 공고가 많다) */
export function gate(what: string, now: Rec[], prev: Rec[], today: string, maxDrop = MAX_DROP) {
  if (!now.length) throw new GateError(`${what}: 공고가 0건이에요.`);
  const good = now.filter((r) => r.id && r.name && r.schedule.end && r.url && r.schedule.notice).length;
  if (good < now.length * 0.9) throw new GateError(`${what}: 이름·공고일·접수 마감·원문 주소가 빠진 공고가 많아요 (${now.length}건 중 ${now.length - good}건). 응답 항목이 바뀌었는지 확인하세요.`);
  const before = prev.filter((r) => r.live && open(r, today)).length;
  const after = now.filter((r) => open(r, today)).length;
  if (before >= 10 && after < before * (1 - maxDrop)) throw new GateError(`${what}: 진행 중인 공고가 ${before}건에서 ${after}건으로 크게 줄었어요.`);
}

/** 새로 받은 것 + 응답에서 빠진 지난 공고(접수 마감 뒤 1년). 마감 전에 사라진 공고는 취소·교체로 보고 버린다 */
export function retain(now: Rec[], prev: Rec[], today: string): Rec[] {
  const ids = new Set(now.map((r) => r.id));
  const old = prev.filter((r) => !ids.has(r.id) && r.schedule.end && r.schedule.end < today && daysLeft(r.schedule.end, today) >= -KEEP_DAYS);
  return [...now, ...old.map((r) => ({ ...r, live: false }))];
}

async function updateLhDetails(rows: Raw[], store: Store, api: Api, now: Date): Promise<string> {
  const cache = store.lhDetail;
  const need = rows.filter((r) => {
    const c = cache[String(r.PAN_ID)];
    return !c || c.sig !== sig(r) || now.getTime() - Date.parse(c.at) > 20 * 3600e3;
  });
  let failed = 0;
  let i = 0;
  const until = Date.now() + 4 * 60e3; // LH 서버가 느려도 수집 전체가 시간 제한에 걸리지 않게
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (i < need.length) {
        const r = need[i++];
        if (Date.now() > until) {
          failed++;
          continue;
        }
        try {
          cache[String(r.PAN_ID)] = { at: now.toISOString(), sig: sig(r), d: parseLhDetail(await api.lhDetail(r)) };
        } catch {
          failed++; // 예전 상세가 있으면 그대로 쓰고, 없으면 일정이 빈칸(원문 확인)으로 나온다
        }
      }
    }),
  );
  const ids = new Set(rows.map((r) => String(r.PAN_ID)));
  for (const k of Object.keys(cache)) if (!ids.has(k)) delete cache[k];
  if (need.length >= 5 && failed > need.length / 2) throw new GateError(`LH 상세 ${need.length}건 중 ${failed}건을 받지 못했어요.`);
  return `상세 ${need.length}건${failed ? ` (실패 ${failed})` : ''}`;
}
const sig = (r: Raw) => [r.PAN_NM, r.PAN_SS, r.CLSG_DT, r.PAN_NT_ST_DT].join('|');

export const emptyStore = (): Store => ({ recs: { myhome: [], lh: [], applyhome: [] }, lhDetail: {} });

/** 한 번 수집. 파일을 쓰지 않고 결과만 돌려준다 */
export async function collect(api: Api, prev: { store: Store; housing: Housing[]; meta: HousingMeta | null }, now = new Date(), log: (s: string) => void = console.log) {
  const today = todayKST(now);
  const store: Store = structuredClone(prev.store);
  const sources = {} as HousingMeta['sources'];
  const run: Record<HousingSource, () => Promise<Rec[]>> = {
    myhome: async () => [...fromMyhome(await api.myhome('rent'), 'rent', today), ...fromMyhome(await api.myhome('sale'), 'sale', today)],
    lh: async () => {
      const rows = (await api.lhList(addDays(today, -365), today)).filter((r) => String(r.CLSG_DT ?? '').replace(/\D/g, '') >= ymd(today) || !r.CLSG_DT);
      if (rows.length) log(`  LH ${await updateLhDetails(rows, store, api, now)}`);
      return fromLh(rows, Object.fromEntries(Object.entries(store.lhDetail).map(([k, v]) => [k, v.d])), today);
    },
    applyhome: async () => {
      const out: Rec[] = [];
      for (const op of ['APT', 'Remndr', 'OPT', 'UrbtyOfctl', 'PblPvtRent'] as ApplyOp[]) out.push(...fromApplyhome(await api.applyhome(op, addDays(today, -180)), op, today));
      return out;
    },
  };
  const errors: string[] = [];
  for (const s of SOURCES) {
    const before = prev.meta?.sources?.[s];
    try {
      const recs = [...new Map((await run[s]()).map((r) => [r.keys.join(), r])).values()];
      gate(s, recs, prev.store.recs[s], today);
      store.recs[s] = retain(recs, prev.store.recs[s], today);
      sources[s] = { ok: true, fetchedAt: now.toISOString(), count: recs.length };
      log(`  ${s}: ${recs.length}건`);
    } catch (e) {
      const error = hide(String((e as Error).message ?? e)).slice(0, 300);
      errors.push(`${s}: ${error}`);
      store.recs[s] = prev.store.recs[s];
      sources[s] = { ok: false, ...(before?.fetchedAt ? { fetchedAt: before.fetchedAt } : {}), count: store.recs[s].length, error };
    }
  }
  const housing = mergeHousing(SOURCES.flatMap((s) => store.recs[s]), new Set(prev.housing.map((h) => h.id))).sort((a, b) => (b.schedule.notice ?? '').localeCompare(a.schedule.notice ?? '') || a.id.localeCompare(b.id));
  const hist = (prev.meta?.history ?? []).filter((h) => h.date !== today);
  const d = prev.meta?.history?.find((h) => h.date === today) ?? { date: today, ok: 0, fail: 0, count: 0, errors: [] };
  const good = !errors.length;
  const meta: HousingMeta = {
    fetchedAt: now.toISOString(),
    dataDate: today,
    count: housing.length,
    sources,
    ...(prev.meta?.check ? { check: prev.meta.check } : {}),
    history: [...hist, { date: today, ok: d.ok + +good, fail: d.fail + +!good, count: housing.length, errors: [...d.errors, ...errors].slice(-6), last: good }].slice(-60),
  };
  return { store, housing, meta, errors };
}

// ── 파일 ─────────────────────────────────────────────────────
async function load<T>(name: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(new URL(name, DATA_DIR), 'utf8')) as T;
  } catch {
    return fallback;
  }
}
async function save(name: string, v: unknown) {
  await writeFile(new URL(`${name}.tmp`, DATA_DIR), JSON.stringify(v));
  await rename(new URL(`${name}.tmp`, DATA_DIR), new URL(name, DATA_DIR));
}

if (process.argv[1]?.endsWith('housing-fetch.ts')) {
  if (!KEY) {
    console.error('DATA_GO_KR_KEY 가 없어요. .env 를 확인하세요.');
    process.exit(1);
  }
  try {
    const started = Date.now();
    const raw = await load<Partial<Store>>('housing-raw.json', {});
    const store: Store = { recs: { ...emptyStore().recs, ...raw.recs }, lhDetail: raw.lhDetail ?? {} };
    const prev = { store, housing: await load<Housing[]>('housing.json', []), meta: await load<HousingMeta | null>('housing-meta.json', null) };
    console.log('청약·공공주택 수집 중…');
    const r = await collect(liveApi, prev);
    await mkdir(DATA_DIR, { recursive: true });
    if (r.housing.length) {
      await save('housing-raw.json', r.store);
      await save('housing.json', r.housing);
    }
    await save('housing-meta.json', r.meta);
    const line = `청약 ${r.housing.length}건 (API ${calls}회, ${Math.round((Date.now() - started) / 1000)}초)`;
    console.log(line);
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `\n**${line}**${r.errors.length ? `\n\n수집 실패: ${r.errors.join(' / ')}` : ''}\n`);
    if (r.errors.length) {
      console.error(`청약 수집 실패: ${r.errors.join(' / ')}`);
      process.exit(2);
    }
  } catch (e) {
    console.error(`청약 수집 실패: ${hide(String((e as Error)?.message ?? e))}`);
    process.exit(1);
  }
}
