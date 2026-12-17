// 가이드 글(src/content/guides/*.md)의 항목 규칙. 빠지거나 틀리면 빌드가 멈추고 어느 파일인지 알려 준다.
// 새 글 쓰는 법은 OPERATIONS.md "가이드 글 쓰기", 양식은 src/content/guides/_template.md
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { GUIDE_CATEGORIES } from './lib/guides.ts';

const guides = defineCollection({
  // _ 로 시작하는 파일(_template.md)은 글로 만들지 않는다
  loader: glob({ pattern: '[^_]*.md', base: './src/content/guides' }),
  schema: z
    .object({
      title: z.string().min(1).max(60),
      description: z.string().min(1).max(160),
      category: z.enum(GUIDE_CATEGORIES),
      published: z.coerce.date(),
      checked: z.coerce.date(),
      sources: z.array(z.object({ title: z.string().min(1), url: z.url({ protocol: /^https?$/ }) })).min(1),
      // 마감 정리처럼 때가 지나면 안 맞는 글의 마지막 날. 다음 날부터 "지난 글"로 표시한다
      expires: z.coerce.date().optional(),
      // 기능 스위치(config/features.json)가 켜졌을 때만 공개되는 글
      feature: z.enum(['housing']).optional(),
      // 따옴표 없이 숫자로 적어도 받는다
      services: z.array(z.union([z.string(), z.number()]).transform(String)).default([]),
    })
    .refine((g) => g.checked >= g.published, { message: '마지막 확인일(checked)이 작성일(published)보다 빨라요', path: ['checked'] })
    .refine((g) => !g.expires || g.expires >= g.published, { message: '유효 기한(expires)이 작성일(published)보다 빨라요', path: ['expires'] }),
});

export const collections = { guides };
