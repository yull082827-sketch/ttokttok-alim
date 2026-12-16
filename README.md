# 똑똑알림

내 조건(나이·지역·상황)에 맞을 수 있는 정부·지자체 지원금을 보여주고, 찜한 지원금의 마감일을 캘린더로 알려주는 정적 홈페이지. 자세한 요구사항은 상위 폴더의 PRD 참고.

## 바로 보기 (API 키 없이)

```bash
npm install
npm run sample     # 샘플 데이터 24건 생성
npm run build
npm run preview    # http://localhost:4321
```

## 실데이터로 보기

1. `.env.example` 을 `.env` 로 복사하고 `DATA_GO_KR_KEY=` 뒤에 공공데이터포털 **일반 인증키(Decoding)** 를 붙여넣는다.
2. `npm run fetch` → `npm run build` → `npm run preview`

`.env` 는 `.gitignore` 에 들어 있어 커밋되지 않는다.

## 명령어

| 명령 | 하는 일 |
| --- | --- |
| `npm run fetch` | 공공서비스 목록·지원조건·상세 수집 → `data/` |
| `npm run sample` | 샘플 데이터로 `data/` 채우기 |
| `npm run build` | 브라우저용 경량 파일·분야별 .ics 생성 후 정적 사이트 빌드 → `dist/` |
| `npm test` | 신청기한 해석·조건 매칭·.ics 단위 테스트 |

## 구조

- `scripts/fetch.ts` 수집, `normalize.ts` 스키마 변환, `ensure-data.ts` index/search/meta 생성, `calendar.ts` 분야별 .ics
- `src/lib/deadline.ts` 신청기한 해석(F-06), `match.ts` 조건·지역 매칭(F-02, F-03), `ics.ts` 캘린더(F-09, F-11), `store.ts` localStorage
- `src/pages/` P1~P7 화면
- `.github/workflows/daily.yml` 하루 4회(06·12·18·24시 KST) 수집 → 빌드 → GitHub Pages 배포. 링크 점검·리포트·운영 로그는 06시에만
- 운영 체계(팀별 한 줄 보고, 결정 요청서, 경보 등급, 되돌리기·키 유출 대응): [OPERATIONS.md](OPERATIONS.md)

## 배포 (GitHub Pages)

1. GitHub 저장소에 올린다.
2. Settings → Secrets and variables → Actions
   - Secret `DATA_GO_KR_KEY`
   - Variable `SITE_URL` (예: `https://아이디.github.io`), `BASE_PATH` (예: `/저장소이름`)
   - Variable `CONTACT_EMAIL` (선택): 안내 페이지 "오류 신고" 메일 주소. 없으면 메일 버튼이 숨겨져요.
3. Settings → Pages → Source: **GitHub Actions**
4. Actions 탭에서 `daily` 를 수동 실행(Run workflow).
