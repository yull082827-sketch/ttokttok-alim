import type { APIRoute } from 'astro';
import { u } from '../lib/site.ts';

export const GET: APIRoute = ({ site }) =>
  new Response(`User-agent: *\nAllow: /\nDisallow: ${u('/saved/')}\nDisallow: ${u('/profile/')}\n\nSitemap: ${new URL(u('/sitemap.xml'), site)}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
