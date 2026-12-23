/**
 * 설명서 생성기: docs/manual/<문서>/_src/*.md 템플릿의 {{ 식 }}을 실제 데이터와 시뮬레이션 결과로 채워
 * docs/manual/<문서>/*.md를 만듭니다. 밸런스를 바꾸면 이 명령으로 예시 숫자를 다시 맞춥니다.
 *
 *   npm run manual            # 다시 만들기
 *   npm run manual -- --check # 만든 결과가 저장된 파일과 다르면 실패 (설명서가 낡았는지 확인)
 *
 * 템플릿 안에서 쓸 수 있는 이름은 아래 `ctx`를 보세요. 식은 이 저장소의 템플릿에서만 읽습니다.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import type { Crop, Scenario } from "../src/content/schema.ts";
import { harvestsPerSeason } from "../src/sim/calendar.ts";
import { arrivalValue, roomAgingRate, roomShelfInMonth, storageDays } from "../src/sim/inventory.ts";
import { auctionRate, collectorPrice } from "../src/sim/auction.ts";
import { parcelQuote } from "../src/sim/parcel.ts";
import { dailyYieldPerPlot, generateFarms, seasonCurve } from "../src/sim/farms.ts";
import { MarketIndex } from "../src/sim/marketIndex.ts";
import { bounds, resolvePath } from "../src/sim/variation.ts";
import { NEUTRAL, surplus, type BuyContext } from "../src/sim/market.ts";
import { representative } from "../src/sim/customers.ts";
import { simulate, type DayRecord, type SimResult } from "../src/sim/simulation.ts";
import { CONTENT as CONTENT_DIR, ROOT } from "./paths.ts";

const check = process.argv.includes("--check");
const c = loadContent(CONTENT_DIR);
const m = loadMarketing(CONTENT_DIR);
const scenario = (name: string): Scenario => loadScenario(join(CONTENT_DIR, `scenarios/${name}.json`));

// ---- 숫자 표기 ----
const n = (x: number, d = 0) => x.toLocaleString("ko-KR", { minimumFractionDigits: d, maximumFractionDigits: d });
const won = (x: number) => `${n(Math.round(x))}원`;
/** 만 원 단위 (1억 이상은 "1억 2,345만 원") */
const man = (x: number) => {
  const v = Math.round(x / 1e4);
  const sign = v < 0 ? "−" : "";
  const a = Math.abs(v);
  if (a >= 10000) return `${sign}${Math.floor(a / 10000)}억${a % 10000 ? ` ${n(a % 10000)}만` : ""} 원`;
  return `${sign}${n(a)}만 원`;
};
const pct = (x: number, d = 0) => `${n(x * 100, d)}%`;
/** 변동 범위가 있으면 "10~30%", 없으면 "20%" (variation.json에서 경로로 찾음) */
const varRange = (label: string, base: number) => {
  for (const v of c.variation) for (const s of resolvePath({ c, m }, v.path)) if (s.label === label) {
    const [lo, hi] = bounds(v, base); return `${n(lo * 100)}~${n(hi * 100)}%`;
  }
  return pct(base);
};
const f = (x: number, d = 2) => n(x, d);

// ---- 시뮬레이션 (이름별로 한 번만) ----
const runs = new Map<string, SimResult>();
function run(name: string, mutate?: (s: Scenario) => void, key = name): SimResult {
  if (!runs.has(key)) {
    const s = scenario(name);
    mutate?.(s);
    runs.set(key, simulate(c, m, s));
  }
  return runs.get(key)!;
}
const sum = (ds: DayRecord[], g: (d: DayRecord) => number) => ds.reduce((a, d) => a + g(d), 0);
const revenueOf = (d: DayRecord) => Object.values(d.revenue).reduce((a, b) => a + b, 0);
const costOf = (d: DayRecord) => Object.values(d.cost).reduce((a, b) => a + b, 0) + d.support.interest;

/** 한 해(또는 기간) 요약 */
function summary(days: DayRecord[]) {
  const cost = (k: keyof DayRecord["cost"]) => sum(days, (d) => d.cost[k]);
  const revenue = sum(days, revenueOf);
  const expenses = sum(days, costOf);
  return {
    days,
    revenue, expenses, income: revenue - expenses, incomeRate: revenue ? (revenue - expenses) / revenue : 0,
    arrival: { orders: sum(days, (d) => d.arrival.orders), delayed: sum(days, (d) => d.arrival.delayed), damaged: sum(days, (d) => d.arrival.damaged), spoiled: sum(days, (d) => d.arrival.spoiled) },
    rev: {
      online: sum(days, (d) => d.revenue.online), auction: sum(days, (d) => d.revenue.auction), retail: sum(days, (d) => d.revenue.retail),
      local: sum(days, (d) => d.revenue.local), collector: sum(days, (d) => d.revenue.collector),
    },
    units: {
      produced: sum(days, (d) => d.units.produced), online: sum(days, (d) => d.units.online), auction: sum(days, (d) => d.units.auction),
      retail: sum(days, (d) => d.units.retail), local: sum(days, (d) => d.units.local), collector: sum(days, (d) => d.units.collector),
      spoiled: sum(days, (d) => d.units.spoiled), unharvested: sum(days, (d) => d.units.unharvested),
    },
    cost,
    sellCost: cost("platformFee") + cost("packaging") + cost("shipping") + cost("auctionFee") + cost("handling") + cost("localFee") + cost("retailLogistics") + cost("rebate"),
    labor: {
      required: sum(days, (d) => d.labor.required), family: sum(days, (d) => d.labor.family), seasonal: sum(days, (d) => d.labor.seasonal),
      day: sum(days, (d) => d.labor.day), shortage: sum(days, (d) => d.labor.shortage), research: sum(days, (d) => d.labor.research),
    },
    familyLaborCost: sum(days, (d) => d.familyLaborCost),
    transfers: sum(days, (d) => d.support.stipend + d.support.subsidies),
    newCustomers: sum(days, (d) => Object.values(d.newCustomers).reduce((a, b) => a + b, 0)),
    lostAdOrders: sum(days, (d) => d.lostAdOrders),
    storage: {
      investment: sum(days, (d) => d.storage.investment), placed: sum(days, (d) => d.storage.placed),
      soldFromStorage: sum(days, (d) => d.storage.soldFromStorage), offSeason: sum(days, (d) => d.storage.offSeasonUnits),
    },
    held: sum(days, (d) => d.pricing.heldUnits),
    cashMin: Math.min(...days.map((d) => d.cash)),
    cashEnd: days.at(-1)?.cash ?? 0,
    equityEnd: days.at(-1)?.pricing.brandEquity ?? 0,
  };
}
const year = (r: SimResult, y: number) => summary(r.days.filter((d) => d.year === r.days[0]!.year + y - 1));
const month = (r: SimResult, monthNo: number) => summary(r.days.slice((monthNo - 1) * c.calendar.daysPerMonth, monthNo * c.calendar.daysPerMonth));

// ---- 예시 농장 ----
const EX = "orchard-storage";
const exS = scenario(EX);
const exR = run(EX);

// ---- 표 ----
const table = (head: string[], rows: (string | number)[][]) =>
  [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const cropById = new Map(c.crops.map((x) => [x.id, x]));
const crop = (id: string): Crop => cropById.get(id) ?? (() => { throw new Error(`없는 작물 ${id}`); })();
const months = (ms: number[]) => ms.join("·") + "월";

const T = {
  /** 작물 10a 경제 수치 */
  crops10a: () => table(
    ["작물", "수확 달", "10a 수량", "단위", "기준가", "경영비/10a", "노동/10a", "수확 작업 비중", "근거"],
    c.crops.filter((x) => x.farming).map((x) => {
      const fm = x.farming!;
      return [x.name, months(x.harvestMonths), `${n(fm.yieldKgPer10a)}kg`, `${fm.unitKg}kg`, won(x.basePrice), man(fm.operatingCostPer10a),
        `${n(fm.laborHoursPer10a)}시간`, pct(fm.harvestShare), fm.verified ? "자료집 원장" : "추정"];
    })),
  /** 예시 농장 밭 구성 */
  plots: (s: Scenario = exS) => table(["작물", "밭 칸 (a)", "면적", "연 수량 (단위)", "연 경영비"],
    Object.entries(s.player.plots).filter(([, v]) => v).map(([id, v]) => {
      const x = crop(id);
      return [x.name, n(v!), `${n(v! * 30.25)}평`, n(x.yieldPerPlot * harvestsPerSeason(c.calendar, x) * v!), man(x.operatingCostPerPlot * v!)];
    })),
  stages: () => table(["단계", "필요 절차", "광고 신뢰 배수"], m.stages.map((x) => [x.name, x.requires.join(", ") || "없음", `× ${x.trustMultiplier}`])),
  support: () => table(["사업", "자격", "신청 달", "선정률", "효과"], m.support.map((p) => [
    p.name,
    [`${p.eligibility.minAge}~${p.eligibility.maxAge}세`, p.eligibility.maxFarmingYears < 99 ? `영농 ${p.eligibility.maxFarmingYears}년 이내` : "", p.eligibility.requiresFarmerRegistration ? "농업경영체 등록" : "", p.eligibility.requiresEducationHours ? `교육 ${p.eligibility.requiresEducationHours}시간` : "", `${m.stages.find((s) => s.id === p.eligibility.minStage)!.name} 이상`].filter(Boolean).join(", "),
    p.applyMonths.length === 12 ? "연중" : months(p.applyMonths), pct(p.selectionRate),
    p.effects.map((e) => e.type === "stipend" ? `월 ${e.monthlyByYear.map((v) => man(v)).join(" → ")}`
      : e.type === "loan" ? `대출 최대 ${man(e.maxPrincipal)}, 연 ${pct(e.annualRate, 1)}, 거치 ${e.graceYears}년·상환 ${e.repayYears}년`
      : e.type === "costReduction" ? `${({ materials: "자재", machinery: "기계", other: "기타" } as Record<string, string>)[e.component] ?? e.component}비 ${pct(e.rate)} 절감`
      : e.type === "reimburse" ? `${e.target} 비용 ${pct(e.rate)} 환급 (연 ${man(e.annualCap)} 한도)`
      : `${e.target} 단위당 ${won(e.amount)} (연 ${man(e.annualCap)} 한도)`).join(" + "),
  ])),
  /** 작물별 수확 달 상온 보관 일수 (실제 일 / 게임 일) */
  freshness: () => table(["작물", "20℃ 기준", "수확 달별 상온에서 버티는 기간 (실제 일 · 게임 일)", "근거"], c.crops.map((x) => [
    x.name, `${f(x.shelfLifeDays, 0)}일`,
    x.harvestMonths.map((mo) => { const d = roomShelfInMonth(c.calendar, x, mo); return `${mo}월 ${f(d, 1)}일 · ${f(d / perGameDay, 1)}`; }).join(", "),
    (x.shelfNote ?? "추정").replace(/^상온 20℃ 기준 [0-9.]+일, 최상 [0-9.]+일\. /, "")])),
  /** 작물별 택배 한 상자 비용 (전월 boxes상자 기준, 제주 제외) */
  parcel: (boxes = 100) => { const p = c.economy.parcel!; return table(["작물", "상품", "상자 (무게·세 변 합)", "등급", "택배비", "일반 포장", "보냉 포장"], c.crops.filter((x) => x.farming).map((x) => {
    const b = parcelQuote(p, x, p.methods.find((mm) => mm.id === "basic")!, boxes, 0), k = parcelQuote(p, x, p.methods.find((mm) => mm.id === "cold")!, boxes, 0);
    return [x.name, `${x.farming!.unitKg}kg`, `${f(b.kg, 1)}kg · ${b.cm}cm`, b.tier.name + (k.tier.id !== b.tier.id ? ` (보냉 ${k.tier.name})` : ""), won(b.shipping) + (k.shipping !== b.shipping ? ` / ${won(k.shipping)}` : ""), won(b.packaging), won(k.packaging)];
  })); },
  auctions: () => table(["판매처", "운영 달", "수수료", "하차비/단위", "거리", "정산", "하루 배정량 (작물당)", "다 채우면 값"], m.auctions.markets.filter((x) => x.active).map((x) => [
    x.name, x.openMonths.length === 12 ? "연중" : months(x.openMonths), pct(x.feeRate), won(x.handlingPerUnit), `${x.distanceKm}km`, `${x.settlementDays}일`,
    x.dailyCapKg === undefined ? "없음" : `${n(x.dailyCapKg)}kg (반시 ${Math.floor(x.dailyCapKg / crop("bansi").farming!.unitKg)}상자)`, x.bulkDiscount ? `−${pct(x.bulkDiscount)}` : "—"])),
  buyers: () => table(["납품처", "가능 단계", "납품가 (경락 기대가 ×)", "최소 품질", "하루 작물당", "물류비/단위", "정산"],
    c.sellerTypes.filter((x) => x.buyer).map((x) => {
      const b = x.buyer!;
      return [b.name ?? x.name, m.stages.find((s) => s.id === b.minStage)!.name, `× ${b.priceRate}`, b.minQuality, `${b.dailyCapPerCrop}단위`, won(b.logisticsPerUnit), `${b.settlementDays}일`];
    })),
  ads: () => table(["채널", "가능 단계", "과금", "단가", "클릭률", "전환율", "거리", "기간"], m.ads.channels.map((x) => [
    x.name, m.stages.find((s) => s.id === x.minStage)!.name, ({ fixed: "회당", cpm: "노출 1,000회당", cpc: "클릭당" } as Record<string, string>)[x.pricing]!,
    won(x.unitCost), pct(x.clickRate, 1), pct(x.conversionRate, 1), x.maxDistanceKm < 0 ? "전국" : `${x.maxDistanceKm}km`, `${x.campaignDays}일`])),
  crm: () => table(["채널", "가능 단계", "가입률", "관계 +", "이탈 유예", "가격 민감도"], c.economy.crm.channels.map((x) => [
    x.name, m.stages.find((s) => s.id === x.minStage)!.name, `× ${x.joinRate}`, x.relation, `+${x.churnDaysBonus}일`, `× ${x.priceSensitivityMultiplier}`])),
  personas: () => table(["페르소나", "비율", "온라인 선호", "가격 민감도", "품질 가중치", "원산지 가중치", "태그"], c.personas.map((p) => [
    p.name, pct(p.share), f(p.onlinePreference.mean), f(p.priceSensitivity.mean), f(p.weights["quality"]?.mean ?? 0), f(p.weights["origin"]?.mean ?? 0), (p.tags ?? []).join(", ")])),
  events: () => table(["이벤트", "달", "대상", "필요도", "예산", "가격 민감도", "성수기 시세"], c.calendar.events.map((e) => [
    e.name, `${e.month}월`, e.tags.length ? e.tags.join(", ") : "모두", e.kind === "gift" ? `선물 필요도 + ${e.needMultiplier - 1}배` : `× ${e.needMultiplier}`, `× ${e.budgetMultiplier}`, `× ${e.priceSensitivityMultiplier}`,
    e.priceLift ? `+${varRange(`c.calendar.events[${e.id}].priceLift`, e.priceLift)} (${e.priceLeadDays}일 전부터)` : "—"])),
  /** 해마다 다시 뽑는 요인 값의 범위 (content/variation.json) */
  variation: () => table(["값", "평균 (데이터)", "해마다 범위", "메모"], c.variation.flatMap((v) => resolvePath({ c, m }, v.path).map((s) => {
    const base = s.obj[s.key] as number, [lo, hi] = bounds(v, base);
    const f = (x: number) => v.integer ? n(Math.round(x)) : Math.abs(base) >= 1000 ? man(x) : n(x, 2);
    return [`\`${s.label.replace(/^[cm]\./, "")}\``, f(base), `${f(lo)} ~ ${f(hi)}`, v.note];
  }))),
  /** 판매처별 구매 과정 (content/channels.json) */
  channels: () => {
    const look = { price: "값", quality: "품질", rating: "평점", brand: "브랜드", relationship: "관계", volume: "물량" } as Record<string, string>;
    const dec = { consumer: "개인 소비자", buyer: "바이어", auction: "중도매인 (경매)", collector: "산지유통인", corporate: "회사 담당자" } as Record<string, string>;
    const rel = { customer: "고객 한 명씩", account: "바이어 계정 (신뢰·물량)", none: "없음" } as Record<string, string>;
    return table(["판매처", "구분", "사는 사람", "단위", "보는 것", "내 브랜드", "관계"], c.channels.channels.map((x) => [
      x.name, x.kind.toUpperCase(), dec[x.decider]!, x.unit,
      Object.entries(x.looksAt).sort((a, b) => b[1]! - a[1]!).map(([k, v]) => `${look[k]} ${pct(v!)}`).join(" · "),
      x.brandWeight ? `× ${x.brandWeight}` : "안 통함", rel[x.relationship]!]));
  },
  volumeTiers: () => table(["물량 구간", "지난 1년 물량 (기준 대비)", "단가", "판매장려금 (일상 납품)"], c.channels.account.volumeTiers.map((x, i, a) => [
    x.name, i < a.length - 1 ? `${pct(x.share)} ~ ${pct(a[i + 1]!.share)}` : `${pct(x.share)} 이상`, x.priceAdj ? `${x.priceAdj > 0 ? "+" : ""}${pct(x.priceAdj)}` : "그대로", x.rebate ? pct(x.rebate) : "없음"])),
  /** 개발 사업이 끝나면 열리는 판매처·전략 */
  unlocks: () => {
    const P = m.pricing, gs = P.giftSet;
    const name = (id: string) => P.developmentProjects.find((x) => x.id === id)?.name ?? id;
    const items: { what: string; req: string[] }[] = [
      ...P.brandStrategies.filter((b) => b.requires.length).map((b) => ({ what: `브랜드 전략: ${b.name}`, req: b.requires })),
      ...(gs ? [{ what: "온라인 선물 세트 (명절 예약 포함)", req: gs.requires }] : []),
      ...(gs?.retail ?? []).map((r) => ({ what: `선물 세트 납품: ${c.sellerTypes.find((x) => x.id === r.buyer)!.buyer!.name} (품질 ${c.sellerTypes.find((x) => x.id === r.buyer)!.buyer!.minQuality} 이상)`, req: [...new Set([...gs!.requires, ...r.requires])] })),
      ...(gs?.corporate ? [{ what: "기업·단체 선물 주문", req: [...new Set([...gs.requires, ...gs.corporate.requires])] }] : []),
    ];
    // 선행 사업까지 펼쳐서, 마지막으로 끝내야 하는 사업 기준으로 묶음
    const all = (ids: string[]): string[] => [...new Set(ids.flatMap((id) => [...all(P.developmentProjects.find((x) => x.id === id)?.requires ?? []), id]))];
    return table(["끝낸 개발", "열리는 판매처·전략"], P.developmentProjects.filter((pj) => !pj.tiers).map((pj) => [
      all([pj.id]).map(name).join(" → "),
      items.filter((it) => { const a = all(it.req); return a[a.length - 1] === pj.id || (a.includes(pj.id) && a.every((x) => all([pj.id]).includes(x))); }).map((it) => it.what).join("<br>") || "—",
    ]));
  },
  intel: () => table(["수준", "보는 것", "오차", "치우침", "주기", "납품 협상", "출하 미루기", "비용", "사업 단계"], m.pricing.intelLevels.map((x) => [
    `${x.level} ${x.name}`, ({ none: "기준가만", competitors: `경쟁 상품 ${x.sampleSize || "전부"}`, wholesale: "도매 시세", both: `경쟁 상품 ${x.sampleSize || "전부"} + 도매` } as Record<string, string>)[x.source]!,
    `±${pct(x.noiseSd, 1)}`, pct(x.bias), `${x.reviewEveryDays}일`, `${x.negotiation >= 0 ? "+" : ""}${pct(x.negotiation)}`,
    x.shipTiming ? `평균의 ${pct(x.shipTiming.holdBelow)} 아래` : "안 함",
    x.monthlyCost ? `월 ${man(x.monthlyCost)}` : x.hoursPerReviewPerCrop ? `작물당 ${x.hoursPerReviewPerCrop}시간` : "없음",
    m.stages.find((s) => s.id === x.minStage)!.name])),
  /** 상담 준비물: 제작 방식별 비용·기간·가족 노동·완성도, 어느 업체가 자격·점수로 보는지 */
  prep: () => {
    const gs = m.pricing.giftSet!;
    const meets = [...gs.retail.filter((r) => r.meeting).map((r) => [c.sellerTypes.find((x) => x.id === r.buyer)!.buyer!.name, r.meeting!] as const), ...(gs.corporate?.meeting ? [["기업", gs.corporate.meeting] as const] : [])];
    return table(["준비물", "제작 방식", "비용", "기간", "가족 노동", "완성도", "월 유지비", "자격으로 보는 곳", "점수로 보는 곳"], m.pricing.developmentProjects.filter((x) => x.tiers).flatMap((x) =>
      Object.entries(x.tiers!).map(([id, t], i) => [i ? "" : x.name, `${t.name}${id === x.defaultTier ? " (기본)" : ""}`, man(t.cost), `${t.months}개월`, `${t.hours}시간`, t.quality, t.monthlyCost ? won(t.monthlyCost) : "—",
        i ? "" : meets.filter(([, mt]) => mt.requires.includes(x.id)).map(([nm]) => nm).join(", ") || "—",
        i ? "" : meets.filter(([, mt]) => mt.materials.includes(x.id)).map(([nm]) => nm).join(", ") || "—"])));
  },
  projects: () => table(["개발 사업", "비용", "기간", "먼저 끝낼 것", "감가상각", "브랜드 신뢰", "근거"], m.pricing.developmentProjects.filter((x) => !x.tiers).map((x) => [
    x.name, man(x.cost), `${x.months}개월`, x.requires.map((r) => m.pricing.developmentProjects.find((y) => y.id === r)?.name ?? r).join(", ") || "없음",
    `${x.amortizeYears}년 (연 ${man(x.cost / x.amortizeYears)})`, `+${x.brandEquityBoost}`, x.note])),
  brands: () => table(["전략", "가격", "요인 보너스", "이벤트 점수", "단골 가격 민감도", "광고 전환", "추가 포장비", "월 비용", "권장 품질", "필요한 개발"], m.pricing.brandStrategies.map((b) => [
    b.name, `× ${b.priceIndex}`, Object.entries(b.attributeBonus).map(([k, v]) => `${c.factors.find((x) => x.id === k)?.name ?? k} +${v}`).join(", ") || "없음",
    Object.entries(b.eventBonus).map(([k, v]) => `${({ gift: "선물", seasonal: "계절", festival: "축제" } as Record<string, string>)[k]} +${v}`).join(", ") || "없음",
    b.loyalty ? `−${pct(b.loyalty)}` : "—", b.adLift ? `+${pct(b.adLift)}` : "—", won(b.packagingExtraPerUnit), b.monthlyCost ? man(b.monthlyCost) : "0", b.minQuality || "—",
    b.requires.map((r) => m.pricing.developmentProjects.find((y) => y.id === r)?.name ?? r).join(" → ") || "—"])),
  storage: () => table(["장비", "보관 기간 (실제 일수)", "용량", "설치비", "보조", "내용연수", "전기·유지"], c.storage.map((e) => [
    e.name, e.kind === "precool" ? `상온 × ${e.defaultMultiplier}, 저장고 × ${e.storedBonus}` : Object.entries(e.days).map(([id, d]) => `${crop(id).name} ${d}`).join(", ") + (e.defaultMultiplier ? ` (그 밖 상온 × ${e.defaultMultiplier})` : " (그 밖 불가)"),
    e.capacityKg ? `${n(e.capacityKg / 1000)}톤` : "제한 없음", man(e.capex), pct(e.subsidyRate), `${e.usefulLifeYears}년`, `월 ${man(e.powerPerMonth)}`])),
  dayLabor: () => table(["인력", "시급 (농번기)", "월 구할 수 있는 시간 (농번기)", "운영 달"], c.economy.labor.dayLabor.map((x) => [
    x.name, `${won(x.wagePerHour)} (${won(x.peakWagePerHour)})`, `${n(x.availableHoursPerMonth)}시간 (${n(x.peakAvailableHoursPerMonth)})`, x.months ? months(x.months) : "연중"])),
  /** 손익표 (예시 농장 한 해) */
  pnl: (y: ReturnType<typeof summary>) => table(["항목", "금액", "설명"], [
    ["**조수입**", `**${man(y.revenue)}**`, "판매처별 매출 합계 (지원금 제외)"],
    ["　온라인", man(y.rev.online), "고객 결제액 (택배비 포함)"],
    ["　공판장·도매시장", man(y.rev.auction), "경락가 × 수량"],
    ["　유통업체 납품", man(y.rev.retail), "납품가 × 수량"],
    ["　로컬푸드 직매장", man(y.rev.local), ""],
    ["　산지유통인", man(y.rev.collector), ""],
    ["**경영비**", `**${man(y.expenses)}**`, "현금이 나가지 않는 감가상각 포함, 가족 노동 제외"],
    ["　자재·기계·기타", man(y.cost("operating")), "작물 경영비 (관리분 + 수확분)"],
    ["　고용 노동비", man(y.cost("seasonalLabor") + y.cost("dayLabor")), "계절근로자 + 일용"],
    ["　판매비", man(y.sellCost), "수수료·포장·택배·운송·물류·판매장려금"],
    ["　광고·홍보", man(y.cost("marketing")), ""],
    ["　가격 정보·브랜드", man(y.cost("subscriptions")), ""],
    ["　저장 전기·유지", man(y.cost("storagePower")), ""],
    ["　배송 사고 환불", man(y.cost("refunds")), "상해서 도착한 택배"],
    ["　토지 임차료", man(y.cost("landRent")), ""],
    ["　감가상각", man(y.cost("depreciation")), "과수원·시설·저장고 (현금 아님)"],
    ["　차량·통신·보험", man(y.cost("overhead")), ""],
    ["**농업소득**", `**${man(y.income)}** (소득률 ${pct(y.incomeRate, 1)})`, "조수입 − 경영비"],
    ["자가노동비", man(y.familyLaborCost), `가족 노동 ${n(y.labor.family)}시간 × 최저임금`],
    ["순수익", man(y.income - y.familyLaborCost), "농업소득 − 자가노동비"],
    ["지원금 (이전소득)", man(y.transfers), "손익과 따로 봄"],
  ]),
};

/**
 * 구매 판단 풀이: 페르소나 대표 고객이 이 가격의 상품을 볼 때 지불의사와 이득을 단계별로 계산
 * attrs: 결정 요인 값 (없으면 예시 농장 값), extra: 퍼널·관계·기억 등 상황
 */
function explainBuy(personaId: string, cropId: string, price: number, opts: { attrs?: Record<string, number>; ref?: number; packageRef?: number; productBonus?: Record<string, number>; ship?: number; ctx?: Partial<BuyContext> } = {}) {
  const pi = c.personas.findIndex((p) => p.id === personaId);
  const b = representative(c, pi);
  const cr = crop(cropId);
  const attrs = c.factors.map((fa) => opts.attrs?.[fa.id] ?? exS.player.attributes[fa.id] ?? fa.baseline);
  const ref = opts.ref ?? cr.basePrice;
  const ctx: BuyContext = { ...NEUTRAL, ...opts.ctx };
  const ship = opts.ship ?? exS.player.customerShippingFee;
  const seller = { customerShippingFee: ship } as never;
  const pb = c.factors.map((fa) => opts.productBonus?.[fa.id] ?? 0);
  const pkg = opts.packageRef ?? 0;
  const listing = { seller, crop: cr, channel: "online" as const, categoryIndex: 0, price, ref, packageRef: pkg, productBonus: Float64Array.from(pb), stock: 1, attributes: Float64Array.from(attrs) };
  const terms = c.factors.map((fa, i) => ({ name: fa.name, scope: fa.scope, w: b.weights[i]!, a: attrs[i]!, base: fa.baseline, v: b.weights[i]! * (attrs[i]! - fa.baseline) + (fa.scope === "listing" ? b.weights[i]! * pb[i]! : 0) }));
  // 상품 전체 항 (관계·신뢰·이벤트·평점·상품 가산), 원물 항, 포장 항
  const whole = b.relationWeight * ctx.relation - ctx.trustPenalty + ctx.brandBoost + terms.filter((x) => x.scope === "listing").reduce((a, x) => a + x.v, 0) + c.factors.reduce((a, fa, i) => a + (fa.scope === "listing" ? 0 : b.weights[i]! * pb[i]!), 0);
  const raw = terms.filter((x) => x.scope === "raw").reduce((a, x) => a + x.v, 0), pack = terms.filter((x) => x.scope === "package").reduce((a, x) => a + x.v, 0);
  /** 원물 점수 (포장 몫이 없으면 이것이 전체 점수) */
  const score = 1 + whole + raw;
  const affinity = b.persona.cropAffinity[cropId] ?? 1;
  const wtp = affinity * (ref * score + pkg * (1 + whole + pack));
  const ps = b.priceSensitivity * ctx.priceSensitivityMultiplier;
  return { persona: b.persona, b, terms, score, affinity, wtp, ps, cost: price + ship, surplus: surplus(c, b, listing, ctx, -1), budget: b.budget };
}

const exMarket = new MarketIndex(c, generateFarms(c, m, exS.seed), exS.seed);
const perGameDay = c.calendar.realDaysPerMonth / c.calendar.daysPerMonth;
const ctx = {
  explainBuy,
  parcelQuote,
  /** 전월 100상자, 일반 포장 기준 택배 견적 */
  parcelQuoteOf: (id: string, kg?: number) => parcelQuote(c.economy.parcel!, crop(id), c.economy.parcel!.methods.find((x) => x.id === "basic")!, 100, 0, kg),
  /** 그날 딴 상자를 택배로 보냈을 때 도착 가치 */
  arrivalValue: (cr: Crop, month: number, days: number) => arrivalValue(c.calendar, cr, { wear: 0, shelf: cr.shelfLifeDays }, month, days, c.economy.parcelTransitAging),
  /** 산지유통인 매입가 (작물, 시세 지수) */
  colPrice: (id: string, idx = 1) => collectorPrice(m.auctions, c.economy.collector, crop(id), idx),
  perGameDay,
  roomAgingRate: (month: number) => roomAgingRate(c.calendar, month),
  roomShelfInMonth: (id: string, month: number) => roomShelfInMonth(c.calendar, crop(id), month),
  seasonCurve: (id: string, month: number) => seasonCurve(crop(id), month, c.farms.market.seasonPeakiness),
  dailyYieldPerPlot: (id: string) => dailyYieldPerPlot(c, crop(id)),
  /** 예시 농장 y년 차 작황 배수 (모든 농가 공통) */
  yearShock: (id: string, y: number) => exMarket.yearShock(id, y),
  /** 예시 농장 d일째 (0부터) 기록 */
  day: (i: number) => exR.days[i]!,
  c, m, eco: c.economy, cal: c.calendar, crop, exS, exR, EX, run, year, month, summary, sum, scenario,
  Y1: year(exR, 1), Y2: year(exR, 2), storageDays,
  n, won, man, pct, varRange, f, T, table, months, harvestsPerSeason,
  stage: (id: string) => m.stages.find((x) => x.id === id)!,
  intel: (id: string) => m.pricing.intelLevels.find((x) => x.id === id)!,
  brand: (id: string) => m.pricing.brandStrategies.find((x) => x.id === id)!,
  eq: (id: string) => c.storage.find((x) => x.id === id)!,
  ad: (id: string) => m.ads.channels.find((x) => x.id === id)!,
  persona: (id: string) => c.personas.find((x) => x.id === id)!,
  /** 작물별 산지 경락 비율 */
  arate: (id: string) => auctionRate(m.auctions, id),
  market: (id: string) => m.auctions.markets.find((x) => x.id === id)!,
  buyer: (id: string) => c.sellerTypes.find((x) => x.id === id)!.buyer!,
  program: (id: string) => m.support.find((x) => x.id === id)!,
};

function render(src: string, file: string): string {
  return src.replace(/\{\{([\s\S]+?)\}\}/g, (_, expr: string) => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      const v = new Function(...Object.keys(ctx), `return (${expr});`)(...Object.values(ctx));
      return String(v);
    } catch (e) {
      throw new Error(`${file}: {{${expr.trim()}}} 계산 실패 — ${(e as Error).message}`);
    }
  });
}

let stale = 0;
for (const doc of ["planner"]) {
  const srcDir = join(ROOT, "docs/manual", doc, "_src");
  if (!existsSync(srcDir)) continue;
  const outDir = join(ROOT, "docs/manual", doc);
  mkdirSync(outDir, { recursive: true });
  for (const file of readdirSync(srcDir).filter((x) => x.endsWith(".md")).sort()) {
    const out = `<!-- 자동 생성: docs/manual/${doc}/_src/${file}을 고치고 npm run manual 을 실행하세요. 숫자는 예시 농장(${EX}, 시드 ${exS.seed}) 결과입니다. -->\n\n`
      + render(readFileSync(join(srcDir, file), "utf8"), file);
    const path = join(outDir, file);
    const old = existsSync(path) ? readFileSync(path, "utf8") : "";
    if (old === out) continue;
    if (check) { console.error(`낡음: docs/manual/${doc}/${file}`); stale++; continue; }
    writeFileSync(path, out);
    console.log(`만듦: docs/manual/${doc}/${file}`);
  }
}
if (check && stale) { console.error(`설명서 ${stale}개가 데이터와 맞지 않습니다. npm run manual 을 실행하세요.`); process.exit(1); }
