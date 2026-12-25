// 담보 카테고리(표준) — 매칭의 기준
const COVERAGE_CATEGORIES = {
  medical:         "실손의료비",
  medical_severe:  "중증 비급여 실손",
  medical_other:   "비중증 비급여 실손",
  cancer_general:  "일반암 진단비",
  cancer_integrated: "통합암 진단비",
  cancer_exam:      "암 검사비",
  cancer_direct:   "암 직접치료비",
  cancer_surgery:  "암 수술비",
  cancer_visit:    "상급종합병원 암 치료 통원비",
  polyp_surgery:   "8대기관 폴립 수술비",
  cancer_targeted: "표적항암·항암치료비",
  cancer_minor:    "유사암·소액암",
  cerebro:         "뇌혈관질환 진단비",
  cardiac:         "허혈성심장질환 진단비",
  vascular_treatment: "뇌·심장 주요치료비",
  dental:           "치과치료비",
  caregiver:        "간병인 사용 입원비",
  home_care:        "장기요양 방문요양",
  dementia:        "치매·간병(LTC)",
  diabetes:        "당뇨·대사 관리",
  surgery:         "질병 수술비",
  hospital:        "질병 입원비",
  liver:           "간질환 보장",
  term_life:       "정기 사망보장",
  whole_life:      "종신 사망보장",
  annuity:         "노후 연금",
  accident_fracture: "재해 골절",
  auto_liability:  "자동차 대인·대물배상",
  home_fire:       "주택 화재손해",
  home_disaster:   "주택 풍수해·지진",
  business_fire:   "사업장 화재손해",
  elevator_liability: "승강기사고 배상책임"
};

const INSURANCE_LINES = ["손해보험", "생명보험", "제3보험"];

// 서버도 같은 담보 코드만 허용합니다.
if (typeof module !== "undefined") module.exports = COVERAGE_CATEGORIES;
