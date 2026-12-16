// 신청 링크(온라인신청사이트URL) 점검 → data/links.json
//
// 판정
//   ok        2xx·3xx 로 열림
//   broken    확실히 깨짐: 404·410, 도메인 없음(DNS), 주소 형식 오류
//   uncertain 판단 보류: 시간 초과, 403(봇 차단), 5xx, 연결 거부, 인증서 오류 등
//             (GitHub 서버는 해외라 국내 기관 사이트가 막는 경우가 많아 깨짐으로 세지 않는다)
//
// 이 단계가 실패해도 배포는 멈추지 않는다 (리포트에 숫자만 남김).
import { readFile, writeFile } from 'node:fs/promises';
import { DATA_DIR } from './data-io.ts';
import type { Service } from '../src/lib/types.ts';

const TIMEOUT_MS = 12_000;
const CONCURRENCY = 16; // GitHub 실행 서버에서 40개로 올리면 전부 시간 초과가 났다 (2026-12-15)
const BUDGET_MS = 7 * 60_000; // 전체 6분을 넘기면 남은 건 uncertain 으로
const UA = 'Mozilla/5.0 (compatible; ttokttok-link-check/1.0)';

export type LinkResult = { url: string; status: 'ok' | 'broken' | 'uncertain'; code: string; ids: string[]; names: string[] };

export async function probe(url: string): Promise<{ status: LinkResult['status']; code: string }> {
  let u: URL;
  try {
    u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return { status: 'broken', code: 'BAD_URL' };
  } catch {
    return { status: 'broken', code: 'BAD_URL' };
  }
  for (const method of ['HEAD', 'GET'] as const) {
    try {
      const res = await fetch(u, { method, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'user-agent': UA } });
      res.body?.cancel().catch(() => {});
      if (res.status < 400) return { status: 'ok', code: String(res.status) };
      // HEAD 를 거절하는 서버가 많아 GET 으로 한 번 더
      if (method === 'HEAD' && [400, 403, 404, 405, 500, 501].includes(res.status)) continue;
      if (res.status === 404 || res.status === 410) return { status: 'broken', code: String(res.status) };
      return { status: 'uncertain', code: String(res.status) };
    } catch (e) {
      const c = (e as { cause?: { code?: string } })?.cause?.code ?? (e as Error)?.name ?? 'ERR';
      if (c === 'ENOTFOUND') return { status: 'broken', code: 'DNS' };
      if (method === 'HEAD' && c !== 'TimeoutError') continue;
      return { status: 'uncertain', code: c };
    }
  }
  return { status: 'uncertain', code: 'ERR' };
}

export async function checkLinks(services: Service[]) {
  const started = Date.now();
  const byUrl = new Map<string, Service[]>();
  for (const s of services) if (s.applyUrl) byUrl.set(s.applyUrl, [...(byUrl.get(s.applyUrl) ?? []), s]);
  const urls = [...byUrl.keys()];
  const results: LinkResult[] = [];
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const url = urls[next++];
      const r = Date.now() - started > BUDGET_MS ? { status: 'uncertain' as const, code: 'SKIPPED' } : await probe(url);
      const svc = byUrl.get(url)!;
      results.push({ url, ...r, ids: svc.map((s) => s.id), names: svc.map((s) => s.name) });
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  const count = (st: LinkResult['status']) => results.filter((r) => r.status === st).length;
  const items = (st: LinkResult['status']) => results.filter((r) => r.status === st).reduce((n, r) => n + r.ids.length, 0);
  return {
    checkedAt: new Date().toISOString(),
    durationSec: Math.round((Date.now() - started) / 1000),
    urls: urls.length,
    ok: count('ok'),
    broken: count('broken'),
    uncertain: count('uncertain'),
    brokenItems: items('broken'),
    uncertainItems: items('uncertain'),
    reasons: results.filter((r) => r.status !== 'ok').reduce<Record<string, number>>((m, r) => ((m[r.code] = (m[r.code] ?? 0) + 1), m), {}),
    results: results.filter((r) => r.status !== 'ok').sort((a, b) => a.url.localeCompare(b.url)),
  };
}

const isMain = process.argv[1]?.endsWith('check-links.ts');
if (isMain) {
  const services = JSON.parse(await readFile(new URL('services.json', DATA_DIR), 'utf8')) as Service[];
  const out = await checkLinks(services);
  await writeFile(new URL('links.json', DATA_DIR), JSON.stringify(out, null, 2));
  console.log(
    `신청 링크 ${out.urls}개 점검 (${out.durationSec}초): 정상 ${out.ok} · 깨짐 ${out.broken}(${out.brokenItems}건) · 판단 보류 ${out.uncertain}(${out.uncertainItems}건)`,
  );
  console.log(`  원인별: ${JSON.stringify(out.reasons)}`);
  process.exit(0); // 응답 없는 서버와의 연결이 남아 프로세스가 1분 넘게 안 끝나는 것을 막는다
}
