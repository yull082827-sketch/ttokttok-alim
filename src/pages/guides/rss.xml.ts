import type { APIRoute } from 'astro';
import { getGuides } from '../../lib/guides.server.ts';
import { xmlEsc } from '../../lib/guides.ts';
import { u, SITE_NAME } from '../../lib/site.ts';

export const GET: APIRoute = async ({ site }) => {
  const guides = await getGuides();
  const abs = (p: string) => xmlEsc(new URL(u(p), site).toString());
  const items = guides.map((g) => {
    const link = abs(`/guides/${encodeURIComponent(g.id)}/`);
    return `    <item>
      <title>${xmlEsc(g.title)}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <description>${xmlEsc(g.description)}</description>
      <category>${xmlEsc(g.category)}</category>
      <pubDate>${g.published.toUTCString()}</pubDate>
    </item>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xmlEsc(SITE_NAME)} 가이드</title>
    <link>${abs('/guides/')}</link>
    <description>지원금 신청 방법과 용어를 쉽게 풀어 쓴 비공식 안내</description>
    <language>ko</language>
    <atom:link href="${abs('/guides/rss.xml')}" rel="self" type="application/rss+xml" />
${items.join('\n')}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
