import { z } from "zod";

const Month = z.number().int().min(1).max(12);
const Unit01 = z.number().min(0).max(1);
const Dist = z.object({ mean: z.number(), sd: z.number().min(0) });

export const EventSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["gift", "seasonal", "festival"]),
  month: Month,
  days: z.array(z.number().int().min(1)).min(1),
  /** 비어 있으면 모든 페르소나 */
  tags: z.array(z.string()).default([]),
  /** 비어 있으면 모든 품목군 */
  categories: z.array(z.string()).default([]),
  /** 이 기간에 특히 찾는 작물 (선호 ×1.2) */
  crops: z.array(z.string()).default([]),
  /** 지정하면 그 판매처 수요만 증가 */
  channel: z.enum(["online", "local"]).optional(),
  needMultiplier: z.number().min(0),
  budgetMultiplier: z.number().positive().default(1),
  /** 선물은 가격을 덜 따짐 (1보다 작으면 덜 민감) */
  priceSensitivityMultiplier: z.number().positive().default(1),
  /**
   * 명절 성수기 시세 상승: 이벤트 기간과 그 전 priceLeadDays일 동안 해당 작물의 도매 시세·소매 기준가 × (1 + priceLift).
   * 공급도 늘지만 수요가 더 늘어 값이 오름
   */
  priceLift: z.number().min(0).default(0),
  priceLeadDays: z.number().int().min(0).default(0),
});

export const CalendarSchema = z.object({
  daysPerMonth: z.number().int().min(1),
  realDaysPerMonth: z.number().int().min(1),
  /** 게임 하루를 몇 번에 나눠 파는지 (2 = 오전·오후). 신선도는 회차마다 쌓임 */
  sessionsPerDay: z.number().int().min(1).max(4).default(1),
  /** 상온 창고 온도와 노화 속도. 작물 shelfLifeDays는 referenceC에서 잰 상온 보관 일수 */
  roomTemperature: z.object({
    monthlyC: z.array(z.number()).length(12),
    referenceC: z.number(),
    q10: z.number().min(1),
    minRate: z.number().positive().default(0.3),
    maxRate: z.number().positive().default(3),
    verified: z.boolean().default(false),
    source: z.string().optional(),
  }).optional(),
  events: z.array(EventSchema),
});

export const CategorySchema = z.object({ id: z.string(), name: z.string() });

/**
 * 결정 요인. scope = 어디에 붙는 값인가:
 * raw 원물(과일 자체: 품질·신선도·원산지) → 과일 값에만 곱함, package 포장(선물 품격) → 포장·선물 값에만,
 * listing 상품·판매자 전체(리뷰 평점) → 둘 다
 */
export const FactorSchema = z.object({ id: z.string(), name: z.string(), baseline: Unit01, scope: z.enum(["raw", "package", "listing"]).default("raw") });
/**
 * 바이어 상담 (선물 세트 납품·기업 견적). 점수 = Σ 가중 × 항목, 통과 확률 = 1 / (1 + exp(−(점수 − passScore) ÷ spread)).
 * 항목: quality 과일 품질 − 업체 기준, presentation 포장 품격 − 업체 기대, price 정보 수준 협상(가격표 근거), brand 브랜드 신뢰 − 0.3, track 납품 실적(시즌 수 ÷ 4, 최대 1)
 */
export const MeetingSchema = z.object({
  /** 납품일(선물 시즌 첫날) 며칠 전부터 상담할 수 있고, 며칠 전까지 계약해야 그 시즌 발주가 옴 (게임 일수). 기업은 쓰지 않음 */
  opensDays: z.number().int().min(0).default(0),
  deadlineDays: z.number().int().min(0).default(0),
  /** 한 번 상담에 드는 가족 노동(준비·이동·상담), 비용(출장·자료), 샘플 세트 수 */
  hours: z.number().min(0),
  cost: z.number().min(0),
  sampleSets: z.number().int().min(0),
  weights: z.object({
    quality: z.number().min(0), presentation: z.number().min(0), price: z.number().min(0), brand: z.number().min(0), track: z.number().min(0),
    /** 준비물(materials) 완성도 평균 − 0.5 (없는 준비물은 0) */
    materials: z.number().min(0).default(0),
  }),
  /** 상담할 자격: 끝나 있어야 하는 준비물·개발 사업 (developmentProjects id) */
  requires: z.array(z.string()).default([]),
  /** 점수에 들어가는 준비물 (완성도 평균) */
  materials: z.array(z.string()).default([]),
  passScore: z.number(),
  spread: z.number().positive(),
  /** 기업 견적: 비교 대상(다른 업체 선물 세트)의 과일 품질·포장 품격. 점수 항목은 내 값 − 이 값 */
  rivalQuality: Unit01.optional(),
  rivalPresentation: Unit01.optional(),
  /** 떨어지면 며칠 뒤 다시 상담 */
  retryDays: z.number().int().min(1).default(7),
  verified: z.boolean().default(false),
  _note: z.string().optional(),
});

export const LANDS = ["orchard", "field", "paddy", "greenhouse", "shed"] as const;
export type Land = (typeof LANDS)[number];

export const CropSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  cheongdo: z.boolean(),
  kind: z.enum(["annual", "perennial"]),
  /** 땅 종류 (DESIGN 10-31): 과수원 · 밭 · 논(미나리꽝 포함) · 시설(하우스) · 재배사(버섯) */
  land: z.enum(LANDS).default("field"),
  plantMonths: z.array(Month).min(1),
  harvestMonths: z.array(Month).min(1),
  /**
   * 수확기 모양 (자료가 있는 작물). harvest: 달마다 하루 수확량 배수 (수확 달 평균 1로 맞춰 씀),
   * price: 달마다 도매 시세 배수 (수확량 가중 평균 1로 맞춰 씀, 물량 탄력 대신 씀). 없으면 seasonPeakiness 곡선과 물량 탄력
   */
  season: z.object({
    harvest: z.record(z.string(), z.number().min(0)),
    price: z.record(z.string(), z.number().positive()),
    verified: z.boolean().default(false),
    source: z.string(),
  }).optional(),
  /** 실제 일수: 심은 뒤 첫 수확까지 (한해살이) */
  growDays: z.number().int().min(0),
  /** 묘목을 심은 뒤 첫 수확까지 햇수 (여러해살이) */
  yearsToFirstHarvest: z.number().int().min(0),
  /** 실제 일수: 수확기 안에서 다시 수확하기까지, 0이면 한 번만 */
  regrowDays: z.number().int().min(0),
  unit: z.string(),
  /** 실제 면적 기준 재배 자료 (10a = 1,000㎡ ≈ 300평). 있으면 아래 밭 1칸(1a) 값들을 여기서 계산 */
  farming: z.object({
    /** 판매 단위 1개의 무게(kg) */
    unitKg: z.number().positive(),
    /** 10a당 연 수량(kg) */
    yieldKgPer10a: z.number().positive(),
    /** 10a당 연 경영비 중 자재·기계·기타 (노동비·판매비 제외) */
    operatingCostPer10a: z.number().min(0),
    /** 10a당 연 감가상각 (대농구·영농시설·과수원 조성비). 없으면 economy.fixedCosts 기본값 */
    depreciationPer10a: z.number().min(0).optional(),
    /** 10a당 연 노동 시간 */
    laborHoursPer10a: z.number().min(0),
    /** 노동·경영비 중 수확 작업 비중 (나머지는 1년 동안 고르게) */
    harvestShare: Unit01,
    /** 수확 외 작업(전정·적과·봉지 씌우기·방제·정식 등)의 달별 비중 ("5": 3 → 5월에 많음). 관리 비용·노동이 이 비중대로 나뉨 */
    /** 수치의 근거 (자료명·연도, 2차 자료 여부) */
    source: z.string().optional(),
    careWeights: z.partialRecord(z.enum(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]), z.number().positive()).optional(),
    verified: z.boolean().default(false),
  }).optional(),
  /** 밭 1칸(1a)의 수확 1회 수량. farming이 있으면 자동 계산 */
  yieldPerPlot: z.number().min(0).default(0),
  basePrice: z.number().positive(),
  /** 판매 단위당 경영비(노동비 제외). farming이 있으면 자동 계산 */
  productionCost: z.number().min(0).default(0),
  /** 밭 1칸(1a)의 연 경영비·노동 시간 (자동 계산) */
  operatingCostPerPlot: z.number().min(0).default(0),
  laborHoursPerPlot: z.number().min(0).default(0),
  /** 밭 1칸(1a)의 연 감가상각 (자동 계산, 없으면 기본값 사용) */
  depreciationPerPlot: z.number().min(0).optional(),
  harvestShare: Unit01.default(0.4),
  /** 관리 작업의 달별 몫 (index 0 = 1월, 합계 1). 자동 계산, 기본은 12개월 고르게 */
  careShare: z.array(z.number().min(0)).length(12).default(Array.from({ length: 12 }, () => 1 / 12)),
  /** 상온 보관 일수 (calendar.roomTemperature.referenceC 기준, 실제 일수) */
  shelfLifeDays: z.number().positive(),
  /** 보관 일수 근거 */
  shelfNote: z.string().optional(),
  /** 택배 파손 위험 배수 (1 = 보통, 무른 과일은 크게, 곡물·뿌리채소는 작게) */
  parcelFragility: z.number().min(0).default(1),
  /** 실제 일수: 수확 후 최상 가치 유지 기간. 이후 shelfLifeDays까지 minValue로 하락 */
  peakDays: z.number().min(0).optional(),
  minValue: Unit01.default(0.5),
  /** 생산 단가 구성 비율 (없으면 economy.costShares) */
  costShares: z.record(z.string(), Unit01).optional(),
  /** 전국 농가 풀에서 이 작물을 키우는 정도 (없으면 경쟁 농가 없음) */
  supply: z.object({
    /** 재배 비중: 전체 농가 중 이 작물을 키우는 농가 비율의 상대값 (작목 선택 가중치) */
    growerShare: Unit01,
    /** 농가 한 곳의 평균 재배 규모 (플레이어 밭 단위) */
    typicalPlots: z.number().positive(),
    /** 지역별 재배 집중도 (농가 수 대비 배수, "*" = 나머지 지역, 기본 1) */
    regionWeights: z.record(z.string(), z.number().min(0)).default({}),
    verified: z.boolean().default(false),
  }).optional(),
  note: z.string().default(""),
  verified: z.boolean().default(false),
});

export const PersonaSchema = z.object({
  id: z.string(),
  name: z.string(),
  share: z.number().positive(),
  tags: z.array(z.string()).default([]),
  needRate: z.record(z.string(), z.number().min(0)),
  priceSensitivity: Dist,
  weights: z.record(z.string(), Dist),
  relationWeight: Dist,
  budgetPerOrder: Dist,
  onlinePreference: Dist,
  cropAffinity: z.record(z.string(), z.number().positive()).default({}),
  followPropensity: Unit01,
  reviewPropensity: Unit01,
  /** 홍보·광고 채널별 반응도 (0 = 반응 없음) */
  channelAffinity: z.record(z.string(), z.number().min(0)).default({}),
});

export const SellerTypeSchema = z.object({
  id: z.string(),
  name: z.string(),
  count: z.number().int().min(0),
  channels: z.array(z.enum(["online", "local"])).min(1),
  categories: z.array(z.string()).default([]),
  crops: z.array(z.string()).default([]),
  priceMultiplier: Dist,
  attributes: z.record(z.string(), Unit01),
  customerShippingFee: z.number().min(0),
  /** 납품처로서의 조건 (대형마트·백화점·동네 마트는 경쟁 판매자이면서 납품처) */
  buyer: z.object({
    name: z.string(),
    /** 납품 가능한 사업 단계 */
    minStage: z.string(),
    /** 납품가 = 산지 경락 기대가 × priceRate × 상품 가치 (중도매인을 거치지 않아 보통 1보다 큼) */
    priceRate: z.number().positive(),
    /** 이 품질 이상만 받음 */
    minQuality: Unit01,
    /** 작물별 하루 최대 납품량 (유형 전체) */
    dailyCapPerCrop: z.number().int().min(0),
    /** 물류·검품 비용 (원/단위) */
    logisticsPerUnit: z.number().min(0),
    settlementDays: z.number().int().min(0),
    /** 실제로 필요한 서류·조건 (리포트 안내용) */
    requires: z.array(z.string()).default([]),
  }).optional(),
  /** -1 = 무제한 (supplyShare가 있으면 그것을 씀) */
  stockPerDay: z.number().int().min(-1),
  /**
   * 경쟁업체 재고 (DESIGN 10-29): 이 판매자 한 곳이 그날 작물별 도매 물량(전국 농가 출하, 1/1000 규모)에서 사 오는 몫.
   * 제철이 아니면 저장 가능한 작물만 farms.retailStock 규칙으로 줄어든 양
   */
  supplyShare: z.number().min(0).optional(),
  sellsOutOfSeason: z.boolean(),
  exposure: Unit01,
  /** 며칠마다 시세를 보고 가격을 다시 정하는지 */
  repriceEveryDays: z.number().int().min(1).default(7),
  /** 시세 변화를 가격에 반영하는 정도 (0 = 고정가, 1 = 시세 그대로) */
  marketFollow: Unit01.default(1),
});

export const FARM_CHANNELS = ["auction", "collector", "contract", "local", "online"] as const;
export type FarmChannel = (typeof FARM_CHANNELS)[number];

/** 농가 판매 성향: 주력 판매처, 키우는 작물, 재배 규모, 온라인 판매 방식 */
export const FarmerPersonaSchema = z.object({
  id: z.string(),
  name: z.string(),
  share: z.number().positive(),
  /** 판매처별 물량 비중 (합계는 자동 정규화) */
  channels: z.partialRecord(z.enum(FARM_CHANNELS), z.number().min(0)),
  /** 작물 id 또는 품목군 id → 그 작물을 키울 확률 배수 */
  cropFocus: z.record(z.string(), z.number().min(0)).default({}),
  /** 농가 한 곳이 키우는 작물 수 (주 작목 1 + 계절이 다른 부 작목) */
  cropsPerFarm: z.object({ min: z.number().int().min(1), max: z.number().int().min(1) }).default({ min: 1, max: 3 }),
  /** 작물 id 또는 품목군 id 또는 "default" → 재배 규모 배수 (작물 typicalPlots에 곱함) */
  plotScale: z.record(z.string(), Dist).refine((r) => "default" in r, { message: "plotScale에 default가 필요합니다" }),
  /** 온라인 판매를 하는 성향만 */
  online: z.object({
    priceMultiplier: Dist,
    repriceEveryDays: z.number().int().min(1),
    marketFollow: Unit01,
    attributes: z.record(z.string(), Unit01),
    exposure: Unit01,
    customerShippingFee: z.number().min(0),
    /** 직거래(온라인) 판매 업력, 년 (시뮬레이션 시작 때). 선물 세트 자격에 씀 */
    yearsSelling: Dist.optional(),
    /**
     * 선물 시즌에 선물 세트를 내는가 (구매 목적 분리, DESIGN 10-27). offerShare: 자격(farms.giftSetRule)을 갖춘 농가 중 선물 세트를 내는 비율,
     * stockShare: 그날 온라인 물량 중 선물 세트로 돌리는 몫, presentation: 포장 품격, priceMultiplier: 일반 상품 값 대비
     */
    giftSet: z.object({
      offerShare: Unit01, stockShare: Unit01, presentation: Unit01, priceMultiplier: z.number().positive(),
      verified: z.boolean().default(false), note: z.string().optional(),
    }).optional(),
  }).nullable().default(null),
  verified: z.boolean().default(false),
});

export const FarmsSchema = z.object({
  year: z.number().int(),
  source: z.string(),
  totalFarms: z.number().int().positive(),
  scale: z.number().positive(),
  regions: z.array(z.object({
    region: z.string(), farms: z.number().int().min(0), verified: z.boolean().default(false), note: z.string().optional(),
  })).min(1),
  /** 작목 구성: 부 작목은 주 작목 규모 × sidePlotScale, 수확기가 겹치지 않으면 고를 확률 × seasonBonus, 겹치면 × overlapPenalty */
  rotation: z.object({
    sidePlotScale: z.number().positive(), seasonBonus: z.number().min(0), overlapPenalty: z.number().min(0),
    /**
     * 땅 종류 짝 (DESIGN 10-31): "과수원|밭" → 부 작목을 고를 확률 배수 (같은 땅은 1, 없는 짝은 default).
     * 플레이어 시나리오에도 같은 표로 경고 (warnBelow 미만이면 같이 짓기 드문 조합)
     */
    landPairs: z.record(z.string(), z.number().min(0)).default({}),
    landPairDefault: z.number().min(0).default(1),
    warnBelow: z.number().min(0).default(0),
  }),
  /** 원산지 요인 값: 청도 농가 / 다른 지역 농가 */
  origin: z.object({ home: Unit01, other: Unit01 }),
  /**
   * 경쟁 농가가 선물 세트를 낼 자격 (DESIGN 10-28): 직거래 업력 minYearsSelling년 이상, 상품 품질 minQuality 이상.
   * 자격을 갖춘 농가 중 성향별 offerShare만 실제로 냄. 업력은 해마다 1년씩 늘어 중간에 내기 시작하기도 함
   */
  /**
   * 유통업체 제철 뒤 재고 (DESIGN 10-29): 저장 장비 최대 보관 일수 안이면 제철 하루 평균 물량 × supplyShare × storedShare,
   * 제철이 끝난 뒤 지난 일수만큼 줄어듦. 농가 재고 이월: 안 팔린 온라인 물량 중 carryShare를 다음 날로 (상온 보관 일수가 게임 하루보다 길 때)
   */
  /**
   * 온라인 판매 농가 비율 (DESIGN 10-30): 전체 농가 중 온라인을 하는 농가가 시작 때 start 범위(시드마다 뽑음),
   * 해마다 yearlyGain씩 늘어 최대 maxGain까지. 온라인을 할 수 있는 성향의 농가 중에서만 고름. 하지 않는 해의 온라인 물량은 직거래(local)로
   */
  onlineAdoption: z.object({
    start: z.tuple([Unit01, Unit01]), yearlyGain: Unit01, maxGain: Unit01,
    verified: z.boolean().default(false), note: z.string().optional(),
  }).optional(),
  retailStock: z.object({
    storedShare: Unit01, carryShare: Unit01,
    verified: z.boolean().default(false), note: z.string().optional(),
  }).optional(),
  giftSetRule: z.object({
    minYearsSelling: z.number().min(0), minQuality: Unit01,
    verified: z.boolean().default(false), note: z.string().optional(),
  }).optional(),
  market: z.object({
    /** 수확기 안 물량 탄력 (오늘 물량 ÷ 그해 기대 물량, 플레이어 출하 포함). 작물 season.price가 있으면 철 흐름은 그것으로 */
    flexibility: z.number().min(0),
    /** 해마다 작황(풍년·흉년)에 대한 가격 탄력 */
    yearFlexibility: z.number().min(0),
    seasonPeakiness: z.number().min(0),
    yearShockSd: z.number().min(0),
    dailyNoiseSd: z.number().min(0),
    smoothingDays: z.number().int().min(1),
    minIndex: z.number().positive(),
    maxIndex: z.number().positive(),
  }),
});

export const ParcelSchema = z.object({
  _note: z.string().optional(),
  /** 크기(세 변 합 cm)·무게(kg) 등급. 둘 다 들어가는 첫 등급의 할증을 붙임 (위에서부터) */
  sizeTiers: z.array(z.object({ id: z.string(), name: z.string(), maxCm: z.number().positive(), maxKg: z.number().positive(), surcharge: z.number().min(0) })).min(1),
  /** 전월 택배 물량(상자)에 따른 계약 기본 단가 (소형 기준). minMonthlyBoxes 오름차순 */
  volumeRates: z.array(z.object({ minMonthlyBoxes: z.number().int().min(0), base: z.number().min(0) })).min(1),
  /** 상품 무게(kg) → 상자 세 변 합(cm) [무게 이하, cm] 오름차순 */
  boxCmByKg: z.array(z.tuple([z.number().positive(), z.number().positive()])).min(1),
  icePackCost: z.number().min(0),
  methods: z.array(z.object({
    id: z.string(), name: z.string(),
    /** 상자값 = boxBase + boxPerKg × min(kg, 5) + boxPerKgAbove5 × (kg − 5) */
    boxBase: z.number().min(0), boxPerKg: z.number().min(0), boxPerKgAbove5: z.number().min(0).default(0),
    /** 완충재: 무른 작물(parcelFragility ≥ 1)은 난좌, 나머지는 비닐 등 */
    cushionFragile: z.number().min(0), cushionOther: z.number().min(0),
    icePacks: z.number().int().min(0),
    /** 포장재 무게·크기 추가 */
    extraKg: z.number().min(0), extraCm: z.number().min(0),
    /** 배송 중 노화 배수, 파손 위험 배수 */
    transitAging: z.number().min(0), damageMultiplier: z.number().min(0),
  })).min(1),
  /** auto 포장: 그달 기온이 이 값 이상이고 상온 보관 기간이 autoColdMaxShelfDays 이하인 작물은 보냉 포장 */
  autoColdAboveC: z.number().default(20),
  autoColdMaxShelfDays: z.number().default(14),
  verified: z.boolean().default(false),
});

export const EconomySchema = z.object({
  platformFeeRate: Unit01,
  paymentFeeRate: Unit01,
  /** parcel이 없을 때만 쓰는 고정 포장비·택배비 (상자당) */
  packagingCostPerUnit: z.number().min(0),
  shippingCostPerUnit: z.number().min(0),
  /** 택배비·포장비 계산 (크기·무게 등급, 월 물량 계약 단가, 포장 방식) */
  parcel: ParcelSchema.optional(),
  /** 택배 배송 중 노화 배수 (상온 택배 1, 아이스팩·냉장 택배는 더 낮게). 배송 일수는 지역별 deliveryDays(실제 일) */
  parcelTransitAging: z.number().min(0).default(1),
  /** 받은 상품 신선도가 상품 정보보다 떨어진 만큼 만족도에서 뺌 (× 이 값). 상해서 도착하면 만족도 0, 환불 */
  arrivalGapWeight: z.number().min(0).default(1),
  /**
   * 택배 사고 (무작위). 주문마다 사고 확률 = rate × (명절 물량 폭주면 peakMultiplier) × 배송 일수.
   * 지연: 배송이 1~maxExtraDays일 늘어나 그만큼 더 상함. 파손(눌림·터짐): 가치 × damagedValue, 전액 환불. 파손 비율 = damageShare × 작물 parcelFragility
   */
  parcelAccidents: z.object({
    _note: z.string().optional(),
    rate: Unit01,
    damageShare: Unit01,
    maxExtraDays: z.number().int().min(1),
    damagedValue: Unit01,
    peakEvents: z.array(z.string()).default([]),
    peakMultiplier: z.number().min(1).default(1),
    verified: z.boolean().default(false),
  }).optional(),
  localStore: z.object({ name: z.string(), priceRate: Unit01, feeRate: Unit01, dailyCapPerCrop: z.number().int().min(0), dailyCapTotal: z.number().int().min(0).default(1_000_000) }),
  crm: z.object({
    /** 고객 관리 채널 (인스타그램 팔로우, 카카오톡 채널, 네이버 찜 등) */
    channels: z.array(z.object({
      id: z.string(),
      name: z.string(),
      /** 이 사업 단계부터 운영 가능 */
      minStage: z.string(),
      /** 가입 확률 배수 (페르소나 followPropensity에 곱함) */
      joinRate: z.number().min(0),
      /** 가입 시 관계 점수 증가 (관계 하한은 이 값의 절반) */
      relation: Unit01,
      /** 마지막 구매 후 이탈까지 늘어나는 일수 (알림·소식 효과) */
      churnDaysBonus: z.number().int().min(0),
      /** 쿠폰·회원가 효과 (1보다 작으면 가격에 덜 민감) */
      priceSensitivityMultiplier: z.number().positive().default(1),
      /** 이탈 후에도 내 상품이 보임 */
      alwaysVisible: z.boolean().default(true),
    })).default([]),
    repeatRelation: Unit01,
    relationDecayPerDay: Unit01,
    maxRelation: z.number().positive(),
  }),
  outOfSeasonPriceMultiplier: z.number().positive(),
  settlementDays: z.object({ online: z.number().int().min(0), localStore: z.number().int().min(0) }),
  /**
   * 고르는 방식 (DESIGN 10-32): logit = 상품 몫 ∝ 노출 × exp(이득 ÷ (temperature × 기준가)), 사지 않음 무게 noBuyWeight.
   * 나를 아는 고객과 나를 모르는 수요가 같은 식. argmax = 예전 방식(보이는 것 중 이득 최대, 비교용)
   */
  choice: z.object({
    mode: z.enum(["logit", "argmax"]).default("logit"),
    temperature: z.number().positive(),
    noBuyWeight: z.number().min(0),
    verified: z.boolean().default(false), note: z.string().optional(),
  }),
  /** 경영비(노동비·판매비 제외) 구성: 농자재 · 기계 · 기타 */
  costShares: z.record(z.string(), Unit01),
  /** 산지유통인: 모든 작물을 받는 최후의 판매처 (경락 기대가 × priceRate) */
  collector: z.object({
    name: z.string(),
    /** 산지유통인이 되파는 도매시장 (auctions.json markets id) */
    resellMarket: z.string().default("daegu_bukbu"),
    /** 그 시장 순수취가 대비 매입가 비율 (나머지는 산지유통인 마진) */
    priceRate: Unit01,
    settlementDays: z.number().int().min(0),
  }),
  labor: z.object({
    /** 자가(가족) 노동 평가 노임 (최저임금) */
    familyWagePerHour: z.number().min(0),
    /** 농번기: 일용 노임이 오르고 구할 수 있는 시간이 줄어드는 달 */
    peakMonths: z.array(z.number().int().min(1).max(12)),
    /** 하루 단위로 부르는 인력. 그 달 노임이 싼 곳부터 구할 수 있는 만큼 씀 */
    dayLabor: z.array(z.object({
      id: z.string(),
      name: z.string(),
      wagePerHour: z.number().min(0),
      peakWagePerHour: z.number().min(0),
      availableHoursPerMonth: z.number().min(0),
      peakAvailableHoursPerMonth: z.number().min(0),
      /** 운영하는 달 (없으면 연중) */
      months: z.array(z.number().int().min(1).max(12)).optional(),
    })).min(1),
    /** 외국인 계절근로자(E-8): 계약 기간 동안 일이 없어도 계약 시간만큼 임금 + 숙소 */
    seasonalWorker: z.object({
      name: z.string(),
      wagePerHour: z.number().min(0),
      contractHoursPerMonth: z.number().min(0),
      housingPerMonth: z.number().min(0),
      setupCostPerWorker: z.number().min(0),
      minMonths: z.number().int().min(1),
      maxMonths: z.number().int().min(1),
      maxWorkers: z.number().int().min(0),
      requires: z.array(z.string()).default([]),
    }),
    verified: z.boolean().default(false),
  }),
  fixedCosts: z.object({
    landRentPer10aYear: z.number().min(0),
    depreciationPer10aYear: z.number().min(0),
    overheadPerMonth: z.number().min(0),
  }),
});

export const ScenarioSchema = z.object({
  seed: z.number().int(),
  years: z.number().min(0.1),
  player: z.object({
    name: z.string(),
    plots: z.record(z.string(), z.number().min(0)),
    attributes: z.record(z.string(), Unit01),
    priceMultiplier: z.number().positive(),
    /** 가격 정하기: fixed = 기준가 × 배수 고정, followMarket = 며칠마다 시세를 보고 다시 정함 */
    pricing: z.object({
      /** fixed: 기준가 × 배수 고정 (시세 무시) · followMarket: 정보 수준으로 시세를 추정해 따라감 */
      mode: z.enum(["fixed", "followMarket"]).default("followMarket"),
      /** 가격 정보 수준 id (pricing.json intelLevels). 사업 단계가 안 되면 그 아래 수준으로 */
      intel: z.string().default("auction_watch"),
      /** 브랜드 전략 id (pricing.json brandStrategies) */
      brand: z.string().default("market"),
    }).prefault({}),
    /** 브랜드·포장 개발 사업 (pricing.json developmentProjects). startMonth는 시나리오 시작부터 1, 2, … */
    /** 개발 사업·준비물. tier는 제작 방식 (pricing.json developmentProjects[].tiers의 id, 없으면 defaultTier) */
    projects: z.array(z.object({ id: z.string(), startMonth: z.number().int().min(1).default(1), tier: z.string().optional() })).default([]),
    /** 선물 세트로 팔 작물 (선물 포장 개발이 끝나야 팔 수 있음) */
    giftSets: z.array(z.object({
      crop: z.string(), priceMultiplier: z.number().positive().optional(),
      /** 저장고 물량 중 이만큼은 다음 선물 시즌까지 공판장에 풀지 않고 붙잡아 둠 (저장 기간 안에 시즌이 오면) */
      reserveUnits: z.number().int().min(0).default(0),
      /** 명절 예약 판매를 받음 (pricing.json giftSet.preorder) */
      preorder: z.boolean().default(false),
    })).default([]),
    /** 선물 세트 납품 계약을 맺는 유통업체 (sellerTypes의 buyer id, pricing.json giftSet.retail) */
    giftRetail: z.array(z.string()).default([]),
    /** 선물 세트 포장 단계 (pricing.json giftSet.packages의 id, 기본 "premium" = 고급 포장) */
    giftPackage: z.string().default("premium"),
    /** 기업·단체 선물 주문을 받음 (pricing.json giftSet.corporate) */
    giftCorporate: z.boolean().default(false),
    customerShippingFee: z.number().min(0),
    /** 여러해살이(과수) 나무 나이(년). 첫 수확 햇수보다 어리면 수확 없음 */
    orchardAgeYears: z.number().min(0).default(10),
    profile: z.object({
      age: z.number().int().min(15),
      farmingYears: z.number().min(0).default(0),
      educationHours: z.number().min(0).default(0),
      /** 농업경영체 등록 개월 (없으면 미등록) */
      farmerRegisteredMonth: z.number().int().min(1).optional(),
      startingCash: z.number(),
      /**
       * 농사일을 하는 가족과 각자 한 달 최대 시간 (바쁜 달 기준). 넘는 작업은 고용.
       * 농사는 가족 단위가 보통이라 기본은 부부 2인. 1인 귀농은 한 명만 넣으면 됨
       */
      family: z.array(z.object({ name: z.string(), maxHoursPerMonth: z.number().min(0) })).min(1)
        .default([{ name: "나", maxHoursPerMonth: 250 }, { name: "배우자", maxHoursPerMonth: 200 }]),
      _familyNote: z.string().optional(),
      /** 내 땅 비율 (나머지는 임차료) */
      ownedLandShare: Unit01.default(0),
    }),
    /** 외국인 계절근로자 계약 (달력 월 기준, 매년 반복) */
    /** 보관 장비와 저장 전략 */
    storage: z.object({
      _note: z.string().optional(),
      equipment: z.array(z.object({
        id: z.string(),
        count: z.number().int().min(1).default(1),
        /** 설치하는 달 (시나리오 시작부터 1, 2, …) */
        installMonth: z.number().int().min(1).default(1),
        /** 지원사업 보조를 받음 (설치비 × subsidyRate) */
        subsidized: z.boolean().default(false),
      })).default([]),
      /** 저장고에 넣는 조건: 그날 도매 시세 지수가 이 값 이하 (시세를 매일 보는 정보 수준만 판단, 아니면 수확분을 그냥 넣음) */
      fillBelowIndex: z.number().positive().default(1),
      /** 제철에도 시세 지수가 이 값 이상이면 저장 물량을 풀기 시작 */
      releaseAboveIndex: z.number().positive().default(1.15),
      /** 저장하지 않는 수확분도 저온저장고 빈자리에 넣어 냉장 보관 (상온보다 오래 갈 때). 평소처럼 팜 */
      coldHold: z.boolean().default(true),
    }).prefault({}),
    labor: z.object({
      _note: z.string().optional(),
    seasonalWorkers: z.array(z.object({
        count: z.number().int().min(1),
        startMonth: z.number().int().min(1).max(12),
        months: z.number().int().min(1),
      })).default([]),
    }).prefault({}),
    /** 신청할 지원사업 */
    programs: z.array(z.object({
      id: z.string(),
      applyMonth: z.number().int().min(1),
      /** 대출 신청액 */
      amount: z.number().min(0).optional(),
    })).default([]),
    /** 진행 개월(1부터)에 도달하는 사업 단계 */
    stages: z.array(z.object({ month: z.number().int().min(1), stage: z.string() })).min(1),
    campaigns: z.array(z.object({
      channel: z.string(),
      budget: z.number().min(0),
      everyDays: z.number().int().min(1),
      fromMonth: z.number().int().min(1).default(1),
      toMonth: z.number().int().min(1).optional(),
    })),
    sales: z.object({
      /** 온라인 판매용으로 남겨 둘 재고 (최근 판매량 × 일수). 나머지는 공판장 출하 */
      onlineReserveDays: z.number().min(0),
      useAuction: z.boolean(),
      /** 대형마트·백화점·동네 마트 납품 */
      useRetail: z.boolean().default(true),
      localStoreWhenDaysLeft: z.number().int().min(0),
      /** 택배 포장 방식: economy.parcel.methods의 id(basic·cold), 또는 auto(더운 달 무른 작물만 보냉) */
      parcelPacking: z.string().default("basic"),
      /**
       * 온라인 상품 무게(kg)를 작물별로 줄여 담기 (예: 반시 5kg → 4.5kg이면 포장 후 5kg 이하라 소형 운임).
       * 수확 단위보다 작으면 단위를 열어 나눠 담고, 남은 양은 다음 주문에 씀. 값과 고객 기준가는 무게 비율만큼 줄어듦
       */
      onlinePackKg: z.record(z.string(), z.number().positive()).default({}),
      /** 크기 선별 (content/grades.json 등급표가 있는 작물만): 큰 등급은 온라인·선물, 작은 등급은 공판장 쪽으로 */
      sortGrades: z.boolean().default(false),
    }),
  }),
});

export const AuctionsSchema = z.object({
  /** 경락가 = 시세(기준가 × 물량 지수) × 경락 비율 × 하루 변동(sd). 경락 비율 = cropRates[작물].rate, 없으면 baseRate */
  priceModel: z.object({
    baseRate: Unit01, sd: z.number().min(0),
    cropRates: z.record(z.string(), z.object({ rate: Unit01, verified: z.boolean().default(false), source: z.string() })).default({}),
  }),
  /** 공판장까지 운송비 (원/단위/km) */
  transportPerUnitKm: z.number().min(0).default(0),
  markets: z.array(z.object({
    id: z.string(), name: z.string(), address: z.string(),
    active: z.boolean(), verified: z.boolean().default(false),
    crops: z.array(z.string()), openMonths: z.array(Month).min(1),
    feeRate: Unit01, handlingPerUnit: z.number().min(0),
    settlementDays: z.number().int().min(0), distanceKm: z.number().min(0),
    /** 한 농가가 하루에 작물 하나를 낼 수 있는 양(kg). 출하 예약 배정·경매 처리 능력. 없으면 한도 없음 */
    dailyCapKg: z.number().min(0).optional(),
    /** 하루 배정량을 다 채우면 내 경락가가 이 비율만큼 떨어짐 (한 번에 많이 내면 값이 깎임). 채운 비율에 비례 */
    bulkDiscount: Unit01.default(0),
    /** 시장 값 배수: 경락 비율(산지 공판장 기준)에 곱함. 대도시 도매시장은 산지 공판장보다 높음 */
    priceMultiplier: z.number().positive().default(1),
  })),
});

export const FunnelSchema = z.object({
  stages: z.array(z.object({
    id: z.enum(["interested", "customer", "repeat", "advocate", "churned"]),
    name: z.string(),
    playerVisibility: Unit01,
    trustPenalty: Unit01,
    priceSensitivityMultiplier: z.number().positive(),
  })).length(5),
  rules: z.object({
    repeatAfterOrders: z.number().int().min(1),
    advocateAfterOrders: z.number().int().min(1),
    advocateMinSatisfaction: Unit01,
    churnAfterDays: z.number().int().min(1),
    churnOnSatisfactionBelow: Unit01,
    referralPerAdvocateDay: Unit01,
  }),
});

const Effect = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stipend"), monthlyByYear: z.array(z.number().min(0)).min(1) }),
  z.object({ type: z.literal("loan"), maxPrincipal: z.number().positive(), annualRate: z.number().min(0), graceYears: z.number().min(0), repayYears: z.number().positive() }),
  z.object({ type: z.literal("costReduction"), component: z.string(), rate: Unit01 }),
  z.object({ type: z.literal("reimburse"), target: z.enum(["packaging", "marketing", "shipping"]), rate: Unit01, annualCap: z.number().min(0) }),
  z.object({ type: z.literal("perUnit"), target: z.enum(["packaging", "shipping"]), amount: z.number().min(0), annualCap: z.number().min(0) }),
]);

export const SupportProgramsSchema = z.object({
  programs: z.array(z.object({
    id: z.string(), name: z.string(), provider: z.string(),
    verified: z.boolean(), source: z.string(),
    eligibility: z.object({
      minAge: z.number(), maxAge: z.number(), maxFarmingYears: z.number(),
      requiresFarmerRegistration: z.boolean(), minStage: z.string(),
      requiresEducationHours: z.number().min(0).default(0),
    }),
    applyMonths: z.array(Month).min(1),
    selectionRate: Unit01,
    effects: z.array(Effect).min(1),
    obligations: z.array(z.string()).default([]),
  })),
});

export type SupportProgram = z.infer<typeof SupportProgramsSchema>["programs"][number];
export type SupportEffect = z.infer<typeof Effect>;
export type GameEvent = z.infer<typeof EventSchema>;
export type Calendar = z.infer<typeof CalendarSchema>;
export type Category = z.infer<typeof CategorySchema>;
export type Factor = z.infer<typeof FactorSchema>;
export type Crop = z.infer<typeof CropSchema>;
export type Persona = z.infer<typeof PersonaSchema>;
export type SellerType = z.infer<typeof SellerTypeSchema>;
export type Economy = z.infer<typeof EconomySchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;
export type FarmerPersona = z.infer<typeof FarmerPersonaSchema>;
export type Farms = z.infer<typeof FarmsSchema>;

export const StorageEquipmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** precool: 용량 없이 모든 수확분에 적용 · cold/ca: 용량(kg) 안에서 물량을 넣음 */
  kind: z.enum(["precool", "cold", "ca"]),
  capacityKg: z.number().min(0),
  /** days에 없는 작물: 상온 보관 기간 × 이 배수 (0이면 넣을 수 없음) */
  defaultMultiplier: z.number().min(0),
  /** 예냉 장비만: 저장고에 넣은 물량의 보관 기간 배수 */
  storedBonus: z.number().positive().default(1),
  /** 보관 기간 중 최상 가치를 유지하는 비율 (없으면 작물의 peakDays ÷ shelfLifeDays) */
  peakShare: Unit01.optional(),
  /** 작물별 보관 기간 (실제 일수) */
  days: z.record(z.string(), z.number().int().positive()).default({}),
  capex: z.number().min(0),
  usefulLifeYears: z.number().positive(),
  /** 지원사업 보조율 (시나리오에서 subsidized일 때) */
  subsidyRate: Unit01,
  /** 물량이 있는 달(예냉은 수확한 달)의 전기·유지비 */
  powerPerMonth: z.number().min(0),
  verified: z.boolean().default(false),
  note: z.string().default(""),
});
export type StorageEquipment = z.infer<typeof StorageEquipmentSchema>;

/**
 * 요인 값의 변동 범위 (content/variation.json). 데이터 값은 평균이고, 해마다 범위 안에서 고르게 뽑음.
 * range: [최소, 최대] 그대로 · scale: 기준값 × [최소 배수, 최대 배수]
 */
export const VariationSchema = z.object({
  path: z.string(),
  range: z.tuple([z.number(), z.number()]).optional(),
  scale: z.tuple([z.number(), z.number()]).optional(),
  integer: z.boolean().default(false),
  note: z.string().default(""),
}).refine((v) => !!v.range !== !!v.scale, "range와 scale 중 하나만");
export type Variation = z.infer<typeof VariationSchema>;

/** 판매처별 구매 과정 (content/channels.json) */
export const ChannelsSchema = z.object({
  channels: z.array(z.object({
    id: z.enum(["online", "localStore", "auction", "collector", "retail", "giftRetail", "corporate"]),
    name: z.string(),
    kind: z.enum(["b2c", "b2b", "market"]),
    decider: z.enum(["consumer", "buyer", "auction", "collector", "corporate"]),
    unit: z.string(),
    /** 무엇을 보고 고르나 (가중치, 합 1) */
    looksAt: z.partialRecord(z.enum(["price", "quality", "rating", "brand", "relationship", "volume"]), z.number().min(0)),
    /** 내 브랜드 신뢰가 통하는 정도 (0~1) */
    brandWeight: Unit01,
    relationship: z.enum(["customer", "account", "none"]),
    note: z.string().default(""),
  })),
  account: z.object({
    initialTrust: Unit01, filled: z.number().min(0), short: z.number().max(0), fillOk: Unit01,
    activeDays: z.number().int().min(1),
    orderScale: z.tuple([z.number().min(0), z.number().min(0)]),
    suspendBelow: Unit01, suspendMonths: z.number().int().min(0), reentryTrust: Unit01,
    trustPrice: z.number().min(0),
    volumeTiers: z.array(z.object({ share: z.number().min(0), name: z.string(), priceAdj: z.number(), rebate: Unit01 })).min(1),
    giftSellThrough: z.object({
      brandRef: Unit01, brandSlope: z.number().min(0), priceElasticity: z.number().min(0),
      min: Unit01, max: Unit01, sellThroughTrust: z.number().min(0),
      /** 포장 품격이 업체가 기대하는 수준(giftSet.retail[].expectedPresentation)보다 높으면 매장 판매율 += presentationSlope × 차이 */
      presentationSlope: z.number().min(0).default(0),
    }),
  }),
});
export type Channels = z.infer<typeof ChannelsSchema>;

export interface Content {
  /** 판매처별 구매 과정 */
  channels: Channels;
  /** 해마다 다시 뽑는 요인 값의 범위 */
  variation: Variation[];
  storage: StorageEquipment[];
  calendar: Calendar;
  categories: Category[];
  factors: Factor[];
  crops: Crop[];
  personas: Persona[];
  sellerTypes: SellerType[];
  farmerPersonas: FarmerPersona[];
  farms: Farms;
  economy: Economy;
}

export const RegionsSchema = z.object({
  year: z.number().int(),
  scale: z.number().positive(),
  home: z.string(),
  regions: z.array(z.object({
    id: z.string(), name: z.string(), kind: z.string(),
    population: z.number().int().min(0),
    distanceKm: z.number().min(0),
    deliveryDays: z.number().int().min(1),
    extraShipping: z.number().min(0),
    verified: z.boolean().default(false),
  })).min(1),
});

export const StagesSchema = z.object({
  stages: z.array(z.object({
    id: z.string(), order: z.number().int(), name: z.string(),
    requires: z.array(z.string()), trustMultiplier: z.number().positive(),
  })).min(1),
});

export const AdChannelsSchema = z.object({
  channels: z.array(z.object({
    id: z.string(), name: z.string(), realWorld: z.string(), minStage: z.string(),
    pricing: z.enum(["fixed", "cpm", "cpc"]),
    unitCost: z.number().min(0),
    unitsPerCampaign: z.number().min(0),
    reachPerUnit: z.number().min(0),
    clickRate: Unit01,
    conversionRate: Unit01,
    /** -1 = 전국 */
    maxDistanceKm: z.number(),
    distanceSensitivity: z.number().min(0),
    campaignDays: z.number().int().min(1),
    /** 도달 인원 중 잠재 고객(타깃 시장)에 속하는 비율 */
    targeting: Unit01,
  })).min(1),
  /** 이번 캠페인에서 관심 고객 중 바로 사는 비율 (나머지는 관심·고려 단계로 남음) */
  interestToPurchase: Unit01,
  distance: z.object({ halfEfficiencyKm: z.number().positive(), deliveryDayPenalty: Unit01 }),
  randomWeight: z.object({ sd: z.number().min(0), rounding: z.enum(["stochastic", "floor", "round"]) }),
});

export type Regions = z.infer<typeof RegionsSchema>;
export type Region = Regions["regions"][number];
export type Stage = z.infer<typeof StagesSchema>["stages"][number];
export type AdChannels = z.infer<typeof AdChannelsSchema>;
export type AdChannel = AdChannels["channels"][number];

export type Auctions = z.infer<typeof AuctionsSchema>;
export type AuctionMarket = Auctions["markets"][number];
export type Funnel = z.infer<typeof FunnelSchema>;
export type FunnelStageId = Funnel["stages"][number]["id"];

export const PricingSchema = z.object({
  intelLevels: z.array(z.object({
    id: z.string(),
    name: z.string(),
    level: z.number().int().min(0),
    /** 무엇을 보고 시세를 추정하나: none(모름) · competitors(경쟁 상품) · wholesale(도매 시세) · both */
    source: z.enum(["none", "competitors", "wholesale", "both"]),
    /** 경쟁 상품 표본 수 (0 = 전부) */
    sampleSize: z.number().int().min(0).default(0),
    /** 추정 오차 (비율 표준편차) */
    noiseSd: z.number().min(0),
    reviewEveryDays: z.number().int().min(1),
    /** 가격을 다시 정할 때마다 작물당 드는 조사 시간 (가족 노동) */
    hoursPerReviewPerCrop: z.number().min(0),
    monthlyCost: z.number().min(0),
    minStage: z.string(),
    /**
     * 출하 시기 판단: 도매 시세를 매일 보는 수준만. 오늘 시세가 최근 7일 평균 × holdBelow보다 낮으면
     * 남은 보관 기간이 minDaysLeft일 이상인 물량의 공판장 출하를 미룸. 없으면 매일 그냥 출하
     */
    /** 추정 시세의 치우침. 초보는 팔릴까 걱정해 싸게 매김 (−0.08 = 8% 낮게) */
    bias: z.number().default(0),
    /** 유통업체 납품가 협상: 시세를 모르면 깎이고 잘 알면 더 받음 (납품가 × (1 + negotiation)) */
    negotiation: z.number().default(0),
    shipTiming: z.object({ holdBelow: z.number().positive(), minDaysLeft: z.number().int().min(0) }).optional(),
    note: z.string().default(""),
  })).min(1),
  brandStrategies: z.array(z.object({
    id: z.string(),
    name: z.string(),
    /** 게시 가격 = 추정 시세 × priceIndex */
    priceIndex: z.number().positive(),
    /** 구매 결정 요인 보너스 (× 브랜드 신뢰) */
    attributeBonus: z.record(z.string(), z.number()).default({}),
    /** 이벤트 종류별 추가 점수 (× 브랜드 신뢰). 예: 선물 브랜드는 명절 선물 고객에게 { "gift": 0.3 } */
    eventBonus: z.partialRecord(z.enum(["gift", "seasonal", "festival"]), z.number()).default({}),
    /** 재구매·추천 고객의 가격 민감도를 (1 − loyalty × 브랜드 신뢰)배로 낮춤 */
    loyalty: Unit01.default(0),
    /** 광고 전환율을 (1 + adLift × 브랜드 신뢰)배로 높임 */
    adLift: z.number().min(0).default(0),
    packagingExtraPerUnit: z.number().min(0),
    monthlyCost: z.number().min(0),
    /** 이 품질보다 낮으면 브랜드 약속을 못 지켜 실망 주문이 늘어남 (검증 경고) */
    minQuality: Unit01,
    /** 이 전략을 쓰려면 끝내야 하는 개발 사업 (developmentProjects id). 끝나기 전에는 시장가로 팜 */
    requires: z.array(z.string()).default([]),
    note: z.string().default(""),
  })).min(1),
  /**
   * 브랜드·포장 개발 사업. 시작하는 달에 비용을 내고 months개월 뒤 끝남.
   * 비용은 무형자산으로 보고 amortizeYears년에 나눠 감가상각(경영비)으로 잡음
   */
  developmentProjects: z.array(z.object({
    id: z.string(), name: z.string(),
    cost: z.number().min(0),
    months: z.number().int().min(0),
    amortizeYears: z.number().positive(),
    /** 먼저 끝나 있어야 하는 사업 */
    requires: z.array(z.string()).default([]),
    /** 끝나면 브랜드 신뢰에 더함 (디자인이 생겨 상품 페이지·상자가 달라 보임) */
    brandEquityBoost: z.number().min(0).default(0),
    note: z.string().default(""),
    /**
     * 제작 방식 (직접·프리랜서·대행). 고르면 cost·months 대신 이 값을 씀.
     * hours: 가족 노동(제작 기간에 나눠 씀), quality: 완성도 0~1 (바이어 상담 "자료" 항, 랜딩페이지 문의 수), monthlyCost: 끝난 뒤 달마다 (구독·유지)
     */
    tiers: z.record(z.string(), z.object({
      name: z.string(), cost: z.number().min(0), months: z.number().int().min(0), hours: z.number().min(0).default(0),
      quality: Unit01, monthlyCost: z.number().min(0).default(0), note: z.string().optional(),
    })).optional(),
    defaultTier: z.string().optional(),
    verified: z.boolean().default(true),
  })).default([]),
  /** 선물 세트 상품 (명절·선물 시즌에만, 선물 고객에게 팜) */
  giftSet: z.object({
    /** 선물 세트를 팔려면 끝내야 하는 개발 사업 */
    requires: z.array(z.string()),
    /** 기본 가격 배수 (일반 상품 가격 × ). 시나리오에서 작물별로 바꿀 수 있음 */
    priceMultiplier: z.number().positive(),
    /** 선물 고객이 선물 세트에 두는 기준가 배수 (일반 상품 기준가 × ) */
    refMultiplier: z.number().positive(),
    /** 선물 세트의 결정 요인 보너스 (디자인에 산지 이야기를 담음). 포장 자체는 presentation으로, 과일 품질에는 더하지 않음 */
    attributeBonus: z.record(z.string(), z.number()).default({}),
    /** 포장·선물 품격 요인 값 (factors.json presentation). 일반 상품은 그 요인의 baseline */
    presentation: Unit01,
    /** 선물 상자는 한 번에 lotSize개씩 인쇄 주문 (최소 주문 수량). 상자가 떨어지면 다시 주문 */
    lotSize: z.number().int().min(1),
    boxCost: z.number().min(0),
    /**
     * 명절 예약 판매: 선물 시즌 첫날(출하일) leadDays일 전부터 예약을 받고 출하일에 한꺼번에 보냄.
     * 예약가 = 선물 세트 값 × (1 − discount). 선물 고객 수요의 demandShare만큼이 예약 기간에 앞당겨 생김
     */
    preorder: z.object({ leadDays: z.number().int().min(1), discount: Unit01, demandShare: Unit01, _note: z.string().optional() }).optional(),
    /**
     * 선물 세트 납품 계약 (백화점·마트). 선물 시즌 첫날 leadDays일 전에 발주가 오고, 첫날 납품.
     * 매장 판매가 = 온라인 선물 세트 값 × priceIndex, 받는 돈 = 판매가 × (1 − commission).
     * 특약매입: 안 팔린 returnRate만큼은 반품(농산물이라 폐기, 돈을 못 받음). 납품을 못 채우면 그 업체는 1년 거래 중단
     */
    retail: z.array(z.object({
      buyer: z.string(),
      priceIndex: z.number().positive(),
      commission: Unit01,
      setsPerSeason: z.number().int().min(1),
      returnRate: Unit01,
      /** 입점 포장 기준 (포장 품격이 이보다 낮으면 발주 없음). 과일 품질은 sellerTypes buyer.minQuality로 따로 봄 */
      minPresentation: Unit01.default(0),
      /** 업체가 기대하는 포장 품격 (매장 판매율의 기준점) */
      expectedPresentation: Unit01.default(0.3),
      /** 계약 전 바이어 상담. 없으면 조건만 맞으면 발주가 옴 */
      meeting: MeetingSchema.optional(),
      leadDays: z.number().int().min(1),
      requires: z.array(z.string()).default([]),
      /** 받는 포장 (packages의 id, 기본 포장은 "premium"). 비우면 모든 포장 */
      packages: z.array(z.string()).default([]),
      note: z.string().default(""),
    })).default([]),
    /**
     * 기업·단체 선물 주문. 선물 시즌(events) 첫날 leadDays일 전에 주문이 들어오고 첫날 받는 사람마다 택배로 보냄.
     * 시즌마다 주문 수 ~ 포아송(ordersBase + ordersPerHundredLoyal × 단골 고객 수 / 100). 만족한 회사는 repeatRate 확률로 다음 해 같은 명절에 다시 주문
     */
    corporate: z.object({
      requires: z.array(z.string()),
      events: z.array(z.string()),
      leadDays: z.number().int().min(1),
      ordersBase: z.number().min(0),
      ordersPerHundredLoyal: z.number().min(0),
      minSets: z.number().int().min(1), maxSets: z.number().int().min(1),
      /** 대량 할인 (선물 세트 값 × (1 − discount)), 배송비는 농가 부담 */
      discount: Unit01,
      repeatRate: Unit01,
      settlementDays: z.number().int().min(0),
      /** 주문 수 × (1 + presentationWeight × (포장 품격 − 기준값)). 담당자가 견적 비교 때 포장을 봄 */
      presentationWeight: z.number().min(0).default(0),
      /** 랜딩페이지(개발 사업 id)가 있으면 견적 요청 수 × (1 + inboundBoost × 완성도) */
      inboundProject: z.string().optional(),
      inboundBoost: z.number().min(0).default(0),
      /** 새 주문은 견적 요청: 견적마다 상담 점수로 수주 확률을 정함 (재주문은 그대로 받음) */
      meeting: MeetingSchema.optional(),
      _note: z.string().optional(),
    }).optional(),
    /**
     * 기본(고급) 포장 밖의 포장 단계. 시나리오 player.giftPackage로 고름 (기본 "premium" = 위의 값).
     * 적은 값만 바꿈 (requires, 값 배수, 기준가 배수, 요인 보너스, 상자 값, 인쇄 단위)
     */
    packages: z.record(z.string(), z.object({
      name: z.string(),
      requires: z.array(z.string()).optional(),
      priceMultiplier: z.number().positive().optional(),
      refMultiplier: z.number().positive().optional(),
      attributeBonus: z.record(z.string(), z.number()).optional(),
      presentation: Unit01.optional(),
      lotSize: z.number().int().min(1).optional(),
      boxCost: z.number().min(0).optional(),
      verified: z.boolean().default(false),
      _note: z.string().optional(),
    })).default({}),
    _note: z.string().optional(),
  }).optional(),
  brandEquity: z.object({
    initial: Unit01, perSatisfiedOrder: z.number(), perDisappointedOrder: z.number(),
    satisfiedAbove: Unit01, disappointedBelow: Unit01, decayPerDay: z.number().min(0), max: Unit01,
  }),
  referenceMemory: z.object({ weight: Unit01, lossAversion: z.number().min(0) }),
  priceComparison: z.object({
    sensitivity: z.number().min(0), min: z.number().min(0), max: z.number().positive(),
    /** 직매장 하루 판매 한도의 가격 탄력성 */
    localElasticity: z.number().min(0),
  }),
});
export type Pricing = z.infer<typeof PricingSchema>;

export const GradesSchema = z.object({
  /** 하루 수확 묶음의 크기 점수 표준편차 (등급 구성을 큰 쪽·작은 쪽으로 옮김) */
  dailyScoreSd: z.number().min(0),
  /** 선별 (Q3) */
  sorting: z.object({
    /** 수확 단위당 선별 추가 노동 시간 */
    hoursPerUnit: z.number().min(0),
    /** 선별한 온라인 상품 값·기준가 = 평균 상품 × 등급 값 배수^onlinePriceElasticity */
    onlinePriceElasticity: z.number().min(0),
    /** 받은 상자 등급이 보여 준 등급보다 작을 때 만족도 감점 = gapPerLogGrade × ln(보여 준 ÷ 받은) */
    gapPerLogGrade: z.number().min(0),
    verified: z.boolean().default(false),
  }),
  crops: z.record(z.string(), z.object({
    verified: z.boolean().default(false),
    source: z.string(),
    /** 큰 등급부터. share 합 1, share 가중 priceFactor 평균 1 */
    grades: z.array(z.object({ id: z.string(), name: z.string(), share: Unit01, priceFactor: z.number().positive() })).min(2),
  })).default({}),
});
export type Grades = z.infer<typeof GradesSchema>;

export interface Marketing {
  pricing: Pricing;
  /** 크기 등급 (content/grades.json) */
  grades: Grades;
  regions: Regions;
  stages: Stage[];
  ads: AdChannels;
  auctions: Auctions;
  funnel: Funnel;
  support: SupportProgram[];
}
