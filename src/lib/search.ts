// 키워드 검색 규칙. 빌드(검색 파일 만들기)와 브라우저(검색어 다듬기)가 같은 규칙을 써야 결과가 어긋나지 않는다.

/** 소문자로 바꾸고 한글·영문·숫자 말고는 모두 띄어쓰기로 바꾼다 ("보건·의료" → "보건 의료") */
export function searchNorm(t: string): string {
  return (t || '').toLowerCase().replace(/[^0-9a-z가-힣]+/g, ' ').trim();
}

/** 검색어 → 낱말 목록. 낱말이 모두 들어 있어야 결과에 나온다 */
export function queryWords(q: string): string[] {
  return searchNorm(q).split(' ').filter(Boolean);
}

/**
 * 지원대상·지원내용·선정기준 전체를 겹치지 않는 낱말 모음으로 줄인다.
 * 같은 낱말이 여러 번 나와도 한 번만 넣어서, 본문 전체를 검색하면서도 파일 크기는 예전(앞 220자만)과 같게 유지한다.
 * 서비스명에 이미 있는 낱말은 목록 파일에 있으니 뺀다.
 */
export function searchBody(name: string, body: string): string {
  const inName = searchNorm(name);
  const seen = new Set<string>();
  for (const w of searchNorm(body).split(' ')) if (w.length > 1 && !inName.includes(w)) seen.add(w);
  return [...seen].join(' ');
}

/** 검색 대상 문자열(이름·요약·기관 + 본문 낱말)에 낱말이 모두 들어 있는지 */
export function hits(hay: string, words: string[]): boolean {
  return words.every((w) => hay.includes(w));
}
