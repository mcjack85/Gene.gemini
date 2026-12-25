// 공식 상품안내 확인일입니다. 판매 개시일이나 가입 가능성을 뜻하지 않습니다.
// line은 상담용 주요 보장 분류입니다. 보험사 업권과 별도로 관리합니다.
// optionalCovers는 특약 보장만 확인되고 구성 단위가 확인되지 않은 경우입니다.
// options에는 구성 화면에서 실제로 선택할 수 있는 항목만 등록합니다.
const checked = "2026-12-25";
const kb = page => "https://www.kbinsure.co.kr/" + page + ".ec";
const hi = menu => "https://direct.hi.co.kr/service.do?m=" + menu;
const chubb = page => "https://www.chubb.com/kr-kr/business/" + page + ".html";
const nh = code => "https://www.nhlife.co.kr/ho/ig/HOIG0001M00.nhl?prodCd=N000" + code;
const planet = path => "https://www.lifeplanet.co.kr/" + path;

const property = [
  {
    id: "kb-car-personal", insurer: "KB손해보험", name: "KB자동차보험", version: "KB개인용",
    url: kb("CG301010011"), covers: ["auto_liability"],
    base: "개인용 자동차 사고로 타인에게 입힌 인적·물적 손해에 대한 배상책임을 다룹니다. 대인배상Ⅰ·Ⅱ와 대물배상의 한도 및 가입 범위를 구분해 확인하세요."
  },
  {
    id: "kb-home-fire", insurer: "KB손해보험", name: "KB주택화재보험", version: "주거용 건물·가재도구",
    url: kb("CG305030002"), covers: ["home_fire"],
    base: "증권에 기재한 보험목적물의 화재·벼락·폭발·파열에 따른 직접손해와 소방·피난손해 등을 보장합니다. 건물과 가재도구 중 가입 대상을 확인하세요."
  },
  {
    id: "kb-business-fire-2607", insurer: "KB손해보험", name: "KB 홈앤비즈케어종합보험(무배당)", version: "26.07 · 2종 비즈케어",
    url: kb("CG305020001"), covers: ["business_fire"],
    base: "일반·공장 물건용 비즈케어에서 화재로 인한 재산손해를 비교합니다. 주택용 1종과 구분하며 배상책임과 비용손해는 실제 가입 담보를 확인하세요."
  },
  {
    id: "hi-car-personal", insurer: "현대해상", name: "다이렉트 자동차보험(개인)", version: "개인용",
    url: hi("28680681ee"), covers: ["auto_liability"],
    base: "피보험자동차의 사고로 타인이 다치거나 타인의 재물이 손상된 경우 법률상 손해배상책임을 보장합니다. 대인배상Ⅱ의 가입 여부와 대물배상 한도를 확인하세요."
  },
  {
    id: "hi-home-fire", insurer: "현대해상", name: "다이렉트 주택화재상해보험", version: "주택 화재 보장",
    url: hi("484b2b22d8"), covers: ["home_fire"],
    base: "거주 형태와 보험목적물에 따라 주택 화재에 따른 재산손해를 설계합니다. 누수와 이웃 배상책임 등은 해당 담보 가입 여부를 확인하세요."
  },
  {
    id: "hi-business-fire", insurer: "현대해상", name: "다이렉트 사업장화재보험", version: "사업장용",
    url: hi("4f069a6ee1"), covers: ["business_fire"],
    base: "사업장 건물·시설·집기·상품 중 계약에 포함한 대상의 화재손해를 보장합니다. 업종과 사업자 유형별 가입 제한 및 점포휴업 등 별도 특약을 확인하세요."
  },
  {
    id: "hi-home-disaster", insurer: "현대해상", name: "풍수해·지진재해보험(주택)", version: "다이렉트 · 주택용",
    url: hi("b413858083"), covers: ["home_disaster"],
    base: "풍수해와 지진에 따른 주택 손해를 다루며 잔존물 제거비용과 보존비용도 안내합니다. 주택 종류와 층수에 따른 가입 제한을 확인하세요."
  },
  {
    id: "chubb-business-fire", insurer: "라이나손해보험", name: "화재보험", version: "기업보험 · 공장·일반화재",
    url: chubb("fire-insurance"), covers: ["business_fire"],
    base: "공장·사무실·점포 등의 건물과 기계, 집기 등 가입 대상에 발생한 화재·낙뢰 직접손해와 소방·피난손해를 보장합니다."
  },
  {
    id: "chubb-business-package-ii", insurer: "라이나손해보험", name: "에이스기업종합보험Ⅱ", version: "기업보험 · 사업장 재물",
    url: chubb("chubb-corporation-package-insurance-ii"), covers: ["business_fire"],
    base: "사업장의 화재·낙뢰손해를 기본으로 합니다. 전기위험과 풍수재해, 기계위험 및 영업배상책임은 추가 가입 여부와 대상 업종을 확인하세요."
  },
  {
    id: "chubb-elevator", insurer: "라이나손해보험", name: "승강기사고배상책임보험", version: "기업보험 · 승강기 관리",
    url: chubb("elevator-accidnet-reimbursement-insurance"), covers: ["elevator_liability"],
    base: "소유·사용·관리하는 승강기의 우연한 사고로 타인에게 발생한 손해에 대한 배상책임을 다룹니다. 의무가입 대상과 법정 최소 한도를 확인하세요."
  }
];

const life = [
  {
    id: "planet-term", insurer: "교보라이프플래닛생명", name: "(무)교보라플 정기보험", version: "순수보장형",
    url: planet("lpds2/insurance/term-life-insurance.dev"), covers: ["term_life"],
    base: "선택한 보험기간 중 사망을 보장하는 순수보장형입니다. 만기환급형과 구분하며 면책 사유와 납입면제 특약 조건을 확인하세요."
  },
  {
    id: "planet-whole", insurer: "교보라이프플래닛생명", name: "(무)교보라플 종신보험", version: "해약환급금 미지급형",
    url: planet("lpds2/insurance/whole-life-insurance.dev"), covers: ["whole_life"],
    base: "종신 사망보장 상품입니다. 고의적 사고 등 지급 제한과 중도 해지 시 환급 조건을 확인하세요. 연금 전환은 별도 요건이 있습니다."
  },
  {
    id: "nh-1207", insurer: "NH농협생명", name: "행복나눔NH정기보험(무배당)", version: "2404 · 1종 순수보장형",
    url: nh("1207"), covers: ["term_life"],
    base: "1종은 보험기간 중 사망을 보장하며 만기환급금이 없습니다. 20년 만기와 60·70·80세 만기 중 가입 가능한 기간을 확인하세요.",
    options: [{
      id: "fracture", covers: ["accident_fracture"], names: ["재해골절특약(무배당)_T"],
      condition: "가입내용의 선택특약입니다. 약관상 재해와 골절의 범위 및 특약 가입기간을 확인하세요."
    }]
  },
  {
    id: "nh-1224", insurer: "NH농협생명", name: "퍼펙트라이프NH종신보험(해약환급금일부지급형,무배당)", version: "2611",
    url: nh("1224"), covers: ["whole_life"],
    base: "사망보험금이 증가하는 구조의 종신보험입니다. 기본보험금의 체증 기간, 납입 방식과 해약환급금 일부지급 조건을 확인하세요."
  },
  {
    id: "nh-1201", insurer: "NH농협생명", name: "인생든든NH유니버셜종신보험(무배당,보증비용부과형)", version: "2601",
    url: nh("1201"), covers: ["whole_life"],
    base: "사망보장을 중심으로 요건 충족 시 유니버셜 기능을 이용할 수 있습니다. 사망보험금 증가는 체증형에 해당하며 보증비용과 계약유지 조건을 확인하세요."
  },
  {
    id: "nh-1135", insurer: "NH농협생명", name: "행복열매NH연금보험(무배당)", version: "2404",
    url: nh("1135"), covers: ["annuity"],
    base: "공시이율에 연동하는 연금보험입니다. 연금 개시 시점과 수령 방식, 비용 및 해약환급 조건을 확인하세요. 실제 연금액은 설계에 따라 달라집니다."
  }
];

const health = [
  {
    id: "planet-cancer", insurer: "교보라이프플래닛생명", name: "(무)교보라플 비갱신암보험", version: "해약환급금 미지급형 · 순수보장형",
    url: planet("lpds2/insurance/protection-cancer-insurance.dev"), covers: ["cancer_general"],
    base: "일반암 진단보험금을 보장합니다. 유방암·전립선암 등은 지급 기준이 다릅니다. 보장개시일과 1년 미만 감액을 확인하세요. 보험료 환급은 별도 특약입니다."
  },
  {
    id: "planet-heart", insurer: "교보라이프플래닛생명", name: "(무)교보라플 맞춤건강종합보험", version: "해약환급금 미지급형 · 뇌·심장 설계",
    url: planet("lpds2/insurance/non-renewable-personalized-health-insurance.dev?contentsGrouCd=brainheart_v2"),
    covers: [], optionalCovers: ["cerebro", "cardiac"],
    base: "뇌혈관질환 및 허혈성심장질환 진단보험금은 해당 특약 가입 시 보장합니다. 뇌출혈·급성심근경색증 진단 담보와 범위가 다르며 감액과 최초 지급 조건을 확인하세요."
  },
  {
    id: "planet-dental", insurer: "교보라이프플래닛생명", name: "(무)교보라플 치아보험", version: "다이렉트 · 치과치료",
    url: planet("lpds2/insurance/dental-care-insurance.dev"), covers: ["dental"],
    base: "충전·크라운·치수·보철 치료를 다룹니다. 치료별 보장개시일, 감액 기간과 연간 치아 개수 한도가 다릅니다."
  },
  {
    id: "nh-1178", insurer: "NH농협생명", name: "New안심케어NH실손의료비보험(갱신형,무배당)", version: "2605 · 일반 가입 구성",
    url: nh("1178"), covers: ["medical", "medical_severe", "medical_other"], bundled: true,
    base: "기본계약은 상해·질병 급여, 추가보장계약 1·2는 중증·비중증 비급여입니다. 원칙적으로 분리 가입할 수 없으며 전환·중복가입·병력 등에 예외가 있습니다. 1년 갱신, 5년 재가입 조건을 확인하세요."
  },
  {
    id: "nh-1218", insurer: "NH농협생명", name: "혈관튼튼NH건강보험(갱신형,비갱신형,무배당)", version: "실속형",
    url: nh("1218"), covers: ["vascular_treatment"],
    base: "뇌·심장 또는 특정순환계질환에 대해 약관에서 정한 치료비를 연간 1회 한도로 반복 보장합니다. 진단비와 지급 사유가 다릅니다."
  },
  {
    id: "nh-1167", insurer: "NH농협생명", name: "369새로나온NH암보험(무배당)", version: "암검사·수술 보장",
    url: nh("1167"), covers: ["cancer_surgery", "cancer_exam"],
    base: "주계약에 암수술자금과 암 CT·PET·MRI·초음파 등 검사급여금이 포함됩니다. 일반 검진까지 지급되는지 여부는 약관의 대상 검사와 지급 사유를 확인하세요."
  },
  {
    id: "nh-1064", insurer: "NH농협생명", name: "행복두배NH통합암보험(갱신형,비갱신형,무배당)", version: "2404 · 1종 갱신형",
    url: nh("1064"), covers: ["cancer_minor"], bundled: true,
    base: "소액암진단특약Ⅱ(갱신형,비갱신형,무배당)_C가 의무부가됩니다. 소액암 분류와 각 특약의 갱신 주기를 확인하세요.",
    options: [
      {
        id: "cancer-surgery", covers: ["cancer_surgery"], names: ["암수술특약Ⅱ(갱신형,무배당)_C"],
        condition: "암 수술의 정의와 지급 횟수를 확인하세요. 다빈치로봇암수술특약은 별도로 가입합니다."
      },
      {
        id: "targeted", covers: ["cancer_targeted"],
        names: ["플러스항암방사선·약물치료특약(갱신형,무배당)_C", "표적항암약물허가치료특약(갱신형,무배당)_C"],
        condition: "표적항암약물허가치료특약을 붙이려면 앞의 플러스항암방사선·약물치료특약이 필요합니다. 허가치료 기준을 확인하세요."
      }
    ]
  },
  {
    id: "nh-1206", insurer: "NH농협생명", name: "NH올원더풀기억안심치매보험(해약환급금일부지급형,무배당)", version: "2605",
    url: nh("1206"), covers: [],
    base: "치매 진단 후 생활자금은 선택특약에서 보장합니다. 치매보장 개시일과 진단 확정 기준을 확인하세요.",
    options: [{
      id: "dementia-income", covers: ["dementia"], names: ["치매생활자금특약(무배당)_W"],
      condition: "실속형과 종합형 중 하나만 선택합니다. 치매 단계에 따른 지급 기간과 매년 생존 조건을 확인하세요."
    }]
  },
  {
    id: "nh-1186", insurer: "NH농협생명", name: "NH올원더풀간병안심요양보험(무배당)", version: "간병·요양 선택특약",
    url: nh("1186"), covers: [],
    base: "간병과 장기요양 담보를 특약으로 선택합니다. 주계약의 가입 유형에 따라 선택 가능한 특약과 조건이 다릅니다.",
    options: [
      {
        id: "caregiver", covers: ["caregiver"], names: ["간병인사용입원(요양병원제외)특약(갱신형,비갱신형,무배당)_W"],
        condition: "요양병원은 제외합니다. 실제 간병인 사용 요건과 지급 일수를 확인하세요."
      },
      {
        id: "home-care", covers: ["home_care"], names: ["장기요양(1~5등급)방문요양보장특약(무)_W"],
        condition: "장기요양 1~5등급 적용과 방문요양 급여 이용 요건을 확인하세요."
      }
    ]
  },
  {
    id: "kb-medical-2609", insurer: "KB손해보험", name: "KB손보 실손의료비보장보험(무배당)", version: "26.09",
    url: kb("CG302090001"), covers: ["medical"],
    base: "상해·질병의 입원 및 통원 의료비 중 자기부담금을 제외한 보장대상 비용을 다룹니다. 비급여 특별약관의 동시 가입 조건, 1년 갱신과 5년 재가입을 확인하세요."
  },
  {
    id: "kb-senior-2609", insurer: "KB손해보험", name: "KB손보 노후실손의료비보장보험(무배당)", version: "26.09 · 노후실손",
    url: kb("CG306040001"), covers: ["medical"],
    base: "상품안내상 가입 연령은 50~90세입니다. 상해·질병 입원 및 통원 의료비의 연간 합산 한도와 통원 1회 한도, 자기부담금을 확인하세요."
  },
  {
    id: "kb-plus-2609", insurer: "KB손해보험", name: "KB 5.10.10 플러스 건강보험(연만기갱신형)(무배당)", version: "26.09",
    url: kb("CG302290001"), covers: [],
    base: "뇌·심장 주요치료비와 특정 질병 수술비는 해당 특약으로 설계합니다. 진단비와 치료비를 구분하고 갱신 조건을 확인하세요.",
    options: [
      {
        id: "vascular", covers: ["vascular_treatment"], names: ["2대질병(뇌, 심장) 주요치료비 특약"],
        condition: "상품 안내상 최초 진단 확정일부터 10년간 연간 1회 한도입니다. 대상 치료와 가입 초기 감액을 확인하세요."
      },
      {
        id: "surgery", covers: ["surgery"], names: ["116대질병수술비(I~VI) 특약"],
        condition: "약관에서 정한 116대 질병의 해당 수술에 한합니다. 질병 분류와 수술별 지급 기준을 확인하세요."
      }
    ]
  },
  {
    id: "kb-cancer-2607", insurer: "KB손해보험", name: "KB 9회주는 암보험Plus(무배당)", version: "26.07",
    url: kb("CG302260001"), covers: [], optionalCovers: ["cancer_integrated"],
    base: "통합암진단비는 해당 특약 가입 시 암 종류별로 보장합니다. 전이암 포함 범위와 암 보장개시일 및 지급 횟수 제한을 확인하세요."
  },
  {
    id: "kb-dental-2607", insurer: "KB손해보험", name: "KB The건강한 치아보험(무배당)", version: "26.07",
    url: kb("CG302130001"), covers: [], optionalCovers: ["dental"],
    base: "해당 특약 가입 시 치아 보존·보철 및 치수치료 등을 보장합니다. 질병·상해에 따른 면책·감액 기간과 치료 개수 한도를 확인하세요."
  },
  {
    id: "hi-child-dental", insurer: "현대해상", name: "굿앤굿어린이치아보험", version: "다이렉트 · 어린이용",
    url: hi("5c7c59a5c8"), covers: [], optionalCovers: ["dental"],
    base: "다이렉트 안내상 가입 연령은 2~14세입니다. 충치·잇몸질환과 보철치료 등은 해당 특약 가입이 필요합니다. 유치·영구치별 보장 조건을 확인하세요."
  }
];

export const additionalPlans = [
  ...property.map(p => ({ ...p, line: "손해보험" })),
  ...life.map(p => ({ ...p, line: "생명보험" })),
  ...health.map(p => ({ ...p, line: "제3보험" }))
].map(p => ({ checked, options: [], ...p }));
