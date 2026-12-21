import { loadContent, loadMarketing } from "../src/content/load.ts";
import { validateMarketing } from "../src/content/validate.ts";
import { createLatentPool, regionEfficiency, runCampaign } from "../src/sim/acquisition.ts";
import { Rng } from "../src/sim/rng.ts";
import { CONTENT, arg } from "./paths.ts";

const c = loadContent(CONTENT);
const m = loadMarketing(CONTENT);
const errors = validateMarketing(c, m).filter((i) => i.level === "error");
if (errors.length) { for (const e of errors) console.error("✗", e.msg); process.exit(1); }

const budget = Number(arg("budget") ?? 1_000_000);
const trials = Number(arg("trials") ?? 200);
const focus = arg("channel") ?? "instagram_ads";
const won = (n: number) => `${Math.round(n).toLocaleString()}원`;

// 1) 지역별 잠재 고객
const pool0 = createLatentPool(c, m);
const sumRow = (row: number[]) => row.reduce((a, b) => a + b, 0);
console.log(`\n=== ${m.regions.year}년 인구 × ${m.regions.scale} = 지역별 잠재 고객 (청도 기준 거리) ===`);
console.table(Object.fromEntries(pool0.regions.map((r, i) => [r.name, {
  "인구(명)": r.population.toLocaleString(), "잠재 고객": sumRow(pool0.potential[i]!), "거리(km)": r.distanceKm,
  "배송일": r.deliveryDays,
  "SNS 광고 효율": regionEfficiency(m, m.ads.channels.find((x) => x.id === "instagram_ads")!, r).toFixed(2),
  "시식 행사 효율": regionEfficiency(m, m.ads.channels.find((x) => x.id === "tasting_event")!, r).toFixed(2),
}])));
console.log(`잠재 고객 합계: ${pool0.potential.reduce((s, row) => s + sumRow(row), 0).toLocaleString()}명`);

// 2) 사업 단계 × 채널: 같은 예산으로 여러 번 돌린 평균과 범위
function trial(channel: string, stageId: string) {
  const stage = m.stages.find((s) => s.id === stageId)!;
  const xs: number[] = [];
  let reached = 0, interested = 0, spend = 0, allowed = true;
  for (let t = 0; t < trials; t++) {
    const r = runCampaign(c, m, createLatentPool(c, m), channel, budget, stage, new Rng(1000 + t));
    allowed = r.allowed; spend = r.spend; reached += r.reached; interested += r.interested; xs.push(r.customers);
  }
  xs.sort((a, b) => a - b);
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return { allowed, spend, reached: reached / trials, interested: interested / trials, mean, p10: xs[Math.floor(trials * 0.1)]!, p90: xs[Math.floor(trials * 0.9)]! };
}

for (const st of m.stages) {
  console.log(`\n=== 사업 단계: ${st.name} (신뢰 배수 ${st.trustMultiplier}) · 예산 ${won(budget)} · ${trials}회 평균 ===`);
  const rows: Record<string, unknown> = {};
  for (const ch of m.ads.channels) {
    const r = trial(ch.id, st.id);
    if (!r.allowed) continue;
    rows[`${ch.name} (${ch.realWorld})`] = {
      비용: won(r.spend), 인지: Math.round(r.reached), 관심: Math.round(r.interested),
      "첫 구매(평균)": r.mean.toFixed(1), "범위(10~90%)": `${r.p10}~${r.p90}`,
      CAC: r.mean ? won(r.spend / r.mean) : "-",
    };
  }
  console.table(rows);
}

// 3) 한 채널의 지역·페르소나별 결과 (한 번 실행)
const top = m.stages[m.stages.length - 1]!;
const one = runCampaign(c, m, createLatentPool(c, m), focus, budget, top, new Rng(7));
const byRegion = new Map<string, { 인지: number; 관심: number; 구매: number }>();
const byPersona = new Map<string, { 인지: number; 관심: number; 구매: number }>();
for (const cell of one.cells) {
  for (const [map, key] of [[byRegion, cell.region], [byPersona, cell.persona]] as const) {
    const v = map.get(key) ?? { 인지: 0, 관심: 0, 구매: 0 };
    v.인지 += cell.reached; v.관심 += cell.interested; v.구매 += cell.customers; map.set(key, v);
  }
}
const regionName = new Map(m.regions.regions.map((r) => [r.id, r.name]));
const personaName = new Map(c.personas.map((p) => [p.id, p.name]));
console.log(`\n=== ${focus} 1회 실행 (${top.name} 단계): 지역별 ===`);
console.table(Object.fromEntries([...byRegion].map(([k, v]) => [regionName.get(k), v])));
console.log(`=== ${focus} 1회 실행: 페르소나별 ===`);
console.table(Object.fromEntries([...byPersona].map(([k, v]) => [personaName.get(k), v])));
