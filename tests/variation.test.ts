import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { simulate } from "../src/sim/simulation.ts";
import { bounds, resolvePath } from "../src/sim/variation.ts";

const DIR = join(import.meta.dirname, "..", "content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const run = (seed: number) => simulate(c, m, { ...loadScenario(join(DIR, "scenarios", "orchard.json")), years: 3, seed }).days;
const draws = (ds: ReturnType<typeof run>) => ds.filter((d) => d.variation).map((d) => d.variation!);

describe("요인 값 변동 (content/variation.json)", () => {
  const ds = run(7);
  const ys = draws(ds);

  it("해마다 한 번, 범위 안에서 뽑는다", () => {
    expect(ys.length).toBe(3);
    for (const v of c.variation) for (const s of resolvePath({ c, m }, v.path)) {
      const [lo, hi] = bounds(v, s.obj[s.key] as number);
      for (const y of ys) {
        expect(y[s.label]).toBeGreaterThanOrEqual(lo - 1e-9);
        expect(y[s.label]).toBeLessThanOrEqual(hi + 1e-9);
      }
    }
  });

  it("해마다 값이 다르고, 같은 시드면 같다", () => {
    const k = "c.calendar.events[chuseok].priceLift";
    expect(ys[0]![k]).not.toBe(ys[1]![k]);
    // 첫날만 돌려도 그해 값은 뽑힘
    const short = (seed: number) => draws(simulate(c, m, { ...loadScenario(join(DIR, "scenarios", "orchard.json")), seed }, { days: 1 }).days);
    expect(short(7)[0]).toEqual(ys[0]);
    expect(short(42)[0]![k]).not.toBe(ys[0]![k]);
  });

  it("원본 데이터는 바뀌지 않는다", () => {
    expect(c.calendar.events.find((e) => e.id === "chuseok")!.priceLift).toBe(0.2);
  });

  it("그해 뽑은 명절 시세가 실제로 쓰인다", () => {
    const ev = c.calendar.events.find((e) => e.id === "chuseok")!;
    const first = ds.find((d) => d.month === ev.month && d.dayOfMonth === ev.days[0])!;
    const fruit = c.crops.find((x) => x.category === "fruit")!.id;
    expect(first.priceLift[fruit]).toBeCloseTo(1 + ys[0]!["c.calendar.events[chuseok].priceLift"]!, 6);
  });
});
