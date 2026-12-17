import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { splitBody, cardIds, dropDeadLinks, isPast, homeGuides, fixBold, fixLinks, relatedGuides, ogFile, xmlEsc, GUIDE_CATEGORIES } from '../src/lib/guides.ts';

test('본문을 지원금 카드 자리에서 나눈다', () => {
  const html = '<p>앞</p>\n<SupportCard id="A1" />\n<p>가운데</p><p><SupportCard id="B2"></SupportCard></p><p>뒤</p>';
  assert.deepEqual(splitBody(html), [{ html: '<p>앞</p>\n' }, { card: 'A1' }, { html: '\n<p>가운데</p>' }, { card: 'B2' }, { html: '<p>뒤</p>' }]);
  assert.deepEqual(cardIds(html), ['A1', 'B2']);
});

test('카드가 없거나 코드 예시로 적은 카드는 그대로 둔다', () => {
  const html = '<p>글</p><code>&lt;SupportCard id="A1" /&gt;</code>';
  assert.deepEqual(splitBody(html), [{ html }]);
});

test('링크: 안쪽은 하위 경로, 바깥은 새 창과 noopener', () => {
  assert.equal(fixLinks('<a href="/list/">목록</a>', '/repo/'), '<a href="/repo/list/">목록</a>');
  assert.equal(fixLinks('<a href="/list/">목록</a>', '/'), '<a href="/list/">목록</a>');
  assert.equal(fixLinks('<a href="#a">위</a>', '/repo'), '<a href="#a">위</a>');
  const out = fixLinks('<a href="https://www.gov.kr/">정부24</a>', '/repo');
  assert.match(out, /href="https:\/\/www\.gov\.kr\/" target="_blank" rel="noopener noreferrer"/);
  assert.match(out, /새 창/);
});

test('조사가 붙어 안 바뀐 굵은 글씨를 고치고, 코드와 홀로 있는 별표는 둔다', () => {
  assert.equal(fixBold('<li>청년은 **30%**를, **군 복무(가산)**은</li>'), '<li>청년은 <strong>30%</strong>를, <strong>군 복무(가산)</strong>은</li>');
  for (const same of ['<code>**가%**나</code>', '<pre><code>**가%**나</code></pre>', '<p>2 ** 3 ** 4</p>', '<p><strong>가</strong></p>']) assert.equal(fixBold(same), same);
});

test('데이터에 없는 지원금 링크는 글자만 남긴다', () => {
  const html = '<a href="/s/A1/">있음</a> <a href="/s/B2/">없음</a> <a href="/list/">목록</a>';
  assert.equal(dropDeadLinks(html, (id) => id === 'A1'), '<a href="/s/A1/">있음</a> 없음 <a href="/list/">목록</a>');
});

test('유효 기한 당일까지는 지금 글, 다음 날부터 지난 글', () => {
  const d = new Date('2026-12-31');
  assert.deepEqual([isPast(d, '2026-12-31'), isPast(d, '2027-01-01'), isPast(undefined, '2030-01-01')], [false, true, false]);
});

test('관련 글: 자기 자신은 빼고, 같은 분류·같은 지원금을 먼저, 3개까지', () => {
  const g = (id: string, category: string, day: string, services: string[] = []) => ({ id, category, published: new Date(day), services });
  const me = g('me', '비교', '2026-01-05', ['S1']);
  const all = [me, g('old', '주간정리', '2026-01-01'), g('new', '주간정리', '2026-01-09'), g('cat', '비교', '2026-01-02'), g('svc', '용어설명', '2026-01-03', ['S1'])];
  assert.deepEqual(relatedGuides(me, all).map((x) => x.id), ['cat', 'svc', 'new']);
  assert.deepEqual(relatedGuides(me, [me]), []);
});

test('공유 이미지 이름은 제목이 바뀌면 달라진다', () => {
  assert.match(ogFile('how-to-use', '가'), /^how-to-use-[0-9a-f]{8}\.png$/);
  assert.notEqual(ogFile('a', '가'), ogFile('a', '나'));
  assert.equal(ogFile('a', '가'), ogFile('a', '가'));
});

test('RSS 글자 이스케이프', () => {
  assert.equal(xmlEsc(`<a> & "b" 'c'`), '&lt;a&gt; &amp; &quot;b&quot; &apos;c&apos;');
});

test('새 글 양식에 적힌 분류가 실제 분류와 같다', () => {
  const t = readFileSync(new URL('../src/content/guides/_template.md', import.meta.url), 'utf8');
  assert.ok(t.includes(GUIDE_CATEGORIES.join(' / ')));
});

test('첫 화면 가이드: 지난 글은 빼고, 기한 있는 글이 앞, 분류가 겹치지 않게', () => {
  const g = (id: string, category: string, expires?: string, past = false) => ({ id, category, published: new Date('2026-12-18'), expires: expires ? new Date(expires) : undefined, past });
  const all = [g('a', '대상별'), g('b', '대상별'), g('c', '주간정리', '2026-12-31'), g('d', '주간정리', '2026-12-20', true), g('e', '사기주의')];
  assert.deepEqual(homeGuides(all, 3).map((x) => x.id), ['c', 'a', 'e']);
  assert.deepEqual(homeGuides(all, 9).map((x) => x.id), ['c', 'a', 'e', 'b']);
});
