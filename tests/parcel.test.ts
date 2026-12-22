import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { chooseMethod, parcelQuote, volumeBase } from "../src/sim/parcel.ts";
import { simulate } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "..", "content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const p = c.economy.parcel!;
const crop = (id: string) => c.crops.find((x) => x.id === id)!;
const method = (id: string) => p.methods.find((x) => x.id === id)!;

describe("택배비·포장비 계산", () => {
  it("전월 물량이 많을수록 계약 단가가 내려간다", () => {
    expect(volumeBase(p, 0)).toBeGreaterThan(volumeBase(p, 50));
    expect(volumeBase(p, 50)).toBeGreaterThan(volumeBase(p, 200));
    expect(volumeBase(p, 200)).toBeGreaterThan(volumeBase(p, 600));
  });

  it("무겁거나 큰 상자는 위 등급 할증이 붙는다", () => {
    const rice = parcelQuote(p, crop("rice"), method("basic"), 0, 0); // 10kg
    const berry = parcelQuote(p, crop("strawberry"), method("basic"), 0, 0); // 1kg
    expect(rice.tier.id).not.toBe("small");
    expect(rice.shipping).toBeGreaterThan(berry.shipping);
    expect(rice.packaging).toBeGreaterThan(berry.packaging);
  });

  it("보냉 포장은 비싸지만 배송 노화·파손이 줄고, 제주는 추가 운임이 붙는다", () => {
    const basic = parcelQuote(p, crop("peach"), method("basic"), 0, 0);
    const cold = parcelQuote(p, crop("peach"), method("cold"), 0, 0);
    expect(cold.packaging).toBeGreaterThan(basic.packaging);
    expect(cold.method.transitAging).toBeLessThan(basic.method.transitAging);
    expect(cold.method.damageMultiplier).toBeLessThan(basic.method.damageMultiplier);
    const jeju = m.regions.regions.find((r) => r.id === "jeju")!;
    expect(parcelQuote(p, crop("peach"), method("basic"), 0, jeju.extraShipping).shipping).toBe(basic.shipping + jeju.extraShipping);
  });

  it("auto 포장은 더운 달의 무른 작물만 보냉으로 보낸다", () => {
    expect(chooseMethod(p, c.calendar, crop("peach"), 8, "auto").id).toBe("cold");
    expect(chooseMethod(p, c.calendar, crop("strawberry"), 1, "auto").id).toBe("basic");
    expect(chooseMethod(p, c.calendar, crop("garlic"), 7, "auto").id).toBe("basic");
  });

  it("여름에 보냉 포장을 쓰면 상해서 도착하는 상자가 줄어든다", () => {
    // 사고는 무작위라 상자 수가 적으면 흔들림: 세 시드를 합쳐 비교
    const run = (packing: string) => [42, 7, 99].flatMap((seed) => {
      const s = { ...loadScenario(join(DIR, "scenarios", "orchard.json")), years: 1, seed };
      s.player.sales.parcelPacking = packing;
      return simulate(c, m, s).days.filter((d) => [6, 7, 8].includes(d.month));
    });
    const bad = (ds: ReturnType<typeof run>) => ds.reduce((a, d) => a + d.arrival.spoiled + d.arrival.damaged, 0);
    expect(bad(run("cold"))).toBeLessThan(bad(run("basic")));
  });
});

describe("온라인 상품 무게 선택", () => {
  const run = (pk?: number) => {
    const s = { ...loadScenario(join(DIR, "scenarios", "orchard.json")), years: 2, seed: 7 };
    s.player.sales.onlinePackKg = pk ? { bansi: pk } : {};
    return simulate(c, m, s).days.filter((d) => [10, 11].includes(d.month));
  };
  const base = run(), small = run(4.5);
  const total = (ds: typeof base, f: (d: (typeof base)[number]) => number) => ds.reduce((a, d) => a + f(d), 0);

  it("반시를 4.5kg으로 담으면 포장 후 5kg 이하라 소형 운임을 받는다", () => {
    expect(parcelQuote(p, crop("bansi"), method("basic"), 0, 0).tier.id).toBe("medium");
    expect(parcelQuote(p, crop("bansi"), method("basic"), 0, 0, 4.5).tier.id).toBe("small");
    expect(total(small, (d) => d.parcel.tiers.medium ?? 0)).toBeLessThan(total(base, (d) => d.parcel.tiers.medium ?? 0));
  });

  it("나눠 담으면 수확 단위보다 상자가 많이 나가고, 남은 양은 거의 버리지 않는다", () => {
    const boxes = total(small, (d) => d.parcel.boxes), units = total(small, (d) => d.units.online);
    expect(boxes).toBeGreaterThan(units);
    expect(total(small, (d) => d.parcel.trimKg)).toBeLessThan(10);
  });
});
