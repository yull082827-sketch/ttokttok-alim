import type { APIRoute } from 'astro';
import { getData } from '../lib/data.server.ts';
import { u } from '../lib/site.ts';

export const GET: APIRoute = ({ site }) => {
  const { services, meta } = getData();
  const loc = (p: string) => new URL(u(p), site).toString();
  const urls = [
    { loc: loc('/'), lastmod: meta.dataDate },
    { loc: loc('/list/'), lastmod: meta.dataDate },
    { loc: loc('/calendar/'), lastmod: meta.dataDate },
    { loc: loc('/about/'), lastmod: meta.dataDate },
    ...services.map((s) => ({ loc: loc(`/s/${encodeURIComponent(s.id)}/`), lastmod: s.updatedAt || meta.dataDate })),
  ];
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((x) => `  <url><loc>${x.loc}</loc><lastmod>${x.lastmod}</lastmod></url>`).join('\n') +
    '\n</urlset>\n';
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
