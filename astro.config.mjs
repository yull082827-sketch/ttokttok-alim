import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import { housingOn } from './src/lib/features.ts';

const housing = housingOn();

// 청약·공공주택 화면은 src/pages 밖(src/housing)에 두고, 스위치가 켜졌을 때만 주소를 등록한다.
// 꺼져 있으면 페이지도, 그 페이지의 스크립트도 만들어지지 않는다 (config/features.json).
const housingPages = {
  name: 'housing-pages',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      if (!housing) return;
      for (const [pattern, file] of [
        ['/housing', 'index.astro'],
        ['/housing/[id]', 'detail.astro'],
        ['/housing/index.json', 'index.json.ts'],
        ['/housing/d/[id].json', 'd.json.ts'],
        ['/calendar/housing-notice.ics', 'calendar.ics.ts'],
      ])
        injectRoute({ pattern, entrypoint: `./src/housing/${file}`, prerender: true });
    },
  },
};

// 배포 주소가 정해지면 SITE_URL(예: https://example.com)과
// 하위 경로(BASE_PATH, 예: /repo-name)를 환경 변수로 넣는다.
export default defineConfig({
  site: process.env.SITE_URL || 'https://example.com',
  base: process.env.BASE_PATH || '/',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  integrations: [housingPages],
  // CSP 가 script-src 'self' 라서 페이지 안에 끼워 넣은 스크립트는 막힌다.
  // 작은 스크립트도 항상 별도 파일로 내보내게 한다 (안 그러면 그 페이지 기능이 조용히 멈춘다).
  vite: {
    build: { assetsInlineLimit: 0 },
    resolve: { alias: { '#housing-home': fileURLToPath(new URL(`./src/housing/${housing ? 'HomeSection' : 'Empty'}.astro`, import.meta.url)) } },
    define: { 'globalThis.__HOUSING__': JSON.stringify(housing) },
  },
});
