// 내 진행 관리용: 찜한 공고의 최신 일정·원문 주소 (지원금의 /d/{id}.json 과 같은 모양 + ev)
import type { APIRoute } from 'astro';
import { getHousing } from '../lib/housing.server.ts';
import { housingEvents, type Housing } from '../lib/housing.ts';

export const getStaticPaths = () => getHousing().all.map((h) => ({ params: { id: h.id }, props: { h } }));
export const GET: APIRoute = ({ props }) => {
  const h = props.h as Housing;
  const body = { docs: [], how: '', apply: h.url, receiver: h.agency, contact: h.contact, dk: h.schedule.end ? 'range' : 'unknown', ...(h.schedule.end ? { de: h.schedule.end } : {}), ev: housingEvents(h.schedule) };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
