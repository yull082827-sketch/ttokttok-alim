// API 키 없이 화면을 확인하기 위한 샘플 데이터 (API 원본과 같은 모양).
// 실제 지원금이 아니다. 사이트에는 "샘플 데이터" 배너가 뜬다.
type Raw = Record<string, unknown>;

function addDays(today: string, n: number) {
  const t = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) + n));
  return t.toISOString().slice(0, 10);
}
const dot = (d: string) => d.replace(/-/g, '.');
const compact = (d: string) => d.replace(/-/g, '') + '090000';

interface S {
  name: string;
  field: string;
  agency: string;
  agencyType: string;
  type: string;
  summary: string;
  target: string;
  content: string;
  deadline: (t: string) => string;
  ages?: [number, number];
  codes?: string[];
  createdAgo: number;
}

const items: S[] = [
  { name: '[샘플] 청년 월세 지원', field: '주거·자립', agency: '국토교통부', agencyType: '중앙행정기관', type: '현금지급', summary: '무주택 청년의 월세 부담을 덜기 위해 월세 일부를 지원합니다.', target: '만 19~34세 무주택 청년(부모와 따로 거주)', content: '월 최대 20만원, 최대 12개월 지원', deadline: (t) => `${dot(addDays(t, -30))} ~ ${dot(addDays(t, 5))}`, ages: [19, 34], codes: ['JA0404', 'JA0412'], createdAgo: 40 },
  { name: '[샘플] 청년 교통비 환급', field: '생활안정', agency: '서울특별시', agencyType: '지방자치단체', type: '현금지급', summary: '대중교통을 자주 이용하는 청년의 교통비 일부를 돌려드립니다.', target: '서울시 거주 만 19~39세', content: '대중교통 이용금액의 20% 환급(월 최대 3만원)', deadline: () => '상시 신청', ages: [19, 39], createdAgo: 3 },
  { name: '[샘플] 청년 자산형성 통장', field: '생활안정', agency: '보건복지부', agencyType: '중앙행정기관', type: '현금지급', summary: '일하는 청년이 저축하면 정부가 같은 금액을 더해 드립니다.', target: '만 19~34세 근로 청년', content: '본인 저축 월 10만원 시 정부 지원금 월 10만원 적립', deadline: (t) => `${addDays(t, -10).slice(0, 4)}년 ${+addDays(t, -10).slice(5, 7)}월 ${+addDays(t, -10).slice(8, 10)}일 ~ ${+addDays(t, 12).slice(5, 7)}월 ${+addDays(t, 12).slice(8, 10)}일`, ages: [19, 34], codes: ['JA0326'], createdAgo: 20 },
  { name: '[샘플] 국민취업지원제도 구직촉진수당', field: '고용·창업', agency: '고용노동부', agencyType: '중앙행정기관', type: '현금지급', summary: '취업을 준비하는 분께 구직활동 기간 동안 수당과 취업 지원을 제공합니다.', target: '만 15~69세 구직자', content: '월 50만원 x 6개월 구직촉진수당, 취업지원 서비스', deadline: () => '연중 상시 (예산 소진 시 조기 마감)', ages: [15, 69], codes: ['JA0327'], createdAgo: 200 },
  { name: '[샘플] 첫만남 이용권', field: '임신·출산', agency: '보건복지부', agencyType: '중앙행정기관', type: '이용권', summary: '출생 아동 가정에 출산 초기 양육 비용을 바우처로 드립니다.', target: '출생신고된 아동의 보호자', content: '첫째 200만원, 둘째 이상 300만원 바우처', deadline: () => '출생일로부터 1년 이내', codes: ['JA0303'], createdAgo: 300 },
  { name: '[샘플] 임산부 교통비 지원', field: '임신·출산', agency: '경기도 수원시', agencyType: '지방자치단체', type: '현금지급', summary: '임산부의 병원 이동 등에 드는 교통비를 지원합니다.', target: '수원시 거주 임산부', content: '1인당 70만원(지역화폐)', deadline: (t) => `${dot(addDays(t, -60))}~${dot(addDays(t, 2))}`, codes: ['JA0302'], createdAgo: 5 },
  { name: '[샘플] 영아 가정 양육수당', field: '보육·교육', agency: '보건복지부', agencyType: '중앙행정기관', type: '현금지급', summary: '어린이집 등을 이용하지 않는 영아 가정에 양육수당을 드립니다.', target: '가정에서 양육하는 0~2세 아동 보호자', content: '월 10만~20만원', deadline: () => '상시', codes: ['JA0303', 'JA0411'], createdAgo: 500 },
  { name: '[샘플] 다자녀 가구 공공요금 감면', field: '생활안정', agency: '부산광역시', agencyType: '지방자치단체', type: '감면', summary: '다자녀 가구의 상하수도 요금 일부를 감면합니다.', target: '부산시 거주 2자녀 이상 가구', content: '상하수도 요금 월 최대 30% 감면', deadline: () => '상시', codes: ['JA0411'], createdAgo: 100 },
  { name: '[샘플] 한부모가족 아동양육비', field: '생활안정', agency: '여성가족부', agencyType: '중앙행정기관', type: '현금지급', summary: '저소득 한부모가족의 아동 양육비를 지원합니다.', target: '기준 중위소득 63% 이하 한부모가족', content: '자녀 1인당 월 23만원', deadline: () => '상시 신청', codes: ['JA0403', 'JA0202'], createdAgo: 400 },
  { name: '[샘플] 장애인 보조기기 지원', field: '보건·의료', agency: '보건복지부', agencyType: '중앙행정기관', type: '현물지급', summary: '장애인의 일상생활에 필요한 보조기기를 지원합니다.', target: '등록 장애인', content: '보조기기 구입비 지원(품목별 한도)', deadline: (t) => `${addDays(t, 25).slice(0, 4)}. ${+addDays(t, 25).slice(5, 7)}. ${+addDays(t, 25).slice(8, 10)}.까지`, codes: ['JA0328'], createdAgo: 2 },
  { name: '[샘플] 대학생 국가장학금', field: '보육·교육', agency: '교육부', agencyType: '중앙행정기관', type: '현금지급', summary: '대학생의 등록금 부담을 줄이기 위해 소득 구간에 따라 장학금을 드립니다.', target: '국내 대학 재학생', content: '소득 구간별 연 최대 570만원', deadline: (t) => `1차: ${dot(addDays(t, -40))}~${dot(addDays(t, -20))}, 2차: ${dot(addDays(t, 1))}~${dot(addDays(t, 20))}`, codes: ['JA0320', 'JA0203'], createdAgo: 1 },
  { name: '[샘플] 어르신 일자리 사업', field: '고용·창업', agency: '서울특별시 강남구', agencyType: '지방자치단체', type: '일자리', summary: '어르신께 지역 공익활동 일자리를 제공합니다.', target: '강남구 거주 만 65세 이상', content: '월 30시간 활동, 활동비 월 29만원', deadline: (t) => `${dot(addDays(t, 6))}까지`, ages: [65, 0], createdAgo: 8 },
  { name: '[샘플] 노인 맞춤 돌봄 서비스', field: '보호·돌봄', agency: '보건복지부', agencyType: '중앙행정기관', type: '서비스', summary: '혼자 생활하기 어려운 어르신께 안부 확인과 생활 지원을 제공합니다.', target: '만 65세 이상 독거·취약 노인', content: '방문 안부 확인, 가사 지원, 외출 동행', deadline: () => '상시', ages: [65, 0], codes: ['JA0404'], createdAgo: 600 },
  { name: '[샘플] 신혼부부 전세자금 이자 지원', field: '주거·자립', agency: '경기도', agencyType: '지방자치단체', type: '현금지급', summary: '신혼부부의 전세자금 대출 이자 일부를 지원합니다.', target: '경기도 거주 혼인 7년 이내 무주택 신혼부부', content: '대출잔액의 최대 1.2% 이자 지원(연 최대 150만원)', deadline: (t) => `${dot(addDays(t, -5))} ~ ${dot(addDays(t, 45))} (예산 소진 시 조기 마감)`, codes: ['JA0412'], createdAgo: 4 },
  { name: '[샘플] 농업인 영농 정착 지원', field: '농림축산어업', agency: '농림축산식품부', agencyType: '중앙행정기관', type: '현금지급', summary: '청년 농업인의 초기 영농 정착을 돕습니다.', target: '만 18~39세 독립 영농 경력 3년 이하', content: '월 최대 110만원, 최장 3년', deadline: () => '예산 소진 시까지', ages: [18, 39], codes: ['JA0313'], createdAgo: 30 },
  { name: '[샘플] 긴급 생계 지원', field: '생활안정', agency: '보건복지부', agencyType: '중앙행정기관', type: '현금지급', summary: '갑작스러운 위기로 생계가 어려운 가구를 지원합니다.', target: '위기 사유가 발생한 저소득 가구', content: '4인 가구 기준 월 약 180만원', deadline: () => '위기 상황 발생 시 수시', codes: ['JA0201'], createdAgo: 700 },
  { name: '[샘플] 문화누리카드', field: '문화·환경', agency: '문화체육관광부', agencyType: '중앙행정기관', type: '이용권', summary: '문화·여행·체육 활동에 쓸 수 있는 카드를 드립니다.', target: '기초생활수급자 및 차상위계층(만 6세 이상)', content: '1인당 연 13만원', deadline: (t) => `${addDays(t, -50).slice(0, 4)}년 ${+addDays(t, -50).slice(5, 7)}월 ~ ${addDays(t, 30).slice(0, 4)}년 ${+addDays(t, 30).slice(5, 7)}월`, ages: [6, 0], codes: ['JA0201'], createdAgo: 90 },
  { name: '[샘플] 국가유공자 의료비 지원', field: '보건·의료', agency: '국가보훈부', agencyType: '중앙행정기관', type: '현금지급', summary: '국가유공자와 유족의 의료비 일부를 지원합니다.', target: '국가보훈대상자', content: '본인부담 진료비 감면', deadline: () => '상시', codes: ['JA0329'], createdAgo: 800 },
  { name: '[샘플] 다문화가족 방문 교육', field: '보육·교육', agency: '인천광역시 연수구', agencyType: '지방자치단체', type: '서비스', summary: '다문화가족에 한국어·자녀 생활 교육을 방문해서 제공합니다.', target: '연수구 거주 다문화가족', content: '주 1~2회 방문 교육(최대 10개월)', deadline: () => '문의처로 확인', codes: ['JA0401'], createdAgo: 6 },
  { name: '[샘플] 구직 청년 면접 정장 대여', field: '고용·창업', agency: '대전광역시', agencyType: '지방자치단체', type: '현물지급', summary: '면접을 앞둔 청년에게 정장을 무료로 빌려드립니다.', target: '대전시 거주 만 18~39세 구직 청년', content: '연 10회까지 무료 대여', deadline: () => '상시', ages: [18, 39], codes: ['JA0327'], createdAgo: 12 },
  { name: '[샘플] 에너지 바우처', field: '생활안정', agency: '산업통상자원부', agencyType: '중앙행정기관', type: '이용권', summary: '에너지 취약 가구의 냉난방비를 지원합니다.', target: '생계·의료급여 수급 가구 중 노인·영유아·장애인 등 포함 가구', content: '가구원 수별 연 약 30만~70만원', deadline: (t) => `'${addDays(t, -20).slice(2, 4)}.${+addDays(t, -20).slice(5, 7)}.${+addDays(t, -20).slice(8, 10)}.~${+addDays(t, 14).slice(5, 7)}.${+addDays(t, 14).slice(8, 10)}.`, codes: ['JA0201', 'JA0328'], createdAgo: 15 },
  { name: '[샘플] 반려동물 진료비 지원', field: '문화·환경', agency: '제주특별자치도', agencyType: '지방자치단체', type: '현금지급', summary: '취약계층 반려동물의 기초 진료비를 지원합니다.', target: '제주도 거주 수급자·차상위', content: '마리당 최대 20만원', deadline: (t) => `${dot(addDays(t, -90))} ~ ${dot(addDays(t, -3))}`, createdAgo: 95 },
  { name: '[샘플] 산후 건강관리 서비스', field: '임신·출산', agency: '세종특별자치시', agencyType: '지방자치단체', type: '서비스', summary: '출산 가정에 산후 건강관리사를 보내 드립니다.', target: '세종시 거주 출산 가정', content: '5~25일 방문 서비스, 본인부담금 일부 지원', deadline: () => '출산 예정일 40일 전부터 출산 후 30일까지', codes: ['JA0302', 'JA0303'], createdAgo: 1 },
  { name: '[샘플] 1인 가구 안심 홈세트', field: '행정·안전', agency: '서울특별시 마포구', agencyType: '지방자치단체', type: '현물지급', summary: '혼자 사는 분께 문 열림 센서 등 안전 장비를 드립니다.', target: '마포구 거주 1인 가구', content: '스마트 초인종, 문 열림 센서, 창문 잠금장치', deadline: (t) => `${dot(addDays(t, 3))}까지 (선착순)`, codes: ['JA0404'], createdAgo: 2 },
];

export function sampleRaw(today: string): { list: Raw[]; details: Raw[]; conds: Raw[] } {
  const list: Raw[] = [];
  const details: Raw[] = [];
  const conds: Raw[] = [];
  items.forEach((s, i) => {
    const id = `SAMPLE${String(i + 1).padStart(4, '0')}`;
    const created = compact(addDays(today, -s.createdAgo));
    list.push({
      서비스ID: id,
      서비스명: s.name,
      서비스목적요약: s.summary,
      서비스분야: s.field,
      지원대상: s.target,
      선정기준: '세부 선정 기준은 신청처 공고문을 확인하세요.',
      지원내용: s.content,
      지원유형: s.type,
      신청방법: '온라인 신청 또는 주소지 행정복지센터 방문',
      신청기한: s.deadline(today),
      소관기관명: s.agency,
      소관기관유형: s.agencyType,
      부서명: '샘플 담당 부서',
      접수기관: '주소지 행정복지센터',
      전화문의: '정부민원안내콜센터 110',
      상세조회URL: 'https://www.gov.kr/portal/rcvfvrSvc/main',
      사용자구분: '개인',
      조회수: 1000 + i * 37,
      등록일시: created,
      수정일시: created,
    });
    details.push({
      서비스ID: id,
      구비서류: '신분증\n주민등록등본 1부\n소득 확인 서류(해당자)',
      본인확인필요구비서류: '',
      공무원확인구비서류: '주민등록표 등본',
      온라인신청사이트URL: '',
      문의처: '정부민원안내콜센터 110',
      법령: '',
    });
    if (s.ages || s.codes) {
      const c: Raw = { 서비스ID: id };
      if (s.ages) {
        c['JA0110'] = s.ages[0];
        c['JA0111'] = s.ages[1];
      }
      for (const code of s.codes ?? []) c[code] = 'Y';
      conds.push(c);
    }
  });
  return { list, details, conds };
}
