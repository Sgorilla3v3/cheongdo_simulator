import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateContent, validateMarketing } from "../src/content/validate.ts";
import { FUNNEL_ORDER, simulate, type DayRecord } from "../src/sim/simulation.ts";
import { CONTENT, arg } from "./paths.ts";

const dir = arg("content") ?? CONTENT;
const c = loadContent(dir);
const m = loadMarketing(dir);
// 시나리오: --scenario 경로, 또는 이름만 (npm run sim -- orchard-gift)
const named = process.argv.slice(2).find((x) => !x.startsWith("--") && process.argv[process.argv.indexOf(x) - 1]?.startsWith("--") !== true);
const s = loadScenario(arg("scenario") ?? join(dir, `scenarios/${(named ?? "default").replace(/\.json$/, "")}.json`));
if (arg("seed")) s.seed = Number(arg("seed"));
if (arg("years")) s.years = Number(arg("years"));
const errors = [...validateContent(c, s, m), ...validateMarketing(c, m)].filter((i) => i.level === "error");
if (errors.length) { for (const e of errors) console.error("✗", e.msg); process.exit(1); }

const r = simulate(c, m, s);
const won = (n: number) => `${Math.round(n).toLocaleString()}원`;
const pct = (a: number, b: number) => (b ? ((a / b) * 100).toFixed(1) : "0.0") + "%";
/** 경영비 = 비용 항목 전부 + 대출 이자 */
const sumCost = (d: DayRecord) => Object.values(d.cost).reduce((a, b) => a + b, 0) + d.support.interest;
/** 조수입 = 판매처 매출 합계 */
const sumRev = (d: DayRecord) => d.revenue.online + d.revenue.auction + d.revenue.local + d.revenue.retail + d.revenue.collector;
const stageName = new Map(m.stages.map((x) => [x.id, x.name]));
const chName = new Map<string, string>([...m.ads.channels.map((x) => [x.id, x.name] as [string, string]), ["referral", "추천"]]);
const cropName = new Map(c.crops.map((x) => [x.id, x.name]));
const mkName = new Map(m.auctions.markets.map((x) => [x.id, x.name]));
const fpName = new Map(c.farmerPersonas.map((x) => [`farm:${x.id}`, `농가: ${x.name}`]));
const typeName = (id: string) => fpName.get(id) ?? c.sellerTypes.find((x) => x.id === id)?.name ?? id;

// 하루 정산 보기
const dayArg = arg("day");
if (dayArg) {
  const d = r.days[Number(dayArg) - 1];
  if (!d) { console.error("범위 밖의 날짜"); process.exit(1); }
  console.log(`\n=== ${d.year}년차 ${d.month}월 ${d.dayOfMonth}일 정산 (${stageName.get(d.stage)}) ===`);
  console.table({ 생산: d.units.produced, 온라인: d.units.online, 공판장: d.units.auction, 납품: d.units.retail, 직매장: d.units.local, 산지유통인: d.units.collector, 폐기: d.units.spoiled });
  console.table({ 조수입: won(sumRev(d)), 경영비: won(sumCost(d)), 농업소득: won(sumRev(d) - sumCost(d)), 자가노동비: won(d.familyLaborCost), "오늘 입금": won(d.cashIn), "현금 잔액": won(d.cash) });
  console.log(`노동: 필요 ${d.labor.required.toFixed(1)}시간 = 가족 ${d.labor.family.toFixed(1)} + 계절근로자 ${d.labor.seasonal.toFixed(1)} + 일용 ${d.labor.day.toFixed(1)} + 못 함 ${d.labor.shortage.toFixed(1)} (계절근로 유휴 ${d.labor.seasonalIdle.toFixed(1)}, 놓친 수확 ${d.units.unharvested})`);
  for (const a of d.retailSales) console.log(`납품: ${typeName(a.buyer)} · ${cropName.get(a.crop)} ${a.qty}단위 · 납품가 ${won(a.price)}`);
  console.log("비용 내역", Object.fromEntries(Object.entries(d.cost).map(([k, v]) => [k, won(v)])));
  console.log("새 고객", d.newCustomers, "첫 구매", d.firstOrders, "재고 부족으로 놓친 광고 주문", d.lostAdOrders);
  console.log("고객 관리 채널 새 가입", d.crmJoins);
  const myIdx = Object.entries(d.marketIndex).filter(([k]) => (s.player.plots[k] ?? 0) > 0);
  if (myIdx.length) console.log("오늘 시세 (1 = 평년)", Object.fromEntries(myIdx.map(([k, v]) => [cropName.get(k), v.toFixed(2)])));
  for (const a of d.auctionSales) console.log(`공판장: ${mkName.get(a.market)} · ${cropName.get(a.crop)} ${a.qty}단위 · 경락가 ${won(a.price)}`);
  process.exit(0);
}

console.log(`\n=== 시뮬레이션 ${r.days.length}일 (${(r.days.length / c.calendar.daysPerMonth).toFixed(0)}개월) · 개인 고객 ${r.customers.length}명 · ${r.elapsedMs.toFixed(0)}ms ===`);

// 월별 손익
const months = new Map<number, DayRecord[]>();
for (const d of r.days) {
  const k = Math.floor(d.day / c.calendar.daysPerMonth) + 1;
  if (!months.has(k)) months.set(k, []);
  months.get(k)!.push(d);
}
const sum = (ds: DayRecord[], f: (d: DayRecord) => number) => ds.reduce((a, d) => a + f(d), 0);
console.log("\n[월별 손익 (천원)]");
console.table(Object.fromEntries([...months].map(([k, ds]) => [`${k}개월차 (${ds[0]!.month}월)`, {
  단계: stageName.get(ds[ds.length - 1]!.stage),
  생산: sum(ds, (d) => d.units.produced),
  "온라인/공판장/납품/직매장/유통인/폐기": `${sum(ds, (d) => d.units.online)}/${sum(ds, (d) => d.units.auction)}/${sum(ds, (d) => d.units.retail)}/${sum(ds, (d) => d.units.local)}/${sum(ds, (d) => d.units.collector)}/${sum(ds, (d) => d.units.spoiled)}`,
  조수입: Math.round(sum(ds, sumRev) / 1000),
  경영비: Math.round(sum(ds, sumCost) / 1000),
  농업소득: Math.round((sum(ds, sumRev) - sum(ds, sumCost)) / 1000),
  "노동 가족/계절/일용": `${Math.round(sum(ds, (d) => d.labor.family))}/${Math.round(sum(ds, (d) => d.labor.seasonal))}/${Math.round(sum(ds, (d) => d.labor.day))}`,
  "고용비": Math.round(sum(ds, (d) => d.cost.seasonalLabor + d.cost.dayLabor) / 1000),
  입금: Math.round(sum(ds, (d) => d.cashIn) / 1000),
  "새 고객": sum(ds, (d) => Object.values(d.newCustomers).reduce((a, b) => a + b, 0)),
}])));

const all = r.days;
const rev = { online: sum(all, (d) => d.revenue.online), auction: sum(all, (d) => d.revenue.auction), retail: sum(all, (d) => d.revenue.retail), local: sum(all, (d) => d.revenue.local) };
const costTotals = Object.fromEntries(Object.keys(all[0]!.cost).map((k) => [k, sum(all, (d) => d.cost[k as keyof DayRecord["cost"]])])) as Record<keyof DayRecord["cost"], number>;
const interest = sum(all, (d) => d.support.interest);
const totalRev = sum(all, sumRev);
const totalCost = sum(all, sumCost);
const farmIncome = totalRev - totalCost;
const familyLabor = sum(all, (d) => d.familyLaborCost);
const transfers = sum(all, (d) => d.support.stipend + d.support.subsidies);
const area10a = Object.values(s.player.plots).reduce((a, b) => a + (b ?? 0), 0) / 10;
const sellCost = costTotals.platformFee + costTotals.packaging + costTotals.shipping + costTotals.auctionFee + costTotals.handling + costTotals.localFee + costTotals.retailLogistics + costTotals.rebate;
console.log(`\n[연간 손익] 농가 소득 조사 방식 · 재배 면적 ${(area10a / 10).toFixed(2)}ha (${Math.round(area10a * 302.5).toLocaleString()}평)`);
console.table({
  "조수입 (매출)": won(totalRev),
  "  온라인": won(rev.online), "  공판장": won(rev.auction), "  유통업체 납품": won(rev.retail), "  로컬푸드 직매장": won(rev.local), "  산지유통인": won(sum(all, (d) => d.revenue.collector)),
  "경영비": won(totalCost),
  "  자재·기계·기타": won(costTotals.operating), "  고용 노동비 (계절근로자)": won(costTotals.seasonalLabor), "  고용 노동비 (일용)": won(costTotals.dayLabor),
  "  판매비 (수수료·포장·택배·운송·물류·판매장려금)": won(sellCost), "  광고·홍보": won(costTotals.marketing), "  가격 정보·브랜드 콘텐츠": won(costTotals.subscriptions), "  저장 장비 전기·유지": won(costTotals.storagePower), "  배송 사고 환불": won(costTotals.refunds),
  "  토지 임차료": won(costTotals.landRent), "  감가상각": won(costTotals.depreciation), "  차량·통신·보험 등": won(costTotals.overhead), "  대출 이자": won(interest),
  "농업소득 (조수입 − 경영비)": won(farmIncome),
  "소득률": pct(farmIncome, totalRev),
  "자가노동비 (가족 노동 평가액)": won(familyLabor),
  "순수익 (농업소득 − 자가노동비)": won(farmIncome - familyLabor),
  "지원금 (이전소득)": won(transfers),
  "농업소득 + 지원금": won(farmIncome + transfers),
});
console.log(`10a(300평)당: 조수입 ${won(totalRev / area10a)} · 경영비 ${won(totalCost / area10a)} · 농업소득 ${won(farmIncome / area10a)}`);
const h = (f: (d: DayRecord) => number) => Math.round(sum(all, f));
{
  // 가격 전략
  const P = m.pricing;
  const last = all.at(-1)!;
  const intelUsed = new Map<string, number>();
  for (const d of all) if (d.pricing.intel) intelUsed.set(d.pricing.intel, (intelUsed.get(d.pricing.intel) ?? 0) + 1);
  const brand = P.brandStrategies.find((x) => x.id === s.player.pricing.brand)!;
  const intelTxt = [...intelUsed].map(([id, n]) => `${P.intelLevels.find((x) => x.id === id)?.name ?? id} ${n}일`).join(" → ");
  console.log(`\n[가격 전략] ${s.player.pricing.mode === "fixed" ? "가격 고정 (시세 무시)" : `정보 수준: ${intelTxt}`} · 브랜드: ${brand.name} (시세 × ${brand.priceIndex}) · 브랜드 신뢰 ${P.brandEquity.initial} → ${last.pricing.brandEquity.toFixed(2)} · 가격 조사 ${h((d) => d.labor.research).toLocaleString()}시간 · 시세가 낮아 출하를 미룬 물량 ${h((d) => d.pricing.heldUnits).toLocaleString()}단위`);
  const rows: Record<string, Record<string, string>> = {};
  const acc = new Map<string, { p: number; e: number; mk: number; n: number }>();
  for (const d of all) for (const [id, v] of Object.entries(d.pricing.prices)) {
    const a = acc.get(id) ?? { p: 0, e: 0, mk: 0, n: 0 };
    a.p += v.price; a.e += v.estimate; a.mk += v.market; a.n++;
    acc.set(id, a);
  }
  for (const [id, a] of acc) {
    rows[c.crops.find((x) => x.id === id)?.name ?? id] = {
      "내 평균 가격": won(a.p / a.n), "내가 추정한 시세": won(a.e / a.n), "경쟁 상품 중앙값": won(a.mk / a.n),
      "중앙값 대비": `${((a.p / a.mk - 1) * 100).toFixed(1)}%`,
    };
  }
  if (Object.keys(rows).length) console.table(rows);
}
{
  // 해마다 뽑은 요인 값 (content/variation.json). 평균과 많이 다른 값 몇 개만
  const ys = all.filter((d) => d.variation);
  if (ys.length) {
    console.log(`\n[요인 변동] ${Object.keys(ys[0]!.variation!).length}개 값을 해마다 범위 안에서 새로 뽑음 (부록 A "요인 값의 변동")`);
    const show: [string, string, (x: number) => string][] = [
      ["c.calendar.events[chuseok].priceLift", "추석 시세", (x) => `+${(x * 100).toFixed(0)}%`],
      ["c.calendar.events[seollal].priceLift", "설 시세", (x) => `+${(x * 100).toFixed(0)}%`],
      ["c.economy.parcelAccidents.rate", "택배 사고율", (x) => `${(x * 100).toFixed(1)}%/일`],
      ["c.economy.outOfSeasonPriceMultiplier", "제철 뒤 값", (x) => `× ${x.toFixed(2)}`],
    ];
    for (const d of ys) console.log(`  ${d.year}년: ${show.filter(([k]) => k in d.variation!).map(([k, name, f]) => `${name} ${f(d.variation![k]!)}`).join(" · ")}`);
  }
}
{
  // 바이어 계정 (content/channels.json): 마지막 날 상태와 판매장려금
  const last = all.at(-1)!.accounts;
  if (Object.keys(last).length) {
    const names = new Map(c.sellerTypes.filter((x) => x.buyer).map((x) => [x.id, x.buyer!.name]));
    console.log(`\n[바이어 계정] 판매장려금 ${won(sum(all, (d) => d.cost.rebate))} · 거래 중단 ${sum(all, (d) => d.accountSuspended)}회`);
    for (const [k, v] of Object.entries(last)) {
      const [kind, id] = k.split(":");
      console.log(`  ${kind === "gift" ? "선물 세트" : "일상 납품"} ${names.get(id!) ?? id}: 신뢰 ${v.trust.toFixed(2)} · 지난 1년 물량 ${(v.share * 100).toFixed(0)}% (${v.tier})${v.suspended ? " · 거래 중단 중" : ""}`);
    }
  }
}
{
  // 브랜드·포장 개발과 선물 세트
  const devs = all.flatMap((d) => [...d.development.started.map((id) => `${id} 시작 ${d.year}년 ${d.month}월`), ...d.development.finished.map((id) => `${id} 끝 ${d.year}년 ${d.month}월`)]);
  const dev = sum(all, (d) => d.development.investment);
  if (devs.length) {
    const names = new Map(m.pricing.developmentProjects.map((x) => [x.id, x.name]));
    console.log(`\n[개발] ${devs.map((x) => x.replace(/^\S+/, (id) => names.get(id) ?? id)).join(" · ")} · 비용 ${won(dev)} (현금, 감가상각으로 나눠 비용 처리)`);
  }
  const sets = sum(all, (d) => d.gift.sets);
  if (s.player.giftSets.length) {
    const byMonth = new Map<number, number>();
    for (const d of all) if (d.gift.sets) byMonth.set(d.month, (byMonth.get(d.month) ?? 0) + d.gift.sets);
    console.log(`[선물 세트] ${sets.toLocaleString()}세트 · 매출 ${won(sum(all, (d) => d.gift.revenue))} · 달별 ${[...byMonth].map(([mo, q]) => `${mo}월 ${q}`).join(", ") || "없음"} · 선물 상자 인쇄 ${sum(all, (d) => d.gift.boxesOrdered).toLocaleString()}개, 남은 상자 ${all.at(-1)!.gift.boxStock.toLocaleString()}개`);
    const pre = sum(all, (d) => d.gift.preorders);
    const ro = sum(all, (d) => d.gift.retailOrdered);
    const occ = sum(all, (d) => d.gift.occasions);
    if (occ) console.log(`  선물 목적 구매(온라인, 나를 아는 고객) ${occ.toLocaleString()}건 · 경쟁 농가 선물 세트로 간 것 ${sum(all, (d) => d.gift.rivalSets).toLocaleString()}건`);
    if (ro) console.log(`  선물 세트 납품: 발주 ${ro.toLocaleString()} · 납품 ${sum(all, (d) => d.gift.retailDelivered).toLocaleString()} · 반품(폐기) ${sum(all, (d) => d.gift.retailReturned).toLocaleString()} · 못 채움 ${sum(all, (d) => d.gift.retailShort).toLocaleString()} · 받은 돈 ${won(sum(all, (d) => d.gift.retailRevenue))} (수수료 뗀 뒤)`);
    const co = sum(all, (d) => d.gift.corpOrders);
    if (co) console.log(`  기업·단체 주문: ${co.toLocaleString()}건 (재고가 없어 못 받음 ${sum(all, (d) => d.gift.corpDeclined).toLocaleString()}) · 보낸 세트 ${sum(all, (d) => d.gift.corpSets).toLocaleString()} · 받은 돈 ${won(sum(all, (d) => d.gift.corpRevenue))} (배송비 농가 부담)`);
    const mt = all.flatMap((d) => d.meetingLog.map((x) => ({ ...x, when: `${d.year}년 ${d.month}월` })));
    if (mt.length) {
      const by = new Map<string, typeof mt>();
      for (const x of mt) by.set(x.buyer, [...(by.get(x.buyer) ?? []), x]);
      const name = (id: string) => id === "corporate" ? "기업 견적" : c.sellerTypes.find((x) => x.id === id)?.buyer?.name ?? id;
      console.log(`  바이어 상담: ${mt.length}번 · 비용 ${won(sum(all, (d) => d.gift.meetingCost))} (출장·샘플, 광고·판촉비에 포함) · ${sum(all, (d) => d.gift.meetingHours).toLocaleString()}시간`);
      for (const [id, xs] of by) {
        const fails = xs.filter((x) => !x.won);
        const why = new Map<string, number>(); for (const x of fails) why.set(x.weakest, (why.get(x.weakest) ?? 0) + 1);
        const first = xs.find((x) => x.won);
        console.log(`    ${name(id)}: ${xs.length}번 중 ${xs.length - fails.length}번 통과${first && id !== "corporate" ? ` (계약 ${first.when})` : ""}${fails.length ? ` · 떨어질 때 가장 아쉬운 점: ${[...why].map(([k, v]) => `${k} ${v}`).join(", ")}` : ""}`);
      }
    }
    if (pre) console.log(`  명절 예약: 받은 예약 ${pre.toLocaleString()} · 출하일에 보냄 ${sum(all, (d) => d.gift.preorderShipped).toLocaleString()} · 재고가 없어 취소 ${sum(all, (d) => d.gift.cancelled).toLocaleString()} (취소한 고객은 떠남)`);
  }
}
if (s.player.storage.equipment.length) {
  const invest = sum(all, (d) => d.storage.investment);
  const eqTxt = s.player.storage.equipment.map((e) => {
    const eq = c.storage.find((x) => x.id === e.id)!;
    return `${eq.name}${e.count > 1 ? ` × ${e.count}` : ""} (${e.installMonth}개월 차${e.subsidized ? `, 보조 ${Math.round(eq.subsidyRate * 100)}%` : ""})`;
  }).join(" + ");
  console.log(`\n[저장] ${eqTxt} · 설치 자부담 ${won(invest)} (현금, 감가상각으로 나눠 비용 처리) · 넣은 수량 ${h((d) => d.storage.placed).toLocaleString()} · 저장고에서 판 수량 ${h((d) => d.storage.soldFromStorage).toLocaleString()} · 제철이 지나 판 수량 ${h((d) => d.storage.offSeasonUnits).toLocaleString()} · 전기·유지 ${won(sum(all, (d) => d.cost.storagePower))}`);
}
const L = c.economy.labor;
console.log(`\n[노동] 필요 ${h((d) => d.labor.required).toLocaleString()}시간 = 가족 ${h((d) => d.labor.family).toLocaleString()} + 계절근로자 ${h((d) => d.labor.seasonal).toLocaleString()} + 일용 ${h((d) => d.labor.day).toLocaleString()} + 못 함 ${h((d) => d.labor.shortage).toLocaleString()} · 계절근로 유휴 ${h((d) => d.labor.seasonalIdle).toLocaleString()}시간 (가족 ${s.player.profile.family.map((x) => `${x.name} 월 ${x.maxHoursPerMonth}시간`).join(" + ")})`);
for (const x of L.dayLabor) console.log(`  ${x.name}: 시간당 ${won(x.wagePerHour)} (농번기 ${won(x.peakWagePerHour)}) · 월 ${x.availableHoursPerMonth}시간 (농번기 ${x.peakAvailableHoursPerMonth}시간)${x.months ? ` · ${x.months.join("·")}월 운영` : ""}`);
console.log(`  ${L.seasonalWorker.name}: 시간당 ${won(L.seasonalWorker.wagePerHour)} × 월 ${L.seasonalWorker.contractHoursPerMonth}시간 + 숙소 월 ${won(L.seasonalWorker.housingPerMonth)} (일이 없어도 지급) · 농번기 ${L.peakMonths.join("·")}월`);
if (s.player.profile.family.length === 1) console.log("  ⚠ 혼자 농사: 농사일은 보통 가족 단위로 합니다. 적과·수확철에는 고용에 많이 기대야 하고, 사람을 못 구하면 수확을 놓칩니다.");
const lostUnits = sum(all, (d) => d.units.unharvested);
if (lostUnits > 0) console.log(`  일손 부족으로 놓친 수확: ${lostUnits.toLocaleString()}단위 (못 한 작업 ${h((d) => d.labor.shortage).toLocaleString()}시간)`);
for (const w of s.player.labor.seasonalWorkers) console.log(`  계약: ${w.count}명 · ${w.startMonth}월부터 ${w.months}개월 · 필요 조건: ${L.seasonalWorker.requires.join(", ")}`);
// 월별 노동
const lm = new Map<number, DayRecord[]>();
for (const d of all) { if (!lm.has(d.month)) lm.set(d.month, []); lm.get(d.month)!.push(d); }
console.log("\n[월별 노동 시간]");
console.table(Object.fromEntries([...lm].sort((a, b) => a[0] - b[0]).map(([k, ds]) => [`${k}월`, {
  필요: Math.round(sum(ds, (d) => d.labor.required)), 가족: Math.round(sum(ds, (d) => d.labor.family)),
  계절근로: Math.round(sum(ds, (d) => d.labor.seasonal)), 일용: Math.round(sum(ds, (d) => d.labor.day)),
  "못 한 작업": Math.round(sum(ds, (d) => d.labor.shortage)), "놓친 수확": sum(ds, (d) => d.units.unharvested),
  "계절 유휴": Math.round(sum(ds, (d) => d.labor.seasonalIdle)),
  "고용비(천원)": Math.round(sum(ds, (d) => d.cost.seasonalLabor + d.cost.dayLabor) / 1000),
}])));
console.log(`판매 수량: 생산 ${sum(all, (d) => d.units.produced)} · 온라인 ${sum(all, (d) => d.units.online)} · 공판장 ${sum(all, (d) => d.units.auction)} · 납품 ${sum(all, (d) => d.units.retail)} · 직매장 ${sum(all, (d) => d.units.local)} · 산지유통인 ${sum(all, (d) => d.units.collector)} · 폐기 ${sum(all, (d) => d.units.spoiled)} · 광고 후 품절로 놓친 주문 ${sum(all, (d) => d.lostAdOrders)}`);

// 지원사업과 현금 흐름
const progName = new Map(m.support.map((x) => [x.id, x.name]));
console.log("\n[사업 단계별 필요 절차]");
console.table(Object.fromEntries(m.stages.map((st) => [st.name, {
  도달: st.order === m.stages[0]!.order ? "시작" : s.player.stages.find((x) => x.stage === st.id) ? `${s.player.stages.find((x) => x.stage === st.id)!.month}개월차` : "-",
  "필요 절차": st.requires.join(", ") || "없음",
}])));
console.log("\n[지원사업 신청 결과]");
const progOf = new Map(m.support.map((x) => [x.id, x]));
console.table(r.applications.map((a) => ({
  사업: progName.get(a.programId), 주관: progOf.get(a.programId)?.provider ?? "", 신청: `${a.month}개월차`,
  결과: { selected: "선정", rejected: "탈락", ineligible: "자격 미달" }[a.result], 사유: a.reason ?? "",
  "의무 사항": a.result === "selected" ? (progOf.get(a.programId)?.obligations.join(", ") ?? "") : "",
})));
const sp = (k: keyof DayRecord["support"]) => sum(all, (d) => d.support[k]);
console.log("[지원금·대출·현금]");
console.table({
  "정착지원금": won(sp("stipend")), "비용 환급·단위 지원": won(sp("subsidies")),
  "대출 실행": won(sp("loanIn")), "대출 이자": won(sp("interest")), "원금 상환": won(sp("principal")), "연말 대출 잔액": won(r.loanBalance),
  "시작 현금": won(s.player.profile.startingCash), "연말 현금": won(all[all.length - 1]!.cash),
  "최저 현금": `${won(r.minCash.cash)} (${Math.floor(r.minCash.day / c.calendar.daysPerMonth) + 1}개월차)`,
  "농업소득 + 지원금": won(farmIncome + transfers),
});

// 생산 규모와 판매 채널
const lost = sum(all, (d) => d.lostAdOrders);
const firstTotal = all.reduce((a, d) => a + Object.values(d.firstOrders).reduce((x, y) => x + y, 0), 0);
if (lost > 0) {
  console.log(`\n[생산 규모 점검] 광고를 보고 사러 왔지만 재고가 없어 놓친 주문 ${lost}건 (성사 ${firstTotal}건 대비 ${pct(lost, lost + firstTotal)}).`);
  const byMonth = [...months].filter(([, ds]) => sum(ds, (d) => d.lostAdOrders) > 0).map(([k, ds]) => `${k}개월차 ${sum(ds, (d) => d.lostAdOrders)}건`);
  console.log(`  발생 시기: ${byMonth.join(" · ")}  → 수확이 없는 달의 광고를 줄이거나, 판매 가능한 작물·저장 상품을 늘리세요.`);
}

// 시즌 이벤트
const evName = new Map(c.calendar.events.map((e) => [e.id, e.name]));
const evDays = new Map<string, DayRecord[]>();
for (const d of all) for (const e of d.events) { if (!evDays.has(e)) evDays.set(e, []); evDays.get(e)!.push(d); }
const avgOnline = sum(all, (d) => d.revenue.online) / all.length;
console.log("\n[시즌 이벤트 기간 온라인 매출]");
console.table(Object.fromEntries([...evDays].map(([k, ds]) => [evName.get(k), {
  일수: ds.length, "하루 평균 매출": won(sum(ds, (d) => d.revenue.online) / ds.length), "평소 대비": `${(sum(ds, (d) => d.revenue.online) / ds.length / Math.max(1, avgOnline) * 100).toFixed(0)}%`,
}])));

// 채널별 획득 성과
const acquired: Record<string, number> = {}, firsts: Record<string, number> = {};
for (const d of all) {
  for (const [k, v] of Object.entries(d.newCustomers)) acquired[k] = (acquired[k] ?? 0) + v;
  for (const [k, v] of Object.entries(d.firstOrders)) firsts[k] = (firsts[k] ?? 0) + v;
}
const buyers: Record<string, number> = {};
for (const cu of r.customers) if (cu.orders > 0) buyers[cu.acquiredBy] = (buyers[cu.acquiredBy] ?? 0) + 1;
console.log("\n[획득 경로별 성과]");
console.table(Object.fromEntries(Object.keys({ ...acquired, ...r.spendByChannel }).map((k) => {
  const spend = r.spendByChannel[k] ?? 0;
  const revenue = r.revenueByChannel[k] ?? 0;
  return [chName.get(k) ?? k, {
    비용: won(spend), "관심 고객": acquired[k] ?? 0, "구매 고객": buyers[k] ?? 0,
    "CAC(구매 고객)": buyers[k] ? won(spend / buyers[k]!) : "-",
    "누적 매출": won(revenue), ROAS: spend ? `${(revenue / spend * 100).toFixed(0)}%` : "-",
  }];
})));

// 퍼널
console.log("\n[퍼널 현황 (연말)]");
const funnelName = new Map(m.funnel.stages.map((x) => [x.id, x.name]));
const latentLeft = r.pool.latent.flat().reduce((a, b) => a + b, 0);
const potential = r.pool.potential.flat().reduce((a, b) => a + b, 0);
console.table({
  "잠재 고객(나를 모름)": { 인원: latentLeft, 비율: pct(latentLeft, potential) },
  ...Object.fromEntries(FUNNEL_ORDER.map((st) => {
    const n = r.customers.filter((x) => x.stage === st).length;
    return [funnelName.get(st)!, { 인원: n, 비율: pct(n, potential) }];
  })),
});
console.log(`평점 ${(r.playerRating * 5).toFixed(2)}/5 · 고객 관리 채널: ${c.economy.crm.channels.map((ch) => `${ch.name} ${r.customers.filter((x) => x.crm.has(ch.id)).length}명`).join(" · ")}`);

console.log("\n[페르소나별 고객]");
console.table(Object.fromEntries(c.personas.map((p, pi) => {
  const cs = r.customers.filter((x) => x.personaIndex === pi);
  return [p.name, {
    "관심 이상": cs.length, "구매 경험": cs.filter((x) => x.orders > 0).length,
    단골: cs.filter((x) => x.stage === "repeat" || x.stage === "advocate").length,
    이탈: cs.filter((x) => x.stage === "churned").length,
    "1인 매출": won(cs.reduce((a, x) => a + x.spend, 0) / Math.max(1, cs.length)),
  }];
})));

console.log("\n[지역별 고객]");
console.table(Object.fromEntries(r.pool.regions.map((reg, ri) => {
  const cs = r.customers.filter((x) => x.regionIndex === ri);
  return [reg.name, { "관심 이상": cs.length, "구매 경험": cs.filter((x) => x.orders > 0).length, 매출: won(cs.reduce((a, x) => a + x.spend, 0)) }];
}).filter(([, v]) => (v as { "관심 이상": number })["관심 이상"] > 0)));

// 공판장
const auc = new Map<string, { qty: number; gross: number }>();
for (const d of all) for (const a of d.auctionSales) {
  const k = `${mkName.get(a.market)} · ${cropName.get(a.crop)}`;
  const v = auc.get(k) ?? { qty: 0, gross: 0 };
  v.qty += a.qty; v.gross += a.qty * a.price; auc.set(k, v);
}
console.log("\n[공판장 출하]");
console.table(Object.fromEntries([...auc].map(([k, v]) => [k, { 출하: v.qty, "평균 경락가": won(v.gross / v.qty) }])));

// 유통업체 납품
const ret = new Map<string, { qty: number; gross: number }>();
for (const d of all) for (const a of d.retailSales) {
  const k = `${typeName(a.buyer)} · ${cropName.get(a.crop)}`;
  const v = ret.get(k) ?? { qty: 0, gross: 0 };
  v.qty += a.qty; v.gross += a.qty * a.price; ret.set(k, v);
}
console.log("\n[유통업체 납품] 경쟁 판매자이면서 납품처");
console.table(Object.fromEntries([...ret].map(([k, v]) => [k, { 납품: v.qty, "평균 납품가": won(v.gross / v.qty) }])));
console.table(Object.fromEntries(c.sellerTypes.filter((x) => x.buyer).map((x) => [x.buyer!.name, {
  "가능 단계": stageName.get(x.buyer!.minStage), "납품가": `경락 기대가의 ${Math.round(x.buyer!.priceRate * 100)}%`, "최소 품질": x.buyer!.minQuality,
  정산: `${x.buyer!.settlementDays}일`, "필요 조건": x.buyer!.requires.join(", "),
}])));

// 농가 풀과 시세
console.log(`\n[경쟁 농가 풀] 전국 ${r.farms.length}곳 (농가 ${c.farms.totalFarms.toLocaleString()}가구 × ${c.farms.scale}) · 온라인 판매 ${r.farms.filter((f) => f.seller).length}곳`);
console.table(Object.fromEntries(c.farmerPersonas.map((fp, i) => {
  const fs = r.farms.filter((f) => f.personaIndex === i);
  return [fp.name, { 농가: fs.length, 청도: fs.filter((f) => f.regionId === m.regions.home).length, "작물 수(평균)": (fs.reduce((a, f) => a + f.crops.length, 0) / Math.max(1, fs.length)).toFixed(1) }];
})));
const myCrops = Object.keys(s.player.plots).filter((k) => (s.player.plots[k] ?? 0) > 0);
console.log("\n[내 작물의 경쟁 농가와 시세] 시세 지수 1 = 평년, 낮을수록 물량이 몰림");
console.table(Object.fromEntries(myCrops.map((id) => {
  const growers = r.farms.filter((f) => f.crops.some((x) => x.cropId === id));
  const idx = all.filter((d) => d.marketIndex[id] !== undefined).map((d) => d.marketIndex[id]!);
  const byMonth = new Map<number, number[]>();
  for (const d of all) if (d.marketIndex[id] !== undefined) (byMonth.get(d.month) ?? byMonth.set(d.month, []).get(d.month)!).push(d.marketIndex[id]!);
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  return [cropName.get(id), {
    "재배 농가": growers.length, 청도: growers.filter((f) => f.regionId === m.regions.home).length,
    "온라인 판매": growers.filter((f) => f.seller).length,
    "평균 시세": idx.length ? avg(idx).toFixed(2) : "-",
    "월별 시세": [...byMonth].map(([mo, v]) => `${mo}월 ${avg(v).toFixed(2)}`).join(" · "),
  }];
})));

// 시장 점유율 (전국 잠재 고객 수요 포함)
const share = new Map<string, { online: number; local: number }>();
for (const x of r.npc) {
  const v = share.get(typeName(x.typeId)) ?? { online: 0, local: 0 };
  v.online += x.onlineUnits; v.local += x.units - x.onlineUnits;
  share.set(typeName(x.typeId), v);
}
share.set("플레이어", { online: sum(all, (d) => d.units.online), local: 0 });
const totOn = [...share.values()].reduce((a, b) => a + b.online, 0);
const totLo = [...share.values()].reduce((a, b) => a + b.local, 0);
console.log("\n[소비자 판매 점유율] 온라인 / 오프라인(로컬)");
console.table(Object.fromEntries([...share].sort((a, b) => b[1].online - a[1].online).map(([k, v]) => [k, {
  온라인: v.online, "온라인 점유율": pct(v.online, totOn), 오프라인: v.local, "오프라인 점유율": pct(v.local, totLo),
}])));
