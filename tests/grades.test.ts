import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { dailyGradeFactor, expectedMix, gradeShares, mixFactor, splitByGrade } from "../src/sim/grades.ts";
import { Inventory } from "../src/sim/inventory.ts";
import { Rng } from "../src/sim/rng.ts";
import { simulate } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "../content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const peach = m.grades.crops["peach"]!;

describe("크기 등급 (품질 Q1)", () => {
  it("크기 점수 0이면 자료의 등급 구성 그대로, 값 배수 평균 1", () => {
    const s = gradeShares(peach, 0);
    s.forEach((x, i) => expect(x).toBeCloseTo(peach.grades[i]!.share, 6));
    expect(mixFactor(peach, 0)).toBeCloseTo(1, 1);
  });
  it("크기 점수가 크면 큰 등급이 늘고 값 배수가 오름", () => {
    expect(gradeShares(peach, 1)[0]!).toBeGreaterThan(peach.grades[0]!.share);
    expect(mixFactor(peach, 1)).toBeGreaterThan(mixFactor(peach, 0));
    expect(mixFactor(peach, -1)).toBeLessThan(mixFactor(peach, 0));
  });
  it("하루 등급 배수의 평균은 1 (기대값으로 나눔), 등급표 없는 작물은 늘 1", () => {
    const rng = new Rng(1);
    let sum = 0;
    for (let i = 0; i < 20000; i++) sum += dailyGradeFactor(m.grades, "peach", rng);
    expect(sum / 20000).toBeCloseTo(1, 2);
    expect(expectedMix(peach, m.grades.dailyScoreSd)).toBeGreaterThan(0.9);
    expect(dailyGradeFactor(m.grades, "jujube", rng)).toBe(1);
  });
  it("창고 묶음이 등급 배수를 꺼낼 때까지 들고 다님", () => {
    const inv = new Inventory(c.calendar, new Map(c.crops.map((x) => [x.id, x])));
    inv.add("peach", 5, 0, false, false, 1.2);
    const parts = inv.take("peach", 5, 0);
    expect(parts.reduce((a, p) => a + p.qty, 0)).toBe(5);
    for (const p of parts) expect(p.grade).toBe(1.2);
  });
  it("복숭아 공판장 출하 묶음의 등급 배수 퍼짐이 청도농협 자료(10% ~ 90%: 0.75 ~ 1.22)와 비슷", () => {
    const s = loadScenario(join(DIR, "scenarios/orchard.json"));
    s.years = 1;
    const g = simulate(c, m, s).days.flatMap((d) => d.auctionSales.filter((a) => a.crop === "peach").map((a) => a.grade)).sort((a, b) => a - b);
    expect(g.length).toBeGreaterThan(30);
    expect(g[Math.floor(g.length * 0.1)]!).toBeGreaterThan(0.7);
    expect(g[Math.floor(g.length * 0.1)]!).toBeLessThan(0.9);
    expect(g[Math.floor(g.length * 0.9)]!).toBeGreaterThan(1.1);
    expect(g[Math.floor(g.length * 0.9)]!).toBeLessThan(1.3);
  }, 60000);
});

describe("선별 (품질 Q3)", () => {
  const cropsMap = new Map(c.crops.map((x) => [x.id, x]));
  it("수확을 등급별로 나누면 수량 합이 같고 비중대로 나뉨", () => {
    const lots = splitByGrade(m.grades, "peach", 100, 0);
    expect(lots.reduce((a, x) => a + x.qty, 0)).toBe(100);
    expect(lots[1]!.qty).toBeGreaterThan(lots[3]!.qty);
    expect(lots[0]!.factor).toBeGreaterThan(lots[3]!.factor);
  });
  it("내건 등급 상품은 그 등급 이상 중 가장 작은 것부터, 공판장은 온라인 몫을 남기고 큰 것부터, 마트는 작은 것부터", () => {
    const inv = new Inventory(c.calendar, cropsMap);
    inv.add("peach", 3, 0, false, false, 1.4);
    inv.add("peach", 3, 0, false, false, 1.1);
    inv.add("peach", 3, 0, false, false, 0.6);
    expect(inv.gradeCovering("peach", 2)).toBe(1.4);
    expect(inv.gradeCovering("peach", 5)).toBe(1.1);
    expect(inv.take("peach", 1, 0, true, 1.0)[0]!.grade).toBe(1.1);
    const au = inv.take("peach", 2, 0, false, { skipTop: 3 });
    expect(au.reduce((a, p) => a + p.qty, 0)).toBe(2);
    for (const p of au) expect(p.grade).toBe(1.1);
    expect(inv.take("peach", 1, 0, false, "low")[0]!.grade).toBe(0.6);
  });
  it("선별하면 온라인 고객이 보여 준 등급 이상을 받아 감점이 줄고, 공판장 값은 큰 과일 웃돈을 받음", () => {
    const run = (sort: boolean) => {
      const s = loadScenario(join(DIR, "scenarios/orchard.json"));
      s.years = 1; s.player.sales.sortGrades = sort;
      const ds = simulate(c, m, s).days;
      const q = ds.reduce((a, d) => ({ n: a.n + d.quality.onlineOrders, gap: a.gap + d.quality.shortfallSum, sorted: a.sorted + d.quality.sortedUnits }), { n: 0, gap: 0, sorted: 0 });
      return { ...q, gapPer: q.gap / Math.max(1, q.n) };
    };
    const off = run(false), on = run(true);
    expect(off.sorted).toBe(0);
    expect(on.sorted).toBeGreaterThan(0);
    expect(on.gapPer).toBeLessThan(off.gapPer);
  }, 120000);
});
