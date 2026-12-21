import { join } from "node:path";
import { loadContent, loadScenario } from "../src/content/load.ts";
import { validateContent } from "../src/content/validate.ts";
import { simulate } from "../src/sim/simulation.ts";
import { CONTENT, arg } from "./paths.ts";

const c = loadContent(arg("content") ?? CONTENT);
const s = loadScenario(arg("scenario") ?? join(CONTENT, "scenarios/default.json"));
if (arg("customers")) s.customers = Number(arg("customers"));
if (arg("seed")) s.seed = Number(arg("seed"));
const errors = validateContent(c, s).filter((i) => i.level === "error");
if (errors.length) { for (const e of errors) console.error("✗", e.msg); process.exit(1); }

const r = simulate(c, s);
const won = (n: number) => `${Math.round(n).toLocaleString()}원`;
const pct = (a: number, b: number) => (b ? ((a / b) * 100).toFixed(1) : "0.0") + "%";
const p = r.player;

console.log(`\n=== 시뮬레이션: 고객 ${r.customers}명 · ${r.days}일 (${(r.days / c.calendar.daysPerMonth).toFixed(0)}개월) · ${r.elapsedMs.toFixed(0)}ms ===\n`);
console.log("[플레이어 손익]");
console.table({
  "생산량(단위)": p.produced, "온라인 판매": p.onlineUnits, "로컬 매장 도매": p.localUnits, "폐기": p.spoiledUnits,
  "온라인 매출": won(p.onlineRevenue), "로컬 매출": won(p.localRevenue),
  "생산 비용": won(p.productionCost), "수수료": won(p.platformFees), "포장비": won(p.packaging),
  "택배비": won(p.shipping), "광고비": won(p.ads), "순이익": won(p.profit),
});
console.log("[고객 지표]");
console.table({
  "신규 고객": p.newCustomers, "재구매 주문": p.repeatOrders,
  "재구매 비율": pct(p.repeatOrders, p.onlineUnits),
  "고객 획득 비용(CAC)": p.newCustomers ? won(p.ads / p.newCustomers) : "-",
  "팔로워": p.followers, "평점(0~1)": p.rating.toFixed(3),
});

const totalOnline = r.sellers.reduce((a, b) => a + b.units, 0);
const byType = new Map<string, { units: number; revenue: number }>();
for (const x of r.sellers) {
  const t = byType.get(x.typeId) ?? { units: 0, revenue: 0 };
  t.units += x.units; t.revenue += x.revenue; byType.set(x.typeId, t);
}
console.log("[판매자 유형별 점유율 (고객 대상 판매)]");
console.table(Object.fromEntries([...byType].sort((a, b) => b[1].units - a[1].units).map(([k, v]) => [k, { 판매: v.units, 점유율: pct(v.units, totalOnline), 매출: won(v.revenue) }])));

console.log("[페르소나별 구매]");
console.table(Object.fromEntries(Object.values(r.byPersona).map((v) => [v.name, { 고객수: v.customers, 주문: v.orders, "플레이어 주문": v.playerOrders, "플레이어 비중": pct(v.playerOrders, v.orders), "1인당 지출": won(v.spend / Math.max(1, v.customers)) }])));

console.log("[작물별 판매]");
console.table(Object.fromEntries(Object.values(r.byCrop).filter((v) => v.totalUnits).map((v) => [v.name, { 전체: v.totalUnits, 플레이어: v.playerUnits, 비중: pct(v.playerUnits, v.totalUnits) }])));

console.log("[구매 포기 (마음에 드는 상품 없음)]", r.unmetByCategory);
console.log("[월별 플레이어 매출]", p.monthlyRevenue.map((v, i) => `${i + 1}월 ${Math.round(v / 1000)}k`).join(" · "));
