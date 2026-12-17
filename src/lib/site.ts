// 서비스 이름. 바꾸면 화면·탭 제목·홈 화면 앱 이름이 함께 바뀐다.
// 주의: 문장에 {SITE_NAME}을 넣을 때 조사는 받침 있는 이름 기준(은·이·을)으로 쓴다.
export const SITE_NAME = '똑똑알림';
export const SITE_TAGLINE = '나에게 맞을 수 있는 지원금, 신청까지 차근차근 챙겨요';
export const DISCLAIMER =
  '이 사이트는 정부 공식 사이트가 아닙니다. 공공데이터를 정리해 보여주는 비공식 안내 서비스입니다.';
export const DATA_SOURCE = '행정안전부 대한민국 공공서비스(혜택) 정보, 공공데이터포털';
/**
 * 콘텐츠 보안 정책. 외부 스크립트·외부 전송을 모두 막는다.
 * 페이지 <meta> 와 public/_headers(실제 HTTP 헤더, Cloudflare Pages·Netlify 용)에 같은 값이 들어간다. 테스트가 둘이 같은지 확인한다.
 */
export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://ttokttok-alim.goatcounter.com; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'self'; manifest-src 'self'";

export const DATA_SOURCE_URL = 'https://www.data.go.kr/data/15113968/openapi.do';

/** <script> 안에 넣는 JSON: 데이터에 "</script>"가 섞여도 태그를 탈출하지 못하게 < > & 를 이스케이프 */
export const safeJson = (v: unknown) => JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

/** BASE_PATH 를 붙인 사이트 내부 경로 */
export function u(path: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return base + (path.startsWith('/') ? path : '/' + path);
}

// 오류 신고 (결정 #7: 구글 폼). 상세 페이지에서 지원금 이름·ID·주소와 신고 종류를 미리 채워 연다.
// entry 번호는 폼 질문의 고유 번호다. 폼에서 질문을 지우고 다시 만들면 번호가 바뀌니 tests/report-form.test.ts 와 함께 고칠 것.
export const REPORT_FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSerLtDXVStlrfXSop6iZO5zhiOblx8YIooGGl7Qi4NHDOIJEg/viewform';
const RF_KIND = 'entry.276769699'; // 어떤 내용인가요? (객관식, 보기 글자와 정확히 같아야 선택됨)
const RF_TARGET = 'entry.1971507881'; // 지원금 이름 또는 페이지 주소
export const REPORT_KINDS = { wrong: '지원금 정보가 틀려요', link: '신청 링크가 안열려요' } as const;

export function reportFormUrl(kind?: keyof typeof REPORT_KINDS, target?: { id: string; name: string; url: string }): string {
  const q = new URLSearchParams({ usp: 'pp_url' });
  if (kind) q.set(RF_KIND, REPORT_KINDS[kind]);
  if (target) q.set(RF_TARGET, `${target.name} (서비스ID ${target.id}) ${target.url}`);
  return `${REPORT_FORM}?${q}`;
}
