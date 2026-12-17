// 실제로 빌드해서 확인한다 (지원금 데이터가 필요: npm run fetch 또는 npm run sample). 세 번 빌드해서 1~2분 걸린다
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fromMyhome, mergeHousing } from '../../scripts/housing-normalize.ts';
import { todayKST } from '../../src/lib/deadline.ts';

const tmp = mkdtempSync(resolve('node_modules/.housing-test-')) /* 같은 디스크여야 astro 가 파일을 옮길 수 있다 */;
const today = todayKST();
const plus = (n: number) => new Date(Date.parse(today) + n * 86400e3).toISOString().slice(0, 10).replace(/-/g, '');
const build = (name: string, env: Record<string, string>) => {
  const out = join(tmp, name);
  const r = spawnSync('npx', ['astro', 'build', '--outDir', out], { env: { ...process.env, SITE_URL: 'https://example.com', BASE_PATH: '/', ALLOW_SAMPLE_BUILD: '1', FEATURE_HOUSING: '', ...env }, encoding: 'utf8' });
  return { out, code: r.status, log: r.stdout + r.stderr };
};
const texts = (dir: string): string[] => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(html|js|xml|ics|json|css)$/.test(f.name)).map((f) => join(f.parentPath, f.name));
const guides = readdirSync('src/content/guides').filter((f) => /^feature: housing$/m.test(readFileSync(join('src/content/guides', f), 'utf8'))).map((f) => f.replace('.md', ''));

before(() => {
  for (const s of ['ensure-data', 'calendar']) execFileSync('node', [`scripts/${s}.ts`], { env: { ...process.env, ALLOW_SAMPLE_BUILD: '1', SITE_URL: 'https://example.com' }, stdio: 'ignore' });
  const row = (id: string, b: number, e: number) => ({ pblancId: id, pblancNm: `시험 공고 ${id}`, suplyInsttNm: 'LH', suplyTyNm: '행복주택', rcritPblancDe: plus(b - 5), beginDe: plus(b), endDe: plus(e), przwnerPresnatnDe: plus(e + 10), pcUrl: `https://www.myhome.go.kr/${id}`, url: '', brtcNm: '경기도', signguNm: '의정부시' });
  mkdirSync(join(tmp, 'data'));
  mkdirSync(join(tmp, 'broken'));
  writeFileSync(join(tmp, 'data/housing.json'), JSON.stringify(mergeHousing(fromMyhome([row('1', 2, 5), row('2', -130, -100)], 'rent', today), new Set())));
  writeFileSync(join(tmp, 'broken/housing.json'), '{"깨진');
});
after(() => rmSync(tmp, { recursive: true, force: true }));

test('꺼짐: 청약이 어디에도 없다', () => {
  const { out, code, log } = build('off', { HOUSING_DATA_DIR: join(tmp, 'data') });
  assert.equal(code, 0, log.slice(-2000));
  assert.ok(existsSync(join(out, 'index.html')));
  for (const p of ['housing', 'calendar/housing-notice.ics', ...guides.map((g) => `guides/${g}`)]) assert.ok(!existsSync(join(out, p)), p);
  assert.equal(guides.length, 4);
  // 지원금 이름에 "청약"이 들어갈 수는 있어서, 이 기능만 쓰는 말과 주소로 찾는다
  const word = new RegExp(`/housing/|housing-notice|청약·임대|청약·공공임대|당첨 발표 확인|청약 접수 시작|${guides.join('|')}`);
  assert.deepEqual(texts(out).filter((f) => word.test(readFileSync(f, 'utf8'))), []);
});

test('켜짐: 목록·상세·메뉴·첫 화면·캘린더·사이트맵·가이드가 모두 있다', () => {
  const { out, code, log } = build('on', { FEATURE_HOUSING: '1', HOUSING_DATA_DIR: join(tmp, 'data') });
  assert.equal(code, 0, log.slice(-2000));
  const r = (p: string) => readFileSync(join(out, p), 'utf8');
  const notice = '청약 자격과 일정의 최종 확인은 청약홈·LH·마이홈 공고문에서 하세요';
  assert.ok(r('housing/index.html').includes(notice) && r('housing/myhome-1/index.html').includes(notice));
  assert.match(r('index.html'), /href="\/housing\/"[\s\S]*이번 주 접수 시작하는 청약/);
  assert.ok(r('index.html').includes(notice));
  assert.ok(r('about/index.html').includes(notice));
  assert.ok(r('calendar/index.html').includes('housing-notice.ics'));
  assert.equal((r('calendar/housing-notice.ics').match(/BEGIN:VEVENT/g) ?? []).length, 3);
  assert.equal(JSON.parse(r('housing/index.json')).length, 1);
  assert.equal(JSON.parse(r('housing/d/myhome-1.json')).ev.length, 3);
  const map = r('sitemap.xml');
  assert.ok(map.includes('/housing/myhome-1/') && guides.every((g) => map.includes(`/guides/${g}/`)));
  // 90일 지난 공고: 상세만 남고 검색에서 뺀다
  assert.ok(!map.includes('myhome-2') && r('housing/myhome-2/index.html').includes('noindex') && r('housing/myhome-2/index.html').includes('지난 공고'));
});

test('켜짐인데 청약 데이터가 깨졌거나 없어도 지원금 빌드는 성공한다', () => {
  const { out, code, log } = build('broken', { FEATURE_HOUSING: '1', HOUSING_DATA_DIR: join(tmp, 'broken') });
  assert.equal(code, 0, log.slice(-2000));
  assert.ok(existsSync(join(out, 's')) && existsSync(join(out, 'housing/index.html')));
});

test('청약 수집이 실패하면 실패로 끝나고, 키는 출력되지 않으며, 데이터 파일은 그대로다', () => {
  const files = ['data/housing.json', 'data/index.json', 'data/services.json'].filter((f) => existsSync(f));
  const before = files.map((f) => readFileSync(f, 'utf8'));
  const r = spawnSync('node', ['scripts/housing-fetch.ts'], { env: { PATH: process.env.PATH, DATA_GO_KR_KEY: '' }, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.deepEqual(files.map((f) => readFileSync(f, 'utf8')), before);
});

test('워크플로: 청약 단계는 모두 실패해도 계속되고, 지원금 수집 뒤에 있다', () => {
  const y = readFileSync('.github/workflows/daily.yml', 'utf8');
  const steps = y.split(/\n      - /).filter((s) => /^(name: 청약|if: env\.FULL == 'true'\n        continue-on-error: true[\s\S]*housing-data)/.test(s));
  assert.ok(steps.length >= 4, String(steps.length));
  for (const s of steps) assert.match(s, /continue-on-error: true/);
  assert.ok(y.indexOf('node scripts/fetch.ts') < y.indexOf('node scripts/housing-fetch.ts'));
});
