import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadContent } from "../src/content/load.ts";
import { NEUTRAL, satisfaction, surplus, type Listing } from "../src/sim/market.ts";
import { representative } from "../src/sim/customers.ts";

const c = loadContent(join(import.meta.dirname, "..", "content"));
const fi = (id: string) => c.factors.findIndex((f) => f.id === id);
const b = representative(c, c.personas.findIndex((p) => p.id === "gift_buyer"));
const crop = c.crops.find((x) => x.id === "bansi")!;
const listing = (o: { q?: number; pres?: number; packageRef?: number; bonus?: Record<string, number> } = {}): Listing => {
  const a = Float64Array.from(c.factors.map((f) => f.baseline));
  a[fi("quality")] = o.q ?? 0.5;
  a[fi("presentation")] = o.pres ?? 0.3;
  const pb = o.bonus ? Float64Array.from(c.factors.map((f) => o.bonus![f.id] ?? 0)) : undefined;
  return { seller: { customerShippingFee: 0 } as never, crop, channel: "local", categoryIndex: 0, price: 20000, ref: 20000, packageRef: o.packageRef, productBonus: pb, stock: 1, attributes: a };
};
const s = (l: Listing) => surplus(c, b, l, NEUTRAL, -1);

describe("원물과 상품 분리 (요인 scope)", () => {
  it("과일 품질의 가산은 과일 값에만 붙음: 선물 포장 몫이 있어도 품질 차이만큼의 값은 같음", () => {
    const plain = s(listing({ q: 0.8 })) - s(listing({ q: 0.5 }));
    const gift = s(listing({ q: 0.8, packageRef: 12000 })) - s(listing({ q: 0.5, packageRef: 12000 }));
    expect(plain).toBeGreaterThan(0);
    expect(gift).toBeCloseTo(plain, 6);
  });

  it("포장 품격은 포장 몫에만 붙음: 일반 상품(포장 몫 0)에는 영향 없음", () => {
    expect(s(listing({ pres: 0.9 }))).toBeCloseTo(s(listing({ pres: 0.3 })), 6);
    expect(s(listing({ pres: 0.9, packageRef: 12000 }))).toBeGreaterThan(s(listing({ pres: 0.3, packageRef: 12000 })));
  });

  it("브랜드·디자인 가산은 상품 값을 올리지만 받은 과일의 만족도(품질)는 그대로", () => {
    const plain = listing({ q: 0.6 }), branded = listing({ q: 0.6, bonus: { quality: 0.2 } });
    expect(s(branded)).toBeGreaterThan(s(plain));
    expect(satisfaction(branded, 0, fi("quality"), -1)).toBe(satisfaction(plain, 0, fi("quality"), -1));
  });

  it("요인마다 붙는 곳이 정해져 있음 (원물: 품질·신선도·원산지, 포장: 포장 품격, 상품 전체: 평점)", () => {
    const scope = Object.fromEntries(c.factors.map((f) => [f.id, f.scope]));
    expect(scope).toMatchObject({ quality: "raw", freshness: "raw", origin: "raw", presentation: "package", rating: "listing" });
  });
});
