import type { APIRoute } from 'astro';
import { getData } from '../lib/data.server.ts';
import { getGuides } from '../lib/guides.server.ts';
import { isoDay } from '../lib/guides.ts';
import { u } from '../lib/site.ts';
import { getHousing } from '../lib/housing.server.ts';

export const GET: APIRoute = async ({ site }) => {
  const guides = await getGuides();
  const { services, meta } = getData();
  // 스위치가 꺼져 있으면 빈 목록이다
  const { listed: housing, meta: housingMeta } = getHousing();
  const loc = (p: string) => new URL(u(p), site).toString();
  const urls = [
    { loc: loc('/'), lastmod: meta.dataDate },
    { loc: loc('/list/'), lastmod: meta.dataDate },
    { loc: loc('/calendar/'), lastmod: meta.dataDate },
    { loc: loc('/about/'), lastmod: meta.dataDate },
    ...(guides.length ? [{ loc: loc('/guides/'), lastmod: isoDay(guides.reduce((a, g) => (g.checked > a ? g.checked : a), guides[0].checked)) }] : []),
    ...guides.map((g) => ({ loc: loc(`/guides/${encodeURIComponent(g.id)}/`), lastmod: isoDay(g.checked) })),
    ...(housing.length ? [{ loc: loc('/housing/'), lastmod: housingMeta?.dataDate ?? meta.dataDate }] : []),
    ...housing.map((h) => ({ loc: loc(`/housing/${h.id}/`), lastmod: h.updatedAt.original ?? h.schedule.notice ?? h.updatedAt.collected })),
    ...services.map((s) => ({ loc: loc(`/s/${encodeURIComponent(s.id)}/`), lastmod: s.updatedAt || meta.dataDate })),
  ];
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((x) => `  <url><loc>${x.loc}</loc><lastmod>${x.lastmod}</lastmod></url>`).join('\n') +
    '\n</urlset>\n';
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
