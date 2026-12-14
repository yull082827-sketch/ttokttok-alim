import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// 브라우저 저장소 흉내
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
};
(globalThis as any).window = { dispatchEvent: () => true };
(globalThis as any).CustomEvent = class { type: string; constructor(type: string) { this.type = type; } };

const S = await import('../src/lib/store.ts');
const base = { id: 'A', name: '청년 월세', agency: '국토부', kind: 'range', end: '2026-12-31' };

beforeEach(() => mem.clear());

test('찜하면 관심 단계, 오늘 날짜 기록', () => {
  S.toggleSaved(base);
  const s = S.getSaved().A;
  assert.equal(s.status, 'interest');
  assert.ok(s.dates.interest);
  assert.deepEqual(s.todos, []);
});

test('다음 단계로 가면 날짜가 남고, 되돌리면 뒤 단계 날짜가 지워진다', () => {
  S.toggleSaved(base);
  S.setStatus('A', 'docs');
  S.setStatus('A', 'applied');
  assert.ok(S.getSaved().A.dates.applied);
  S.setStatus('A', 'docs');
  const s = S.getSaved().A;
  assert.equal(s.status, 'docs');
  assert.equal(s.dates.applied, undefined);
  assert.ok(s.dates.docs);
});

test('구비서류로 체크리스트는 한 번만 채운다', () => {
  S.toggleSaved(base);
  S.seedTodos('A', ['신분증', '주민등록등본']);
  S.seedTodos('A', ['신분증', '다른 서류']);
  assert.deepEqual(S.getSaved().A.todos.map((t) => t.text), ['신분증', '주민등록등본']);
});

test('할 일 추가·체크·삭제', () => {
  S.toggleSaved(base);
  S.addTodo('A', '  주민센터 방문  ');
  S.addTodo('A', '   ');
  const [t] = S.getSaved().A.todos;
  assert.equal(t.text, '주민센터 방문');
  assert.equal(t.custom, true);
  S.toggleTodo('A', t.id);
  assert.equal(S.getSaved().A.todos[0].done, true);
  S.removeTodo('A', t.id);
  assert.equal(S.getSaved().A.todos.length, 0);
});

test('예전 형식(v1) 찜도 읽힌다', () => {
  mem.set('jm.saved.v1', JSON.stringify({ X: { id: 'X', name: '옛 찜', agency: '', kind: 'always', status: 'applied', memo: 'm', savedAt: '2026-11-01T00:00:00Z' } }));
  const s = S.getSaved().X;
  assert.equal(s.status, 'applied');
  assert.deepEqual(s.todos, []);
  assert.equal(s.dates.interest, '2026-11-01');
});

test('찜한 날짜는 한국 시간 기준 (UTC 15시 = 다음날 0시)', () => {
  mem.set('jm.saved.v1', JSON.stringify({ Z: { id: 'Z', name: 'z', savedAt: '2026-12-14T17:00:00Z' } }));
  assert.equal(S.getSaved().Z.dates.interest, '2026-12-15');
});

test('망가진 값은 안전하게 기본값으로', () => {
  mem.set('jm.saved.v1', JSON.stringify({ Y: { name: 'y', status: 'hacked', todos: [{ text: 1 }, null, { id: 'q', text: 'ok' }] } }));
  const s = S.getSaved().Y;
  assert.equal(s.status, 'interest');
  assert.deepEqual(s.todos.map((t) => t.text), ['ok']);
  mem.set('jm.saved.v1', '{not json');
  assert.deepEqual(S.getSaved(), {});
});

test('백업 알림: 찜 3개 이상 + 백업 기록 없음', () => {
  for (const id of ['1', '2']) S.toggleSaved({ ...base, id });
  assert.equal(S.backupDue(), false);
  S.toggleSaved({ ...base, id: '3' });
  assert.equal(S.backupDue(), true);
  S.exportJson();
  assert.equal(S.backupDue(), false);
});

test('내보내기 → 가져오기 왕복', () => {
  S.toggleSaved(base);
  S.setStatus('A', 'docs');
  S.addTodo('A', '등본');
  const json = S.exportJson();
  mem.clear();
  assert.equal(S.importJson(json).saved, 1);
  const s = S.getSaved().A;
  assert.equal(s.status, 'docs');
  assert.equal(s.todos[0].text, '등본');
  assert.throws(() => S.importJson('{"app":"other"}'));
});
