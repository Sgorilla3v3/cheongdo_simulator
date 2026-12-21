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
});

export const CalendarSchema = z.object({
  daysPerMonth: z.number().int().min(1),
  realDaysPerMonth: z.number().int().min(1),
  events: z.array(EventSchema),
});

export const CategorySchema = z.object({ id: z.string(), name: z.string() });

export const FactorSchema = z.object({ id: z.string(), name: z.string(), baseline: Unit01 });

export const CropSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  cheongdo: z.boolean(),
  kind: z.enum(["annual", "perennial"]),
  plantMonths: z.array(Month).min(1),
  harvestMonths: z.array(Month).min(1),
  /** 실제 일수: 심은 뒤 첫 수확까지 (한해살이) */
  growDays: z.number().int().min(0),
  /** 묘목을 심은 뒤 첫 수확까지 햇수 (여러해살이) */
  yearsToFirstHarvest: z.number().int().min(0),
  /** 실제 일수: 수확기 안에서 다시 수확하기까지, 0이면 한 번만 */
  regrowDays: z.number().int().min(0),
  unit: z.string(),
  yieldPerPlot: z.number().positive(),
  basePrice: z.number().positive(),
  productionCost: z.number().min(0),
  shelfLifeDays: z.number().int().positive(),
  /** 실제 일수: 수확 후 최상 가치 유지 기간. 이후 shelfLifeDays까지 minValue로 하락 */
  peakDays: z.number().int().min(0).optional(),
  minValue: Unit01.default(0.5),
  /** 생산 단가 구성 비율 (없으면 economy.costShares) */
  costShares: z.record(z.string(), Unit01).optional(),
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
  /** -1 = 무제한 */
  stockPerDay: z.number().int().min(-1),
  sellsOutOfSeason: z.boolean(),
  exposure: Unit01,
});

export const EconomySchema = z.object({
  platformFeeRate: Unit01,
  paymentFeeRate: Unit01,
  packagingCostPerUnit: z.number().min(0),
  shippingCostPerUnit: z.number().min(0),
  localStore: z.object({ name: z.string(), priceRate: Unit01, feeRate: Unit01, dailyCapPerCrop: z.number().int().min(0) }),
  crm: z.object({
    followRelation: Unit01,
    repeatRelation: Unit01,
    relationDecayPerDay: Unit01,
    maxRelation: z.number().positive(),
  }),
  outOfSeasonPriceMultiplier: z.number().positive(),
  settlementDays: z.object({ online: z.number().int().min(0), localStore: z.number().int().min(0) }),
  npcMarket: z.object({ softmaxTemperature: z.number().positive() }),
  /** 생산 단가 구성: 농자재 · 노동 · 기계 */
  costShares: z.record(z.string(), Unit01),
});

export const ScenarioSchema = z.object({
  seed: z.number().int(),
  years: z.number().min(0.1),
  player: z.object({
    name: z.string(),
    plots: z.record(z.string(), z.number().min(0)),
    attributes: z.record(z.string(), Unit01),
    priceMultiplier: z.number().positive(),
    customerShippingFee: z.number().min(0),
    profile: z.object({
      age: z.number().int().min(15),
      farmingYears: z.number().min(0).default(0),
      educationHours: z.number().min(0).default(0),
      /** 농업경영체 등록 개월 (없으면 미등록) */
      farmerRegisteredMonth: z.number().int().min(1).optional(),
      startingCash: z.number(),
    }),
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
      localStoreWhenDaysLeft: z.number().int().min(0),
    }),
  }),
});

export const AuctionsSchema = z.object({
  priceModel: z.object({ baseRate: Unit01, sd: z.number().min(0), peakDiscount: Unit01, edgePremium: Unit01 }),
  markets: z.array(z.object({
    id: z.string(), name: z.string(), address: z.string(),
    active: z.boolean(), verified: z.boolean().default(false),
    crops: z.array(z.string()), openMonths: z.array(Month).min(1),
    feeRate: Unit01, handlingPerUnit: z.number().min(0),
    settlementDays: z.number().int().min(0), distanceKm: z.number().min(0),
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

export interface Content {
  calendar: Calendar;
  categories: Category[];
  factors: Factor[];
  crops: Crop[];
  personas: Persona[];
  sellerTypes: SellerType[];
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

export interface Marketing {
  regions: Regions;
  stages: Stage[];
  ads: AdChannels;
  auctions: Auctions;
  funnel: Funnel;
  support: SupportProgram[];
}
