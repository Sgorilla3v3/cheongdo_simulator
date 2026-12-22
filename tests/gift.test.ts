import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateContent } from "../src/content/validate.ts";
import { simulate } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "..", "content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const P = m.pricing;
const proj = (id: string) => P.developmentProjects.find((x) => x.id === id)!;
const scenario = () => ({ ...loadScenario(join(DIR, "scenarios", "orchard-gift.json")), years: 2, seed: 7 });
const plain = () => {
  const s = scenario();
  s.player.projects = []; s.player.giftSets = [];
  return s;
};
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

describe("브랜드·포장 개발 사업", () => {
  const days = simulate(c, m, scenario()).days;

  it("선행 사업이 끝나야 다음 사업을 시작하고, 시작하는 달에 비용을 낸다", () => {
    const started = days.filter((d) => d.development.started.length);
    const finished = days.filter((d) => d.development.finished.length);
    const at = (rs: typeof days, id: string, key: "started" | "finished") => rs.find((d) => d.development[key].includes(id))!.day;
    expect(at(started, "gift_package", "started")).toBeGreaterThanOrEqual(at(finished, "brand_identity", "finished"));
    expect(sum(days, (d) => d.development.investment)).toBe(proj("brand_identity").cost + proj("gift_package").cost);
  });

  it("개발비는 감가상각으로 나눠 경영비에 잡힌다", () => {
    const base = simulate(c, m, plain()).days;
    const dep = (ds: typeof days, y: number) => sum(ds.filter((d) => d.year === ds[0]!.year + y), (d) => d.cost.depreciation);
    const perYear = proj("brand_identity").cost / proj("brand_identity").amortizeYears + proj("gift_package").cost / proj("gift_package").amortizeYears;
    expect(dep(days, 1) - dep(base, 1)).toBeCloseTo(perYear, -2);
  });

  it("고른 브랜드 전략에 필요한 개발 사업은 자동으로 시작하고, 끝나기 전에는 시장가로 판다", () => {
    const s = plain();
    s.player.pricing = { ...s.player.pricing, brand: "gift" };
    const ds = simulate(c, m, s).days;
    expect(new Set(ds.flatMap((d) => d.development.started))).toEqual(new Set(["brand_identity", "gift_package"]));
    expect(ds[0]!.pricing.brand).toBe("market");
    expect(ds.at(-1)!.pricing.brand).toBe("gift");
  });
});

describe("선물 세트", () => {
  const days = simulate(c, m, scenario()).days;
  const giftDays = new Set(c.calendar.events.filter((e) => e.kind === "gift").flatMap((e) => e.days.map((d) => `${e.month}-${d}`)));

  it("선물 포장 개발이 끝난 뒤, 선물 시즌에만 팔린다", () => {
    const ready = days.find((d) => d.development.finished.includes("gift_package"))!.day;
    const sold = days.filter((d) => d.gift.sets > 0);
    expect(sold.length).toBeGreaterThan(0);
    expect(sold.every((d) => d.day >= ready && giftDays.has(`${d.month}-${d.dayOfMonth}`))).toBe(true);
  });

  it("선물 상자는 최소 주문 수량 단위로 인쇄해 두고 쓴다", () => {
    const gs = P.giftSet!;
    const ordered = sum(days, (d) => d.gift.boxesOrdered);
    const sets = sum(days, (d) => d.gift.sets);
    expect(ordered % gs.lotSize).toBe(0);
    expect(ordered - sets).toBe(days.at(-1)!.gift.boxStock);
  });

  it("2년 합계 농업소득은 선물 세트를 하는 쪽이 높다 (개발비 700만 원을 내고도)", () => {
    const base = simulate(c, m, plain()).days;
    const inc = (ds: typeof days, y: number) => sum(ds.filter((d) => d.year === ds[0]!.year + y),
      (d) => Object.values(d.revenue).reduce((a, b) => a + b, 0) - Object.values(d.cost).reduce((a, b) => a + b, 0));
    expect(inc(days, 0) + inc(days, 1)).toBeGreaterThan(inc(base, 0) + inc(base, 1));
  });

  it("없는 작물·개발 사업은 검증 오류", () => {
    const s = scenario();
    s.player.giftSets = [{ crop: "durian", reserveUnits: 0 }];
    s.player.projects = [{ id: "nothing", startMonth: 1 }];
    const errs = validateContent(c, s, m).filter((x) => x.level === "error").map((x) => x.msg).join("\n");
    expect(errs).toContain("durian");
    expect(errs).toContain("nothing");
  });
});
