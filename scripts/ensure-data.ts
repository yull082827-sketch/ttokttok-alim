// 빌드 전 단계: 수집 데이터가 없으면 샘플로 채우고, 브라우저용 경량 파일을 만든다.
//   public/index.json  목록·필터용 (PRD: 전송 크기 gzip 1MB 이하 목표)
//   public/search.json 키워드 검색용 본문 (검색창을 쓸 때만 불러온다)
//   public/meta.json   데이터 기준일
//   public/snapshot.json 서비스ID → 수정일시 (다음 날 리포트의 신규·수정·삭제 비교용)
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import { DATA_DIR, PUBLIC_DIR, loadData } from './data-io.ts';
import { build } from './fetch.ts';
import type { IndexItem } from '../src/lib/types.ts';
import { todayKST, daysLeft } from '../src/lib/deadline.ts';
import { CONSENT_TODO } from '../src/lib/store.ts';
import { searchBody } from '../src/lib/search.ts';

if (!existsSync(new URL('services.json', DATA_DIR))) {
  // CI 에서 샘플로 대신 채우면 가짜 데이터가 배포된다. 실패로 멈춘다.
  if (process.env.CI) {
    console.error('CI 인데 data/services.json 이 없어요. 수집 단계가 실패했는지 확인하세요.');
    process.exit(1);
  }
  console.log('data/services.json 이 없어 샘플 데이터로 채웁니다. (실데이터: npm run fetch)');
  await build('sample');
}

const { services, meta } = await loadData();
// ALLOW_SAMPLE_BUILD=1 은 배포 단계가 없는 PR 검사(pr-check.yml)에서만 쓴다
if (process.env.CI && meta.source !== 'api' && process.env.ALLOW_SAMPLE_BUILD !== '1') {
  console.error('CI 에서 샘플 데이터로는 배포하지 않아요.');
  process.exit(1);
}
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);

const index: IndexItem[] = services.map((s) => {
  const it: IndexItem = {
    i: s.id,
    n: s.name,
    s: cut(s.summary.replace(/\s+/g, ' '), 70),
    f: s.field,
    t: s.supportType,
    a: s.agency.name,
    c: s.agency.sido || s.agency.sigungu ? 0 : 1,
    sd: s.agency.sido,
    sg: s.agency.sigungu,
    dk: s.deadline.kind,
    jc: s.conditions.codes.filter((c) => /^JA0[34]/.test(c)),
    k: s.conditions.known ? 1 : 0,
    cr: s.createdAt,
  };
  if (s.deadline.end) it.de = s.deadline.end;
  if (s.deadline.start) it.ds = s.deadline.start;
  if (s.conditions.ageMin != null) it.lo = s.conditions.ageMin;
  if (s.conditions.ageMax != null) it.hi = s.conditions.ageMax;
  return it;
});

// 검색 본문: 요약·지원대상·지원내용·선정기준 전체를 낱말 모음으로 (서비스명은 index.json 에 있다)
const search: Record<string, string> = {};
for (const s of services) {
  search[s.id] = searchBody(s.name, `${s.summary} ${s.target} ${s.content} ${s.criteria}`);
}

await mkdir(PUBLIC_DIR, { recursive: true });
const idx = JSON.stringify(index);
await writeFile(new URL('index.json', PUBLIC_DIR), idx);
await writeFile(new URL('search.json', PUBLIC_DIR), JSON.stringify(search));
await writeFile(new URL('meta.json', PUBLIC_DIR), JSON.stringify(meta));
// 다음 날 점검 리포트가 신규·수정·삭제를 세도록, 서비스ID → 수정일시 목록을 같이 배포한다
await writeFile(new URL('snapshot.json', PUBLIC_DIR), JSON.stringify(Object.fromEntries(services.map((s) => [s.id, s.updatedAt]))));
// 첫 화면 "이번 주 마감"용 작은 목록. 전체 목록(index.json, 수 MB)을 휴대폰에서 읽으면 화면이 몇 초 멈춘다.
// 빌드가 하루 이틀 밀려도 7일 창이 비지 않게 14일치를 넣고, 날짜 거르기는 브라우저가 한다.
const buildDay = todayKST();
const soon = index.filter((it) => it.dk === 'range' && it.de && daysLeft(it.de, buildDay) >= -1 && daysLeft(it.de, buildDay) <= 14);
await writeFile(new URL('soon.json', PUBLIC_DIR), JSON.stringify(soon));
// 진행 관리용 지원금별 상세 (찜한 항목만 브라우저가 불러온다): 서류 체크리스트·신청처·문의처
const dDir = new URL('d/', PUBLIC_DIR);
await rm(dDir, { recursive: true, force: true });
await mkdir(dDir, { recursive: true });
const first = (t: string, n = 140) => cut((t.split(/\r?\n/).map((x) => x.trim()).find(Boolean) ?? '').replace(/^[○·\-\s]+/, ''), n);
await Promise.all(
  services.map((s) =>
    writeFile(
      new URL(`${encodeURIComponent(s.id)}.json`, dDir),
      JSON.stringify({
        docs: [...s.documents.map((d) => cut(d, 200)).slice(0, 20), ...(s.documentsSelf.length ? [CONSENT_TODO(s.documentsSelf.length)] : [])],
        how: first(s.howToApply),
        apply: s.applyUrl || s.detailUrl,
        receiver: s.receiver,
        contact: first(s.contact, 80),
        // 최신 마감일 (찜할 때 저장한 값보다 새로울 수 있다)
        dk: s.deadline.kind,
        ...(s.deadline.end ? { de: s.deadline.end } : {}),
      }),
    ),
  ),
);

// PRD 기준은 전송 크기(gzip). 원본은 한글 약 1만 건이라 1MB를 넘는 게 정상이다.
const kb = (Buffer.byteLength(idx) / 1024).toFixed(0);
const gzKb = (gzipSync(idx).length / 1024).toFixed(0);
console.log(
  `index.json ${index.length}건, 원본 ${kb}KB · 전송(gzip) ${gzKb}KB${+gzKb > 1024 ? '  ⚠ PRD 목표(전송 1MB) 초과' : ''}`,
);
