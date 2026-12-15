import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLines, renderOpsLog, type OpsStats, type GhInfo } from '../scripts/ops-log.ts';

const base: OpsStats = {
  date: '2026-12-16', dataDate: '2026-12-16', count: 9876, prevCount: 9876, unknownRatio: 0.287, prevUnknownRatio: 0.287,
  added: 1, modified: 2, removed: 0, newNames: ['새 지원금'], links: { broken: 0, brokenUrls: 0, uncertain: 10 }, dueIn7: 3, dueIn7Names: ['A'],
};
const gh: GhInfo = { dependabotHigh: 0, dependabotAll: 3, secretAlerts: 0, openDecisions: 2, openAlerts: 0, openReports: 0 };
const line = (l: ReturnType<typeof buildLines>, team: string) => l.find((x) => x.team === team)!;

test('평소 날: 개발·보안·데이터·마케팅·기획 정상, 근거 없는 팀은 확인 불가', () => {
  const l = buildLines(base, gh);
  for (const t of ['개발팀', '보안팀', '데이터분석팀', '마케팅팀', '기획팀']) assert.equal(line(l, t).status, '정상', t);
  assert.equal(line(l, '고객지원·검수팀').status, '확인 불가');
  assert.equal(line(l, '수익전담팀').status, '확인 불가');
  assert.match(renderOpsLog(base, gh), /모든 팀 정상.*판단할 것 없음/);
});

test('건수 ±5% 초과·기준일 지남·깨진 링크는 개발팀 이상', () => {
  const l = buildLines({ ...base, count: 9000, dataDate: '2026-12-15', links: { broken: 5, brokenUrls: 4, uncertain: 0 } }, gh);
  const d = line(l, '개발팀');
  assert.equal(d.status, '이상');
  assert.equal(d.grade, '높음');
  assert.match(d.text, /±5%.*기준일.*깨진 신청 링크 5건/);
});

test('비밀값 경고는 긴급, 보안 알림을 못 읽으면 확인 불가', () => {
  assert.equal(line(buildLines(base, { ...gh, secretAlerts: 1 }), '보안팀').grade, '긴급');
  assert.equal(line(buildLines(base, { ...gh, dependabotHigh: null }), '보안팀').status, '확인 불가');
  assert.match(renderOpsLog(base, { ...gh, secretAlerts: 1 }), /가장 높은 등급: 긴급.*오늘 판단 필요/);
});

test('해석 실패 비율이 늘면 데이터분석팀 이상, 콘텐츠 감이 없으면 마케팅 낮음', () => {
  const l = buildLines({ ...base, unknownRatio: 0.3, added: 0, dueIn7: 0, dueIn7Names: [] }, gh);
  assert.equal(line(l, '데이터분석팀').status, '이상');
  assert.equal(line(l, '마케팅팀').grade, '낮음');
});
