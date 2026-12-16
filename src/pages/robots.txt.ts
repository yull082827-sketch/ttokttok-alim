import type { APIRoute } from 'astro';
import { u } from '../lib/site.ts';

// 다음 웹마스터도구 소유 확인 (# 로 시작해 검색로봇 규칙에는 영향 없음). 지우면 인증이 풀릴 수 있다
const DAUM = '#DaumWebMasterTool:0e3adab814244e96700c57c32a0dd859c29b39bbe4bc1722e0dec660c100a331:q1NETlRFWibVKaVco+1Bow==';

export const GET: APIRoute = ({ site }) =>
  new Response(`${DAUM}\nUser-agent: *\nAllow: /\nDisallow: ${u('/saved/')}\nDisallow: ${u('/profile/')}\n\nSitemap: ${new URL(u('/sitemap.xml'), site)}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
