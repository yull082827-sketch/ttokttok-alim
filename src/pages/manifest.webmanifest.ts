import type { APIRoute } from 'astro';
import { SITE_NAME, u } from '../lib/site.ts';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      name: SITE_NAME,
      short_name: '똑똑알림',
      description: '지원금 찾기와 마감 캘린더 (비공식 안내 서비스)',
      lang: 'ko',
      start_url: u('/'),
      scope: u('/'),
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#1f6b5c',
      icons: [
        { src: u('/icons/icon.svg'), sizes: 'any', type: 'image/svg+xml' },
        { src: u('/icons/icon-192.png'), sizes: '192x192', type: 'image/png' },
        { src: u('/icons/icon-512.png'), sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
    }),
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
