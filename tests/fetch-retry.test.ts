import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withOneRetry, DataShiftError, GateError } from '../scripts/fetch.ts';

const noPause = async () => {};

test('빈 페이지(DataShiftError)면 한 번 쉬고 다시 받아 성공', async () => {
  let n = 0;
  let paused = 0;
  const r = await withOneRetry(async () => {
    if (++n === 1) throw new DataShiftError('serviceDetail: 6쪽이 비어 있어요');
    return 'ok';
  }, 5, async (ms) => { paused = ms; });
  assert.deepEqual(r, { value: 'ok', retried: true });
  assert.equal(n, 2);
  assert.equal(paused, 5);
});

test('두 번 다 실패하면 두 사유를 모두 담아 실패 (배포 중단)', async () => {
  let n = 0;
  await assert.rejects(
    withOneRetry(async () => { n++; throw new DataShiftError(`시도${n}`); }, 0, noPause),
    (e: Error) => e instanceof GateError && /다시 받아도 실패: 시도2.*첫 시도: 시도1/.test(e.message),
  );
  assert.equal(n, 2);
});

test('인증 실패 같은 다른 오류는 다시 시도하지 않음', async () => {
  let n = 0;
  await assert.rejects(withOneRetry(async () => { n++; throw new GateError('인증 실패'); }, 0, noPause), /인증 실패/);
  assert.equal(n, 1);
});
