import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateContent, validateMarketing } from "../src/content/validate.ts";
import { FUNNEL_ORDER, simulate, type DayRecord } from "../src/sim/simulation.ts";
import { CONTENT, arg } from "./paths.ts";

const dir = arg("content") ?? CONTENT;
const c = loadContent(dir);
const m = loadMarketing(dir);
const s = loadScenario(arg("scenario") ?? join(dir, "scenarios/default.json"));
if (arg("seed")) s.seed = Number(arg("seed"));
if (arg("years")) s.years = Number(arg("years"));
const errors = [...validateContent(c, s, m), ...validateMarketing(c, m)].filter((i) => i.level === "error");
if (errors.length) { for (const e of errors) console.error("✗", e.msg); process.exit(1); }

const r = simulate(c, m, s);
const won = (n: number) => `${Math.round(n).toLocaleString()}원`;
const pct = (a: number, b: number) => (b ? ((a / b) * 100).toFixed(1) : "0.0") + "%";
const sumCost = (d: DayRecord) => Object.values(d.cost).reduce((a, b) => a + b, 0);
const sumRev = (d: DayRecord) => d.revenue.online + d.revenue.auction + d.revenue.local;
const stageName = new Map(m.stages.map((x) => [x.id, x.name]));
const chName = new Map<string, string>([...m.ads.channels.map((x) => [x.id, x.name] as [string, string]), ["referral", "추천"]]);
const cropName = new Map(c.crops.map((x) => [x.id, x.name]));
const mkName = new Map(m.auctions.markets.map((x) => [x.id, x.name]));

// 하루 정산 보기
const dayArg = arg("day");
if (dayArg) {
  const d = r.days[Number(dayArg) - 1];
  if (!d) { console.error("범위 밖의 날짜"); process.exit(1); }
  console.log(`\n=== ${d.year}년차 ${d.month}월 ${d.dayOfMonth}일 정산 (${stageName.get(d.stage)}) ===`);
  console.table({ 생산: d.units.produced, 온라인: d.units.online, 공판장: d.units.auction, 직매장: d.units.local, 폐기: d.units.spoiled });
  console.table({ "온라인 매출": won(d.revenue.online), "공판장 매출": won(d.revenue.auction), "직매장 매출": won(d.revenue.local), "비용 합계": won(sumCost(d)), "오늘 입금": won(d.cashIn) });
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
  "온라인/공판장/직매장/폐기": `${sum(ds, (d) => d.units.online)}/${sum(ds, (d) => d.units.auction)}/${sum(ds, (d) => d.units.local)}/${sum(ds, (d) => d.units.spoiled)}`,
  매출: Math.round(sum(ds, sumRev) / 1000),
  비용: Math.round(sum(ds, sumCost) / 1000),
  "광고·홍보": Math.round(sum(ds, (d) => d.cost.marketing) / 1000),
  손익: Math.round((sum(ds, sumRev) - sum(ds, sumCost)) / 1000),
  입금: Math.round(sum(ds, (d) => d.cashIn) / 1000),
  "새 고객": sum(ds, (d) => Object.values(d.newCustomers).reduce((a, b) => a + b, 0)),
}])));

const all = r.days;
const rev = { online: sum(all, (d) => d.revenue.online), auction: sum(all, (d) => d.revenue.auction), local: sum(all, (d) => d.revenue.local) };
const costTotals = Object.fromEntries(Object.keys(all[0]!.cost).map((k) => [k, sum(all, (d) => d.cost[k as keyof DayRecord["cost"]])]));
const totalRev = rev.online + rev.auction + rev.local;
const totalCost = Object.values(costTotals).reduce((a, b) => a + b, 0);
console.log("\n[연간 손익]");
console.table({
  "온라인 매출": won(rev.online), "공판장 매출": won(rev.auction), "직매장 매출": won(rev.local),
  "생산 비용": won(costTotals.production!), "온라인 수수료": won(costTotals.platformFee!), 포장비: won(costTotals.packaging!),
  택배비: won(costTotals.shipping!), "공판장 수수료": won(costTotals.auctionFee!), "공판장 운송·하차": won(costTotals.handling!),
  "직매장 수수료": won(costTotals.localFee!), "광고·홍보": won(costTotals.marketing!),
  순이익: won(totalRev - totalCost), "폐기 단위": sum(all, (d) => d.units.spoiled),
  "광고 후 품절로 놓친 주문": sum(all, (d) => d.lostAdOrders),
});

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
  "지원금 포함 순이익": won(totalRev - totalCost + sp("stipend") + sp("subsidies") - sp("interest")),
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

// 농가 풀과 시세
const fpName = new Map(c.farmerPersonas.map((x) => [`farm:${x.id}`, `농가: ${x.name}`]));
const typeName = (id: string) => fpName.get(id) ?? c.sellerTypes.find((x) => x.id === id)?.name ?? id;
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
