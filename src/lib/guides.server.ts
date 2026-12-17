// 빌드할 때 가이드 글을 읽는다
import { getCollection } from 'astro:content';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { cardIds, fixBold, ogFile, type GuideLike } from './guides.ts';

export interface Guide extends GuideLike {
  title: string;
  description: string;
  checked: Date;
  sources: Array<{ title: string; url: string }>;
  html: string;
  /** 글마다 다른 공유 이미지 경로. 아직 안 만들었으면 없음(사이트 공통 이미지 사용) */
  og?: string;
}

let cache: Promise<Guide[]> | null = null;

/** 최근 글이 앞 */
export function getGuides(): Promise<Guide[]> {
  if (import.meta.env.DEV) cache = null;
  return (cache ??= load());
}

async function load(): Promise<Guide[]> {
  const entries = await getCollection('guides');
  return entries
    .map(({ id, data, rendered }) => {
      const html = fixBold(rendered?.html ?? '');
      const file = ogFile(id, data.title);
      const has = existsSync(resolve(process.cwd(), 'public/og/guides', file));
      if (!has) console.warn(`[가이드] ${id}: 공유 이미지가 없어 공통 이미지를 써요. npm run guide-og 로 만드세요.`);
      return {
        id,
        ...data,
        html,
        // 본문에 카드로 넣은 지원금도 "다룬 지원금"으로 친다
        services: [...new Set([...data.services, ...cardIds(html)])],
        og: has ? `/og/guides/${file}` : undefined,
      };
    })
    .sort((a, b) => +b.published - +a.published || a.id.localeCompare(b.id));
}
