// 마이홈·LH·청약홈 응답을 공통 형식으로 바꾸고, 같은 공고를 하나로 합친다 (순수 함수만)
import { extractRegion, SIDO_KEYS } from '../src/lib/region.ts';
import type { Housing, HousingKind, HousingSource, Period, Schedule } from '../src/lib/housing.ts';

export type Raw = Record<string, unknown>;

/** 출처별 보관 형식. keys: 이 공고를 가리키는 번호들, replaces: 이 공고가 대신하는(정정 전) 공고 번호 */
export interface Rec extends Housing {
  keys: string[];
  replaces: string[];
  /** 가장 최근 수집 응답에 들어 있었는지 */
  live: boolean;
  /** 날짜로 바꾸지 못한 원문 */
  badDates: string[];
  /** LH '정정공고중': 정정본이 따로 올라온 원래 공고 */
  beingCorrected?: boolean;
}

const str = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** 2026-12-18 / 20261218 / 2026.12.18 → 2026-12-18. 없는 날짜와 9999.12.31 같은 빈칸 채우기는 '' */
export function day(v: unknown, bad?: string[]): string {
  const s = str(v);
  if (!s || s === '~') return '';
  const m = s.match(/^(\d{4})[-.]?(\d{2})[-.]?(\d{2})(?!\d)/);
  if (m) {
    const iso = `${m[1]}-${m[2]}-${m[3]}`;
    const t = Date.parse(iso);
    if (+m[1] >= 2000 && +m[1] <= 2100 && Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === iso) return iso;
    if (m[1] === '9999') return '';
  }
  bad?.push(s.slice(0, 40));
  return '';
}

/** 유형 이름과 겹쳐서 따로 보여줄 필요가 없는 세부 유형 */
const PLAIN = new Set(['분양주택', '아파트', '민영', '국민', '공공임대', '무순위']);
const detail = (v: unknown) => (PLAIN.has(str(v)) ? '' : str(v));

const min = (a: string[]) => a.filter(Boolean).sort()[0] ?? '';
const max = (a: string[]) => a.filter(Boolean).sort().at(-1) ?? '';
const period = (start: string, end: string): Period | undefined => (start || end ? { ...(start && { start }), ...(end && { end }) } : undefined);

/** 빈 값은 빼서 저장한다 */
function clean(s: Schedule): Schedule {
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v && (!Array.isArray(v) || v.length))) as Schedule;
}

export function phone(v: unknown): string {
  const s = str(v);
  const d = s.replace(/[^\d]/g, '');
  if (!/^[\d\s().-]+$/.test(s)) return s;
  if (/^1\d{7}$/.test(d)) return `${d.slice(0, 4)}-${d.slice(4)}`;
  if (/^02\d{7,8}$/.test(d)) return `02-${d.slice(2, -4)}-${d.slice(-4)}`;
  if (/^0\d{9,10}$/.test(d)) return `${d.slice(0, 3)}-${d.slice(3, -4)}-${d.slice(-4)}`;
  return s;
}

const OFFICIAL = /^https:\/\/(www\.applyhome\.co\.kr|apply\.lh\.or\.kr|www\.myhome\.go\.kr)\//;
/** 공식 사이트 주소만 쓴다 */
const official = (v: unknown) => (OFFICIAL.test(str(v)) ? str(v) : '');

const CORRECT = /^\s*[[(<]?\s*정정\s*(공고)?\s*[\])>]?\s*/;
const cleanName = (n: string) => n.replace(CORRECT, '').trim() || n;

const region = (text: string, fallback = '') => {
  const r = extractRegion(text);
  if (r.sido) return r;
  return { sido: SIDO_KEYS.includes(fallback) ? fallback : '', sigungu: '' };
};
const uniqRegions = (rs: Array<{ sido: string; sigungu: string }>) => {
  const seen = new Map(rs.filter((r) => r.sido).map((r) => [`${r.sido} ${r.sigungu}`, r]));
  const list = [...seen.values()];
  // 시군구가 있는 줄이 있으면 같은 시도의 시도만 적힌 줄은 뺀다
  return list.filter((r) => r.sigungu || !list.some((x) => x.sido === r.sido && x.sigungu));
};

const panId = (url: unknown) => str(url).match(/[?&]panId=([\w-]+)/)?.[1] ?? '';

// ── 마이홈 (국토교통부 15108420) ─────────────────────────────
/** 공고 하나가 단지·지역마다 한 줄씩 온다 → 공고번호로 묶는다 */
export function fromMyhome(rows: Raw[], type: 'rent' | 'sale', today: string): Rec[] {
  const groups = new Map<string, Raw[]>();
  for (const r of rows) {
    const id = str(r.pblancId);
    if (id) groups.set(id, [...(groups.get(id) ?? []), r]);
  }
  const key = (id: string) => `myhome-${type === 'sale' ? 's' : ''}${id}`;
  return [...groups].map(([no, g]) => {
    const a = g[0];
    const bad: string[] = [];
    const pan = panId(a.url);
    const name = str(a.pblancNm);
    const end = max(g.map((r) => day(r.endDe, bad)));
    const winner = max(g.map((r) => day(r.przwnerPresnatnDe, bad)));
    const regions = uniqRegions(g.map((r) => region(`${str(r.brtcNm)} ${str(r.signguNm)}`)));
    const detailKind = detail(str(a.suplyTyNm) || a.houseTyNm);
    const units = g.reduce((n, r) => n + (Number(r.sumSuplyCo) || 0), 0);
    const notice = day(a.rcritPblancDe, bad);
    const corrected = /정정/.test(str(a.sttusNm)) || CORRECT.test(name);
    const url = official(a.pcUrl);
    const id = pan ? `lh-${pan}` : key(no);
    return {
      id,
      keys: [...new Set([id, key(no)])],
      replaces: str(a.beforePblancId) ? [key(str(a.beforePblancId))] : [],
      live: true,
      badDates: bad,
      source: 'myhome',
      name: cleanName(name),
      agency: str(a.suplyInsttNm) === 'LH' ? 'LH 한국토지주택공사' : str(a.suplyInsttNm),
      kind: type === 'rent' ? '공공임대' : /신혼희망타운/.test(name) ? '신혼희망타운' : '공공분양',
      detailKind,
      regions,
      sido: regions[0]?.sido ?? '',
      sigungu: regions.length === 1 ? regions[0].sigungu : '',
      address: g.length === 1 ? str(a.fullAdres) : '',
      ...(units > 0 ? { units } : {}),
      // 발표일이 접수 마감보다 늦지 않으면 선착순·상시 모집에 형식상 채운 값이다
      schedule: clean({ notice, start: min(g.map((r) => day(r.beginDe, bad))), end, winner: winner > end ? winner : '' }),
      url,
      links: url ? [{ source: 'myhome', url }] : [],
      contact: phone(a.refrnc),
      corrected,
      updatedAt: { ...(corrected && notice ? { original: notice } : {}), collected: today },
    } satisfies Rec;
  });
}

// ── LH (15058530 목록, 15057999 상세) ─────────────────────────
export const LH_TYPES = ['05', '06', '13', '39']; // 분양주택, 임대주택, 주거복지, 신혼희망타운 (토지·상가는 받지 않는다)

export function fromLh(rows: Raw[], details: Record<string, Schedule & { address?: string; badDates?: string[] }>, today: string): Rec[] {
  return rows
    .filter((r) => LH_TYPES.includes(str(r.UPP_AIS_TP_CD)) && !/어린이집/.test(str(r.AIS_TP_CD_NM)) && str(r.PAN_ID))
    .map((r) => {
      const bad: string[] = [];
      const pan = str(r.PAN_ID);
      const id = `lh-${pan}`;
      const raw = str(r.PAN_NM);
      const type = str(r.AIS_TP_CD_NM);
      const upp = str(r.UPP_AIS_TP_CD);
      const kind: HousingKind = type.startsWith('공공분양(신혼희망)') ? '신혼희망타운' : upp === '05' ? (/신혼희망타운/.test(raw) ? '신혼희망타운' : '공공분양') : '공공임대';
      const listEnd = day(r.CLSG_DT, bad);
      const notice = day(r.PAN_NT_ST_DT, bad);
      const { address, badDates, ...d } = details[pan] ?? {};
      // 목록과 상세의 마감일이 다르면 이른 쪽 (늦게 안내해서 놓치는 것보다 낫다)
      const end = min([d.end ?? '', listEnd]);
      const corrected = CORRECT.test(raw);
      const regions = uniqRegions([region(str(r.CNP_CD_NM))]);
      const url = official(r.DTL_URL);
      return {
        id,
        keys: [id],
        replaces: [],
        live: true,
        badDates: [...bad, ...(badDates ?? [])],
        ...(str(r.PAN_SS) === '정정공고중' ? { beingCorrected: true } : {}),
        source: 'lh',
        name: cleanName(raw),
        agency: 'LH 한국토지주택공사',
        kind,
        detailKind: detail(type),
        regions,
        sido: regions[0]?.sido ?? '',
        sigungu: '',
        address: address ?? '',
        schedule: clean({ ...d, notice, end, winner: d.winner && d.winner > end ? d.winner : '' }),
        url,
        links: url ? [{ source: 'lh', url }] : [],
        contact: 'LH 콜센터 1600-1004',
        corrected,
        updatedAt: { ...(corrected && notice ? { original: notice } : {}), collected: today },
      } satisfies Rec;
    });
}

/** LH 상세 응답(dsSplScdl, dsSbd)에서 일정·주소. 모양이 두 가지다: 단지별 줄 / 공급 대상별(특별공급·순위) 줄 */
export function parseLhDetail(body: unknown): Schedule & { address?: string; badDates?: string[] } {
  const all: Raw = {};
  for (const o of Array.isArray(body) ? body : []) if (o && typeof o === 'object') Object.assign(all, o);
  const rows = (Array.isArray(all.dsSplScdl) ? all.dsSplScdl : []) as Raw[];
  const bad: string[] = [];
  const lines = rows.map((r) => {
    // 실제 접수 시각(ACP_DTTM)이 있으면 그것을, 없으면 접수 기간 칸을 쓴다
    const [s, e] = str(r.ACP_DTTM).split('~').map((x) => day(x, bad));
    return {
      name: str(r.SBD_LGO_NM),
      group: str(r.HS_SBSC_ACP_TRG_CD_NM),
      start: s || day(r.SBSC_ACP_ST_DT, bad),
      end: e || day(r.SBSC_ACP_CLSG_DT, bad),
      winner: day(r.PZWR_ANC_DT, bad),
      ds: day(r.PPR_ACP_ST_DT, bad) || day(r.PZWR_PPR_SBM_ST_DT, bad),
      de: day(r.PPR_ACP_CLSG_DT, bad) || day(r.PZWR_PPR_SBM_ED_DT, bad),
      cs: day(r.CTRT_ST_DT, bad),
      ce: day(r.CTRT_ED_DT, bad),
    };
  });
  const span = (f: (l: (typeof lines)[number]) => boolean) => {
    const x = lines.filter(f);
    return period(min(x.map((l) => l.start)), max(x.map((l) => l.end)));
  };
  const differs = (k: 'start' | 'end' | 'winner') => new Set(lines.map((l) => l[k])).size > 1;
  const named = lines.length > 1 && lines.every((l) => l.name);
  const parts =
    named && (differs('start') || differs('end') || differs('winner'))
      ? [...new Map(lines.map((l) => [`${l.name}|${l.start}|${l.end}|${l.winner}`, { name: l.name, ...(l.start && { start: l.start }), ...(l.end && { end: l.end }), ...(l.winner && { winner: l.winner }) }])).values()]
      : [];
  const same = (k: 'winner') => (differs(k) && parts.length ? '' : max(lines.map((l) => l[k])));
  const sbd = (Array.isArray(all.dsSbd) ? all.dsSbd : []) as Raw[];
  const address = sbd.length === 1 ? str(`${str(sbd[0].LGDN_ADR) || str(sbd[0].LCT_ARA_ADR)} ${str(sbd[0].LGDN_DTL_ADR) || str(sbd[0].LCT_ARA_DTL_ADR)}`) : '';
  return {
    ...clean({
      start: min(lines.map((l) => l.start)),
      end: max(lines.map((l) => l.end)),
      special: span((l) => /특별|기관추천/.test(l.group)),
      rank1: span((l) => /1\s*순위/.test(l.group)),
      rank2: span((l) => /2\s*순위/.test(l.group)),
      winner: same('winner'),
      docs: parts.length ? undefined : period(min(lines.map((l) => l.ds)), max(lines.map((l) => l.de))),
      contract: parts.length ? undefined : period(min(lines.map((l) => l.cs)), max(lines.map((l) => l.ce))),
      parts,
    }),
    ...(address ? { address } : {}),
    ...(bad.length ? { badDates: bad } : {}),
  };
}

// ── 청약홈 (한국부동산원 15098547) ─────────────────────────────
export type ApplyOp = 'APT' | 'Remndr' | 'OPT' | 'UrbtyOfctl' | 'PblPvtRent';

export function fromApplyhome(rows: Raw[], op: ApplyOp, today: string): Rec[] {
  return rows
    .filter((r) => str(r.PBLANC_NO))
    .map((r) => {
      const bad: string[] = [];
      const d = (k: string) => day(r[k], bad);
      const id = `apt-${str(r.PBLANC_NO)}`;
      const name = str(r.HOUSE_NM);
      const start = d('RCEPT_BGNDE') || d('SUBSCRPT_RCEPT_BGNDE');
      const end = d('RCEPT_ENDDE') || d('SUBSCRPT_RCEPT_ENDDE');
      const winner = d('PRZWNER_PRESNATN_DE');
      const rank = (n: 1 | 2) => period(min(['CRSPAREA', 'ETC_GG', 'ETC_AREA'].map((x) => d(`GNRL_RNK${n}_${x}_RCPTDE`))), max(['CRSPAREA', 'ETC_GG', 'ETC_AREA'].map((x) => d(`GNRL_RNK${n}_${x}_ENDDE`))));
      const kind: HousingKind =
        op === 'APT'
          ? str(r.HOUSE_SECD) === '10' || /신혼희망타운/.test(name)
            ? '신혼희망타운'
            : str(r.HOUSE_DTL_SECD) === '03'
              ? '공공분양'
              : '민간분양'
          : op === 'UrbtyOfctl'
            ? '오피스텔 등'
            : op === 'PblPvtRent'
              ? '민간임대'
              : '무순위·잔여';
      const address = str(r.HSSPLY_ADRES);
      const regions = uniqRegions([region(address, str(r.SUBSCRPT_AREA_CODE_NM))]);
      const url = official(r.PBLANC_URL);
      const units = Number(r.TOT_SUPLY_HSHLDCO) || 0;
      const corps = str(r.BSNS_MBY_NM).split(/\s*,\s*/).filter(Boolean);
      return {
        id,
        keys: [id],
        replaces: [],
        live: true,
        badDates: bad,
        source: 'applyhome',
        name,
        agency: corps.length > 1 ? `${corps[0]} 외 ${corps.length - 1}곳` : (corps[0] ?? ''),
        kind,
        detailKind: detail(str(r.HOUSE_DTL_SECD_NM) || str(r.HOUSE_DETAIL_SECD_NM) || r.HOUSE_SECD_NM),
        regions,
        sido: regions[0]?.sido ?? '',
        sigungu: regions[0]?.sigungu ?? '',
        address,
        ...(units > 0 ? { units } : {}),
        schedule: clean({
          notice: d('RCRIT_PBLANC_DE'),
          start,
          end,
          special: period(d('SPSPLY_RCEPT_BGNDE'), d('SPSPLY_RCEPT_ENDDE')),
          ...(op === 'APT' ? { rank1: rank(1), rank2: rank(2) } : {}),
          winner: winner >= end ? winner : '',
          contract: period(d('CNTRCT_CNCLS_BGNDE'), d('CNTRCT_CNCLS_ENDDE')),
        }),
        url,
        links: url ? [{ source: 'applyhome', url }] : [],
        contact: phone(r.MDHS_TELNO),
        corrected: false,
        updatedAt: { collected: today },
      } satisfies Rec;
    });
}

// ── 합치기 ────────────────────────────────────────────────────
/** 이름 비교용: 띄어쓰기·기호·"입주자모집공고" 같은 흔한 말을 뺀다. 잔여세대·추가·예비·숫자·블록은 남겨 다른 공고를 구분한다 */
export function nameKey(name: string): string {
  return cleanName(name)
    .replace(/본청약|입주자|모집|공고문?|지구|공공분양주택|공공분양|신혼희망타운|주택/g, '')
    .replace(/블[록럭]/g, 'BL')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toUpperCase();
}

const gap = (a?: string, b?: string) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / 86400e3 : Infinity);
const overlaps = (a: Schedule, b: Schedule) => !!(a.start && a.end && b.start && b.end && a.start <= b.end && b.start <= a.end);

/** LH 정정공고와 원래 공고, 청약홈과 LH 의 같은 공고를 찾아 번호를 잇는다 */
function link(all: Rec[], join: (a: string, b: string) => void, replaced: Set<string>) {
  const lh = all.filter((r) => r.source === 'lh');
  const byName = new Map<string, Rec[]>();
  for (const r of lh) byName.set(nameKey(r.name), [...(byName.get(nameKey(r.name)) ?? []), r]);
  for (const c of lh.filter((r) => r.corrected)) {
    for (const o of byName.get(nameKey(c.name)) ?? []) {
      if (o === c || (o.schedule.notice ?? '') > (c.schedule.notice ?? '') || o.sido !== c.sido) continue;
      // 같은 날 올라온 정정본끼리는 번호가 큰 쪽을 새 것으로 본다
      if (o.corrected && o.schedule.notice === c.schedule.notice && o.id > c.id) continue;
      if (o.beingCorrected || gap(o.schedule.end, c.schedule.end) <= 14) {
        join(c.id, o.id);
        replaced.add(o.id);
      }
    }
  }
  for (const a of all.filter((r) => r.source === 'applyhome' && /한국토지주택공사/.test(r.agency))) {
    for (const l of byName.get(nameKey(a.name)) ?? []) {
      const region = !l.sido || !a.sido || l.sido === a.sido;
      if (region && l.kind !== '공공임대' && (gap(a.schedule.end, l.schedule.end) <= 14 || overlaps(a.schedule, l.schedule))) join(a.id, l.id);
    }
  }
}

/**
 * 세 출처를 하나로. 번호(공고번호·panId)가 같거나, 정정 관계이거나, 이름·지역·접수 시기가 같으면 같은 공고다.
 * prevIds: 지난번에 쓴 id. 정정공고로 번호가 바뀌어도 주소와 찜이 끊기지 않게 같은 id 를 이어 쓴다.
 */
export function mergeHousing(all: Rec[], prevIds: Set<string>): Housing[] {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let p = parent.get(x) ?? x;
    while (p !== (parent.get(p) ?? p)) p = parent.get(p)!;
    return p;
  };
  const join = (a: string, b: string) => void parent.set(find(a), find(b));
  const replaced = new Set<string>();
  for (const r of all) {
    for (const k of r.keys) join(r.keys[0], k);
    for (const k of r.replaces) (join(r.keys[0], k), replaced.add(k));
  }
  link(all, join, replaced);

  const groups = new Map<string, Rec[]>();
  for (const r of all) groups.set(find(r.keys[0]), [...(groups.get(find(r.keys[0])) ?? []), r]);

  const out: Housing[] = [];
  for (const g of groups.values()) {
    const current = g.filter((r) => !r.keys.some((k) => replaced.has(k)));
    // 정정 관계가 꼬였으면 가장 최근 공고를 쓴다
    const newest = (rs: Rec[]) => [...rs].sort((a, b) => (b.schedule.notice ?? '').localeCompare(a.schedule.notice ?? ''))[0];
    const from = (s: HousingSource) => newest((current.length ? current : g).filter((r) => r.source === s)) as Rec | undefined;
    const [l, a, m] = [from('lh'), from('applyhome'), from('myhome')];
    const main = l ?? a ?? m;
    if (!main) continue;
    // 일정은 청약홈 → LH → 마이홈 순으로 믿되, 정정공고가 있으면 그쪽이 먼저다 (청약홈은 정정 전 날짜가 남아 있는 일이 있다)
    const srcs = [a, l, m].filter((x): x is Rec => !!x).sort((x, y) => Number(y.corrected) - Number(x.corrected));
    const pick = <K extends keyof Schedule>(k: K) => srcs.map((s) => s.schedule[k]).find((v) => v !== undefined);
    const schedule = clean({
      notice: main.schedule.notice ?? pick('notice'),
      start: pick('start'),
      end: pick('end'),
      special: pick('special'),
      rank1: pick('rank1'),
      rank2: pick('rank2'),
      docs: pick('docs'),
      winner: l?.schedule.parts ? undefined : pick('winner'),
      contract: pick('contract'),
      parts: pick('parts'),
    });
    const mismatch = (['start', 'end', 'winner'] as const).some((k) => new Set(srcs.map((s) => s.schedule[k]).filter(Boolean)).size > 1);
    const regions = [m, a, l].find((x) => x?.regions.some((r) => r.sigungu))?.regions ?? [m, l, a].find((x) => x?.regions.length)?.regions ?? [];
    const ids = [...new Set(g.flatMap((r) => r.keys))];
    const oldest = [...g].sort((x, y) => (x.schedule.notice ?? '').localeCompare(y.schedule.notice ?? '') || x.id.localeCompare(y.id))[0];
    const id = ids.filter((x) => prevIds.has(x)).sort()[0] ?? (g.length === 1 ? main.id : oldest.id);
    const corrected = srcs.some((s) => s.corrected);
    out.push({
      id,
      source: main.source,
      name: main.name,
      agency: main.agency || (m?.agency ?? ''),
      kind: a?.kind ?? main.kind,
      detailKind: main.detailKind,
      regions,
      sido: regions[0]?.sido ?? '',
      sigungu: regions.length === 1 ? regions[0].sigungu : '',
      address: srcs.map((s) => s.address).find(Boolean) ?? '',
      ...((a?.units ?? m?.units) ? { units: a?.units ?? m?.units } : {}),
      schedule,
      url: main.url || srcs.map((s) => s.url).find(Boolean) || '',
      links: [l, a, m].flatMap((s) => s?.links ?? []),
      contact: a?.contact || m?.contact || l?.contact || '',
      corrected,
      updatedAt: {
        ...(corrected ? { original: max(srcs.map((s) => s.updatedAt.original ?? '')) } : {}),
        collected: max(srcs.map((s) => s.updatedAt.collected)),
      },
      ...(mismatch ? { mismatch } : {}),
    });
  }
  // 번호가 겹치면 주소가 충돌한다: 먼저 나온 것만
  return [...new Map(out.reverse().map((h) => [h.id, h])).values()].reverse();
}
