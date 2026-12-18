// 청약 데이터 점검: 날짜 변환 실패율, 깨진 링크 비율, 연속 성공일 (공개 전 확인용, docs/housing-apply.md)
//
//   npm run housing:check              전부
//   npm run housing:check -- --no-links  링크 확인 빼고
import { appendFile, readFile, rename, writeFile } from 'node:fs/promises';
import { todayKST } from '../src/lib/deadline.ts';
import { housingStatus, successStreak, type Housing, type HousingMeta } from '../src/lib/housing.ts';
import { housingOn } from '../src/lib/features.ts';
import { probe } from './check-links.ts';
import type { Store } from './housing-fetch.ts';

const DATA = new URL('../data/', import.meta.url);
const read = async <T>(f: string) => JSON.parse(await readFile(new URL(f, DATA), 'utf8')) as T;

/** 지금 응답에 있는 공고 중 접수 시작·마감·공고일을 읽지 못한 비율 */
export function dateFailRate(store: Pick<Store, 'recs'>) {
  const live = Object.values(store.recs).flat().filter((r) => r.live);
  const bad = live.filter((r) => r.badDates.length || !r.schedule.start || !r.schedule.end || !r.schedule.notice);
  return { total: live.length, bad: bad.length, rate: live.length ? bad.length / live.length : 1, ids: bad.map((r) => r.id) };
}

if (process.argv[1]?.endsWith('housing-check.ts')) {
  const today = todayKST();
  const [housing, meta, store] = await Promise.all([read<Housing[]>('housing.json'), read<HousingMeta>('housing-meta.json'), read<Store>('housing-raw.json')]);
  const d = dateFailRate(store);
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  const out: string[] = [`공고 ${housing.length}건 (마감 전 ${housing.filter((h) => housingStatus(h.schedule, today) !== '마감').length}건), 데이터 기준 ${meta.dataDate}`];
  out.push(`날짜 변환 실패율 ${pct(d.rate)} (${d.bad}/${d.total}) ${d.rate <= 0.1 ? '통과' : '기준 초과'} (기준 10%)${d.ids.length ? ` ${d.ids.slice(0, 5).join(', ')}` : ''}`);

  let links: { total: number; broken: number; uncertain: number } | undefined;
  if (!process.argv.includes('--no-links')) {
    const urls = [...new Set(housing.filter((h) => housingStatus(h.schedule, today) !== '마감').flatMap((h) => h.links.map((l) => l.url)))];
    const res: Array<{ url: string; status: string; code: string }> = [];
    let i = 0;
    // 깃허브 서버(해외)에서는 청약홈·LH 가 응답을 잘 안 준다 → 2분까지만 하고 나머지는 '확인 못 함'
    const until = Date.now() + 120_000;
    await Promise.all(Array.from({ length: 4 }, async () => { while (i < urls.length) { const url = urls[i++]; res.push({ url, ...(Date.now() < until ? await probe(url) : { status: 'uncertain', code: '시간 초과' }) }); } }));
    const broken = res.filter((r) => r.status === 'broken');
    links = { total: res.length, broken: broken.length, uncertain: res.filter((r) => r.status === 'uncertain').length };
    const rate = res.length ? broken.length / res.length : 1;
    out.push(`깨진 링크 비율 ${pct(rate)} (${broken.length}/${res.length}, 확인 못 함 ${links.uncertain}) ${rate > 0.05 ? '기준 초과' : links.uncertain > res.length / 2 ? '대부분 확인 못 함, 맥에서 다시 확인' : '통과'} (기준 5%)`);
    for (const b of broken.slice(0, 10)) out.push(`  ${b.code} ${b.url}`);
  }
  const streak = successStreak(meta.history, today);
  out.push(`연속 수집 성공 ${streak}일 ${streak >= 7 ? '통과' : '(7일 필요)'}`);
  for (const h of meta.history.slice(-8)) out.push(`  ${h.date} 성공 ${h.ok}회 실패 ${h.fail}회 ${h.count}건${h.last === false ? ' (마지막 수집 실패)' : ''}${h.errors.length ? ` ${h.errors.at(-1)}` : ''}`);
  const ready = streak >= 7 && d.rate <= 0.1 && !!links && links.total > 0 && links.broken / links.total <= 0.05;
  console.log(out.join('\n'));
  // 공개 준비가 끝났다고 알리는 데만 쓴다. 스위치는 운영자 말이 있어야 켠다 (daily.yml 의 housing-alert)
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `ready=${ready && !housingOn()}\n`);

  meta.check = { date: today, dateFail: d.rate, ...(links ? { links } : {}) };
  await writeFile(new URL('housing-meta.json.tmp', DATA), JSON.stringify(meta));
  await rename(new URL('housing-meta.json.tmp', DATA), new URL('housing-meta.json', DATA));
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `\n**청약 점검**\n\n${out.map((x) => `- ${x.trim()}`).join('\n')}\n`);
}
