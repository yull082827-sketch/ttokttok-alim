import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs } from '../src/lib/ics.ts';

test('ics: 하루 종일 일정, 알림 2개, 고정 UID, 75옥텟 접기', () => {
  const ics = buildIcs([{ id: 'A1', name: '아주 긴 이름의 지원금, 세미콜론; 포함'.repeat(3), end: '2026-12-31', summary: '요약' }], {
    domain: 'example.com',
    now: new Date('2026-12-15T00:00:00Z'),
  });
  assert.match(ics, /DTSTART;VALUE=DATE:20261231/);
  assert.match(ics, /DTEND;VALUE=DATE:20270101/);
  assert.match(ics, /UID:A1@example.com/);
  assert.equal(ics.match(/BEGIN:VALARM/g)?.length, 2);
  assert.match(ics, /TRIGGER;RELATED=START:-P2DT15H/);
  assert.match(ics, /\;/);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
});
