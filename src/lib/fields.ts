// 서비스분야 → 영문 슬러그 (구독 캘린더 파일 이름, URL 용)
const KNOWN: Record<string, string> = {
  '생활안정': 'living',
  '주거·자립': 'housing',
  '보육·교육': 'education',
  '고용·창업': 'jobs',
  '보건·의료': 'health',
  '행정·안전': 'safety',
  '임신·출산': 'birth',
  '보호·돌봄': 'care',
  '문화·환경': 'culture',
  '농림축산어업': 'agriculture',
};

export function fieldSlug(field: string): string {
  if (KNOWN[field]) return KNOWN[field];
  let h = 0;
  for (const ch of field) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return 'f' + h.toString(36);
}
