/**
 * 시나리오 보고서: 여러 시드로 돌린 결과를 마크다운 한 파일로 남깁니다.
 *   npm run report -- orchard-gift                 (시드 42, 7, 99 · 시나리오 햇수)
 *   npm run report -- orchard-gift --years 3 --seeds 42,7
 * 결과: docs/reports/<날짜>-<시각>_<시나리오>.md (UTC)
 */
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateContent, validateMarketing } from "../src/content/validate.ts";
import { FUNNEL_ORDER, simulate, type DayRecord, type SimResult } from "../src/sim/simulation.ts";
import { onlineActive } from "../src/sim/farms.ts";
import { CONTENT, ROOT, arg } from "./paths.ts";

const dir = arg("content") ?? CONTENT;
const c = loadContent(dir);
const m = loadMarketing(dir);
const named = process.argv.slice(2).find((x) => !x.startsWith("--") && process.argv[process.argv.indexOf(x) - 1]?.startsWith("--") !== true) ?? "default";
const scnName = named.replace(/\.json$/, "");
const scnPath = arg("scenario") ?? join(dir, `scenarios/${scnName}.json`);
const base = loadScenario(scnPath);
const years = arg("years") ? Number(arg("years")) : base.years;
const seeds = (arg("seeds") ?? "42,7,99").split(",").map(Number);
const errors = [...validateContent(c, base, m), ...validateMarketing(c, m)].filter((i) => i.level === "error");
if (errors.length) { for (const e of errors) console.error("✗", e.msg); process.exit(1); }

// ── 공통 계산 ──
const sum = (ds: DayRecord[], f: (d: DayRecord) => number) => ds.reduce((a, d) => a + f(d), 0);
const sumCost = (d: DayRecord) => Object.values(d.cost).reduce((a, b) => a + b, 0) + d.support.interest;
const sumRev = (d: DayRecord) => d.revenue.online + d.revenue.auction + d.revenue.local + d.revenue.retail + d.revenue.collector;
const man = (n: number) => `${Math.round(n / 10000).toLocaleString()}만`;
const won = (n: number) => `${Math.round(n).toLocaleString()}원`;
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "–");
const n0 = (n: number) => Math.round(n).toLocaleString();
const table = (head: string[], rows: (string | number)[][]) =>
  [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
const cropName = new Map(c.crops.map((x) => [x.id, x.name]));
const fpName = new Map(c.farmerPersonas.map((x) => [`farm:${x.id}`, `농가: ${x.name}`]));
const typeName = (id: string) => fpName.get(id) ?? c.sellerTypes.find((x) => x.id === id)?.name ?? id;
const chName = new Map<string, string>([...m.ads.channels.map((x) => [x.id, x.name] as [string, string]), ["referral", "추천"]]);
const evName = new Map(c.calendar.events.flatMap((e) => [[e.id, e.name], [`${e.id}_preorder`, `${e.name} 예약 기간`]] as [string, string][]));
const COST: Record<string, string> = {
  operating: "자재·기계·기타", seasonalLabor: "고용 노동 (계절근로자)", dayLabor: "고용 노동 (일용)", platformFee: "판매 수수료 (온라인)", packaging: "포장재",
  shipping: "택배", auctionFee: "공판장 수수료", handling: "운송·하역", localFee: "직매장 수수료", retailLogistics: "납품 물류", rebate: "판매장려금",
  marketing: "광고·홍보", landRent: "토지 임차료", depreciation: "감가상각", overhead: "차량·통신·보험", subscriptions: "가격 정보·콘텐츠", storagePower: "저장 장비 전기·유지", refunds: "배송 사고 환불",
};
const CH = [["online", "온라인"], ["auction", "공판장"], ["retail", "납품"], ["local", "직매장"], ["collector", "산지유통인"]] as const;

const runs = seeds.map((seed) => {
  const s = { ...structuredClone(base), seed, years };
  return { seed, r: simulate(c, m, s) };
});

const L: string[] = [];
const now = new Date();
const stamp = now.toISOString().slice(0, 16).replace("T", " ");
let commit = "";
try { commit = execSync("git rev-parse --short HEAD", { cwd: ROOT }).toString().trim(); } catch { /* git 없음 */ }
const dirty = (() => { try { return execSync("git status --porcelain -- src content tools", { cwd: ROOT }).toString().trim() !== ""; } catch { return false; } })();

L.push(`# 시나리오 보고서: ${base.player.name} (\`${scnName}\`)`, "");
L.push(`- 만든 때: ${stamp} UTC · 코드 \`${commit || "?"}\`${dirty ? " (커밋 안 한 변경 있음)" : ""}`);
L.push(`- ${years}년 · 시드 ${seeds.join(" / ")} · 만든 명령: \`npm run report -- ${process.argv.slice(2).join(" ")}\``);
L.push(`- 이 파일은 도구가 만듭니다 (\`tools/report.ts\`). 시뮬레이터 흐름은 \`docs/OVERVIEW.md\`, 공식은 기획자 노트 부록 A`, "");

// ── 1. 설정 ──
const p = base.player;
L.push("## 1. 시나리오 설정", "");
const plots = Object.entries(p.plots).filter(([, v]) => v > 0).map(([k, v]) => `${cropName.get(k) ?? k} ${v}칸`).join(", ");
L.push(table(["항목", "값"], [
  ["작물 (밭 칸)", plots],
  ["상품 속성", Object.entries(p.attributes).map(([k, v]) => `${c.factors.find((f) => f.id === k)?.name ?? k} ${v}`).join(", ")],
  ["가격", `${p.pricing.mode === "fixed" ? "고정" : "시세 따라감"} · 정보 수준 ${p.pricing.intel} · 브랜드 ${p.pricing.brand} · 배수 × ${p.priceMultiplier}`],
  ["개발 사업", p.projects.map((x) => `${x.id}${x.tier ? `(${x.tier})` : ""} ${x.startMonth}개월차`).join(", ") || "없음"],
  ["선물 세트", p.giftSets.length ? `${p.giftSets.map((g) => cropName.get(g.crop)).join(", ")} · 포장 ${p.giftPackage} · 납품 ${p.giftRetail.join(", ") || "없음"} · 기업 ${p.giftCorporate ? "받음" : "안 받음"}` : "안 함"],
  ["택배비 (고객 부담)", won(p.customerShippingFee)],
]), "");
L.push("<details><summary>시나리오 원본 JSON</summary>", "", "```json", JSON.stringify(base, null, 2), "```", "</details>", "");

// ── 2. 시드별 요약 ──
const summary = (r: SimResult) => {
  const ds = r.days, rev = sum(ds, sumRev), cost = sum(ds, sumCost);
  return { rev, cost, inc: rev - cost, ds, r };
};
const S = runs.map(({ seed, r }) => ({ seed, ...summary(r) }));
L.push("## 2. 시드별 요약 (전체 기간 합계)", "");
L.push("시드마다 날씨·작황·고객·경쟁 농가 구성이 다릅니다. 시드 42는 반시 풍년 해입니다. 결론은 세 시드에서 방향이 같은지로 봅니다.", "");
const row = (name: string, f: (x: (typeof S)[number]) => string) => [name, ...S.map(f)];
L.push(table(["지표", ...S.map((x) => `시드 ${x.seed}`)], [
  row("조수입", (x) => man(x.rev)),
  row("경영비", (x) => man(x.cost)),
  row("농업소득", (x) => `**${man(x.inc)}**`),
  row("소득률", (x) => pct(x.inc, x.rev)),
  row("자가노동비", (x) => man(sum(x.ds, (d) => d.familyLaborCost))),
  row("지원금", (x) => man(sum(x.ds, (d) => d.support.stipend + d.support.subsidies))),
  row("최저 현금", (x) => `${man(x.r.minCash.cash)} (${Math.floor(x.r.minCash.day / c.calendar.daysPerMonth) + 1}개월차)`),
  ...CH.map(([k, n]) => row(`매출: ${n}`, (x) => `${man(sum(x.ds, (d) => d.revenue[k]))} (${pct(sum(x.ds, (d) => d.revenue[k]), x.rev)})`)),
  row("생산 단위", (x) => n0(sum(x.ds, (d) => d.units.produced))),
  row("온라인 판매 단위", (x) => n0(sum(x.ds, (d) => d.units.online))),
  row("폐기 단위", (x) => n0(sum(x.ds, (d) => d.units.spoiled))),
  row("나를 아는 고객 (관심 이상)", (x) => n0(x.r.customers.length)),
  row("구매 경험 고객", (x) => n0(x.r.customers.filter((cu) => cu.orders > 0).length)),
  row("선물 세트 (온라인)", (x) => n0(sum(x.ds, (d) => d.gift.sets))),
  row("선물 목적 구매 중 내 몫", (x) => { const o = sum(x.ds, (d) => d.gift.occasions); return o ? pct(o - sum(x.ds, (d) => d.gift.rivalSets), o) : "–"; }),
  row("놓친 광고 주문 (품절)", (x) => n0(sum(x.ds, (d) => d.lostAdOrders))),
]), "");

// ── 3. 시드 하나 자세히 ──
const D = S[0]!;
const ds = D.ds, r = D.r;
const dpm = c.calendar.daysPerMonth;
L.push(`## 3. 시드 ${D.seed} 자세히`, "");

// 3-1 월별
L.push("### 3-1. 달마다 무엇이 일어났나", "");
L.push("단위는 상자(수확 단위). 금액은 만 원. 경영비에는 감가상각(현금이 안 나감)이 들어 있습니다.", "");
const months = new Map<number, DayRecord[]>();
for (const d of ds) { const k = Math.floor(d.day / dpm) + 1; months.set(k, [...(months.get(k) ?? []), d]); }
L.push(table(["달", "생산", "온라인", "공판장", "납품", "직매장", "유통인", "조수입", "경영비", "농업소득", "현금(달말)", "새 고객", "이벤트"],
  [...months.values()].map((x) => [
    `${x[0]!.year}년 ${x[0]!.month}월`, n0(sum(x, (d) => d.units.produced)),
    ...(["online", "auction", "retail", "local", "collector"] as const).map((ch) => n0(sum(x, (d) => d.units[ch]))),
    man(sum(x, sumRev)), man(sum(x, sumCost)), man(sum(x, sumRev) - sum(x, sumCost)), man(x.at(-1)!.cash),
    n0(sum(x, (d) => Object.values(d.newCustomers).reduce((a, b) => a + b, 0))),
    [...new Set(x.flatMap((d) => d.events))].map((e) => evName.get(e) ?? e).join(", "),
  ])), "");

// 3-2 판매처별 단가
L.push("### 3-2. 판매처별 받은 값", "");
L.push(table(["판매처", "단위", "매출", "단위당 받은 값"], CH.map(([k, n]) => {
  const q = sum(ds, (d) => d.units[k]), v = sum(ds, (d) => d.revenue[k]);
  return [n, n0(q), man(v), q ? won(v / q) : "–"];
})), "");
const costKeys = Object.keys(ds[0]!.cost) as (keyof DayRecord["cost"])[];
L.push("경영비 구성", "");
L.push(table(["항목", "금액", "비율"], costKeys.map((k) => [COST[k] ?? k, man(sum(ds, (d) => d.cost[k])), pct(sum(ds, (d) => d.cost[k]), D.cost)]).filter((x) => x[1] !== "0만")), "");

// 3-3 작물별
L.push("### 3-3. 작물별", "");
const aucBy = new Map<string, { q: number; g: number }>(), retBy = new Map<string, { q: number; g: number }>();
for (const d of ds) {
  for (const a of d.auctionSales) { const v = aucBy.get(a.crop) ?? { q: 0, g: 0 }; v.q += a.qty; v.g += a.qty * a.price; aucBy.set(a.crop, v); }
  for (const a of d.retailSales) { const v = retBy.get(a.crop) ?? { q: 0, g: 0 }; v.q += a.qty; v.g += a.qty * a.price; retBy.set(a.crop, v); }
}
const myPrice = new Map<string, number[]>();
for (const d of ds) for (const [k, v] of Object.entries(d.pricing.prices)) myPrice.set(k, [...(myPrice.get(k) ?? []), v.price / Math.max(1, v.market)]);
L.push(table(["작물", "소비자·출하 합 (내 것)", "공판장", "공판장 평균값", "납품", "납품 평균값", "온라인 값 ÷ 경쟁 중앙값"],
  Object.entries(r.cropUnits).filter(([, v]) => v.player > 0).map(([k, v]) => {
    const a = aucBy.get(k), t = retBy.get(k), mp = myPrice.get(k);
    return [cropName.get(k) ?? k, n0(v.player), n0(a?.q ?? 0), a ? won(a.g / a.q) : "–", n0(t?.q ?? 0), t ? won(t.g / t.q) : "–",
      mp?.length ? (mp.reduce((x, y) => x + y, 0) / mp.length).toFixed(2) : "–"];
  })), "");

// 3-4 시세
const myCrops = Object.keys(p.plots).filter((k) => (p.plots[k] ?? 0) > 0);
L.push("### 3-4. 도매 시세 지수 (1 = 평년, 수확 달 평균)", "");
L.push(table(["작물", ...[...months.keys()].map((k) => `${k}`)], myCrops.map((cr) => [cropName.get(cr) ?? cr, ...[...months.values()].map((x) => {
  const v = x.map((d) => d.marketIndex[cr]).filter((y): y is number => y !== undefined);
  return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : "";
})])), "");
L.push("(열 번호는 개월차)", "");

// 3-5 고객
L.push("### 3-5. 고객", "");
const funnelName = new Map(m.funnel.stages.map((x) => [x.id, x.name]));
const potential = r.pool.potential.flat().reduce((a, b) => a + b, 0);
const latent = r.pool.latent.flat().reduce((a, b) => a + b, 0);
L.push(`잠재 고객(시뮬레이션 규모 ${m.regions.scale}) ${n0(potential)}명 중 나를 모르는 사람 ${n0(latent)}명 (${pct(latent, potential)}). 나를 아는 사람만 한 명씩 움직이고, 나머지는 집단으로 경쟁 상품을 삽니다.`, "");
L.push(table(["단계", "인원"], FUNNEL_ORDER.map((st) => [funnelName.get(st) ?? st, n0(r.customers.filter((x) => x.stage === st).length)])), "");
L.push(table(["페르소나", "관심 이상", "구매 경험", "단골", "이탈", "1인 매출", "합계 매출"], c.personas.map((pp, pi) => {
  const cs = r.customers.filter((x) => x.personaIndex === pi);
  const sp = cs.reduce((a, x) => a + x.spend, 0);
  return [pp.name, n0(cs.length), n0(cs.filter((x) => x.orders > 0).length), n0(cs.filter((x) => x.stage === "repeat" || x.stage === "advocate").length),
    n0(cs.filter((x) => x.stage === "churned").length), cs.length ? won(sp / cs.length) : "–", man(sp)];
})), "");
const acq: Record<string, number> = {}, firsts: Record<string, number> = {};
for (const d of ds) {
  for (const [k, v] of Object.entries(d.newCustomers)) acq[k] = (acq[k] ?? 0) + v;
  for (const [k, v] of Object.entries(d.firstOrders)) firsts[k] = (firsts[k] ?? 0) + v;
}
L.push(table(["획득 경로", "비용", "관심 고객", "첫 구매", "고객이 만든 매출", "매출 ÷ 비용"], Object.keys({ ...acq, ...r.spendByChannel }).map((k) => {
  const sp = r.spendByChannel[k] ?? 0, rv = r.revenueByChannel[k] ?? 0;
  return [chName.get(k) ?? k, man(sp), n0(acq[k] ?? 0), n0(firsts[k] ?? 0), man(rv), sp ? `${((rv / sp) * 100).toFixed(0)}%` : "–"];
})), "");

// 3-6 이벤트와 선물
L.push("### 3-6. 시즌 이벤트와 선물", "");
const evDays = new Map<string, DayRecord[]>();
for (const d of ds) for (const e of d.events) evDays.set(e, [...(evDays.get(e) ?? []), d]);
L.push(table(["이벤트", "날 수", "온라인 매출", "온라인 단위", "선물 세트", "선물 목적 구매(아는 고객, 온라인)", "그중 경쟁 선물 세트"], [...evDays].map(([e, x]) => [
  evName.get(e) ?? e, x.length, man(sum(x, (d) => d.revenue.online)), n0(sum(x, (d) => d.units.online)), n0(sum(x, (d) => d.gift.sets)),
  n0(sum(x, (d) => d.gift.occasions)), n0(sum(x, (d) => d.gift.rivalSets)),
])), "");
const g = (f: (d: DayRecord) => number) => n0(sum(ds, f));
if (p.giftSets.length) {
  L.push(table(["선물 세트", "값"], [
    ["온라인 세트 / 매출", `${g((d) => d.gift.sets)} / ${man(sum(ds, (d) => d.gift.revenue))}`],
    ["명절 예약 (받음 / 보냄 / 취소)", `${g((d) => d.gift.preorders)} / ${g((d) => d.gift.preorderShipped)} / ${g((d) => d.gift.cancelled)}`],
    ["납품 (발주 / 납품 / 반품 / 못 채움)", `${g((d) => d.gift.retailOrdered)} / ${g((d) => d.gift.retailDelivered)} / ${g((d) => d.gift.retailReturned)} / ${g((d) => d.gift.retailShort)} · ${man(sum(ds, (d) => d.gift.retailRevenue))}`],
    ["기업 (주문 / 거절 / 세트)", `${g((d) => d.gift.corpOrders)} / ${g((d) => d.gift.corpDeclined)} / ${g((d) => d.gift.corpSets)} · ${man(sum(ds, (d) => d.gift.corpRevenue))}`],
    ["바이어 상담 (번 / 통과 / 비용)", `${g((d) => d.gift.meetings)} / ${g((d) => d.gift.meetingsWon)} / ${man(sum(ds, (d) => d.gift.meetingCost))}`],
    ["선물 상자 (인쇄 / 남음)", `${g((d) => d.gift.boxesOrdered)} / ${n0(ds.at(-1)!.gift.boxStock)}`],
  ]), "");
  const weak = new Map<string, number>();
  for (const d of ds) for (const x of d.meetingLog) if (!x.won) weak.set(x.weakest, (weak.get(x.weakest) ?? 0) + 1);
  if (weak.size) L.push(`상담에서 떨어진 이유 (가장 아쉬운 항목): ${[...weak].map(([k, v]) => `${k} ${v}번`).join(", ")}`, "");
}

// 3-7 경쟁
L.push("### 3-7. 경쟁 판매자", "");
const QI = c.factors.findIndex((f) => f.id === "quality");
const rule = c.farms.giftSetRule;
const byType = new Map<string, { n: number; units: number; online: number; rev: number; gift: number; giftSellers: number; q: number[]; yrs: number[]; out: number }>();
const farmById = new Map(r.farms.map((f) => [f.id, f]));
for (const x of r.npc) {
  const v = byType.get(x.typeId) ?? { n: 0, units: 0, online: 0, rev: 0, gift: 0, giftSellers: 0, q: [], yrs: [], out: 0 };
  v.out += x.soldOutDays;
  v.n++; v.units += x.units; v.online += x.onlineUnits; v.rev += x.revenue; v.gift += x.giftSets; if (x.giftSets > 0) v.giftSellers++;
  const f = farmById.get(x.id);
  if (f?.seller && QI >= 0) v.q.push(f.seller.attributes[QI]!);
  if (f?.yearsSelling !== undefined) v.yrs.push(f.yearsSelling);
  byType.set(x.typeId, v);
}
const avg = (a: number[]) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length) : NaN);
const onl = (y: number) => r.farms.filter((f) => onlineActive(f, y)).length;
L.push(`온라인 판매 농가: 1년 차 ${onl(1)}곳 (${pct(onl(1), r.farms.length)}) → ${Math.ceil(years)}년 차 ${onl(Math.ceil(years))}곳 (${pct(onl(Math.ceil(years)), r.farms.length)}). 아래 "수"는 온라인을 할 수 있는 성향의 농가 전부입니다.`, "");
L.push(`전국 농가 ${n0(r.farms.length)}곳 (실제의 ${c.farms.scale}). 온라인 판매 농가와 유통업체만 내 고객과 경쟁합니다.${rule ? ` 선물 세트 자격: 직거래 업력 ${rule.minYearsSelling}년 이상 · 품질 ${rule.minQuality} 이상.` : ""}`, "");
L.push(table(["판매자 종류", "수", "평균 품질", "평균 업력(년)", "판매 단위", "그중 온라인", "매출", "선물 세트 판 곳", "선물 세트", "품절(상품·일)"], [...byType].sort((a, b) => b[1].online - a[1].online).map(([k, v]) => [
  typeName(k), v.n, Number.isNaN(avg(v.q)) ? "–" : avg(v.q).toFixed(2), Number.isNaN(avg(v.yrs)) ? "–" : avg(v.yrs).toFixed(1),
  n0(v.units), n0(v.online), man(v.rev), v.giftSellers || "–", v.gift ? n0(v.gift) : "–", n0(v.out),
])), "");
const myOnline = sum(ds, (d) => d.units.online);
const totOnline = myOnline + r.npc.reduce((a, x) => a + x.onlineUnits, 0);
L.push(`온라인 소비자 판매 중 내 몫: ${pct(myOnline, totOnline)} (${n0(myOnline)} / ${n0(totOnline)}). 잠재 고객 수요 중 사지 않음(마음에 드는 상품 없음) ${n0(r.npcNoBuy)}단위 · 재고가 모자라 못 삼 ${n0(r.npcShort)}단위`, "");

// 3-8 노동·저장·개발·지원
L.push("### 3-8. 노동 · 저장 · 개발 · 지원사업", "");
L.push(table(["항목", "값"], [
  ["노동 (필요 = 가족 + 계절 + 일용 + 못 함)", `${n0(sum(ds, (d) => d.labor.required))} = ${n0(sum(ds, (d) => d.labor.family))} + ${n0(sum(ds, (d) => d.labor.seasonal))} + ${n0(sum(ds, (d) => d.labor.day))} + ${n0(sum(ds, (d) => d.labor.shortage))} 시간`],
  ["놓친 수확", `${g((d) => d.units.unharvested)}단위`],
  ["저장 (넣음 / 저장고에서 판매 / 제철 뒤 판매)", `${g((d) => d.storage.placed)} / ${g((d) => d.storage.soldFromStorage)} / ${g((d) => d.storage.offSeasonUnits)}`],
  ["시세가 낮아 미룬 물량", `${g((d) => d.pricing.heldUnits)}단위`],
  ["개발 투자 (현금)", man(sum(ds, (d) => d.development.investment))],
  ["브랜드 신뢰", `${ds[0]!.pricing.brandEquity.toFixed(2)} → ${ds.at(-1)!.pricing.brandEquity.toFixed(2)}`],
  ["평점", `${(r.playerRating * 5).toFixed(2)} / 5`],
  ["온라인 도착 (주문 / 지연 / 파손 / 상함)", `${g((d) => d.arrival.orders)} / ${g((d) => d.arrival.delayed)} / ${g((d) => d.arrival.damaged)} / ${g((d) => d.arrival.spoiled)}`],
]), "");
L.push(table(["지원사업", "신청", "결과", "사유"], r.applications.map((a) => [m.support.find((x) => x.id === a.programId)?.name ?? a.programId, `${a.month}개월차`, { selected: "선정", rejected: "탈락", ineligible: "자격 없음" }[a.result], a.reason ?? ""])), "");
const dev = ds.flatMap((d) => [...d.development.started.map((x) => `${x} 시작 ${Math.floor(d.day / dpm) + 1}개월차`), ...d.development.finished.map((x) => `${x} 끝 ${Math.floor(d.day / dpm) + 1}개월차`)]);
if (dev.length) L.push(`개발 일정: ${dev.join(" · ")}`, "");

// ── 4. 규모 ──
L.push("## 4. 규모에 대해", "");
L.push(`- 경쟁 농가와 잠재 고객은 실제의 ${c.farms.scale} (농가 ${n0(r.farms.length)}곳, 인구 ${n0(potential)}명)으로 줄였고, 내 농장만 실제 크기입니다.`);
L.push("- 수요와 경쟁자를 같은 비율로 줄였으므로 판매자 한 곳이 받는 평균 수요는 실제와 비슷합니다. 대신 작물마다 경쟁 농가 수가 적어(수십 곳) 시드에 따라 경쟁 구성이 크게 달라집니다.", "");

const outDir = join(ROOT, "docs/reports");
mkdirSync(outDir, { recursive: true });
const file = join(outDir, `${now.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}_${scnName}.md`);
writeFileSync(file, L.join("\n") + "\n");
console.log(`보고서: ${relative(ROOT, file)}`);
