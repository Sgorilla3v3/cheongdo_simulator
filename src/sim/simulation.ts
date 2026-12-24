import type { Content, FunnelStageId, Marketing, Scenario, Stage } from "../content/schema.ts";
import { createLatentPool, runCampaign, toInt, type LatentPool } from "./acquisition.ts";
import { auctionPrice, auctionRate, expectedAuctionPrice, bulkFactor, openAuctionMarkets, collectorPrice } from "./auction.ts";
import { dateOf, harvestsPerSeason, inSeason } from "./calendar.ts";
import { createCustomer, representative, type Buyer, type Customer } from "./customers.ts";
import { drawScore, gradeGap, mixedFactor, onlinePremium, splitByGrade } from "./grades.ts";
import { Inventory, storageDays, arrivalValue, type TakenPart, type GradeOrder } from "./inventory.ts";
import { chooseMethod, parcelQuote, volumeBase } from "./parcel.ts";
import { activeEvents, channelNeed, eventEffect, giftNeedExtra, type EventEffect } from "./events.ts";
import { SupportState, type ApplicationResult } from "./support.ts";
import { NEUTRAL, choiceWeight, satisfaction, surplus, valueRef, type BuyContext, type Listing } from "./market.ts";
import { drawVariation } from "./variation.ts";
import { Rng, hashSeed, median } from "./rng.ts";
import { generateFarms, type Farm, onlineActive, sellingYears } from "./farms.ts";
import { MarketIndex } from "./marketIndex.ts";
import type { Crop, GameEvent } from "../content/schema.ts";
import { createPlayerSeller, generateNpcSellers, type Channel, type Seller } from "./sellers.ts";

/** 하루 정산 기록 (게임의 밤 정산 화면과 같은 단위) */
export interface DayRecord {
  day: number;
  year: number;
  month: number;
  dayOfMonth: number;
  stage: string;
  /** unharvested: 일손이 모자라 놓친 수확량 */
  units: { online: number; auction: number; local: number; retail: number; collector: number; spoiled: number; produced: number; unharvested: number };
  revenue: { online: number; auction: number; local: number; retail: number; collector: number };
  /** 작물별 산지유통인 출하 수량 */
  collectorByCrop: Record<string, number>;
  /** 온라인 주문 도착 신선도: 주문 수, 도착 가치 합(평균 = 합 ÷ 수), 상한 채 도착 */
  arrival: { orders: number; valueSum: number; spoiled: number; /** 택배 사고: 지연·파손 건수 */ delayed: number; damaged: number };
  /** 플레이어 택배: 상자 수, 보냉 포장 수, 크기 등급별 수, 그날 적용된 계약 기본 단가 */
  /** 브랜드·포장 개발 사업: 오늘 낸 비용, 시작·끝난 사업 */
  /** 오늘 명절 성수기 시세 배수 (작물별, 오른 작물만) */
  priceLift: Record<string, number>;
  /** 바이어 계정 (거래를 시작한 곳만): 신뢰, 지난 1년 물량 비율, 물량 구간, 거래 중단 여부. 오늘 중단된 계정 수 */
  accounts: Record<string, { trust: number; share: number; tier: string; suspended: boolean }>;
  accountSuspended: number;
  /** 그해 뽑은 요인 값 (해 첫날에만, content/variation.json) */
  variation?: Record<string, number>;
  development: { investment: number; started: string[]; finished: string[] };
  /** 선물 세트: 판 세트 수, 매출, 인쇄 주문한 상자 수, 남은 상자 */
  gift: { sets: number; revenue: number; boxesOrdered: number; boxStock: number; /** 선물 상자 인쇄 주문 금액(현금), 쓴 상자 비용(경영비 포장비에 포함) */ boxPurchase: number; boxUsedCost: number; /** 바이어 상담: 한 상담(기업은 견적), 계약·수주, 든 비용(출장·샘플, 경영비 광고·판촉에 포함), 가족 노동 시간 */ meetings: number; meetingsWon: number; meetingCost: number; meetingHours: number; /** 명절 예약: 받은 예약, 출하일에 보낸 예약, 재고가 없어 취소한 예약 */ preorders: number; preorderShipped: number; cancelled: number; /** 선물 세트 납품: 발주, 납품, 반품, 못 채운 수량, 받은 돈 */ retailOrdered: number; retailDelivered: number; retailReturned: number; retailShort: number; retailRevenue: number; /** 기업 선물: 들어온 주문, 재고가 없어 못 받은 주문, 보낸 세트, 못 채운 세트, 받은 돈 */ corpOrders: number; corpDeclined: number; corpSets: number; corpShort: number; corpRevenue: number; /** 구매 목적 분리: 나를 아는 고객의 선물 구매(온라인), 그중 경쟁 농가 선물 세트를 산 수 */ occasions: number; rivalSets: number };
  parcel: { boxes: number; cold: number; tiers: Record<string, number>; base: number; /** 나눠 담고 남아 버린 양 (kg) */ trimKg: number };
  /**
   * 경영비 (농가 소득 조사 방식). depreciation만 현금이 나가지 않는 비용입니다.
   * operating: 자재·기계·기타, seasonalLabor: 계절근로자 임금·숙소·도입 비용, dayLabor: 일용 노임, retailLogistics: 납품 물류·검품비
   */
  cost: {
    operating: number; seasonalLabor: number; dayLabor: number;
    platformFee: number; packaging: number; shipping: number; auctionFee: number; handling: number; localFee: number; retailLogistics: number; /** 판매장려금(리베이트): 일상 납품 매출 × 물량 구간 장려금률 */ rebate: number;
    marketing: number; landRent: number; depreciation: number; overhead: number;
    /** 가격 정보 도구·브랜드 콘텐츠 월 비용 */
    subscriptions: number;
    /** 보관 장비 전기·유지비 */
    storagePower: number;
    /** 상해서 도착한 택배 환불 (상품값 + 배송비) */
    refunds: number;
  };
  /**
   * 노동 시간: 필요한 작업 = 가족 + 계절근로자 + 일용 + 못 한 작업(shortage).
   * seasonalIdle은 계약했지만 일이 없던 시간
   */
  labor: { required: number; family: number; seasonal: number; day: number; shortage: number; seasonalIdle: number; research: number };
  /** 자가노동비 (가족 노동 시간 × 평가 노임). 현금이 나가지 않음 */
  familyLaborCost: number;
  retailSales: { buyer: string; crop: string; qty: number; price: number }[];
  /** 가격 전략: 오늘 적용된 정보 수준·브랜드, 브랜드 신뢰, 작물별 내 게시 가격·추정 시세·실제 경쟁 중앙값 */
  /** 보관: 오늘 저장고에 넣은 수량, 저장고에서 꺼내 판 수량, 제철이 아닐 때 판 수량, 하루 끝 저장 수량, 오늘 설치비(자부담, 현금) */
  storage: { placed: number; /** 냉장 단기 보관으로 넣은 수량 */ coldHeld: number; /** 오늘 수확 무게 (kg) */ harvestKg: number; /** 예냉기 처리량을 넘어 예냉 못한 무게 (kg) */ notPrecooledKg: number; /** 저장고별 사용 kg (하루 끝) */ usedKg: Record<string, number>; soldFromStorage: number; offSeasonUnits: number; storedUnits: number; investment: number };
  pricing: { intel: string; brand: string; brandEquity: number; prices: Record<string, { price: number; estimate: number; market: number }>; heldUnits: number };
  cashIn: number; // 오늘 입금된 정산액 (판매일 + 정산 기간)
  newCustomers: Record<string, number>; // 획득 경로별 (관심 이상)
  firstOrders: Record<string, number>; // 획득 경로별 첫 구매
  lostAdOrders: number; // 광고로 사려던 고객이 재고가 없어 못 산 수
  crmJoins: Record<string, number>; // 고객 관리 채널별 새 가입
  /** grade: 낸 상자들의 크기 등급 값 배수 평균 (price에는 안 들어감) */
  /** 크기 등급·선별 (품질 Q3): 선별한 수량, 등급표 있는 작물의 온라인 주문 수, 받은 상자 등급 배수 합, 보여 준 등급 배수 합, 만족도 감점 합 */
  quality: { sortedUnits: number; onlineOrders: number; receivedSum: number; shownSum: number; shortfallSum: number };
  auctionSales: { market: string; crop: string; qty: number; price: number; grade: number }[];
  /** 바이어 상담 기록: 업체(기업은 corporate), 통과 여부, 점수, 가장 아쉬운 항목 */
  meetingLog: { buyer: string; won: boolean; score: number; weakest: string }[];
  events: string[];
  /** 수확기 작물의 도매 시세 지수 (1 = 평년) */
  marketIndex: Record<string, number>;
  support: { stipend: number; subsidies: number; loanIn: number; interest: number; principal: number };
  cash: number; // 하루 끝 현금 잔액
}

export interface SimResult {
  days: DayRecord[];
  customers: Customer[];
  pool: LatentPool;
  /** 경쟁 판매자별 판매: giftSets·giftRevenue는 그중 선물 세트 */
  npc: { id: string; typeId: string; name: string; units: number; revenue: number; onlineUnits: number; giftSets: number; giftRevenue: number; /** 아침에 올린 상품이 다 팔린 날 (상품별로 셈) */ soldOutDays: number }[];
  npcUnmet: number;
  /** npcUnmet 나누기: 사지 않음(로짓의 "안 삼") / 재고가 모자라 못 삼 */
  npcNoBuy: number;
  npcShort: number;
  /** 나를 아는 고객이 고르러 온 횟수: 산 것, 사지 않음, 그중 내 상품 (DESIGN 10-32) */
  known: { buys: number; noBuy: number; player: number };
  farms: Farm[];
  playerRating: number;
  spendByChannel: Record<string, number>;
  revenueByChannel: Record<string, number>; // 획득 경로별 고객이 만든 온라인 매출
  cropUnits: Record<string, { total: number; player: number }>; // 소비자 판매 + 플레이어 출하
  applications: ApplicationResult[];
  loanBalance: number;
  minCash: { cash: number; day: number };
  elapsedMs: number;
}

const ORDER: FunnelStageId[] = ["interested", "customer", "repeat", "advocate", "churned"];

export function simulate(c: Content, m: Marketing, s: Scenario, opts: { days?: number } = {}): SimResult {
  const t0 = performance.now();
  // 요인 값의 변동: 원본은 그대로 두고 사본에 해마다 뽑은 값을 넣어 씀 (content/variation.json)
  const baseData = { c, m };
  if (c.variation.length) { c = structuredClone(c); m = structuredClone(m); }
  const cal = c.calendar;
  const totalDays = opts.days ?? Math.round(s.years * 12 * cal.daysPerMonth);
  // 하위 시스템마다 난수 흐름을 나눕니다. 한 시스템을 고쳐도 다른 시스템의 결과(예: 지원사업 선정)가 흔들리지 않습니다.
  const stream = (name: string) => new Rng(hashSeed(s.seed, "stream", name));
  const rng = {
    market: stream("market"), support: stream("support"), campaign: stream("campaign"),
    demand: stream("demand"), auction: stream("auction"), crm: stream("crm"), pricing: stream("pricing"),
    parcel: stream("parcel"), corporate: stream("corporate"), variation: stream("variation"), grade: stream("grade"), meeting: stream("meeting"),
  };
  const eco = c.economy;
  /** 온라인 상품 무게: 수확 단위보다 작게 담을 수 있음 (작물별) */
  const packKgOf = (crop: Crop) => Math.min(crop.farming?.unitKg ?? 5, s.player.sales.onlinePackKg[crop.id] ?? Infinity);
  const packRatio = (crop: Crop) => packKgOf(crop) / (crop.farming?.unitKg ?? 5);
  /** 나눠 담고 남은 양 (작물별, kg)과 그 묶음 정보. 이틀 넘게 지나면 버림 */
  const openUnit = new Map<string, { kg: number; part: TakenPart; day: number }>();
  /** 택배 계약 단가는 전월 물량으로 정해짐 */
  let parcelPrevMonth = 0, parcelThisMonth = 0;
  const funnel = new Map(m.funnel.stages.map((x) => [x.id, x]));
  const rules = m.funnel.rules;
  const crops = new Map(c.crops.map((x) => [x.id, x]));
  const catIdx = new Map(c.categories.map((x, i) => [x.id, i]));
  const fi = (id: string) => c.factors.findIndex((f) => f.id === id);
  const QI = fi("quality"), FI = fi("freshness");
  /** 선별하는 작물 (등급표가 있고 시나리오에서 선별을 켬) */
  const sorts = (cropId: string) => s.player.sales.sortGrades && !!m.grades.crops[cropId];
  /** 선별했으면 판로별로 꺼낼 등급 순서 */
  const gradeOrderFor = (cropId: string, order: GradeOrder) => (sorts(cropId) ? order : undefined);

  const npc = generateNpcSellers(c, s.seed);
  const farms = generateFarms(c, m, s.seed);
  const farmById = new Map(farms.map((f) => [f.id, f]));
  for (const f of farms) if (f.seller) npc.push(f.seller);
  const market = new MarketIndex(c, farms, s.seed);
  let auctionYesterday = new Map<string, number>(); // 플레이어 공판장 출하량 → 다음 날 시세 물량에 더함
  const priceBook = new Map<string, Map<string, { price: number; season: boolean }>>(); // 판매자 → 작물 → 게시 가격
  const repriceOffset = new Map<string, number>();
  const farmCarry = new Map<string, number>();
  const player = createPlayerSeller(c, s);
  const inv = new Inventory(cal, crops);
  const pool = createLatentPool(c, m);
  const reps = c.personas.map((_, pi) => representative(c, pi));
  const customers: Customer[] = [];
  const npcStats = new Map(npc.map((x) => [x.id, { units: 0, revenue: 0, onlineUnits: 0, giftSets: 0, giftRevenue: 0, soldOutDays: 0 }]));
  let npcUnmet = 0;
  /** 잠재 고객 수요 중 사지 않은 몫(마음에 드는 상품 없음)과 재고가 모자라 못 산 몫 (DESIGN 10-29) */
  let npcNoBuy = 0, npcShort = 0;
  /** 어제 경쟁 상품 목록과 아침 재고 (농가 재고 이월·품절 일수 계산) */
  let lastNpc: { l: Listing; start: number }[] = [];
  const npcLeft = new Map<string, number>(); // 농가|작물 → 이월 재고
  const retailCarry = new Map<string, number>();
  const RS = c.farms.retailStock;
  const CHOICE = eco.choice;
  /** 나를 아는 고객(개별 고객)이 고르러 온 횟수: 산 것, 사지 않음, 그중 내 상품 (DESIGN 10-32) */
  const known = { buys: 0, noBuy: 0, player: 0 };
  const perGameDay = cal.realDaysPerMonth / cal.daysPerMonth;
  /** 작물별 저장 장비 최대 보관 일수 (실제 일수) */
  const maxStoreDays = new Map(c.crops.map((cr) => [cr.id, Math.max(0, ...c.storage.map((e) => (e.days as Record<string, number> | undefined)?.[cr.id] ?? 0))]));
  /** 제철이 끝난 뒤 지난 실제 일수 (제철이면 0) */
  const sinceSeason = (crop: Crop, month: number, dayOfMonth: number) => {
    if (crop.harvestMonths.includes(month)) return 0;
    for (let k = 1; k <= 12; k++) if (crop.harvestMonths.includes(((month - 1 - k + 12) % 12) + 1)) return (k - 1) * cal.realDaysPerMonth + dayOfMonth * perGameDay;
    return Infinity;
  };
  const spendByChannel: Record<string, number> = {};
  const revenueByChannel: Record<string, number> = {};
  const pendingCash: number[] = [];
  const recentOnline = new Map<string, number[]>(); // 작물별 최근 7일 온라인 판매량
  const carry = new Map<string, number>();
  const days: DayRecord[] = [];
  const support = new SupportState(c, m, s);
  let cash = s.player.profile.startingCash;
  let minCash = { cash, day: 0 };
  const cropUnits: SimResult["cropUnits"] = Object.fromEntries(c.crops.map((x) => [x.id, { total: 0, player: 0 }]));
  const countCrop = (id: string, q: number, isPlayer: boolean) => {
    cropUnits[id]!.total += q;
    if (isPlayer) cropUnits[id]!.player += q;
  };

  const stageAt = (monthNo: number): Stage => {
    const reached = s.player.stages.filter((x) => x.month <= monthNo).map((x) => m.stages.find((st) => st.id === x.stage)!);
    return reached.sort((a, b) => b.order - a.order)[0] ?? m.stages[0]!;
  };
  const onlineOrder = m.stages.find((x) => x.id === "online_seller")!.order;
  const stageOrder = new Map(m.stages.map((x) => [x.id, x.order]));
  const daysPerYear = 12 * cal.daysPerMonth;
  // 가격 전략
  const P = m.pricing;
  const fail = (msg: string): never => { throw new Error(msg); };
  const wantedBrand = P.brandStrategies.find((x) => x.id === s.player.pricing.brand) ?? fail(`없는 브랜드 전략 '${s.player.pricing.brand}'`);
  const marketBrand = P.brandStrategies.find((x) => x.id === "market") ?? P.brandStrategies[0]!;
  // 브랜드·포장 개발 사업: 고른 브랜드 전략과 선물 세트에 필요한데 시나리오에 없는 사업은 첫 달에 시작
  const projById = new Map(P.developmentProjects.map((x) => [x.id, x]));
  /** 제작 방식을 고른 사업은 그 방식의 비용·기간·노동·완성도를 씀 */
  const projTier = (pj: (typeof P.developmentProjects)[number], tier?: string) => {
    if (!pj.tiers) return { cost: pj.cost, months: pj.months, hours: 0, quality: 1, monthlyCost: 0 };
    const id = tier ?? pj.defaultTier ?? Object.keys(pj.tiers)[0]!;
    return pj.tiers[id] ?? fail(`개발 사업 '${pj.id}'에 제작 방식 '${id}'가 없음`);
  };
  const mkPlan = (id: string, startMonth: number, tier?: string) => {
    const pj = projById.get(id) ?? fail(`없는 개발 사업 '${id}'`);
    // 해마다 변동(variation.json)이 값을 바꾸므로 쓸 때마다 읽음
    return { id, startMonth, pj, get t() { return projTier(pj, tier); }, started: -1, startedDay: -1, done: false };
  };
  const projPlan = s.player.projects.map((x) => mkPlan(x.id, x.startMonth, x.tier));
  const need = (id: string): void => {
    const pj = projById.get(id) ?? fail(`없는 개발 사업 '${id}'`);
    pj.requires.forEach(need);
    if (!projPlan.some((x) => x.id === id)) projPlan.push(mkPlan(id, 1));
  };
  /** 끝난 사업의 완성도 (준비물), 끝난 뒤 달마다 드는 유지비 */
  const projQuality = new Map<string, number>();
  wantedBrand.requires.forEach(need);
  // 선물 세트: 고른 포장 단계의 값을 기본(고급) 포장 위에 덮어씀
  const giftPkg = s.player.giftPackage;
  const GS = P.giftSet && (giftPkg === "premium" ? P.giftSet : { ...P.giftSet, ...(P.giftSet.packages[giftPkg] ?? fail(`pricing.json giftSet.packages에 '${giftPkg}'가 없음`)) });
  if (s.player.giftSets.length) (GS ?? fail("pricing.json에 giftSet이 없음")).requires.forEach(need);
  // 바이어 상담 자격 준비물 (업체 소개서 등): 납품할 업체가 요구하는데 시나리오에 없으면 첫 달에 기본 제작 방식으로 만듦
  if (GS && s.player.giftSets.length) {
    for (const id of s.player.giftRetail) GS.retail.find((x) => x.buyer === id)?.meeting?.requires.forEach(need);
    if (s.player.giftCorporate) GS.corporate?.meeting?.requires.forEach(need);
  }
  const doneProjects = new Set<string>();
  const ready = (req: string[]) => req.every((r) => doneProjects.has(r));
  let devAmortPerYear = 0;
  let giftBoxStock = 0;
  const wantedIntel = P.intelLevels.find((x) => x.id === s.player.pricing.intel) ?? fail(`없는 가격 정보 수준 '${s.player.pricing.intel}'`);
  /** 사업 단계가 안 되면 고른 수준 아래에서 쓸 수 있는 가장 높은 수준 */
  const intelAt = (order: number) => [...P.intelLevels].reverse()
    .find((x) => x.level <= wantedIntel.level && order >= (stageOrder.get(x.minStage) ?? 0)) ?? P.intelLevels[0]!;
  const brandBonus = new Float64Array(c.factors.length);
  /** 지금 쓰는 브랜드 전략: 필요한 개발 사업이 끝나기 전에는 시장가 */
  let brand = marketBrand;
  const setBrand = () => {
    brand = ready(wantedBrand.requires) ? wantedBrand : marketBrand;
    brandBonus.fill(0);
    for (const [k, v] of Object.entries(brand.attributeBonus)) { const i = c.factors.findIndex((f) => f.id === k); if (i >= 0) brandBonus[i] = v; }
  };
  setBrand();
  const giftBonus = new Float64Array(c.factors.length);
  for (const [k, v] of Object.entries(GS?.attributeBonus ?? {})) { const i = c.factors.findIndex((f) => f.id === k); if (i >= 0) giftBonus[i] = v; }
  /** 선물 세트 상품 가산 = 브랜드 가산 + 선물 디자인 가산 */
  const giftProductBonus = (pb: Float64Array) => Float64Array.from(pb, (v, i) => v + giftBonus[i]!);
  /** 포장·선물 품격 요인 (없으면 −1). 일반 상품은 baseline, 선물 세트는 포장 단계의 값 */
  const PRI = c.factors.findIndex((f) => f.id === "presentation");
  /**
   * 경쟁 농가 선물 세트 (DESIGN 10-28): 자격(직거래 업력 + 해마다 1년, 상품 품질 ≥ 기준)을 갖추고,
   * 자격 있는 농가 중 성향별 비율에 뽑힌 농가만 냄. 뽑기는 농가 id 해시로 고정 (해가 바뀌어도 같은 농가)
   */
  const npcGiftDraw = new Map<string, number>();
  function npcGiftOf(sel: Seller, simYear: number) {
    const fp = sel.typeId.startsWith("farm:") ? c.farmerPersonas.find((x) => `farm:${x.id}` === sel.typeId) : undefined;
    const g = fp?.online?.giftSet;
    const farm = sel.farmId ? farmById.get(sel.farmId) : undefined;
    if (!g || !farm) return undefined;
    const rule = c.farms.giftSetRule;
    if (rule && (sellingYears(farm, simYear) < rule.minYearsSelling || (QI >= 0 ? sel.attributes[QI]! : 1) < rule.minQuality)) return undefined;
    if (!npcGiftDraw.has(sel.id)) npcGiftDraw.set(sel.id, new Rng(hashSeed(s.seed, "npc-gift", sel.id)).next());
    return npcGiftDraw.get(sel.id)! < g.offerShare ? g : undefined;
  }
  const presBase = PRI >= 0 ? c.factors[PRI]!.baseline : 0;
  const giftPres = GS?.presentation ?? presBase;
  const giftCrops = new Map(s.player.giftSets.map((g) => [g.crop, g.priceMultiplier ?? GS!.priceMultiplier]));
  const giftReserve = new Map(s.player.giftSets.map((g) => [g.crop, g.reserveUnits]));
  // 명절 예약 판매: 예약(고객, 상품, 지불의사 이득, 출하일)과 작물별 예약 수량
  const PRE = GS?.preorder;
  const preorderCrops = new Set(s.player.giftSets.filter((g) => g.preorder).map((g) => g.crop));
  if (preorderCrops.size && !PRE) fail("pricing.json giftSet.preorder가 없음");
  const giftEvents = c.calendar.events.filter((e) => e.kind === "gift");
  const reservations: { cu: Customer; l: Listing; v: number; shipDay: number }[] = [];
  const reserved = new Map<string, number>();
  const reservedOf = (id: string) => reserved.get(id) ?? 0;
  // 선물 세트 납품 계약 (백화점·마트): 발주(업체, 작물, 수량, 매장 판매가, 납품일)와 업체별 거래 중단 기한
  const giftRetailPlan = s.player.giftRetail.map((id) => {
    const r = GS?.retail.find((x) => x.buyer === id) ?? fail(`선물 세트 납품 조건이 없는 유통업체 '${id}'`);
    if (r.packages.length && !r.packages.includes(giftPkg)) fail(`'${id}'는 '${giftPkg}' 포장 선물 세트를 받지 않음`);
    const st = c.sellerTypes.find((x) => x.id === id && x.buyer) ?? fail(`없는 유통업체 '${id}'`);
    return { r, b: st.buyer! };
  });
  // 바이어 계정 (content/channels.json): 신뢰로 발주량·단가가, 지난 1년 물량으로 협상 구간(단가·판매장려금)이 정해짐
  const CH = c.channels, ACC = CH.account;
  const chan = (id: string) => CH.channels.find((x) => x.id === id) ?? fail(`channels.json에 '${id}'가 없음`);
  interface Account { trust: number; suspendedUntil: number; history: { day: number; qty: number }[]; ref: number; active: Map<string, number> }
  const accounts = new Map<string, Account>();
  const acct = (key: string, ref: number): Account => {
    let a = accounts.get(key);
    if (!a) accounts.set(key, a = { trust: ACC.initialTrust, suspendedUntil: -1, history: [], ref, active: new Map() });
    return a;
  };
  const orderScaleOf = (a: Account) => ACC.orderScale[0] + (ACC.orderScale[1] - ACC.orderScale[0]) * a.trust;
  const shareOf = (a: Account, today: number) => {
    while (a.history.length && a.history[0]!.day <= today - daysPerYear) a.history.shift();
    return a.ref > 0 ? a.history.reduce((s2, h) => s2 + h.qty, 0) / a.ref : 0;
  };
  const tierOf = (share: number) => [...ACC.volumeTiers].sort((x, y) => y.share - x.share).find((x) => share >= x.share) ?? ACC.volumeTiers[0]!;
  /** 협상 조건: 물량 구간의 단가 가감 + 신뢰 가감, 장려금률 */
  const termsOf = (a: Account, today: number) => {
    const tier = tierOf(shareOf(a, today));
    return { tier, adj: tier.priceAdj + ACC.trustPrice * (a.trust - 0.5) * 2 };
  };
  /** 납품 결과로 신뢰 갱신. fill = 보낸 양 ÷ 발주량, extra = 추가 가감(매장 판매율 등). 신뢰가 바닥이면 거래 중단 */
  const updateTrust = (a: Account, fill: number, today: number, rec: DayRecord, extra = 0) => {
    a.trust = fill >= ACC.fillOk ? a.trust + ACC.filled * (1 - a.trust) : a.trust + ACC.short * (1 - Math.max(0, fill));
    a.trust = Math.min(1, Math.max(0, a.trust + extra));
    if (a.trust < ACC.suspendBelow) {
      a.suspendedUntil = today + ACC.suspendMonths * cal.daysPerMonth;
      a.trust = ACC.reentryTrust;
      a.active.clear();
      rec.accountSuspended++;
    }
  };
  const retailOrders: { plan: (typeof giftRetailPlan)[number]; crop: Crop; qty: number; price: number; shipDay: number; priceRatio: number }[] = [];
  // 기업·단체 선물 주문: 주문(크기, 값, 납품일, 이벤트)과 다음 해에 다시 주문할 회사 (이벤트별 주문 크기)
  const CORP = s.player.giftCorporate ? GS?.corporate ?? fail("pricing.json giftSet.corporate가 없음") : undefined;
  const corpOrders: { crop: Crop; qty: number; price: number; shipDay: number; event: string }[] = [];
  const corpRepeat = new Map<string, number[]>();
  /** 기업 견적에서 따낸 새 주문 (선물 시즌 id → 세트 수 목록). 상담 단계에서 정하고 주문 접수 단계에서 받음 */
  const corpNew = new Map<string, number[]>();
  // 바이어 상담: 계약한 업체, 다시 상담할 수 있는 날, 납품 실적(다 채운 납품 시즌 수)
  const contracts = new Set<string>();
  const meetingRetryAt = new Map<string, number>();
  let giftTrack = 0;
  /** 선물 시즌 첫날(출하일)까지 남은 게임 일수 (0 = 오늘) */
  const daysToShip = (e: (typeof giftEvents)[number], day: number) =>
    ((e.month - 1) * cal.daysPerMonth + e.days[0]! - 1 - (day % daysPerYear) + daysPerYear) % daysPerYear;
  const MEETING_LABEL: Record<string, string> = { quality: "과일 품질", presentation: "포장", price: "가격 근거", brand: "브랜드", track: "납품 실적", materials: "소개 자료" };
  /**
   * 선물 상자 n개를 씀. 떨어지면 lotSize개씩 인쇄 주문 (그때 현금이 나감).
   * 경영비(포장비)는 쓴 상자만큼 (소득조사 방식: 남은 상자는 재고)
   */
  const useGiftBoxes = (rec: DayRecord, n: number, year: number) => {
    while (giftBoxStock < n) {
      giftBoxStock += GS!.lotSize; rec.gift.boxesOrdered += GS!.lotSize;
      rec.gift.boxPurchase += GS!.lotSize * GS!.boxCost;
      rec.support.subsidies += support.subsidy("packaging", GS!.lotSize * GS!.boxCost, 1, year);
    }
    giftBoxStock -= n;
    rec.cost.packaging += n * GS!.boxCost;
    rec.gift.boxUsedCost += n * GS!.boxCost;
  };
  /** 선물 세트용으로 붙잡아 둔 저장 물량: 다음 선물 시즌이 저장 기간 안에 오면 공판장·일반 상품으로 풀지 않음 */
  let giftHoldOf = (_cropId: string) => 0;
  /** 이 작물이 나가는 다음 선물 시즌까지 남은 게임 일수 (시즌 중이면 0, 1년 안에 없으면 Infinity) */
  const daysToGiftSeason = (crop: Crop, day: number) => {
    const evs = c.calendar.events.filter((e) => e.kind === "gift" && (e.crops.includes(crop.id) || e.categories.includes(crop.category)));
    for (let k = 0; k < daysPerYear; k++) {
      const d = dateOf(cal, day + k);
      if (evs.some((e) => e.month === d.month && e.days.includes(d.day))) return k;
    }
    return Infinity;
  };
  let brandEquity = P.brandEquity.initial;
  // 보관 장비
  const storagePlan = s.player.storage.equipment.map((x) => ({
    ...x, eq: c.storage.find((e) => e.id === x.id) ?? fail(`없는 보관 장비 '${x.id}'`),
  }));
  let storageDepreciationPerYear = 0;
  /** 이 작물의 제철이 끝날 때까지 남은 게임 일수 (오늘 포함, 제철이 아니면 0) */
  /** 제철이 끝난 다음 달에 공판장들이 한 농가에서 하루에 받아 주는 단위 수 (한도 없으면 Infinity) */
  const offCapCache = new Map<string, number>();
  const offSeasonCapacity = (crop: Crop): number => {
    if (offCapCache.has(crop.id)) return offCapCache.get(crop.id)!;
    const last = crop.harvestMonths.filter((mo) => !crop.harvestMonths.includes((mo % 12) + 1));
    const next = last.length ? (last[0]! % 12) + 1 : 1;
    const unitKg = crop.farming?.unitKg ?? 1;
    const v = !s.player.sales.useAuction ? 0 : openAuctionMarkets(m.auctions, crop, next)
      .reduce((a, mk) => a + (mk.dailyCapKg === undefined ? Infinity : Math.floor(mk.dailyCapKg / unitKg)), 0);
    offCapCache.set(crop.id, v);
    return v;
  };
  const daysToSeasonEnd = (crop: Crop, month: number, dayOfMonth: number): number => {
    if (!inSeason(crop, month)) return 0;
    let d = cal.daysPerMonth - dayOfMonth + 1;
    for (let k = 1; k < 12; k++) {
      if (!inSeason(crop, ((month - 1 + k) % 12) + 1)) break;
      d += cal.daysPerMonth;
    }
    return d;
  };
  /** 이 작물을 지금 설치된 저장고에 넣으면 제철이 끝난 뒤에도 남아 있을 수 있나 */
  const storageReaches = (crop: Crop, daysLeftInSeason: number): boolean => {
    const bonus = inv.hasPrecool() ? storagePlan.find((x) => x.eq.kind === "precool")!.eq.storedBonus : 1;
    return inv.installed().some((u) => {
      const eq = c.storage.find((x) => x.id === u.id)!;
      const d = storageDays(eq, crop);
      return d > crop.shelfLifeDays && (d * bonus * cal.daysPerMonth) / cal.realDaysPerMonth > daysLeftInSeason;
    });
  };
  const playerBook = new Map<string, { price: number; estimate: number; season: boolean; day: number; market: number }>();
  const idxHistory = new Map<string, number[]>(); // 작물별 최근 7일 도매 시세 지수 (출하 시기 판단용)
  const marketMedianToday = new Map<string, number>();
  const familyHoursPerMonth = s.player.profile.family.reduce((a, x) => a + x.maxHoursPerMonth, 0);
  /** 이번 달(달력 월)에 계약 중인 계절근로자 수 */
  const seasonalWorkersIn = (month: number) => s.player.labor.seasonalWorkers.reduce((a, w) => {
    const offset = (month - w.startMonth + 12) % 12;
    return a + (offset < w.months ? w.count : 0);
  }, 0);
  /** 이번 달 쓸 수 있는 일용 인력 (노임이 싼 순서) */
  const dayLaborFor = (month: number, peak: boolean) => eco.labor.dayLabor
    .filter((x) => !x.months || x.months.includes(month))
    .map((x) => ({ wage: peak ? x.peakWagePerHour : x.wagePerHour, hours: peak ? x.peakAvailableHoursPerMonth : x.availableHoursPerMonth }))
    .sort((a, b) => a.wage - b.wage);
  /** 오늘 도착하는 계절근로자 수 (계약 첫날, 도입 비용 발생) */
  const seasonalWorkersArriving = (month: number, dayOfMonth: number) => dayOfMonth !== 1 ? 0
    : s.player.labor.seasonalWorkers.reduce((a, w) => a + (w.startMonth === month ? w.count : 0), 0);
  const totalPlots = Object.values(s.player.plots).reduce((a, b) => a + (b ?? 0), 0);
  const QIp = c.factors.findIndex((f) => f.id === "quality");
  const playerQuality = QIp >= 0 ? player.attributes[QIp]! : 0.5;
  /** 납품처: 경쟁 유통업체 중 buyer 설정이 있는 유형 */
  const buyers = c.sellerTypes.filter((t) => t.buyer).map((t) => ({
    type: t, b: t.buyer!,
    crops: new Set(c.crops.filter((cr) => t.categories.includes(cr.category) || t.crops.includes(cr.id)).map((cr) => cr.id)),
  }));
  const crmChannels = eco.crm.channels;
  const crmById = new Map(crmChannels.map((x) => [x.id, x]));
  const crmOf = (cu: Customer) => [...cu.crm].map((id) => crmById.get(id)!);
  /** 광고 효과가 캠페인 기간에 나눠 들어오는 대기열: 날짜 → 고객 */
  const arrivals = new Map<number, { pi: number; ri: number; channel: string; buyNow: boolean }[]>();
  const adChannel = new Map(m.ads.channels.map((x) => [x.id, x]));
  const settle = (day: number, amount: number) => { pendingCash[day] = (pendingCash[day] ?? 0) + amount; };

  for (let day = 0; day < totalDays; day++) {
    const date = dateOf(cal, day);
    const monthNo = Math.floor(day / cal.daysPerMonth) + 1;
    const stage = stageAt(monthNo);
    player.channels = stage.order >= onlineOrder ? ["online"] : [];
    const rec: DayRecord = {
      day, year: date.year, month: date.month, dayOfMonth: date.day, stage: stage.id,
      units: { online: 0, auction: 0, local: 0, retail: 0, collector: 0, spoiled: 0, produced: 0, unharvested: 0 },
      revenue: { online: 0, auction: 0, local: 0, retail: 0, collector: 0 },
      collectorByCrop: {},
      arrival: { orders: 0, valueSum: 0, spoiled: 0, delayed: 0, damaged: 0 },
      priceLift: {}, accounts: {}, accountSuspended: 0,
      development: { investment: 0, started: [], finished: [] },
      gift: { sets: 0, revenue: 0, boxesOrdered: 0, boxStock: 0, boxPurchase: 0, boxUsedCost: 0, meetings: 0, meetingsWon: 0, meetingCost: 0, meetingHours: 0, preorders: 0, preorderShipped: 0, cancelled: 0, retailOrdered: 0, retailDelivered: 0, retailReturned: 0, retailShort: 0, retailRevenue: 0, corpOrders: 0, corpDeclined: 0, corpSets: 0, corpShort: 0, corpRevenue: 0, occasions: 0, rivalSets: 0 },
      parcel: { boxes: 0, cold: 0, tiers: {}, trimKg: 0, base: eco.parcel ? volumeBase(eco.parcel, parcelPrevMonth) : eco.shippingCostPerUnit },
      cost: {
        operating: 0, seasonalLabor: 0, dayLabor: 0, platformFee: 0, packaging: 0, shipping: 0, auctionFee: 0, handling: 0, localFee: 0, retailLogistics: 0, rebate: 0,
        marketing: 0, landRent: 0, depreciation: 0, overhead: 0, subscriptions: 0, storagePower: 0, refunds: 0,
      },
      labor: { required: 0, family: 0, seasonal: 0, day: 0, shortage: 0, seasonalIdle: 0, research: 0 },
      pricing: { intel: "", brand: "", brandEquity: 0, prices: {}, heldUnits: 0 },
      storage: { placed: 0, coldHeld: 0, harvestKg: 0, notPrecooledKg: 0, usedKg: {}, soldFromStorage: 0, offSeasonUnits: 0, storedUnits: 0, investment: 0 }, familyLaborCost: 0, retailSales: [],
      quality: { sortedUnits: 0, onlineOrders: 0, receivedSum: 0, shownSum: 0, shortfallSum: 0 },
      cashIn: pendingCash[day] ?? 0, newCustomers: {}, firstOrders: {}, lostAdOrders: 0, crmJoins: {}, auctionSales: [], meetingLog: [],
      events: [], marketIndex: {}, support: { stipend: 0, subsidies: 0, loanIn: 0, interest: 0, principal: 0 }, cash: 0,
    };
    const year = date.year;
    inv.startDay(date.month, day > 0);
    if (day % daysPerYear === 0 && c.variation.length) rec.variation = drawVariation(c.variation, baseData, { c, m }, rng.variation);
    market.update(date.month, year, auctionYesterday, rng.market);
    // 명절 성수기 시세: 이벤트 기간과 그 전 priceLeadDays일 동안 해당 작물 값이 오름
    market.lift.clear();
    for (const e of c.calendar.events) {
      if (!e.priceLift) continue;
      let on = false;
      for (let k = 0; k <= e.priceLeadDays && !on; k++) { const d = dateOf(cal, day + k); on = d.month === e.month && e.days.includes(d.day); }
      if (!on) continue;
      for (const cr of c.crops) if (e.crops.includes(cr.id) || e.categories.includes(cr.category)) market.lift.set(cr.id, Math.max(market.liftOf(cr.id), 1 + e.priceLift));
    }
    auctionYesterday = new Map();
    for (const crop of c.crops) if (inSeason(crop, date.month)) rec.marketIndex[crop.id] = market.index.get(crop.id) ?? 1;

    /** 판매자의 게시 가격: repriceEveryDays마다 시세(이동 평균)를 marketFollow만큼 반영해 다시 정함 */
    const priceFor = (sel: Seller, crop: Crop): number => {
      const season = inSeason(crop, date.month);
      let book = priceBook.get(sel.id);
      if (!book) priceBook.set(sel.id, (book = new Map()));
      let off = repriceOffset.get(sel.id);
      if (off === undefined) repriceOffset.set(sel.id, (off = hashSeed(sel.id) % sel.repriceEveryDays));
      const cur = book.get(crop.id);
      if (cur && cur.season === season && (day + off) % sel.repriceEveryDays !== 0) return cur.price;
      const base = crop.basePrice * (season ? 1 : eco.outOfSeasonPriceMultiplier) * market.liftOf(crop.id);
      const idx = season ? (market.smooth.get(crop.id) ?? 1) : 1;
      const price = Math.round(base * sel.priceMultiplier * (1 + sel.marketFollow * (idx - 1)));
      book.set(crop.id, { price, season });
      return price;
    };
    /** 재고에서 꺼내며 저장고 물량·제철 외 판매를 기록 */
    const takeInv = (id: string, qty: number, freshestFirst = false, gradeOrder?: GradeOrder) => {
      const parts = inv.take(id, qty, day, freshestFirst, gradeOrder);
      const off = !inSeason(crops.get(id)!, date.month);
      for (const p of parts) {
        if (p.store !== "room") rec.storage.soldFromStorage += p.qty;
        if (off) rec.storage.offSeasonUnits += p.qty;
      }
      return parts;
    };
    /** 오늘 온라인 경쟁 상품의 가격 (이 작물) */
    const competitorPrices = (crop: Crop, ci: number) =>
      (npcGroups.get(`online:${ci}`) ?? []).filter((l) => l.crop.id === crop.id).map((l) => l.price);
    /**
     * 플레이어 게시 가격: 가격을 다시 정하는 날에만 정보 수준으로 시세를 추정하고,
     * 추정 시세 × 브랜드 배수 × 시나리오 배수로 정함
     */
    const playerPrice = (crop: Crop, ci: number): number => {
      const season = inSeason(crop, date.month);
      const base = crop.basePrice * (season ? 1 : eco.outOfSeasonPriceMultiplier) * market.liftOf(crop.id);
      const all = competitorPrices(crop, ci);
      const marketMedian = all.length ? median(all) : base;
      marketMedianToday.set(crop.id, marketMedian);
      const cur = playerBook.get(crop.id);
      if (cur && cur.day === day && cur.season === season) return cur.price; // 하루에 한 번만 정함
      let estimate: number;
      if (s.player.pricing.mode === "fixed") estimate = base / market.liftOf(crop.id); // 가격 고정: 시세·명절 성수기 무시
      else if (cur && cur.season === season && !reviewDay) estimate = cur.estimate;
      else {
        const sample = intel.sampleSize > 0 && all.length > intel.sampleSize ? rng.pricing.sample(all, intel.sampleSize) : all;
        const fromCompetitors = sample.length ? median(sample) : base;
        const fromWholesale = base * (season ? (market.index.get(crop.id) ?? 1) : 1);
        const raw = intel.source === "none" ? base
          : intel.source === "competitors" ? fromCompetitors
          : intel.source === "wholesale" ? fromWholesale
          : (fromCompetitors + fromWholesale) / 2;
        estimate = raw * (1 + intel.bias) * Math.max(0.5, rng.pricing.normal(1, intel.noiseSd));
      }
      const price = Math.round(estimate * brand.priceIndex * s.player.priceMultiplier);
      playerBook.set(crop.id, { price, estimate, season, day, market: marketMedian });
      rec.pricing.prices[crop.id] = { price, estimate: Math.round(estimate), market: Math.round(marketMedian) };
      return price;
    };
    /** 농가 판매자의 오늘 온라인 물량 = 생산량 × 온라인 비중 (소수는 다음 날로) */
    const farmStock = (farm: Farm, crop: Crop): number => {
      const fc = farm.crops.find((x) => x.cropId === crop.id);
      if (!fc) return 0;
      const k = `${farm.id}|${crop.id}`;
      const acc = (farmCarry.get(k) ?? 0) + market.produced(crop, fc.plots, date.month, year) * farm.channels.online;
      const q = Math.floor(acc);
      farmCarry.set(k, acc - q);
      return q;
    };

    // 0) 매월 첫날: 지원사업 신청·선정, 정착지원금, 대출 이자·상환
    // 보관 장비 설치 (그달 1일): 자부담만 현금으로 나가고 감가상각은 내용연수에 나눠 잡음
    if (date.day === 1 && day > 0) { parcelPrevMonth = parcelThisMonth; parcelThisMonth = 0; }
    if (eco.parcel) rec.parcel.base = volumeBase(eco.parcel, parcelPrevMonth);
    if (date.day === 1) {
      for (const p of storagePlan) {
        if (p.installMonth !== monthNo) continue;
        inv.install(p.eq, p.count);
        const own = p.eq.capex * p.count * (p.subsidized ? 1 - p.eq.subsidyRate : 1);
        rec.storage.investment += own;
        storageDepreciationPerYear += own / p.eq.usefulLifeYears;
      }
    }
    // 개발 사업: 시작하는 달에 비용을 내고(무형자산, 나눠 감가상각) months개월 뒤 끝남. 선행 사업이 안 끝났으면 기다림
    if (date.day === 1) {
      for (const x of projPlan) {
        if (x.started < 0 && x.startMonth <= monthNo && ready(x.pj.requires)) {
          x.started = monthNo; x.startedDay = day;
          rec.development.investment += x.t.cost;
          devAmortPerYear += x.t.cost / x.pj.amortizeYears;
          rec.development.started.push(x.id);
        }
        if (x.started > 0 && !x.done && monthNo >= x.started + x.t.months) {
          x.done = true; doneProjects.add(x.id); rec.development.finished.push(x.id);
          projQuality.set(x.id, x.t.quality);
          brandEquity = Math.min(P.brandEquity.max, brandEquity + x.pj.brandEquityBoost);
          // 직접 만들 때 기간이 0달이면 노동을 끝나는 날 한꺼번에
          if (x.t.months === 0) rec.labor.required += x.t.hours;
        }
        if (x.done && x.t.monthlyCost) rec.cost.subscriptions += x.t.monthlyCost;
      }
      setBrand();
    }
    if (date.day === 1) {
      const before = support.loans.reduce((a, l) => a + l.principal, 0);
      support.apply(monthNo, date.month, stage, rng.support);
      rec.support.loanIn = support.loans.reduce((a, l) => a + l.principal, 0) - before;
      rec.support.stipend = support.monthlyStipend(monthNo);
      const pay = support.loanPayments(monthNo);
      rec.support.interest = pay.interest;
      rec.support.principal = pay.principal;
    }
    // 명절 예약 기간: 선물 시즌 첫날(출하일) 전 leadDays일. 그 기간엔 선물 수요의 일부가 앞당겨 생김 (예약 이벤트)
    const preorderWindows: { e: GameEvent; shipDay: number }[] = [];
    if (PRE) for (const e of giftEvents) for (let k = 1; k <= PRE.leadDays; k++) {
      const d = dateOf(cal, day + k);
      if (d.month === e.month && d.day === e.days[0]) { preorderWindows.push({ e, shipDay: day + k }); break; }
    }
    // 예약 기간으로 앞당긴 만큼 선물 시즌 당일 수요는 줄어듦 (전체 선물 수요는 그대로)
    const todays = [...activeEvents(c, date.month, date.day).map((e) => e.kind === "gift" && PRE ? { ...e, needMultiplier: 1 + (e.needMultiplier - 1) * (1 - PRE.demandShare) } : e), ...preorderWindows.map(({ e }) => ({
      ...e, id: `${e.id}_preorder`, month: date.month, days: [date.day], needMultiplier: 1 + (e.needMultiplier - 1) * PRE!.demandShare,
    }))];
    rec.events = todays.map((e) => e.id);
    const fxCache = new Map<number, EventEffect>();
    const fxOf = (pi: number) => {
      if (!fxCache.has(pi)) fxCache.set(pi, eventEffect(c, todays, c.personas[pi]!));
      return fxCache.get(pi)!;
    };
    const bump = (o: Record<string, number>, k: string, v = 1) => { o[k] = (o[k] ?? 0) + v; };

    // 최근 7일 온라인 판매량 기록 (오늘 칸 추가)
    for (const cropId of Object.keys(s.player.plots)) {
      const h = recentOnline.get(cropId) ?? [];
      h.push(0);
      if (h.length > 7) h.shift();
      recentOnline.set(cropId, h);
    }

    // 1) 생산: 생산 계획 봇 (게임에서는 농장 생육 모듈이 수확 묶음을 넘겨줌)
    //    경영비·노동 시간 = 1년 내내 드는 관리분 + 수확량에 비례하는 수확분 (harvestShare)
    const harvested: [string, number][] = [];
    for (const [cropId, plots] of Object.entries(s.player.plots)) {
      const crop = crops.get(cropId)!;
      if (!plots) continue;
      const hs = crop.harvestShare;
      const costMul = support.costMultiplier(crop);
      const care = crop.careShare[date.month - 1]! / cal.daysPerMonth;
      rec.cost.operating += plots * crop.operatingCostPerPlot * (1 - hs) * costMul * care;
      rec.labor.required += plots * crop.laborHoursPerPlot * (1 - hs) * care;
      if (!inSeason(crop, date.month)) continue;
      // 여러해살이: 나무가 첫 수확 나이에 이르기 전에는 수확 없음 (관리 비용은 듦)
      if (crop.kind === "perennial" && s.player.orchardAgeYears + (year - 1) < crop.yearsToFirstHarvest) continue;
      const acc = (carry.get(cropId) ?? 0) + market.produced(crop, plots, date.month, year);
      const units = Math.floor(acc);
      carry.set(cropId, acc - units);
      harvested.push([cropId, units]);
      const perPlotYear = crop.yieldPerPlot * harvestsPerSeason(cal, crop);
      if (perPlotYear > 0) {
        rec.cost.operating += (units * crop.operatingCostPerPlot * hs * costMul) / perPlotYear;
        rec.labor.required += (units * crop.laborHoursPerPlot * hs) / perPlotYear;
      }
      if (sorts(cropId)) rec.labor.required += units * m.grades.sorting.hoursPerUnit;
    }
    // 준비물을 직접·외주로 만드는 동안 드는 가족 노동 (기간에 고르게)
    for (const x of projPlan) if (x.started > 0 && !x.done && x.t.hours && x.t.months > 0) rec.labor.required += x.t.hours / (x.t.months * cal.daysPerMonth);
    // 가격 조사 시간 (가격을 다시 정하는 날, 온라인에 올린 작물마다)
    const intel = intelAt(stage.order);
    const reviewDay = day % intel.reviewEveryDays === 0;
    // 직매장 가격도 내가 정하므로 온라인 전에도 조사함
    if (reviewDay && s.player.pricing.mode === "followMarket") {
      rec.labor.research = intel.hoursPerReviewPerCrop * inv.cropIds().filter((id) => inv.stock(id) > 0).length;
      rec.labor.required += rec.labor.research;
    }
    // 바이어 상담 (선물 세트 납품 계약, 기업 견적). 노동을 쓰므로 노동 배분 전에 함
    if (GS && ready(GS.requires)) {
      const QIx = fi("quality");
      const fruitQ = player.attributes[QIx] ?? 0;
      const sampleValue = giftCrops.size ? [...giftCrops].reduce((a, [id, mult]) => a + crops.get(id)!.basePrice * mult, 0) / giftCrops.size + GS.boxCost : 0;
      /** 상담 한 번: 비용·노동을 잡고, 점수로 통과 여부를 뽑음 */
      const meet = (M: NonNullable<typeof GS.corporate>["meeting"] & object, buyer: string, qualityMargin: number, expectedPres: number) => {
        const W = M.weights;
        const parts: Record<string, number> = {
          quality: W.quality * qualityMargin, presentation: W.presentation * (giftPres - expectedPres), price: W.price * intel.negotiation,
          brand: W.brand * (brandEquity - 0.3), track: W.track * Math.min(1, giftTrack / 4),
          materials: M.materials.length ? W.materials * (M.materials.reduce((a, id) => a + (projQuality.get(id) ?? 0), 0) / M.materials.length - 0.5) : 0,
        };
        const score = Object.values(parts).reduce((a, b) => a + b, 0);
        const won = rng.meeting.next() < 1 / (1 + Math.exp(-(score - M.passScore) / M.spread));
        const weakest = Object.entries(parts).filter(([k]) => (W as Record<string, number>)[k]! > 0).sort((a, b) => a[1] - b[1])[0]?.[0] ?? "";
        const cost = M.cost + M.sampleSets * sampleValue;
        rec.cost.marketing += cost;
        rec.gift.meetings++; rec.gift.meetingCost += cost; rec.gift.meetingHours += M.hours;
        rec.labor.required += M.hours;
        if (won) rec.gift.meetingsWon++;
        rec.meetingLog.push({ buyer, won, score, weakest: MEETING_LABEL[weakest] ?? weakest });
        return won;
      };
      for (const plan of giftRetailPlan) {
        const M = plan.r.meeting, key = `gift:${plan.r.buyer}`;
        if (!M) continue;
        const ga = acct(key, plan.r.setsPerSeason * giftEvents.length);
        if (ga.suspendedUntil > day) { contracts.delete(key); continue; }
        if (contracts.has(key) || (meetingRetryAt.get(key) ?? -1) > day) continue;
        // 상담을 받을 자격: 사업 단계, 과일 품질, 포장 기준, 필요한 개발 (샘플이 있어야 상담함)
        if (stage.order < (stageOrder.get(plan.b.minStage) ?? 0) || fruitQ < plan.b.minQuality - 1e-9 || giftPres < plan.r.minPresentation - 1e-9 || !ready(plan.r.requires) || !ready(M.requires)) continue;
        if (!giftEvents.some((e) => { const k = daysToShip(e, day); return k >= M.deadlineDays && k <= M.opensDays; })) continue;
        if (meet(M, plan.r.buyer, fruitQ - plan.b.minQuality, plan.r.expectedPresentation)) contracts.add(key);
        else meetingRetryAt.set(key, day + M.retryDays);
      }
      // 기업: 선물 시즌 첫날 leadDays일 전에 견적 요청이 옴(포아송). 견적마다 상담 점수로 수주
      if (CORP && ready(CORP.requires)) for (const e of giftEvents) {
        if (!CORP.events.includes(e.id) || daysToShip(e, day) !== CORP.leadDays) continue;
        const loyal = customers.filter((x) => x.stage === "repeat" || x.stage === "advocate").length;
        // 랜딩페이지가 있으면 찾아오는 견적 요청이 늘어남 (완성도에 비례)
        const inbound = CORP.inboundProject ? 1 + CORP.inboundBoost * (projQuality.get(CORP.inboundProject) ?? 0) : 1;
        const n = rng.corporate.poisson((CORP.ordersBase + CORP.ordersPerHundredLoyal * loyal / 100) * (1 + chan("corporate").brandWeight * brandEquity) * Math.max(0, 1 + CORP.presentationWeight * (giftPres - presBase)) * inbound);
        const sizes: number[] = [];
        for (let k = 0; k < n; k++) {
          const size = CORP.minSets + Math.floor(rng.corporate.next() * (CORP.maxSets - CORP.minSets + 1));
          const CM = CORP.meeting;
          if (CM && !ready(CM.requires)) continue;
          if (!CM || meet(CM, "corporate", fruitQ - (CM.rivalQuality ?? (QIx >= 0 ? c.factors[QIx]!.baseline : 0.5)), CM.rivalPresentation ?? presBase)) sizes.push(size);
        }
        corpNew.set(e.id, sizes);
      }
    }
    // 노동 배분: 가족 → 계약한 계절근로자 → 구할 수 있는 만큼 일용 인력 → 나머지는 못 함
    {
      const L = eco.labor, sw = L.seasonalWorker;
      let left = rec.labor.required;
      rec.labor.family = Math.min(left, familyHoursPerMonth / cal.daysPerMonth);
      left -= rec.labor.family;
      const workers = seasonalWorkersIn(date.month);
      if (workers > 0) {
        const cap = (workers * sw.contractHoursPerMonth) / cal.daysPerMonth;
        rec.labor.seasonal = Math.min(left, cap);
        rec.labor.seasonalIdle = cap - rec.labor.seasonal;
        left -= rec.labor.seasonal;
        // 일이 없어도 계약 시간만큼 임금, 숙소비
        rec.cost.seasonalLabor = cap * sw.wagePerHour + (workers * sw.housingPerMonth) / cal.daysPerMonth;
      }
      rec.cost.seasonalLabor += seasonalWorkersArriving(date.month, date.day) * sw.setupCostPerWorker;
      const peak = L.peakMonths.includes(date.month);
      for (const src of dayLaborFor(date.month, peak)) {
        const h = Math.min(left, src.hours / cal.daysPerMonth);
        if (h <= 0) break;
        rec.labor.day += h;
        rec.cost.dayLabor += h * src.wage;
        left -= h;
      }
      rec.labor.shortage = left;
      rec.familyLaborCost = rec.labor.family * L.familyWagePerHour;
    }
    // 일손이 모자란 비율만큼 오늘 수확을 놓침 (밭에서 물러지거나 떨어짐)
    const lostRate = rec.labor.required > 0 ? rec.labor.shortage / rec.labor.required : 0;
    for (const [cropId, units] of harvested) {
      const lost = Math.round(units * lostRate);
      rec.units.unharvested += lost;
      rec.units.produced += units - lost;
      const crop = crops.get(cropId)!;
      rec.storage.harvestKg += (units - lost) * (crop.farming?.unitKg ?? 1);
      // 저장고에 넣을지: 넣어서 제철 뒤까지 버틸 수 있을 때만. 시세를 매일 보면 시세가 낮은 날만 넣음
      const left = daysToSeasonEnd(crop, date.month, date.day);
      const cheapToday = !intel.shipTiming || (market.index.get(cropId) ?? 1) <= s.player.storage.fillBelowIndex;
      // 크기 등급: 오늘 수확의 크기 점수. 선별하면 등급별 묶음으로, 아니면 섞인 묶음 하나로 (content/grades.json)
      const score = m.grades.crops[cropId] ? drawScore(m.grades, rng.grade) : 0;
      const toStore = cheapToday && storageReaches(crop, left);
      const placed: Record<string, number> = {};
      const lots = sorts(cropId) ? splitByGrade(m.grades, cropId, units - lost, score) : [{ qty: units - lost, factor: mixedFactor(m.grades, cropId, score) }];
      if (sorts(cropId)) rec.quality.sortedUnits += units - lost;
      // 작은 등급부터 넣어 저장고(제철 뒤 판매)에 작은 과일이 먼저 들어가게 함. 큰 등급은 제철 온라인·공판장 웃돈 몫
      for (const lot of [...lots].reverse()) {
        for (const [k, v] of Object.entries(inv.add(cropId, lot.qty, day, toStore, s.player.storage.coldHold, lot.factor))) placed[k] = (placed[k] ?? 0) + v;
      }
      rec.storage.placed += Object.values(placed).reduce((a, b) => a + b, 0);
      rec.storage.coldHeld += inv.takeHeldCount();
    }
    // 고정비: 임차료(내 땅 비율만큼 제외), 감가상각, 차량·통신·보험 등
    rec.cost.landRent = (totalPlots / 10) * eco.fixedCosts.landRentPer10aYear * (1 - s.player.profile.ownedLandShare) / daysPerYear;
    rec.cost.depreciation = Object.entries(s.player.plots).reduce((a, [id, n]) => {
      const cr = crops.get(id)!;
      return a + (n ?? 0) * (cr.depreciationPerPlot ?? eco.fixedCosts.depreciationPer10aYear / 10);
    }, 0) / daysPerYear + (storageDepreciationPerYear + devAmortPerYear) / daysPerYear;
    rec.cost.overhead = eco.fixedCosts.overheadPerMonth / cal.daysPerMonth;
    for (const [id, kg] of inv.storedKgByStore()) {
      if (kg <= 0) continue;
      const p = storagePlan.filter((x) => x.eq.id === id).reduce((a, x) => a + x.count, 0);
      rec.cost.storagePower += (c.storage.find((e) => e.id === id)!.powerPerMonth * p) / cal.daysPerMonth;
    }
    if (inv.hasPrecool() && harvested.length) {
      const pc = storagePlan.find((x) => x.eq.kind === "precool")!;
      rec.cost.storagePower += (pc.eq.powerPerMonth * pc.count) / cal.daysPerMonth;
    }
    {
      rec.cost.subscriptions = ((s.player.pricing.mode === "followMarket" ? intel.monthlyCost : 0) + brand.monthlyCost) / cal.daysPerMonth;
    }
    brandEquity = Math.max(0, brandEquity - P.brandEquity.decayPerDay);
    rec.pricing.intel = intel.id; rec.pricing.brand = brand.id;

    // 2) 오늘의 상품 목록
    const npcGroups = new Map<string, Listing[]>(); // `${channel}:${category}`
    // 어제 경쟁 상품: 다 팔린 판매자는 품절 하루, 농가는 남은 물량 일부를 오늘로 넘김 (상온 보관 일수가 게임 하루보다 길면)
    npcLeft.clear();
    for (const { l, start } of lastNpc) {
      const st = npcStats.get(l.seller.id)!;
      if (start > 0 && start !== Infinity && l.stock <= 0) st.soldOutDays++;
      if (l.seller.farmId && RS && l.crop.shelfLifeDays > perGameDay && Number.isFinite(l.stock) && l.stock > 0) {
        const k = `${l.seller.farmId}|${l.crop.id}`;
        npcLeft.set(k, (npcLeft.get(k) ?? 0) + l.stock * RS.carryShare);
      }
    }
    /** 유통업체 한 곳의 오늘 재고 (판매처 하나 몫): 제철이면 오늘 도매 물량 × 몫, 제철 뒤엔 저장 가능한 동안 줄어드는 저장품 */
    const retailStockOf = (sel: Seller, crop: Crop, ch: Channel): number => {
      const share = sel.supplyShare!;
      const gap = sinceSeason(crop, date.month, date.day);
      const maxD = maxStoreDays.get(crop.id) ?? 0;
      const base = gap === 0
        ? (market.supply.get(crop.id) ?? 0) * share
        : RS && gap < maxD ? market.expectedSupply(crop.id) * share * RS.storedShare * (1 - gap / maxD) : 0;
      const k = `${sel.id}|${crop.id}|${ch}`;
      const acc = (retailCarry.get(k) ?? 0) + base / sel.channels.length;
      const q = Math.floor(acc);
      retailCarry.set(k, acc - q);
      return q;
    };
    for (const sel of npc) {
      for (const ch of sel.channels) {
        for (const cropId of sel.crops) {
          const crop = crops.get(cropId)!;
          const season = inSeason(crop, date.month);
          if (!season && !sel.sellsOutOfSeason) continue;
          const farm = sel.farmId ? farmById.get(sel.farmId) : undefined;
          if (farm && !onlineActive(farm, year)) continue; // 아직 온라인을 안 하는 농가 (DESIGN 10-30)
          const stock = farm ? farmStock(farm, crop) + Math.floor(npcLeft.get(`${farm.id}|${crop.id}`) ?? 0)
            : sel.supplyShare !== undefined ? retailStockOf(sel, crop, ch)
            : sel.stockPerDay < 0 ? Infinity : sel.stockPerDay;
          if (stock <= 0) continue;
          const ci = catIdx.get(crop.category)!;
          const key = `${ch}:${ci}`;
          if (!npcGroups.has(key)) npcGroups.set(key, []);
          npcGroups.get(key)!.push({
            seller: sel, crop, channel: ch, categoryIndex: ci, ref: market.retailRef(crop, date.month),
            price: priceFor(sel, crop), stock, attributes: sel.attributes,
          });
        }
      }
    }
    // 경쟁 농가 선물 세트: 선물 목적 구매(오늘 선물 이벤트·명절 예약 기간)가 있으면, 선물 세트를 내는 농가는
    // 그날 온라인 물량의 일부를 선물 세트로 올림 (선물 목적 고객만 봄, 그룹 `gift:${category}`)
    const giftDayToday = todays.some((e) => e.kind === "gift");
    const giftMedianToday = new Map<string, number>();
    if (giftDayToday) {
      for (const l of [...npcGroups.entries()].filter(([k]) => k.startsWith("online:")).flatMap(([, ls]) => ls)) {
        const g = npcGiftOf(l.seller, year);
        if (!g || !todays.some((e) => e.kind === "gift" && (e.crops.includes(l.crop.id) || e.categories.includes(l.crop.category)))) continue;
        const qty = Math.floor(l.stock * g.stockShare);
        if (qty <= 0) continue;
        l.stock -= qty;
        const a = Float64Array.from(l.attributes);
        if (PRI >= 0) a[PRI] = g.presentation;
        const key = `gift:${l.categoryIndex}`;
        if (!npcGroups.has(key)) npcGroups.set(key, []);
        npcGroups.get(key)!.push({ ...l, stock: qty, attributes: a, price: Math.round(l.price * g.priceMultiplier), packageRef: l.ref * ((GS?.refMultiplier ?? g.priceMultiplier) - 1), gift: true });
      }
      const byCrop = new Map<string, number[]>();
      for (const [k, ls] of npcGroups) if (k.startsWith("gift:")) for (const l of ls) byCrop.set(l.crop.id, [...(byCrop.get(l.crop.id) ?? []), l.price]);
      for (const [id, ps] of byCrop) { ps.sort((x, y) => x - y); giftMedianToday.set(id, ps[Math.floor(ps.length / 2)]!); }
    }
    lastNpc = [...npcGroups.values()].flat().map((l) => ({ l, start: l.stock }));
    const playerListings = new Map<number, Listing[]>(); // category → 플레이어 온라인 상품
    /** 플레이어 온라인 상품을 지금 재고·신선도로 다시 만듦 (회차마다) */
    const giftSeasonToday = activeEvents(c, date.month, date.day).some((e) => e.kind === "gift");
    giftHoldOf = (cropId: string) => {
      const gr = giftReserve.get(cropId) ?? 0;
      if (gr <= 0 || !GS || !ready(GS.requires)) return 0;
      return daysToGiftSeason(crops.get(cropId)!, day) < inv.storedDaysLeft(cropId, day) ? Math.min(inv.stored(cropId), gr) : 0;
    };
    /** 오늘 온라인 상품 정보에 보여 준 등급 값 배수 (작물별) */
    const listedGrade = new Map<string, number>();
    const buildPlayerListings = () => {
    playerListings.clear();
    if (player.channels.includes("online")) {
      for (const cropId of inv.cropIds()) {
        const crop = crops.get(cropId)!;
        const ratio = packRatio(crop);
        // 선별한 작물은 오늘 팔릴 만큼(최근 7일 하루 평균)을 큰 등급부터 채운 등급을 등급 상품으로 (값·고객 기준가 모두 등급만큼). 선별 안 하면 평균 상품
        const recent = recentOnline.get(cropId) ?? [];
        const expected = recent.length ? Math.ceil(recent.reduce((x, y) => x + y, 0) / recent.length) : 1;
        const listed = sorts(cropId) ? inv.gradeCovering(cropId, expected) : 1;
        listedGrade.set(cropId, listed);
        const prem = onlinePremium(m.grades, listed);
        const ref = market.retailRef(crop, date.month) * ratio * prem;
        const attrs = Float64Array.from(player.attributes);
        if (FI >= 0) attrs[FI] = player.attributes[FI]! * inv.oldestValue(cropId, day);
        // 브랜드는 과일을 바꾸지 않고 상품을 바꿈: 요인 값이 아니라 상품 가산으로 (만족도·입점 심사는 과일 그대로)
        const pb = Float64Array.from(brandBonus, (v) => v * brandEquity);
        const ci = catIdx.get(crop.category)!;
        if (!playerListings.has(ci)) playerListings.set(ci, []);
        const listing: Listing = {
          seller: player, crop, channel: "online", categoryIndex: ci, ref,
          price: Math.round(playerPrice(crop, ci) * ratio * prem), stock: Math.floor((inv.stock(cropId) + (openUnit.get(cropId)?.kg ?? 0) / (crop.farming?.unitKg ?? 5)) / ratio), attributes: attrs,
          productBonus: pb.some((v) => v !== 0) ? pb : undefined,
        };
        const allStock = listing.stock;
        listing.stock = Math.max(0, allStock - Math.ceil((giftHoldOf(cropId) + reservedOf(cropId)) / ratio));
        playerListings.get(ci)!.push(listing);
        // 선물 세트: 선물 포장 개발이 끝났고 오늘이 선물 시즌이면 같은 재고로 선물 세트도 올림 (선물 고객만 봄)
        const gm = giftCrops.get(cropId);
        if (gm && GS && ready(GS.requires) && giftSeasonToday) {
          // 선물 세트 = 같은 과일(원물 값 ref) + 포장·선물 몫(ref × (배수 − 1)). 디자인 가산은 상품 가산
          const ga = Float64Array.from(attrs);
          if (PRI >= 0) ga[PRI] = giftPres;
          playerListings.get(ci)!.push({ ...listing, stock: Math.max(0, allStock - Math.ceil(reservedOf(cropId) / ratio)), packageRef: ref * (GS.refMultiplier - 1), productBonus: giftProductBonus(pb), price: Math.round(listing.price * gm), attributes: ga, gift: true });
        }
        // 명절 예약: 출하일까지 버틸 재고(예약분 제외)만큼 예약을 받음. 예약가는 할인
        if (gm && GS && PRE && preorderCrops.has(cropId) && ready(GS.requires)) {
          for (const w of preorderWindows) {
            if (!(w.e.crops.includes(cropId) || w.e.categories.includes(crop.category))) continue;
            const lasting = inv.stock(cropId) - inv.expiring(cropId, day, w.shipDay - day) - reservedOf(cropId);
            const ga = Float64Array.from(attrs);
            if (PRI >= 0) ga[PRI] = giftPres;
            playerListings.get(ci)!.push({ ...listing, stock: Math.max(0, Math.floor(lasting / ratio)), packageRef: ref * (GS.refMultiplier - 1), productBonus: giftProductBonus(pb),
              price: Math.round(listing.price * gm * (1 - PRE.discount)), attributes: ga, gift: true, preorderDay: w.shipDay });
          }
        }
      }
    }
    };
    // 선물 세트 납품: 납품일에 발주 수량을 보냄. 특약매입이라 안 팔린 만큼은 반품(폐기, 돈 없음). 못 채우면 1년 거래 중단
    for (const o of retailOrders.filter((x) => x.shipDay === day)) {
      reserved.set(o.crop.id, Math.max(0, reservedOf(o.crop.id) - o.qty));
      const parts = takeInv(o.crop.id, o.qty, false, gradeOrderFor(o.crop.id, "high"));
      const sent = parts.reduce((a, p) => a + p.qty, 0);
      if (sent) useGiftBoxes(rec, sent, year);
      // 매장 판매율: 기본(1 − 반품률)에 브랜드(선물 세트 납품의 brandWeight)와 납품가 ÷ 바이어 기준가가 더해짐. 안 팔린 만큼 반품
      const GST = ACC.giftSellThrough, base = 1 - o.plan.r.returnRate;
      const sellThrough = Math.min(GST.max, Math.max(GST.min,
        base + chan("giftRetail").brandWeight * GST.brandSlope * (brandEquity - GST.brandRef) - GST.priceElasticity * (o.priceRatio - 1)
        + GST.presentationSlope * (giftPres - o.plan.r.expectedPresentation)));
      const returned = Math.round(sent * (1 - sellThrough));
      const valueAvg = sent ? parts.reduce((a, p) => a + p.qty * p.value, 0) / sent : 0;
      const gross = Math.round((sent - returned) * o.price * (1 - o.plan.r.commission) * valueAvg);
      rec.units.retail += sent - returned; rec.units.spoiled += returned;
      countCrop(o.crop.id, sent - returned, true);
      rec.revenue.retail += gross;
      rec.cost.retailLogistics += sent * o.plan.b.logisticsPerUnit;
      settle(day + o.plan.b.settlementDays, gross - sent * o.plan.b.logisticsPerUnit);
      rec.gift.retailDelivered += sent; rec.gift.retailReturned += returned; rec.gift.retailRevenue += gross;
      if (sent < o.qty) rec.gift.retailShort += o.qty - sent;
      if (sent >= o.qty * ACC.fillOk) giftTrack++;
      const ga = acct(`gift:${o.plan.r.buyer}`, o.plan.r.setsPerSeason * giftEvents.length);
      ga.history.push({ day, qty: sent });
      updateTrust(ga, o.qty ? sent / o.qty : 1, day, rec, sent >= o.qty * ACC.fillOk ? GST.sellThroughTrust * (sellThrough - base) : 0);
      rec.retailSales.push({ buyer: o.plan.r.buyer, crop: o.crop.id, qty: sent - returned, price: Math.round(o.price * (1 - o.plan.r.commission)) });
    }
    for (let k = retailOrders.length - 1; k >= 0; k--) if (retailOrders[k]!.shipDay <= day) retailOrders.splice(k, 1);
    // 기업 선물: 납품일에 받는 사람마다 택배로 보냄 (일반 포장 택배비 + 선물 상자, 배송비는 농가 부담). 다 보내면 다음 해 재주문 기회
    for (const o of corpOrders.filter((x) => x.shipDay === day)) {
      reserved.set(o.crop.id, Math.max(0, reservedOf(o.crop.id) - o.qty));
      const parts = takeInv(o.crop.id, o.qty, false, gradeOrderFor(o.crop.id, "high"));
      const sent = parts.reduce((a, p) => a + p.qty, 0);
      if (sent) useGiftBoxes(rec, sent, year);
      const valueAvg = sent ? parts.reduce((a, p) => a + p.qty * p.value, 0) / sent : 0;
      const gross = Math.round(sent * o.price * valueAvg);
      const q = eco.parcel ? parcelQuote(eco.parcel, o.crop, eco.parcel.methods.find((x) => x.id === "basic")!, parcelPrevMonth, 0) : undefined;
      const ship = sent * (q?.shipping ?? eco.shippingCostPerUnit), pack = sent * (q?.packaging ?? eco.packagingCostPerUnit);
      rec.revenue.retail += gross; rec.units.retail += sent; countCrop(o.crop.id, sent, true);
      rec.cost.shipping += ship; rec.cost.packaging += pack;
      parcelThisMonth += sent; rec.parcel.boxes += sent;
      settle(day + CORP!.settlementDays, gross);
      rec.gift.corpSets += sent; rec.gift.corpRevenue += gross;
      if (sent < o.qty) { rec.gift.corpShort += o.qty - sent; brandEquity = Math.max(0, brandEquity + P.brandEquity.perDisappointedOrder); }
      else if (rng.corporate.next() < CORP!.repeatRate) corpRepeat.set(o.event, [...(corpRepeat.get(o.event) ?? []), o.qty]);
    }
    for (let k = corpOrders.length - 1; k >= 0; k--) if (corpOrders[k]!.shipDay <= day) corpOrders.splice(k, 1);
    // 기업 선물 주문 접수: 시즌 첫날 leadDays일 전. 새 주문(포아송) + 작년에 만족한 회사의 재주문. 버틸 재고가 없으면 못 받음
    if (CORP && GS && ready(GS.requires) && ready(CORP.requires)) for (const e of giftEvents) {
      if (!CORP.events.includes(e.id)) continue;
      const d = dateOf(cal, day + CORP.leadDays);
      if (d.month !== e.month || d.day !== e.days[0]) continue;
      // 작년에 만족한 회사의 재주문 + 오늘 견적에서 따낸 새 주문 (상담 단계)
      const sizes = [...(corpRepeat.get(e.id) ?? []), ...(corpNew.get(e.id) ?? [])];
      corpRepeat.delete(e.id); corpNew.delete(e.id);
      for (const size of sizes) {
        let best: { crop: Crop; lasting: number } | undefined;
        for (const [cropId] of giftCrops) {
          const crop = crops.get(cropId)!;
          if (!(e.crops.includes(cropId) || e.categories.includes(crop.category))) continue;
          // 내 선물 세트용 보관분(reserveUnits)은 업체·기업 발주에 내주지 않음 (DESIGN 10-34)
          const lasting = inv.stock(cropId) - inv.expiring(cropId, day, CORP.leadDays) - reservedOf(cropId) - giftHoldOf(cropId);
          if (!best || lasting > best.lasting) best = { crop, lasting };
        }
        rec.gift.corpOrders++;
        if (!best || best.lasting < size) { rec.gift.corpDeclined++; continue; }
        const price = Math.round(playerPrice(best.crop, catIdx.get(best.crop.category)!) * giftCrops.get(best.crop.id)! * (1 - CORP.discount));
        corpOrders.push({ crop: best.crop, qty: size, price, shipDay: day + CORP.leadDays, event: e.id });
        reserved.set(best.crop.id, reservedOf(best.crop.id) + size);
      }
    }
    // 선물 세트 발주: 선물 시즌 첫날 leadDays일 전. 그날까지 버틸 재고(예약 제외) 안에서 수량을 받고 그만큼 묶어 둠
    if (GS && ready(GS.requires)) for (const plan of giftRetailPlan) {
      const ga = acct(`gift:${plan.r.buyer}`, plan.r.setsPerSeason * giftEvents.length);
      // 입점 심사: 과일 품질(업체 기준)과 포장 품격(납품 조건)을 따로 봄
      // 상담이 필요한 업체는 계약해야 발주가 옴
      if ((plan.r.meeting && !contracts.has(`gift:${plan.r.buyer}`)) || ga.suspendedUntil > day || stage.order < (stageOrder.get(plan.b.minStage) ?? 0) || (player.attributes[QI] ?? 0) < plan.b.minQuality - 1e-9
        || giftPres < plan.r.minPresentation - 1e-9 || !ready(plan.r.requires)) continue;
      for (const e of giftEvents) {
        const d = dateOf(cal, day + plan.r.leadDays);
        if (d.month !== e.month || d.day !== e.days[0]) continue;
        let best: { crop: Crop; lasting: number } | undefined;
        for (const [cropId] of giftCrops) {
          const crop = crops.get(cropId)!;
          if (!(e.crops.includes(cropId) || e.categories.includes(crop.category))) continue;
          const lasting = inv.stock(cropId) - inv.expiring(cropId, day, plan.r.leadDays) - reservedOf(cropId) - giftHoldOf(cropId);
          if (!best || lasting > best.lasting) best = { crop, lasting };
        }
        // 발주량은 바이어 신뢰로, 납품가는 바이어 기준가(소매 기준가 × 선물 세트 가치 × 업체 가격대)에 물량·신뢰 협상을 더해 정함
        const qty = best ? Math.min(Math.round(plan.r.setsPerSeason * orderScaleOf(ga)), Math.floor(best.lasting)) : 0;
        if (qty <= 0) continue;
        const { adj } = termsOf(ga, day);
        const buyerRef = market.retailRef(best!.crop, date.month) * GS.refMultiplier * plan.r.priceIndex;
        const priceRatio = 1 + adj + intel.negotiation;
        retailOrders.push({ plan, crop: best!.crop, qty, price: Math.round(buyerRef * priceRatio), shipDay: day + plan.r.leadDays, priceRatio });
        reserved.set(best!.crop.id, reservedOf(best!.crop.id) + qty);
        rec.gift.retailOrdered += qty;
      }
    }
    // 출하일: 예약을 한꺼번에 보냄. 재고가 모자라면 예약 취소 (고객은 실망해 떠나고 브랜드 신뢰가 깎임)
    for (const r of reservations.filter((x) => x.shipDay === day)) {
      reserved.set(r.l.crop.id, Math.max(0, reservedOf(r.l.crop.id) - packRatio(r.l.crop)));
      const have = inv.stock(r.l.crop.id) + (openUnit.get(r.l.crop.id)?.kg ?? 0) / (r.l.crop.farming?.unitKg ?? 5);
      if (have >= packRatio(r.l.crop) - 1e-9) { buy(r.cu, r.l, r.v); rec.gift.preorderShipped++; }
      else {
        rec.gift.cancelled++;
        r.cu.stage = "churned";
        brandEquity = Math.max(0, brandEquity + P.brandEquity.perDisappointedOrder);
      }
    }
    for (let k = reservations.length - 1; k >= 0; k--) if (reservations[k]!.shipDay <= day) reservations.splice(k, 1);
    buildPlayerListings();

    // 3) 홍보·광고 캠페인 → 새 고객 (관심 이상은 개인 고객으로 생성)
    for (const camp of s.player.campaigns) {
      if (monthNo < camp.fromMonth || (camp.toMonth && monthNo > camp.toMonth)) continue;
      if ((day - (camp.fromMonth - 1) * cal.daysPerMonth) % camp.everyDays !== 0) continue;
      const res = runCampaign(c, m, pool, camp.channel, camp.budget, stage, rng.campaign, 1 + brand.adLift * brandEquity);
      if (!res.allowed) continue;
      rec.cost.marketing += res.spend;
      rec.support.subsidies += support.subsidy("marketing", res.spend, 0, year);
      bump(spendByChannel, camp.channel, res.spend);
      // 캠페인 기간(campaignDays) 동안 고르게 들어옴
      const span = adChannel.get(camp.channel)!.campaignDays;
      let n = 0;
      for (const cell of res.cells) {
        const ri = pool.regions.findIndex((r) => r.id === cell.region);
        const pi = c.personas.findIndex((p) => p.id === cell.persona);
        for (let k = 0; k < cell.interested; k++) {
          const at = day + (n++ % span);
          if (!arrivals.has(at)) arrivals.set(at, []);
          arrivals.get(at)!.push({ pi, ri, channel: camp.channel, buyNow: k < cell.customers });
        }
      }
    }
    for (const a of arrivals.get(day) ?? []) {
      const cu = createCustomer(c, s.seed, customers.length, a.pi, a.ri, "interested", a.channel, day);
      customers.push(cu);
      bump(rec.newCustomers, a.channel);
      if (a.buyNow && !firstOrder(cu)) rec.lostAdOrders++;
    }
    arrivals.delete(day);

    // 4-a 전) 경쟁 상품 재고를 나를 아는 고객 몫만큼 떼어 둠: 잠재 수요를 먼저 계산하면 경쟁 재고가 먼저 동나
    // 나를 아는 고객 앞에는 늘 내 상품만 남았음 (선물 세트에서 경쟁 상품과 함께 놓인 적이 없음, DESIGN 10-32).
    // 몫 = 나를 아는 고객 수 ÷ (나를 아는 고객 + 잠재 고객). 남은 몫은 4-b 뒤 그대로 재고로 남음
    const latentPeople = pool.latent.reduce((a, row) => a + row.reduce((x, y) => x + y, 0), 0);
    const knownShare = customers.length / Math.max(1, customers.length + latentPeople);
    const heldForKnown: [Listing, number][] = [];
    for (const ls of npcGroups.values()) for (const l of ls) {
      if (!Number.isFinite(l.stock) || l.stock <= 0) continue;
      const h = Math.min(l.stock, toInt(l.stock * knownShare, rng.demand, 0, "stochastic"));
      if (h > 0) { l.stock -= h; heldForKnown.push([l, h]); }
    }
    // 4-a) 잠재 고객(나를 모르는 사람)의 수요 → NPC 판매자 (페르소나별 묶음 계산)
    for (let pi = 0; pi < reps.length; pi++) {
      const rep = reps[pi]!;
      const latent = pool.latent.reduce((a, row) => a + row[pi]!, 0);
      if (latent <= 0) continue;
      const fx = fxOf(pi);
      for (let ci = 0; ci < c.categories.length; ci++) {
        const base = latent * rep.needRate[ci]!;
        if (base <= 0) continue;
        for (const [ch, share] of [["online", rep.onlinePreference], ["local", 1 - rep.onlinePreference]] as const) {
          npcAggregate(rep, `${ch}:${ci}`, base * share * channelNeed(fx, ch, ci), { ...NEUTRAL, budgetMultiplier: fx.budget, priceSensitivityMultiplier: fx.priceSensitivity, cropBoost: fx.cropBoost });
          // 선물 목적: 온라인은 선물 세트끼리, 오프라인은 그 시장의 일반 상품 (상자째 선물)
          const gx = giftNeedExtra(fx, ci);
          if (gx > 0) npcAggregate(rep, ch === "online" ? `gift:${ci}` : `${ch}:${ci}`, base * share * gx, { ...NEUTRAL, budgetMultiplier: fx.giftBudget, priceSensitivityMultiplier: fx.giftPriceSensitivity, cropBoost: fx.cropBoost });
        }
      }
    }

    for (const [l, h] of heldForKnown) l.stock += h;
    // 4-b) 나를 아는 개인 고객의 구매 결정 (플레이어와 NPC가 경쟁)
    // 하루 한 번 결정하되, 고객을 회차(오전·오후)로 나눠 그 회차의 재고·신선도로 삼
    const order = rng.demand.shuffle(customers.slice());
    const S = inv.sessions;
    const demandRound = (session: number) => {
    for (let oi = session; oi < order.length; oi += S) {
      const cu = order[oi]!;
      const fx = fxOf(cu.personaIndex);
      for (let ci = 0; ci < c.categories.length; ci++) {
        if (cu.needRate[ci] === 0) continue;
        const mult = cu.onlinePreference * channelNeed(fx, "online", ci) + (1 - cu.onlinePreference) * channelNeed(fx, "local", ci);
        cu.need[ci] = Math.min(3, cu.need[ci]! + cu.needRate[ci]! * mult);
        if (cu.need[ci]! < 1) continue;
        const ch: Channel = rng.demand.next() < cu.onlinePreference ? "online" : "local";
        const best = chooseFor(cu, ch, ci);
        if (!best) continue;
        buy(cu, best.l, best.v);
        cu.need[ci]! -= 1;
      }
      // 선물 목적 구매: 선물 시즌 하루 선물 필요도(평소 필요도 × (배수 − 1))를 확률로 바꿔 그만큼 삼 (기대값이 같음).
      // 문턱(1)까지 쌓는 방식은 짧은 시즌에 거의 못 넘고 시즌이 끝나면 버려져 선물 수요가 사라졌음 (DESIGN 10-28).
      // 온라인이면 선물 세트끼리(내 것 + 경쟁 농가) 비교. 못 사면 그 선물은 사라짐
      for (let ci = 0; ci < c.categories.length; ci++) {
        const gx = giftNeedExtra(fx, ci);
        if (gx <= 0 || cu.needRate[ci] === 0) continue;
        const want = cu.needRate[ci]! * gx;
        const k = Math.floor(want) + (rng.demand.next() < want - Math.floor(want) ? 1 : 0);
        for (let j = 0; j < k; j++) {
          const ch: Channel = rng.demand.next() < cu.onlinePreference ? "online" : "local";
          const best = chooseFor(cu, ch, ci, true);
          if (!best) continue;
          if (ch === "online") { rec.gift.occasions++; if (!best.l.seller.isPlayer) rec.gift.rivalSets++; }
          buy(cu, best.l, best.v);
        }
      }
    }
    };
    demandRound(0);

    // 5) 판매 전략: 온라인 예비분을 남기고 나머지는 오늘 순수취가가 높은 판매처부터
    //    (공판장 · 유통업체 납품 · 로컬푸드 직매장). 임박 재고도 같은 순서로 처분
    interface Outlet { name: string; net: number; cap: number; sell: (cropId: string, qty: number) => void; /** 거래 중인 바이어 발주: 값과 관계없이 먼저 채움 */ priority?: boolean }
    const localCap = new Map<string, number>();
    let localUsed = 0; // 오늘 직매장 전체 판매량
    const retailCap = new Map<string, number>(); // `${buyer}|${crop}` → 오늘 남은 발주량
    const retailDay = new Map<string, { a: Account; crop: string; order: number; sent: number }>(); // 오늘 발주와 보낸 양
    const offered = new Map<string, number>(); // 오늘 팔려고 내놓은 양 (작물별)
    const auctionUsed = new Map<string, number>(); // `${공판장}|${crop}` → 오늘 낸 단위
    const onlineKeep = new Map<string, number>(); // 선별: 공판장에 내지 않고 남길 큰 등급 수량 (온라인 몫)
    const outletsFor = (cropId: string): Outlet[] => {
      const crop = crops.get(cropId)!;
      const ref = market.retailRef(crop, date.month);
      const out: Outlet[] = [];
      // 제철이 아니면 시세 = 기준가 × 제철 외 배수 (저장 물량은 제철 뒤에 더 받음)
      const idx = (inSeason(crop, date.month) ? market.index.get(cropId) ?? 1 : eco.outOfSeasonPriceMultiplier) * market.liftOf(cropId);
      // 공판장: 열려 있는 곳마다 하루 배정량(kg)까지. 많이 낼수록 그날 내 경락가가 깎임
      for (const mk of s.player.sales.useAuction ? openAuctionMarkets(m.auctions, crop, date.month, idx) : []) {
        const exp = expectedAuctionPrice(m.auctions, crop, idx, mk);
        const perUnitHandling = mk.handlingPerUnit + m.auctions.transportPerUnitKm * mk.distanceKm;
        const key = `${mk.id}|${cropId}`;
        const unitKg = crop.farming?.unitKg ?? 1;
        const capUnits = mk.dailyCapKg === undefined ? Infinity : Math.floor(mk.dailyCapKg / unitKg);
        const used = auctionUsed.get(key) ?? 0;
        out.push({
          name: mk.id, net: exp * (1 - mk.feeRate) - perUnitHandling, cap: Math.max(0, capUnits - used),
          sell: (id, qty) => {
            const before = auctionUsed.get(key) ?? 0;
            auctionUsed.set(key, before + qty);
            const price = Math.round(auctionPrice(m.auctions, crop, idx, rng.auction, mk) * bulkFactor(mk, before, qty, capUnits));
            auctionYesterday.set(id, (auctionYesterday.get(id) ?? 0) + qty);
            let gradeSum = 0, partQty = 0;
            // 선별: 온라인 몫(큰 등급)은 남기고 큰 등급부터. 남긴 몫 때문에 모자라면 나머지는 작은 등급부터 채움
            const auctionParts = takeInv(id, qty, false, gradeOrderFor(id, { skipTop: onlineKeep.get(id) ?? 0 }));
            const shortQty = qty - auctionParts.reduce((a, p) => a + p.qty, 0);
            if (shortQty > 0) auctionParts.push(...takeInv(id, shortQty, false, gradeOrderFor(id, "low")));
            for (const part of auctionParts) {
              // 크기 등급 구성만큼 값이 달라짐 (같은 날 평균 대비, content/grades.json)
              const gross = part.qty * Math.round(price * part.value * part.grade);
              gradeSum += part.grade * part.qty; partQty += part.qty;
              rec.units.auction += part.qty;
              countCrop(id, part.qty, true);
              rec.revenue.auction += gross;
              rec.cost.auctionFee += gross * mk.feeRate;
              rec.cost.handling += part.qty * perUnitHandling;
              settle(day + mk.settlementDays, gross * (1 - mk.feeRate) - part.qty * perUnitHandling);
            }
            rec.auctionSales.push({ market: mk.id, crop: id, qty, price, grade: partQty ? gradeSum / partQty : 1 });
          },
        });
      }
      if (s.player.sales.useRetail) {
        for (const { type, b, crops: handles } of buyers) {
          if (!handles.has(cropId) || stage.order < stageOrder.get(b.minStage)! || playerQuality < b.minQuality) continue;
          const a = acct(`retail:${type.id}`, b.dailyCapPerCrop * daysPerYear * Math.max(1, [...handles].filter((id) => (s.player.plots[id] ?? 0) > 0).length));
          if (a.suspendedUntil > day) continue;
          const key = `${type.id}|${cropId}`;
          // 발주량 = 하루 한도 × 신뢰 배수. 거래 중인 작물(최근 activeDays일 안에 보냄)은 발주를 다 채워야 신뢰가 유지됨
          if (!retailCap.has(key)) {
            const order = Math.max(1, Math.round(b.dailyCapPerCrop * orderScaleOf(a)));
            retailCap.set(key, order);
            if (day - (a.active.get(cropId) ?? -Infinity) <= ACC.activeDays) retailDay.set(key, { a, crop: cropId, order, sent: 0 });
          }
          const { tier, adj } = termsOf(a, day);
          const price = Math.round(crop.basePrice * idx * auctionRate(m.auctions, crop) * b.priceRate * (1 + intel.negotiation + adj));
          out.push({
            name: type.id, net: price * (1 - tier.rebate) - b.logisticsPerUnit, cap: retailCap.get(key)!, priority: retailDay.has(key),
            sell: (id, qty) => {
              retailCap.set(key, retailCap.get(key)! - qty);
              a.active.set(id, day);
              a.history.push({ day, qty });
              const rd = retailDay.get(key);
              if (rd) rd.sent += qty;
              for (const part of takeInv(id, qty, false, gradeOrderFor(id, "low"))) {
                const gross = part.qty * Math.round(price * part.value);
                rec.units.retail += part.qty;
                countCrop(id, part.qty, true);
                rec.revenue.retail += gross;
                rec.cost.retailLogistics += part.qty * b.logisticsPerUnit;
                rec.cost.rebate += gross * tier.rebate;
                settle(day + b.settlementDays, gross * (1 - tier.rebate) - part.qty * b.logisticsPerUnit);
              }
              rec.retailSales.push({ buyer: type.id, crop: id, qty, price });
            },
          });
        }
      }
      // 직매장 가격도 농가가 정함: 내 가격 ÷ 시세만큼 비싸게 붙이고, 비쌀수록 하루에 덜 팔림
      const mine = playerPrice(crop, catIdx.get(crop.category)!);
      const ratio = mine / (playerBook.get(cropId)?.market || ref);
      const pc = P.priceComparison;
      const demand = Math.min(pc.max, Math.max(pc.min, 1 - pc.localElasticity * (ratio - 1)));
      if (!localCap.has(cropId)) localCap.set(cropId, Math.floor(eco.localStore.dailyCapPerCrop * demand + rng.pricing.next()));
      const localLeft = Math.min(localCap.get(cropId)!, eco.localStore.dailyCapTotal - localUsed);
      const localPrice = ref * eco.localStore.priceRate * ratio;
      out.push({
        name: "localStore", net: localPrice * (1 - eco.localStore.feeRate), cap: localLeft,
        sell: (id, qty) => {
          localCap.set(id, localCap.get(id)! - qty);
          localUsed += qty;
          for (const part of takeInv(id, qty, false, gradeOrderFor(id, "low"))) {
            const gross = part.qty * Math.round(localPrice * part.value);
            rec.units.local += part.qty;
            countCrop(id, part.qty, true);
            rec.revenue.local += gross;
            rec.cost.localFee += gross * eco.localStore.feeRate;
            settle(day + eco.settlementDays.localStore, gross * (1 - eco.localStore.feeRate));
          }
        },
      });
      // 산지유통인: 어떤 작물이든 받지만 가장 싸게 (최후의 판매처)
      const colPrice = collectorPrice(m.auctions, eco.collector, crop, idx);
      out.push({
        name: "collector", net: colPrice, cap: Infinity,
        sell: (id, qty) => {
          for (const part of takeInv(id, qty, false, gradeOrderFor(id, "low"))) {
            const gross = part.qty * Math.round(colPrice * part.value);
            rec.units.collector += part.qty;
            rec.collectorByCrop[id] = (rec.collectorByCrop[id] ?? 0) + part.qty;
            countCrop(id, part.qty, true);
            rec.revenue.collector += gross;
            settle(day + eco.collector.settlementDays, gross);
          }
        },
      });
      return out.filter((o) => o.net > 0).sort((a, b) => Number(!!b.priority) - Number(!!a.priority) || b.net - a.net);
    };
    const ship = (cropId: string, qty: number) => {
      let left = Math.min(qty, inv.stock(cropId));
      offered.set(cropId, (offered.get(cropId) ?? 0) + Math.max(0, left));
      for (const o of outletsFor(cropId)) {
        if (left <= 0) break;
        const q = Math.min(left, o.cap);
        if (q <= 0) continue;
        o.sell(cropId, q);
        left -= q;
      }
    };
    for (const crop of c.crops) {
      if (!inSeason(crop, date.month)) { idxHistory.delete(crop.id); continue; }
      const h = idxHistory.get(crop.id) ?? [];
      h.push(market.index.get(crop.id) ?? 1);
      if (h.length > 8) h.shift();
      idxHistory.set(crop.id, h);
    }
    /** 출하 시기 판단: 오늘 시세가 최근 평균보다 많이 낮으면 보관 여유가 있는 물량은 내일로 */
    const holdToday = (cropId: string): boolean => {
      const st = intel.shipTiming;
      if (!st || !s.player.sales.useAuction) return false;
      const h = idxHistory.get(cropId);
      if (!h || h.length < 4) return false;
      const today = h[h.length - 1]!;
      const avg = h.slice(0, -1).reduce((a, b) => a + b, 0) / (h.length - 1);
      return today < avg * st.holdBelow;
    };
    /** 회차 길이 기준 임박 물량: 다음 판매 회차 전에 상하는 것 */
    const expireLimit = s.player.sales.localStoreWhenDaysLeft / S;
    for (const cropId of inv.cropIds()) {
      const hist = recentOnline.get(cropId) ?? [];
      const avg = hist.length ? hist.reduce((a, b) => a + b, 0) / hist.length : 0;
      const reserve = (player.channels.includes("online") ? Math.ceil(avg * s.player.sales.onlineReserveDays) : 0) + Math.ceil(reservedOf(cropId));
      onlineKeep.set(cropId, reserve);
      // 저장 물량: 제철 뒤까지 버틸 수 있고 시세가 아주 높지 않으면 붙잡아 둠. 아니면 상하기 전에 나눠서 풂
      const crop = crops.get(cropId)!;
      const storedLeft = inv.storedDaysLeft(cropId, day);
      // 내 선물 세트용 보관분과 업체·기업 발주로 묶인 물량은 따로 (겹치지 않음)
      const stored = Math.max(0, inv.stored(cropId) - giftHoldOf(cropId) - Math.ceil(reservedOf(cropId)));
      const seasonLeft = daysToSeasonEnd(crop, date.month, date.day);
      const peakLeft = inv.storedPeakDaysLeft(cropId, day);
      // 제철 뒤 하루에 팔 수 있는 양 (제철 뒤에 여는 공판장 배정량 합). 이걸 넘게 붙잡아 두면 제철 뒤에 산지유통인에게 헐값으로 넘어감
      const offCap = offSeasonCapacity(crop);
      const holdable = offCap * Math.max(0, peakLeft - seasonLeft);
      const priceSpike = (market.index.get(cropId) ?? 1) * market.liftOf(cropId) >= s.player.storage.releaseAboveIndex;
      let release = 0;
      if (stored > 0 && seasonLeft > 0 && storedLeft > seasonLeft && !priceSpike) {
        // 제철 중: 제철 뒤에 다 못 팔 만큼만 지금 나눠 풂
        const over = stored - holdable;
        release = over > 0 ? Math.ceil(over / Math.max(1, Math.min(seasonLeft, peakLeft))) : 0;
      } else if (stored > 0) {
        // 제철 뒤(또는 값이 뛴 날): 공판장이 받아 주는 만큼 (넘게 풀면 산지유통인에게 헐값으로 감). 한도가 없으면 최상 가치가 끝나기 전에 나눠서
        release = Math.min(stored, Number.isFinite(offCap) ? offCap : Math.ceil(stored / Math.max(1, peakLeft)));
      }
      const room = inv.stock(cropId) - stored;
      let excess = Math.min(inv.stock(cropId) - reserve, room + release);
      if (excess > 0 && holdToday(cropId) && !(seasonLeft > 0 && seasonLeft <= 1 && Number.isFinite(offCap))) {
        // 보관 기간이 넉넉한 물량만 남김 (곧 상하는 물량은 아래에서 처분).
        // 제철 마지막 날에는 남기지 않음: 제철 뒤에는 공판장이 받아 주는 양이 적어 저장 물량과 함께 몰리면 산지유통인으로 감
        const keep = Math.min(excess, room - inv.expiring(cropId, day, intel.shipTiming!.minDaysLeft));
        rec.pricing.heldUnits += Math.max(0, keep);
        excess -= Math.max(0, keep);
      }
      if (excess > 0) ship(cropId, excess);
      // 내일 아침 전에 상할 물량은 오늘 남은 회차의 온라인 주문에 쓸 만큼만 남기고 지금 처분 (기다리면 신선도만 떨어짐)
      const dying = inv.expiring(cropId, day, s.player.sales.localStoreWhenDaysLeft);
      const laterNeed = player.channels.includes("online") ? Math.ceil(avg * Math.max(1, s.player.sales.onlineReserveDays) * (S - 1) / S) : 0;
      ship(cropId, Math.max(inv.expiring(cropId, day, expireLimit), dying - laterNeed));
    }
    for (const [, q] of inv.discardExpired(day)) rec.units.spoiled += q;
    // 다음 회차들 (오후): 노화 → 남은 고객 주문 → 다음 회차 전에 상할 물량 처분. 공판장·납품 하루 한도는 이어서 씀
    for (let k = 1; k < S; k++) {
      inv.nextSession();
      for (const [, q] of inv.discardExpired(day)) rec.units.spoiled += q;
      buildPlayerListings();
      demandRound(k);
      for (const cropId of inv.cropIds()) ship(cropId, inv.expiring(cropId, day, expireLimit));
      for (const [, q] of inv.discardExpired(day)) rec.units.spoiled += q;
    }

    // 일상 납품: 거래 중인 작물은 오늘 발주를 얼마나 채웠는지로 신뢰가 오르내림 (팔 물량이 있던 날만)
    // 내놓은 물량보다 발주가 많으면 내놓은 만큼이 기준. 거래 중인 작물을 제철에 하루도 못 보내면 공급이 끊긴 것으로 보고 한 번 깎고 거래를 멈춤
    // 같은 작물을 여러 업체에 대면 내놓은 물량을 발주 비율로 나눠 기준을 잡음
    const orderSum = new Map<string, number>();
    for (const rd of retailDay.values()) orderSum.set(rd.crop, (orderSum.get(rd.crop) ?? 0) + rd.order);
    for (const rd of retailDay.values()) {
      const due = Math.min(rd.order, (offered.get(rd.crop) ?? 0) * rd.order / orderSum.get(rd.crop)!);
      if (due >= 1) updateTrust(rd.a, rd.sent / due, day, rec);
    }
    // 거래 중인 작물을 제철에 activeDays일 넘게 못 보내면 공급이 끊긴 것: 한 번 깎고 거래를 멈춤 (수확 사이 며칠은 괜찮음)
    for (const [k, a] of accounts) if (k.startsWith("retail:")) for (const [cropId, last] of [...a.active]) {
      if (day - last <= ACC.activeDays) continue;
      a.active.delete(cropId);
      if (inSeason(crops.get(cropId)!, date.month)) updateTrust(a, 0, day, rec);
    }
    for (const [k, a] of accounts) if (a.history.length || a.suspendedUntil > day) {
      const share = shareOf(a, day);
      rec.accounts[k] = { trust: a.trust, share, tier: tierOf(share).name, suspended: a.suspendedUntil > day };
    }
    // 6) 관계 감소, 이탈, 추천
    for (const cu of customers) {
      for (const [sid, v] of cu.relation) {
        const floor = sid === player.id ? crmOf(cu).reduce((a, x) => a + x.relation, 0) * 0.5 : 0;
        cu.relation.set(sid, Math.max(floor, v - eco.crm.relationDecayPerDay));
      }
      const churnDays = rules.churnAfterDays + crmOf(cu).reduce((a, x) => a + x.churnDaysBonus, 0);
      if (cu.stage !== "churned" && day - cu.lastOrderDay > churnDays) cu.stage = "churned";
    }
    const advocates = customers.filter((x) => x.stage === "advocate");
    for (const a of advocates) {
      if (rng.crm.next() >= rules.referralPerAdvocateDay) continue;
      if ((pool.latent[a.regionIndex]![a.personaIndex] ?? 0) <= 0) continue;
      pool.latent[a.regionIndex]![a.personaIndex]!--;
      customers.push(createCustomer(c, s.seed, customers.length, a.personaIndex, a.regionIndex, "interested", "referral", day));
      bump(rec.newCustomers, "referral");
    }

    // 7) 현금 흐름: 판매 대금은 정산일에 입금, 수수료는 정산액에서 차감됨
    const sp = rec.support;
    // 수수료·물류비는 정산액에서 빠지고, 감가상각과 자가노동비는 현금이 나가지 않음
    const k = rec.cost;
    cash += rec.cashIn + sp.stipend + sp.subsidies + sp.loanIn
      - rec.storage.investment - rec.development.investment - rec.gift.boxPurchase + rec.gift.boxUsedCost - (k.operating + k.seasonalLabor + k.dayLabor + k.subscriptions + k.storagePower + k.refunds + k.packaging + k.shipping + k.marketing + k.landRent + k.overhead + sp.interest + sp.principal);
    rec.cash = cash;
    rec.pricing.brandEquity = brandEquity;
    rec.priceLift = Object.fromEntries(market.lift);
    rec.gift.boxStock = giftBoxStock;
    rec.storage.storedUnits = inv.cropIds().reduce((a, id) => a + inv.stored(id), 0);
    rec.storage.usedKg = Object.fromEntries(inv.storedKgByStore());
    rec.storage.notPrecooledKg = inv.notPrecooledKg;
    if (cash < minCash.cash) minCash = { cash, day };
    days.push(rec);

    // ---- 하루 안에서 쓰는 함수들 ----
    /** gift: 선물 목적 구매 (선물 이벤트의 예산·가격 민감도·브랜드 선물 이벤트 점수는 이때만) */
    function ctxFor(cu: Customer, sel: Seller, cropId: string, gift = false): BuyContext {
      const region = pool.regions[cu.regionIndex]!;
      const fs = sel.isPlayer ? funnel.get(cu.stage)! : undefined;
      const fx = fxOf(cu.personaIndex);
      return {
        relation: cu.relation.get(sel.id) ?? 0,
        trustPenalty: fs?.trustPenalty ?? 0,
        priceSensitivityMultiplier: (fs?.priceSensitivityMultiplier ?? 1) * (gift ? fx.giftPriceSensitivity : fx.priceSensitivity)
          * (sel.isPlayer ? crmOf(cu).reduce((a, x) => a * x.priceSensitivityMultiplier, 1) : 1)
          * (sel.isPlayer && (cu.stage === "repeat" || cu.stage === "advocate") ? 1 - brand.loyalty * brandEquity : 1),
        extraShipping: region.extraShipping,
        deliveryDays: region.deliveryDays,
        budgetMultiplier: gift ? fx.giftBudget : fx.budget,
        cropBoost: fxOf(cu.personaIndex).cropBoost,
        rememberedPrice: cu.lastPaid.get(cropId) ?? NaN,
        memoryWeight: P.referenceMemory.weight,
        lossAversion: P.referenceMemory.lossAversion,
        brandBoost: sel.isPlayer
          ? [...fx.kinds].filter((k) => (k === "gift") === gift).reduce((a, k) => a + (brand.eventBonus[k as "gift"] ?? 0), 0) * brandEquity
          : 0,
      };
    }

    /**
     * 고를 상품: 자기 소비는 일반 상품끼리, 선물 목적(gift)은 온라인이면 선물 세트끼리(내 것 + 경쟁 농가),
     * 오프라인이면 그 시장의 일반 상품(상자째 선물)
     */
    function chooseFor(cu: Customer, ch: Channel, ci: number, gift = false) {
      const r = chooseRaw(cu, ch, ci, gift);
      if (!r) known.noBuy++; else { known.buys++; if (r.l.seller.isPlayer) known.player++; }
      return r;
    }
    function chooseRaw(cu: Customer, ch: Channel, ci: number, gift: boolean) {
      let best: { l: Listing; v: number } | undefined;
      // 확률 선택(로짓): 노출을 무게로 곱하고, 사지 않음 무게와 함께 하나를 뽑음 (DESIGN 10-32)
      const opts: { l: Listing; v: number; w: number }[] = [];
      const consider = CHOICE.mode === "logit"
        ? (l: Listing, visible: number) => {
          if (l.stock <= 0) return;
          const v = surplus(c, cu, l, ctxFor(cu, l.seller, l.crop.id, gift), FI);
          const w = choiceWeight(v, valueRef(l), CHOICE.temperature, visible);
          if (w > 0) opts.push({ l, v, w });
        }
        : (l: Listing, visible: number) => {
          if (l.stock <= 0 || rng.demand.next() >= visible) return;
          const v = surplus(c, cu, l, ctxFor(cu, l.seller, l.crop.id, gift), FI) + rng.demand.normal(0, 0.03 * valueRef(l));
          if (v > 0 && (!best || v > best.v)) best = { l, v };
        };
      const giftSets = gift && ch === "online";
      for (const l of npcGroups.get(giftSets ? `gift:${ci}` : `${ch}:${ci}`) ?? []) consider(l, l.seller.exposure);
      if (ch === "online") {
        const vis = funnel.get(cu.stage)!.playerVisibility;
        const knowsMe = crmOf(cu).some((x) => x.alwaysVisible);
        const loyal = cu.stage === "repeat" || cu.stage === "advocate";
        for (const l of playerListings.get(ci) ?? []) {
          if (!!l.gift !== giftSets) continue;
          consider(l, knowsMe ? 1 : loyal ? vis : vis * priceExposure(l, cu.priceSensitivity));
        }
      }
      if (CHOICE.mode === "logit") {
        let u = rng.demand.next() * (CHOICE.noBuyWeight + opts.reduce((a, o) => a + o.w, 0)) - CHOICE.noBuyWeight;
        if (u < 0) return undefined; // 사지 않음
        for (const o of opts) if ((u -= o.w) < 0) return { l: o.l, v: Math.max(0, o.v) };
        return opts.length ? { l: opts.at(-1)!.l, v: Math.max(0, opts.at(-1)!.v) } : undefined;
      }
      return best;
    }

    /** 가격 비교 노출: 경쟁 중앙값보다 비싸면 검색 순위가 밀리고, 싸면 더 보임 */
    function priceExposure(l: Listing, priceSensitivity: number): number {
      // 선물 세트는 경쟁 선물 세트 값과 비교 (없으면 노출 그대로)
      const med = l.gift ? giftMedianToday.get(l.crop.id) : marketMedianToday.get(l.crop.id);
      if (!med) return 1;
      const pc = P.priceComparison;
      // 선별한 등급 상품은 같은 등급끼리 비교한다고 봄: 등급만큼 올린 값은 비싼 것으로 치지 않음
      const prem = l.seller.isPlayer ? onlinePremium(m.grades, listedGrade.get(l.crop.id) ?? 1) : 1;
      return Math.min(pc.max, Math.max(pc.min, 1 - pc.sensitivity * priceSensitivity * (l.price / prem / med - 1)));
    }

    /** 광고를 보고 바로 사기로 한 고객: 플레이어 재고 중 가장 끌리는 상품을 산다 */
    function firstOrder(cu: Customer): boolean {
      let best: { l: Listing; v: number } | undefined;
      for (const [ci, ls] of playerListings) {
        if (cu.needRate[ci] === 0) continue;
        for (const l of ls) {
          if (l.stock <= 0 || (l.gift && !fxOf(cu.personaIndex).kinds.has("gift"))) continue;
          const v = surplus(c, cu, l, ctxFor(cu, player, l.crop.id, !!l.gift), FI);
          if (v > -Infinity && (!best || v > best.v)) best = { l, v };
        }
      }
      if (!best) return false;
      buy(cu, best.l, Math.max(0, best.v));
      bump(rec.firstOrders, cu.acquiredBy);
      return true;
    }

    function buy(cu: Customer, l: Listing, v: number) {
      const sel = l.seller;
      l.stock -= 1;
      // 내 상품(일반·선물 세트·명절 예약)은 같은 재고에서 나감: 같은 작물의 다른 상품 재고도 하나 줄임.
      // 안 그러면 한 회차 안에 연말·설 예약이 같은 재고로 겹쳐 받아져 설 예약이 취소됨 (DESIGN 10-34)
      if (sel.isPlayer) for (const o of playerListings.get(l.categoryIndex) ?? []) if (o !== l && o.crop.id === l.crop.id) o.stock = Math.max(0, o.stock - 1);
      if (l.preorderDay !== undefined) {
        // 명절 예약: 지금은 예약만 받고 출하일에 보냄 (매출·비용·만족도는 출하일에)
        reservations.push({ cu, l: { ...l, preorderDay: undefined, stock: 1 }, v, shipDay: l.preorderDay });
        reserved.set(l.crop.id, reservedOf(l.crop.id) + packRatio(l.crop));
        rec.gift.preorders++;
        cu.lastOrderDay = day;
        return;
      }
      const region = pool.regions[cu.regionIndex]!;
      const paid = l.price + sel.customerShippingFee + region.extraShipping;
      // 받은 상품의 신선도: 택배로 오는 동안(지역 배송 일수, 그달 기온) 상한 만큼 떨어짐.
      // 플레이어는 실제로 꺼낸 묶음의 노화로, NPC는 갓 출하한 상품(상품 정보의 신선도)에서 시작한다고 봄
      const online = l.channel === "online";
      // 플레이어: 수확 단위를 꺼냄. 온라인 상품을 작게 담으면 단위를 열어 나눠 담고 남은 양을 다음 주문에 씀
      let parts: TakenPart[] = [];
      let unitsTaken = 0;
      const packKg = online && sel.isPlayer ? packKgOf(l.crop) : l.crop.farming?.unitKg ?? 5;
      if (sel.isPlayer) {
        const unitKg = l.crop.farming?.unitKg ?? 5;
        if (online && packKg < unitKg) {
          let o = openUnit.get(l.crop.id);
          if (o && day - o.day > 2) { rec.parcel.trimKg += o.kg; o = undefined; openUnit.delete(l.crop.id); }
          if (o && o.kg >= packKg - 1e-9) { o.kg -= packKg; parts = [o.part]; }
          else {
            parts = takeInv(l.crop.id, 1, true, gradeOrderFor(l.crop.id, listedGrade.get(l.crop.id) ?? 1)); unitsTaken = parts.length ? 1 : 0;
            if (parts[0]) openUnit.set(l.crop.id, { kg: (o?.kg ?? 0) + unitKg - packKg, part: parts[0], day });
          }
        } else { parts = takeInv(l.crop.id, 1, online, online ? gradeOrderFor(l.crop.id, listedGrade.get(l.crop.id) ?? 1) : undefined); unitsTaken = parts.length ? 1 : 0; }
      }
      let arrived: number | undefined;
      let rotten = false;
      // 택배 사고 (무작위): 지연이면 배송 일수가 늘고, 파손이면 가치가 깎이고 전액 환불
      let extraDays = 0, damaged = false;
      const pa = eco.parcelAccidents;
      // 플레이어 택배: 포장 방식·크기 등급·전월 물량으로 운임과 포장비를 계산
      const quote = online && sel.isPlayer && eco.parcel
        ? parcelQuote(eco.parcel, l.crop, chooseMethod(eco.parcel, cal, l.crop, date.month, s.player.sales.parcelPacking), parcelPrevMonth, region.extraShipping, packKg)
        : undefined;
      const packAging = quote?.method.transitAging ?? 1, packDamage = quote?.method.damageMultiplier ?? 1;
      if (online && pa) {
        const peak = todays.some((e) => pa.peakEvents.includes(e.id)) ? pa.peakMultiplier : 1;
        if (rng.parcel.next() < Math.min(1, pa.rate * peak * region.deliveryDays)) {
          if (rng.parcel.next() < Math.min(1, pa.damageShare * l.crop.parcelFragility * packDamage)) damaged = true;
          else extraDays = 1 + Math.floor(rng.parcel.next() * pa.maxExtraDays);
          if (sel.isPlayer) { if (damaged) rec.arrival.damaged++; else rec.arrival.delayed++; }
        }
      }
      if (online && FI >= 0) {
        const transit = (p: { wear: number; shelf: number; peakShare?: number }) =>
          arrivalValue(cal, l.crop, p, date.month, region.deliveryDays + extraDays, eco.parcelTransitAging * (sel.isPlayer ? packAging : 1)) * (damaged ? pa!.damagedValue : 1);
        if (sel.isPlayer && parts[0]) {
          // 오늘 딴 상온 물량은 당일 포장·발송 (게임 회차가 실제 2일이 넘어 회차 노화를 그대로 쓰면 지나치게 상함)
          const p0 = parts[0];
          const val = transit(p0.harvestDay === day && p0.store === "room" ? { ...p0, wear: 0 } : p0);
          arrived = Math.min(1, player.attributes[FI]! * val);
          rec.arrival.orders++; rec.arrival.valueSum += val;
          if (val <= 0) { rec.arrival.spoiled++; rotten = true; }
        } else if (!sel.isPlayer) {
          const val = transit({ wear: 0, shelf: l.crop.shelfLifeDays });
          arrived = l.attributes[FI]! * val;
          rotten = val <= 0;
        }
      }
      // 만족도: 상품 정보(보여 준 신선도) 기준으로 매기고, 받은 상품이 그보다 못한 만큼 깎음. 상해서 오면 0
      const shown = FI >= 0 ? l.attributes[FI]! : 0.5;
      // 받은 상자의 크기 등급: 꺼낸 묶음의 등급 (선별 안 하면 날마다 섞인 구성). 보여 준 등급보다 작으면 깎음
      let qGap = 0;
      if (online && sel.isPlayer && parts[0] && m.grades.crops[l.crop.id]) {
        const shownG = listedGrade.get(l.crop.id) ?? 1, got = parts[0].grade;
        qGap = gradeGap(m.grades, shownG, got);
        rec.quality.onlineOrders++; rec.quality.receivedSum += got; rec.quality.shownSum += shownG; rec.quality.shortfallSum += qGap;
      }
      const sat = rotten ? 0 : Math.max(0, satisfaction(l, v, QI, FI) - eco.arrivalGapWeight * (Math.max(0, shown - (arrived ?? shown)) + qGap));
      if (sel.ratingIndex >= 0 && rng.crm.next() < cu.persona.reviewPropensity) {
        const r = sel.attributes[sel.ratingIndex]!;
        sel.attributes[sel.ratingIndex] = (r * sel.ratingCount + sat) / (sel.ratingCount + 1);
        sel.ratingCount++;
      }
      countCrop(l.crop.id, 1, sel.isPlayer);
      cu.lastPaid.set(l.crop.id, l.price);
      const rel = cu.relation.get(sel.id) ?? 0;
      cu.relation.set(sel.id, Math.min(eco.crm.maxRelation, rel + (cu.relation.has(sel.id) ? eco.crm.repeatRelation : 0)));
      if (!sel.isPlayer) {
        const st = npcStats.get(sel.id)!;
        st.units++; st.revenue += paid;
        if (l.channel === "online") st.onlineUnits++;
        if (l.gift) { st.giftSets++; st.giftRevenue += paid; }
        return;
      }
      // 플레이어 판매 (상품은 위에서 꺼냄)
      rec.units.online += unitsTaken; // 수확 단위 기준 (나눠 담으면 여러 주문이 한 단위)
      rec.revenue.online += paid;
      rec.cost.platformFee += paid * (eco.platformFeeRate + eco.paymentFeeRate);
      const packCost = quote?.packaging ?? eco.packagingCostPerUnit;
      const shipCost = quote?.shipping ?? eco.shippingCostPerUnit + region.extraShipping;
      if (l.gift && GS) {
        // 선물 세트: 선물 상자는 인쇄해 둔 재고에서 씀. 떨어지면 lotSize개를 다시 주문 (그때 비용이 나감)
        useGiftBoxes(rec, 1, year);
        rec.gift.sets++; rec.gift.revenue += paid;
        // 일반 브랜드 추가 포장비는 선물 상자로 대신함
        rec.cost.packaging += packCost;
      } else rec.cost.packaging += packCost + brand.packagingExtraPerUnit;
      if (quote) { parcelThisMonth++; rec.parcel.boxes++; if (quote.method.id !== "basic") rec.parcel.cold++; bump(rec.parcel.tiers, quote.tier.id); }
      // 브랜드 신뢰: 만족한 주문은 쌓이고 실망한 주문은 크게 깎임
      const be = P.brandEquity;
      if (sat >= be.satisfiedAbove) brandEquity += be.perSatisfiedOrder * (be.max - brandEquity); // 높을수록 더디게
      else if (sat < be.disappointedBelow) brandEquity = Math.max(0, brandEquity + be.perDisappointedOrder);
      rec.cost.shipping += shipCost;
      rec.support.subsidies += support.subsidy("packaging", packCost, 1, year)
        + support.subsidy("shipping", shipCost, 1, year);
      settle(day + eco.settlementDays.online, paid * (1 - eco.platformFeeRate - eco.paymentFeeRate));
      if (rotten || damaged) rec.cost.refunds += paid; // 상해서·파손돼 도착: 전액 환불 (수수료·포장·배송비는 이미 나감)
      const hist = recentOnline.get(l.crop.id);
      if (hist?.length) hist[hist.length - 1]!++;
      bump(revenueByChannel, cu.acquiredBy, paid);
      cu.orders++; cu.spend += paid; cu.lastOrderDay = day;
      cu.satisfaction = (cu.satisfaction * (cu.orders - 1) + sat) / cu.orders;
      // 만족한 고객은 운영 중인 고객 관리 채널에 가입 (인스타그램, 카카오톡 채널, 네이버 찜 …)
      if (sat > 0.6) {
        for (const ch of crmChannels) {
          if (cu.crm.has(ch.id) || stage.order < stageOrder.get(ch.minStage)!) continue;
          if (rng.crm.next() >= cu.persona.followPropensity * ch.joinRate) continue;
          cu.crm.add(ch.id);
          bump(rec.crmJoins, ch.id);
          cu.relation.set(sel.id, Math.min(eco.crm.maxRelation, (cu.relation.get(sel.id) ?? 0) + ch.relation));
        }
      }
      // 퍼널 단계 이동
      if (sat < rules.churnOnSatisfactionBelow) cu.stage = "churned";
      else if (cu.orders >= rules.advocateAfterOrders && cu.satisfaction >= rules.advocateMinSatisfaction) cu.stage = "advocate";
      else if (cu.orders >= rules.repeatAfterOrders) cu.stage = "repeat";
      else cu.stage = "customer";
    }

    /** 대표 구매자 기준으로 NPC 상품에 수요를 나눕니다 (softmax, 사지 않음 선택지 포함). */
    function npcAggregate(rep: Buyer, key: string, want: number, ctx: BuyContext) {
      const ls = (npcGroups.get(key) ?? []).filter((l) => l.stock > 0);
      const ws = ls.map((l) => {
        const v = surplus(c, rep, l, ctx, FI);
        // argmax 모드는 예전 식(이득 > 0만), logit은 이득 ≤ 0도 작은 몫 (DESIGN 10-32)
        return CHOICE.mode === "argmax" && v <= 0 ? 0 : choiceWeight(v, valueRef(l), CHOICE.temperature, l.seller.exposure);
      });
      const total = CHOICE.noBuyWeight + ws.reduce((a, b) => a + b, 0); // 사지 않음 무게
      let sold = 0;
      ls.forEach((l, i) => {
        if (!ws[i]) return;
        const q = Math.min(l.stock, toInt((want * ws[i]!) / total, rng.demand, 0, "stochastic"));
        if (q <= 0) return;
        l.stock -= q; sold += q;
        countCrop(l.crop.id, q, false);
        const st = npcStats.get(l.seller.id)!;
        st.units += q; st.revenue += q * (l.price + l.seller.customerShippingFee);
        if (l.channel === "online") st.onlineUnits += q;
        if (l.gift) { st.giftSets += q; st.giftRevenue += q * (l.price + l.seller.customerShippingFee); }
      });
      npcUnmet += Math.max(0, Math.round(want) - sold);
      const noBuy = (want * CHOICE.noBuyWeight) / total;
      npcNoBuy += noBuy; npcShort += Math.max(0, want - sold - noBuy);
    }
  }

  return {
    days, customers, pool,
    npc: npc.map((x) => ({ id: x.id, typeId: x.typeId, name: x.name, ...npcStats.get(x.id)! })),
    npcUnmet, npcNoBuy: Math.round(npcNoBuy), npcShort: Math.round(npcShort), farms, known,
    playerRating: player.ratingIndex >= 0 ? player.attributes[player.ratingIndex]! : 0,
    spendByChannel, revenueByChannel, cropUnits,
    applications: support.applications,
    loanBalance: support.loans.reduce((a, l) => a + l.balance, 0),
    minCash,
    elapsedMs: performance.now() - t0,
  };
}

export const FUNNEL_ORDER = ORDER;
