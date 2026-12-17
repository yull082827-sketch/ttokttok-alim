// 브라우저 코드용 기능 스위치. astro.config.mjs 가 빌드할 때 globalThis.__HOUSING__ 을 true/false 로 바꿔 넣는다.
// 꺼져 있으면 청약 관련 코드가 배포 파일에서 빠진다. 테스트·스크립트(node)에서는 값이 없어 꺼짐.
// @ts-expect-error 빌드할 때 글자 그대로 바뀌는 이름이라 형식이 없다
export const HOUSING = globalThis.__HOUSING__;
