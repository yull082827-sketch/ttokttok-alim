// 가이드 글마다 공유 이미지(1200×630)를 만든다: npm run guide-og
// 배포 서버에는 한글 글꼴이 없어서, 운영자 컴퓨터(맥)에서 만들어 public/og/guides/ 에 함께 커밋한다.
// 파일 이름에 제목이 반영되므로 제목을 바꾸면 다시 실행해야 한다. 안 만든 글은 사이트 공통 이미지가 나온다.
import { mkdirSync, readdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml'; // astro 가 쓰는 부품
import sharp from 'sharp'; // astro 가 쓰는 부품
import { ogFile, xmlEsc } from '../src/lib/guides.ts';
import { housingOn } from '../src/lib/features.ts';

const SRC = resolve(import.meta.dirname, '../src/content/guides');
const OUT = resolve(import.meta.dirname, '../public/og/guides');
const FONT = "'Apple SD Gothic Neo'";

if (process.platform !== 'darwin') {
  console.error('맥에서만 만들 수 있어요 (한글 글꼴 Apple SD Gothic Neo 필요).');
  process.exit(1);
}

const width = (s: string, size: number) => [...s].reduce((w, c) => w + (/[ᄀ-ᇿ㄰-㆏가-힣]/.test(c) ? 0.9 : c === ' ' ? 0.28 : 0.62) * size, 0);

function wrap(title: string, size: number, max: number): string[] {
  const lines: string[] = [];
  for (const w of title.split(/\s+/)) {
    const cur = lines.at(-1);
    if (cur !== undefined && width(`${cur} ${w}`, size) <= max) lines[lines.length - 1] = `${cur} ${w}`;
    else lines.push(w);
  }
  return lines;
}

function svg(title: string, category: string): string {
  let size = 84;
  let lines = wrap(title, size, 1040);
  while ((lines.length > 3 || lines.some((l) => width(l, size) > 1040)) && size > 44) lines = wrap(title, (size -= 4), 1040);
  const lh = size * 1.3;
  const y0 = 325 - ((lines.length - 1) * lh) / 2 + size * 0.35;
  const t = (x: number, y: number, s: number, w: number, txt: string, fill = '#ffffff') =>
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${s}" font-weight="${w}" fill="${fill}">${xmlEsc(txt)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#1f6b5b"/>
<g transform="translate(76 62) scale(1.75)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="6" width="24" height="22" rx="5"/><path d="M4 12h24M11 3v6M21 3v6M11 20l3.5 3.5L21 17"/></g>
${t(144, 106, 40, 700, '똑똑알림')}${t(300, 106, 34, 500, category, '#cfe6df')}
${lines.map((l, i) => t(80, y0 + i * lh, size, 800, l)).join('')}
${t(80, 556, 34, 500, 'ttokttokalim.kr')}${t(350, 556, 28, 400, '정부·지자체 지원금 비공식 안내 서비스', '#cfe6df')}</svg>`;
}

mkdirSync(OUT, { recursive: true });
const keep = new Set<string>();
for (const f of readdirSync(SRC).filter((f) => f.endsWith('.md') && !f.startsWith('_'))) {
  const fm = readFileSync(resolve(SRC, f), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
  const data = parse(fm ?? '') as { title?: string; category?: string; feature?: string } | null;
  if (!data?.title) throw new Error(`${f}: 제목(title)이 없어요.`);
  // public/ 에 두면 그대로 배포되므로, 아직 공개하지 않은 기능의 글은 그림을 만들지 않는다 (공개할 때 다시 실행)
  if (data.feature === 'housing' && !housingOn()) {
    console.log(`건너뜀: ${f} (기능이 꺼져 있음)`);
    continue;
  }
  const name = ogFile(f.replace(/\.md$/, ''), data.title);
  keep.add(name);
  if (existsSync(resolve(OUT, name)) && !process.argv.includes('--force')) continue;
  await sharp(Buffer.from(svg(data.title, data.category ?? ''))).png({ palette: true }).toFile(resolve(OUT, name));
  console.log(`만듦: public/og/guides/${name}`);
}
// 제목이 바뀌거나 지운 글의 예전 그림 정리
for (const f of readdirSync(OUT)) if (f.endsWith('.png') && !keep.has(f)) (rmSync(resolve(OUT, f)), console.log(`지움: ${f}`));
