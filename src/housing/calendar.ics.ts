// 청약·임대 캘린더 구독: 공고마다 접수 시작·접수 마감·당첨자 발표
import type { APIRoute } from 'astro';
import { getHousing } from '../lib/housing.server.ts';
import { housingIcsEvents } from '../lib/housing-ics.ts';
import { buildIcs } from '../lib/ics.ts';
import { todayKST } from '../lib/deadline.ts';
import { u } from '../lib/site.ts';

export const GET: APIRoute = ({ site }) => {
  const today = todayKST();
  const events = getHousing().listed.flatMap((h) => housingIcsEvents({ ...h, url: new URL(u(`/housing/${h.id}/`), site).toString() }).filter((e) => e.end >= today));
  return new Response(buildIcs(events, { domain: site!.host, calName: '청약·임대 일정', refreshHours: 24 }), { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } });
};
