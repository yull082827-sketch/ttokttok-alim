// F-11 분야별 마감 캘린더(.ics) 생성 → public/calendar/{slug}.ics, public/calendar/all.ics
import { writeFile, mkdir, rm } from 'node:fs/promises';
import { PUBLIC_DIR, loadData, siteDomain } from './data-io.ts';
import { buildIcs, type IcsEvent } from '../src/lib/ics.ts';
import { fieldSlug } from '../src/lib/fields.ts';
import { todayKST } from '../src/lib/deadline.ts';

const { services } = await loadData();
const today = todayKST();
const domain = siteDomain();
const site = (process.env.SITE_URL || 'https://example.com').replace(/\/$/, '') + (process.env.BASE_PATH || '').replace(/\/$/, '');
const dir = new URL('calendar/', PUBLIC_DIR);
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });

const ev = (s: (typeof services)[number]): IcsEvent => ({
  id: s.id,
  name: s.name,
  end: s.deadline.end!,
  summary: s.summary,
  howToApply: s.howToApply,
  url: `${site}/s/${encodeURIComponent(s.id)}/`,
});

const upcoming = services.filter((s) => s.deadline.kind === 'range' && s.deadline.end && s.deadline.end >= today);
const byField = new Map<string, typeof upcoming>();
for (const s of upcoming) byField.set(s.field, [...(byField.get(s.field) ?? []), s]);

const manifest: Array<{ field: string; slug: string; count: number }> = [];
for (const [field, list] of byField) {
  const slug = fieldSlug(field);
  await writeFile(new URL(`${slug}.ics`, dir), buildIcs(list.map(ev), { domain, calName: `지원금 마감 · ${field}`, refreshHours: 24 }));
  manifest.push({ field, slug, count: list.length });
}
await writeFile(new URL('all.ics', dir), buildIcs(upcoming.map(ev), { domain, calName: '지원금 마감 · 전체', refreshHours: 24 }));
manifest.sort((a, b) => a.field.localeCompare(b.field, 'ko'));
await writeFile(new URL('calendars.json', dir), JSON.stringify({ all: upcoming.length, fields: manifest }));
console.log(`캘린더 ${manifest.length}개 분야 + 전체(${upcoming.length}건) 생성`);
