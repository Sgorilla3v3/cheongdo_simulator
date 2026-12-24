/**
 * 밸런스 기준 점검 (기획자 노트 부록 C "기준" 표). 2년, 시드 42 / 7 / 99.
 * 정보 수준은 차이(연 약 3%)가 시드 사이 흔들림보다 작아 시드 10개로 셈 (DESIGN 10-33).
 *   npm run balance            → 표 출력 (실패가 있으면 종료 코드 1)
 *   npm run balance -- --quick → 정보 수준도 시드 3개로 (빠름, 판정은 참고만)
 */
import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { simulate, type DayRecord } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "..", "content");
const c = loadContent(DIR), m = loadMarketing(DIR);
const YEARS = 2;
const SEEDS = [42, 7, 99];
const INTEL_SEEDS = process.argv.includes("--quick") ? SEEDS : [42, 7, 99, 1, 2, 3, 4, 5, 6, 8];
/** 기준 값 (부록 C) */
const RULE = { incomeRate: [0.3, 0.65], collectorMax: 0.1 };

const sum = (ds: DayRecord[], g: (d: DayRecord) => number) => ds.reduce((a, d) => a + g(d), 0);
const rev = (ds: DayRecord[]) => sum(ds, (d) => Object.values(d.revenue).reduce((a, b) => a + b, 0));
const inc = (ds: DayRecord[]) => rev(ds) - sum(ds, (d) => Object.values(d.cost).reduce((a, b) => a + b, 0) + d.support.interest);
const cache = new Map<string, DayRecord[]>();
const run = (name: string, seed: number, intel?: string) => {
  const key = `${name}|${seed}|${intel ?? ""}`;
  if (!cache.has(key)) {
    const s = { ...loadScenario(join(DIR, "scenarios", `${name}.json`)), years: YEARS, seed };
    if (intel) s.player.pricing = { ...s.player.pricing, intel };
    cache.set(key, simulate(c, m, s).days);
  }
  return cache.get(key)!;
};
const man = (x: number) => Math.round(x / 1e4).toLocaleString("ko-KR");
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const rate = (ds: DayRecord[]) => inc(ds) / rev(ds);

const rows: [string, string, boolean][] = [];
const rates = (n: string) => SEEDS.map((s) => rate(run(n, s)));
const main = [...rates("orchard"), ...rates("orchard-storage")];
const solo = rates("orchard-solo");
rows.push(["소득률 30~65% (대표 농장, 혼자는 0보다 크면 됨)",
  `orchard ${rates("orchard").map(pct).join(" / ")}, 저장 ${rates("orchard-storage").map(pct).join(" / ")} (혼자 ${solo.map(pct).join(" / ")})`,
  main.every((x) => x >= RULE.incomeRate[0]! && x <= RULE.incomeRate[1]!) && solo.every((x) => x > 0)]);
const couple = SEEDS.map((s) => inc(run("orchard", s)) - inc(run("orchard-solo", s)));
rows.push(["부부 ≥ 혼자", `2년 소득 차이 ${couple.map(man).join(" / ")}만`, couple.every((x) => x >= 0)]);
const storage = SEEDS.map((s) => inc(run("orchard-storage", s)) - inc(run("orchard", s)));
rows.push(["저장고 ≥ 없음", `${storage.map(man).join(" / ")}만`, storage.every((x) => x >= 0)]);
const coll = SEEDS.map((s) => { const d = run("orchard-storage", s); return sum(d, (x) => x.units.collector) / Math.max(1, sum(d, (x) => x.units.produced)); });
rows.push(["산지유통인 ≤ 10% (저장고 있음)", coll.map(pct).join(" / "), coll.every((x) => x <= RULE.collectorMax)]);
const diff = INTEL_SEEDS.map((s) => (inc(run("orchard-storage", s, "auction_watch")) - inc(run("orchard-storage", s, "gut"))) / YEARS);
const mu = diff.reduce((a, b) => a + b, 0) / diff.length;
const sd = Math.sqrt(diff.reduce((a, b) => a + (b - mu) ** 2, 0) / Math.max(1, diff.length - 1));
rows.push([`정보 수준: 공판장 시세 확인 − 감 > 0 (저장, 시드 ${INTEL_SEEDS.length}개 평균)`,
  `연 ${man(mu)}만 (시드마다 ${man(sd)}만 흔들림, 평균의 오차 ±${man(sd / Math.sqrt(diff.length))}만, 이긴 시드 ${diff.filter((x) => x > 0).length}/${diff.length})`,
  mu > 0]);

console.log(`| 기준 | 결과 (${YEARS}년, 시드 ${SEEDS.join(" / ")}) | 상태 |\n|---|---|---|`);
for (const [k, v, ok] of rows) console.log(`| ${k} | ${v} | ${ok ? "통과" : "**실패**"} |`);
if (rows.some(([, , ok]) => !ok)) process.exitCode = 1;
