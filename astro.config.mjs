import { defineConfig } from 'astro/config';

// 배포 주소가 정해지면 SITE_URL(예: https://example.com)과
// 하위 경로(BASE_PATH, 예: /repo-name)를 환경 변수로 넣는다.
export default defineConfig({
  site: process.env.SITE_URL || 'https://example.com',
  base: process.env.BASE_PATH || '/',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  // CSP 가 script-src 'self' 라서 페이지 안에 끼워 넣은 스크립트는 막힌다.
  // 작은 스크립트도 항상 별도 파일로 내보내게 한다 (안 그러면 그 페이지 기능이 조용히 멈춘다).
  vite: { build: { assetsInlineLimit: 0 } },
});
