import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateContent } from "../src/content/validate.ts";
import { simulate } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "..", "content");
// 규칙(순서·비용·기간)을 확인하는 테스트라 요인 변동을 끄고 평균값으로 돌림 (변동은 variation.test.ts)
const c = { ...loadContent(DIR), variation: [] };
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
    // 준비물(업체 소개서 등)은 제작 방식의 비용
    const cost = (id: string) => { const pj = proj(id); return pj.tiers ? pj.tiers[pj.defaultTier!]!.cost : pj.cost; };
    const ids = new Set(days.flatMap((d) => d.development.started));
    expect(ids.has("brand_identity") && ids.has("gift_package")).toBe(true);
    expect(sum(days, (d) => d.development.investment)).toBe([...ids].reduce((a, id) => a + cost(id), 0));
  });

  it("개발비는 감가상각으로 나눠 경영비에 잡힌다", () => {
    const base = simulate(c, m, plain()).days;
    const dep = (ds: typeof days, y: number) => sum(ds.filter((d) => d.year === ds[0]!.year + y), (d) => d.cost.depreciation);
    const cost = (id: string) => { const pj = proj(id); return pj.tiers ? pj.tiers[pj.defaultTier!]!.cost : pj.cost; };
    const perYear = [...new Set(days.flatMap((d) => d.development.started))].reduce((a, id) => a + cost(id) / proj(id).amortizeYears, 0);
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
    expect(ordered - sets - sum(days, (d) => d.gift.retailDelivered) - sum(days, (d) => d.gift.corpSets)).toBe(days.at(-1)!.gift.boxStock);
  });

  it("과일 품질이 대형마트·백화점 기준에 못 미치는 농장은 간이 포장이 고급 포장보다 낫다 (3년, 시드 42·7·99 합계)", () => {
    // 과일 품질 0.65(예시)는 대형마트(0.7)·백화점(0.8) 기준에 못 미쳐 고급 포장의 판로가 닫힘 (DESIGN 10-22)
    const inc = (ds: typeof days) => sum(ds, (d) => Object.values(d.revenue).reduce((a, b) => a + b, 0) - Object.values(d.cost).reduce((a, b) => a + b, 0));
    const total = (name: string, quality: number) => {
      let a = 0;
      for (const seed of [42, 7, 99]) {
        const s = { ...loadScenario(join(DIR, "scenarios", `${name}.json`)), seed, years: 3 };
        s.player.attributes.quality = quality;
        a += inc(simulate(c, m, s).days);
      }
      return a;
    };
    // 품질이 기준을 넘는 농장(0.8 ~ 0.9)에서 고급 vs 간이는 상담 비용(백화점 출장·샘플, 기업 견적 샘플)에 따라 갈림 (DESIGN 10-23)
    expect(total("orchard-gift-basic", 0.65)).toBeGreaterThan(total("orchard-gift", 0.65));
  }, 120_000);

  it("선물 목적 구매는 선물 세트끼리 비교: 경쟁 농가 선물 세트도 팔리고, 없애면 선물 구매가 줄어듦 (내 것을 못 보는 고객이 사던 몫, DESIGN 10-30)", () => {
    const occ = (ds: typeof days) => [sum(ds, (d) => d.gift.occasions), sum(ds, (d) => d.gift.rivalSets), sum(ds, (d) => d.gift.sets)] as const;
    // 자격 기준을 낮춰 경쟁 선물 세트가 확실히 나오게 함 (과수만인 시나리오에서는 시드에 따라 0일 수 있음)
    const open = structuredClone(c);
    open.farms.giftSetRule = { minYearsSelling: 0, minQuality: 0, verified: false };
    const [o, rival, mine] = occ(simulate(open, m, scenario()).days);
    expect(o).toBeGreaterThan(0);
    expect(rival).toBeGreaterThan(0);
    expect(rival).toBeLessThan(o);
    const cc = structuredClone(open);
    for (const fp of cc.farmerPersonas) if (fp.online?.giftSet) fp.online.giftSet.offerShare = 0;
    const [o0, rival0] = occ(simulate(cc, m, scenario()).days);
    expect(rival0).toBe(0);
    expect(o0).toBeLessThan(o);
    expect(mine).toBeGreaterThan(0);
  }, 120_000);

  it("경쟁 농가는 업력·품질 자격을 넘어야 선물 세트를 냄 (기준을 아무도 못 넘으면 경쟁 선물 세트 0)", () => {
    const cc = structuredClone(c);
    cc.farms.giftSetRule = { minYearsSelling: 100, minQuality: 0.7, verified: false };
    const ds = simulate(cc, m, scenario()).days;
    expect(sum(ds, (d) => d.gift.rivalSets)).toBe(0);
  }, 120_000);

  it("없는 작물·개발 사업은 검증 오류", () => {
    const s = scenario();
    s.player.giftSets = [{ crop: "durian", reserveUnits: 0, preorder: false }];
    s.player.projects = [{ id: "nothing", startMonth: 1 }];
    const errs = validateContent(c, s, m).filter((x) => x.level === "error").map((x) => x.msg).join("\n");
    expect(errs).toContain("durian");
    expect(errs).toContain("nothing");
  });
});

describe("명절 예약 판매", () => {
  const withPre = () => {
    const s = { ...scenario(), years: 3 };
    s.player.giftSets = s.player.giftSets.map((g) => ({ ...g, preorder: true }));
    return s;
  };
  const days = simulate(c, m, withPre()).days;
  const pre = P.giftSet!.preorder!;
  const shipDays = new Set(c.calendar.events.filter((e) => e.kind === "gift").map((e) => `${e.month}-${e.days[0]}`));

  it("예약은 출하일 전에 받고, 출하일(선물 시즌 첫날)에 한꺼번에 보낸다", () => {
    const booked = days.filter((d) => d.gift.preorders > 0);
    const shipped = days.filter((d) => d.gift.preorderShipped > 0);
    expect(booked.length).toBeGreaterThan(0);
    expect(shipped.every((d) => shipDays.has(`${d.month}-${d.dayOfMonth}`))).toBe(true);
  });

  it("받은 예약은 보내거나 취소하고, 남는 것은 시뮬레이션 끝 뒤에 출하할 예약뿐이다", () => {
    const sum3 = (f: (d: (typeof days)[number]) => number) => days.reduce((a, d) => a + f(d), 0);
    const lastWindow = days.filter((d) => d.day >= days.length - pre.leadDays);
    const pending = sum3((d) => d.gift.preorders) - sum3((d) => d.gift.preorderShipped) - sum3((d) => d.gift.cancelled);
    expect(pending).toBeGreaterThanOrEqual(0);
    expect(pending).toBeLessThanOrEqual(lastWindow.reduce((a, d) => a + d.gift.preorders, 0));
    expect(sum3((d) => d.gift.cancelled)).toBeLessThan(sum3((d) => d.gift.preorders) * 0.05);
  });

  it("예약을 받으면 겨울 선물 시즌(연말·설) 세트가 늘어난다 (예약분 재고를 출하일까지 묶어 둠)", () => {
    // 반시는 10월에 몰려 수확되어(aT 2024) CA 저장(실제 110일)으로도 설까지는 거의 못 감. 연말 시즌에서 차이가 남
    const base = simulate(c, m, { ...scenario(), years: 3 }).days;
    const winter = (ds: typeof days) => ds.filter((d) => d.month === 12 || d.month === 1).reduce((a, d) => a + d.gift.sets, 0);
    expect(winter(days)).toBeGreaterThan(winter(base));
  }, 120_000);
});

describe("선물 세트 납품 (백화점·마트)", () => {
  const run = (quality: number, buyers: string[]) => {
    const s = scenario();
    s.player.attributes.quality = quality;
    s.player.giftRetail = buyers;
    return simulate(c, m, s).days;
  };
  const sum3 = (ds: ReturnType<typeof run>, f: (d: ReturnType<typeof run>[number]) => number) => ds.reduce((a, d) => a + f(d), 0);

  it("과일 품질이 업체 기준보다 낮으면 발주가 오지 않는다 (백화점 품질 기준, 포장 가산 없음)", () => {
    const dept = c.sellerTypes.find((x) => x.id === "department_store")!.buyer!;
    expect(sum3(run(dept.minQuality - 0.05, ["department_store"]), (d) => d.gift.retailOrdered)).toBe(0);
    expect(sum3(run(dept.minQuality + 0.05, ["department_store"]), (d) => d.gift.retailOrdered)).toBeGreaterThan(0);
  });

  it("포장 품격이 납품 조건보다 낮으면 발주가 오지 않는다 (백화점은 고급 포장만)", () => {
    const mm = structuredClone(m);
    mm.pricing.giftSet!.presentation = mm.pricing.giftSet!.retail.find((r) => r.buyer === "department_store")!.minPresentation - 0.1;
    const s = { ...scenario(), years: 2 };
    s.player.attributes.quality = 0.85; s.player.giftRetail = ["department_store"];
    expect(sum(simulate(c, mm, s).days, (d) => d.gift.retailOrdered)).toBe(0);
  });

  it("선물 시즌 첫날에 납품하고, 반품만큼은 돈을 못 받는다", () => {
    const ds = run(0.85, ["department_store", "big_mart", "local_mart"]);
    const shipDays = new Set(c.calendar.events.filter((e) => e.kind === "gift").map((e) => `${e.month}-${e.days[0]}`));
    const delivered = ds.filter((d) => d.gift.retailDelivered > 0);
    expect(delivered.length).toBeGreaterThan(0);
    expect(delivered.every((d) => shipDays.has(`${d.month}-${d.dayOfMonth}`))).toBe(true);
    const sent = sum3(ds, (d) => d.gift.retailDelivered), ret = sum3(ds, (d) => d.gift.retailReturned);
    expect(ret).toBeGreaterThan(0);
    expect(ret).toBeLessThan(sent * 0.15);
  });

});

describe("기업·단체 선물 주문", () => {
  const s = { ...scenario(), years: 3 };
  s.player.giftCorporate = true;
  const days = simulate(c, m, s).days;
  const shipDays = new Set(c.calendar.events.filter((e) => P.giftSet!.corporate!.events.includes(e.id)).map((e) => `${e.month}-${e.days[0]}`));

  it("주문이 들어오고, 정해진 명절 첫날에만 보낸다", () => {
    expect(days.reduce((a, d) => a + d.gift.corpOrders, 0)).toBeGreaterThan(0);
    const sent = days.filter((d) => d.gift.corpSets > 0);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((d) => shipDays.has(`${d.month}-${d.dayOfMonth}`))).toBe(true);
  });

  it("주문을 안 받으면 기업 주문이 없다", () => {
    const s = { ...scenario(), years: 3 };
    s.player.giftCorporate = false;
    const off = simulate(c, m, s).days;
    expect(off.reduce((a, d) => a + d.gift.corpOrders, 0)).toBe(0);
  });
});

describe("명절 성수기 시세", () => {
  it("명절과 그 전 대목에만 해당 작물 시세가 오른다", () => {
    const ds = simulate(c, m, { ...scenario(), years: 1 }).days;
    const ev = c.calendar.events.find((e) => e.id === "chuseok")!;
    const first = ds.find((d) => d.month === ev.month && d.dayOfMonth === ev.days[0])!.day;
    const fruit = c.crops.find((x) => x.category === "fruit")!.id;
    expect(ds[first]!.priceLift[fruit]).toBeCloseTo(1 + ev.priceLift, 6);
    expect(ds[first - ev.priceLeadDays]!.priceLift[fruit]).toBeCloseTo(1 + ev.priceLift, 6);
    expect(ds[first - ev.priceLeadDays - 1]!.priceLift[fruit]).toBeUndefined();
    expect(ds.filter((d) => d.month === 3).every((d) => Object.keys(d.priceLift).length === 0)).toBe(true);
  });
});

describe("바이어 계정 (content/channels.json)", () => {
  const A = c.channels.account;
  // 납품 계정은 작목이 많을수록 거래가 잦아 신뢰 변화가 잘 보임: 8종 비교 시나리오로 (DESIGN 10-31)
  const base = () => ({ ...loadScenario(join(DIR, "scenarios", "orchard-mixed.json")), years: 2, seed: 7 });

  it("일상 납품: 지난 1년 물량이 많을수록 높은 구간 (단가·판매장려금)", () => {
    const ds = simulate(c, m, base()).days;
    const last = Object.values(ds.at(-1)!.accounts);
    expect(last.length).toBeGreaterThan(0);
    for (const v of last) {
      const tier = [...A.volumeTiers].sort((x, y) => y.share - x.share).find((x) => v.share >= x.share)!;
      expect(v.tier).toBe(tier.name);
    }
    // 판매장려금은 장려금률이 있는 구간에서만, 납품 매출의 최고 장려금률 이하
    const rebate = sum(ds, (d) => d.cost.rebate), retail = sum(ds, (d) => d.revenue.retail);
    expect(rebate).toBeGreaterThan(0);
    expect(rebate).toBeLessThanOrEqual(retail * Math.max(...A.volumeTiers.map((x) => x.rebate)) + 1);
  });

  it("발주를 못 채우면 신뢰가 내려가고, 바닥이면 거래가 중단된다", () => {
    // 신뢰 하락을 크게 하면 거래 중단이 생김
    const harsh = { ...c, channels: { ...c.channels, account: { ...A, short: -1, suspendBelow: 0.45 } } };
    const ds = simulate(harsh, m, base()).days;
    expect(sum(ds, (d) => d.accountSuspended)).toBeGreaterThan(0);
    const susp = ds.find((d) => Object.values(d.accounts).some((v) => v.suspended))!;
    const k = Object.entries(susp.accounts).find(([, v]) => v.suspended)![0];
    const buyer = k.split(":")[1]!;
    // 중단 기간에는 그 업체로 일상 납품이 없음
    const until = susp.day + A.suspendMonths * c.calendar.daysPerMonth - 1;
    expect(ds.filter((d) => d.day > susp.day && d.day < until).flatMap((d) => d.retailSales).some((x) => x.buyer === buyer)).toBe(false);
  });

  it("선물 세트 납품: 브랜드 신뢰가 높을수록 반품이 적다", () => {
    const run = (slope: number) => {
      const cc = { ...c, channels: { ...c.channels, account: { ...A, giftSellThrough: { ...A.giftSellThrough, brandSlope: slope } } } };
      const s = { ...scenario(), years: 3 };
      s.player.attributes.quality = 0.8; // 대형마트·백화점에 납품하는 농장
      const ds = simulate(cc, m, s).days;
      return sum(ds, (d) => d.gift.retailReturned) / Math.max(1, sum(ds, (d) => d.gift.retailDelivered));
    };
    expect(run(A.giftSellThrough.brandSlope)).toBeLessThan(run(0));
  }, 30000);
});

describe("선물 세트 포장 단계", () => {
  const basic = () => ({ ...loadScenario(join(DIR, "scenarios", "orchard-gift-basic.json")), years: 2, seed: 7 });
  const pk = P.giftSet!.packages.basic!;

  it("간이 포장은 포장 개발 없이 첫 명절부터 팔고, 상자는 간이 상자 값으로 셈", () => {
    const ds = simulate(c, m, basic()).days;
    const started = new Set(ds.flatMap((d) => d.development.started));
    expect(started.has("brand_identity") || started.has("gift_package")).toBe(false);
    expect(sum(ds, (d) => d.gift.sets)).toBeGreaterThan(0);
    const used = sum(ds, (d) => d.gift.sets + d.gift.retailDelivered + d.gift.corpSets);
    expect(sum(ds, (d) => d.gift.boxUsedCost)).toBe(used * pk.boxCost!);
  });

  it("백화점은 간이 포장 선물 세트를 받지 않는다", () => {
    const s = basic();
    s.player.giftRetail = ["department_store"];
    expect(() => simulate(c, m, s)).toThrow(/포장/);
  });

  it("상자 값은 쓴 만큼 경영비에, 인쇄 주문은 현금에 (남은 상자는 재고)", () => {
    const ds = simulate(c, m, scenario()).days;
    const gs = P.giftSet!;
    const used = sum(ds, (d) => d.gift.sets + d.gift.retailDelivered + d.gift.corpSets);
    expect(sum(ds, (d) => d.gift.boxUsedCost)).toBe(used * gs.boxCost);
    expect(sum(ds, (d) => d.gift.boxPurchase)).toBe(sum(ds, (d) => d.gift.boxesOrdered) * gs.boxCost);
  });

  it("포장 품격이 업체 기대보다 낮으면 매장 반품이 많다 (대형마트에 간이 포장 vs 고급 포장)", () => {
    const rate = (name: string) => {
      const s = { ...loadScenario(join(DIR, "scenarios", `${name}.json`)), years: 3, seed: 7 };
      s.player.attributes.quality = 0.8; s.player.giftRetail = ["big_mart"]; s.player.giftCorporate = false;
      const ds = simulate(c, m, s).days;
      return sum(ds, (d) => d.gift.retailReturned) / Math.max(1, sum(ds, (d) => d.gift.retailDelivered));
    };
    expect(rate("orchard-gift-basic")).toBeGreaterThan(rate("orchard-gift"));
  }, 60_000);

  it("포장은 과일 품질을 올리지 않는다: 품질이 업체 기준에 못 미치면 고급 포장이어도 발주가 없다", () => {
    const s = { ...scenario(), years: 2 };
    s.player.giftRetail = ["big_mart"];
    s.player.attributes.quality = c.sellerTypes.find((x) => x.id === "big_mart")!.buyer!.minQuality - 0.05;
    expect(sum(simulate(c, m, s).days, (d) => d.gift.retailOrdered)).toBe(0);
  });
});

describe("바이어 상담", () => {
  const G = m.pricing.giftSet!;
  const high = () => {
    const s = { ...scenario(), years: 2 };
    s.player.attributes.quality = 0.85;
    return s;
  };
  const days = simulate(c, m, high()).days;
  const shipDoy = (id: string) => { const e = c.calendar.events.find((x) => x.id === id)!; return (e.month - 1) * c.calendar.daysPerMonth + e.days[0]! - 1; };
  const Y = 12 * c.calendar.daysPerMonth;

  it("계약 전에는 발주가 없다 (상담을 늘 떨어뜨리면 백화점 발주 0, 떨어진 이유가 남음)", () => {
    const mm = structuredClone(m);
    mm.pricing.giftSet!.retail.find((r) => r.buyer === "department_store")!.meeting!.passScore = 99;
    const s = high(); s.player.giftRetail = ["department_store"]; s.player.giftCorporate = false;
    const ds = simulate(c, mm, s).days;
    const log = ds.flatMap((d) => d.meetingLog);
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((x) => !x.won && x.weakest !== "")).toBe(true);
    expect(sum(ds, (d) => d.gift.retailOrdered)).toBe(0);
  });

  it("업체 상담은 선물 시즌 상담 기간(마감 전) 안에서만 한다", () => {
    for (const r of G.retail) {
      const M = r.meeting!;
      const ds = days.filter((d) => d.meetingLog.some((x) => x.buyer === r.buyer));
      expect(ds.length).toBeGreaterThan(0);
      for (const d of ds) {
        const ok = c.calendar.events.filter((e) => e.kind === "gift").some((e) => { const k = (shipDoy(e.id) - (d.day % Y) + Y) % Y; return k >= M.deadlineDays && k <= M.opensDays; });
        expect(ok).toBe(true);
      }
    }
  });

  it("상담 비용은 경영비(광고·판촉)에, 시간은 노동에 잡힌다", () => {
    const n = sum(days, (d) => d.gift.meetings);
    expect(n).toBe(sum(days, (d) => d.meetingLog.length));
    expect(sum(days, (d) => d.gift.meetingCost)).toBeGreaterThan(0);
    const hours = (buyer: string) => buyer === "corporate" ? G.corporate!.meeting!.hours : G.retail.find((r) => r.buyer === buyer)!.meeting!.hours;
    expect(sum(days, (d) => d.gift.meetingHours)).toBeCloseTo(sum(days, (d) => d.meetingLog.reduce((a, x) => a + hours(x.buyer), 0)), 6);
    for (const d of days.filter((x) => x.gift.meetingCost > 0)) expect(d.cost.marketing).toBeGreaterThanOrEqual(d.gift.meetingCost);
  });

  it("포장이 비교 업체보다 좋을수록 기업 견적을 더 따낸다", () => {
    const rate = (pres: number) => {
      const mm = structuredClone(m); mm.pricing.giftSet!.presentation = pres;
      let won = 0, all = 0;
      for (const seed of [42, 7, 99]) {
        const log = simulate(c, mm, { ...high(), seed, years: 3 }).days.flatMap((d) => d.meetingLog).filter((x) => x.buyer === "corporate");
        won += log.filter((x) => x.won).length; all += log.length;
      }
      return won / Math.max(1, all);
    };
    expect(rate(0.9)).toBeGreaterThan(rate(0.5));
  }, 120_000);
});

describe("상담 준비물 (업체 소개서·상품 소개서·랜딩페이지)", () => {
  const prep = (id: string) => P.developmentProjects.find((x) => x.id === id)!;
  const high = (seed = 7) => {
    const s = { ...scenario(), years: 2, seed };
    s.player.attributes.quality = 0.85;
    return s;
  };

  it("제작 방식마다 비용과 가족 노동이 다름 (직접은 돈 0, 노동 많음)", () => {
    const withTier = (tier: string) => {
      const s = high(); s.player.projects = [...s.player.projects.filter((x) => x.id !== "company_profile"), { id: "company_profile", startMonth: 1, tier }];
      return simulate(c, m, s).days;
    };
    const direct = withTier("direct"), agency = withTier("agency");
    const t = prep("company_profile").tiers!;
    const inv = (ds: typeof direct) => sum(ds, (d) => d.development.investment);
    expect(inv(agency) - inv(direct)).toBe(t.agency!.cost - t.direct!.cost);
    const hours = (ds: typeof direct) => sum(ds.slice(0, 2 * c.calendar.daysPerMonth), (d) => d.labor.required);
    expect(hours(direct) - hours(agency)).toBeCloseTo(t.direct!.hours - t.agency!.hours, 0);
  }, 60_000);

  it("자격 준비물이 끝나기 전에는 그 업체와 상담하지 않음", () => {
    const s = high(); s.player.giftRetail = ["department_store"]; s.player.giftCorporate = false;
    s.player.projects = [...s.player.projects, { id: "company_profile", startMonth: 13 }];
    const ds = simulate(c, m, s).days;
    const done = ds.find((d) => d.development.finished.includes("company_profile"))!.day;
    const meets = ds.filter((d) => d.meetingLog.length);
    expect(meets.length).toBeGreaterThan(0);
    expect(meets.every((d) => d.day >= done)).toBe(true);
  }, 60_000);

  it("랜딩페이지가 있으면 기업 견적 요청이 늘고, 소개 자료 완성도가 높으면 수주율이 오름", () => {
    const run = (projects: { id: string; tier: string }[], seed: number) => {
      const s = high(seed); s.player.giftRetail = [];
      s.player.projects = [...s.player.projects, ...projects.map((x) => ({ ...x, startMonth: 1 }))];
      return simulate(c, m, s).days.flatMap((d) => d.meetingLog.filter((x) => x.buyer === "corporate"));
    };
    let none = 0, lp = 0, wonLow = 0, allLow = 0, wonHigh = 0, allHigh = 0;
    for (const seed of [42, 7, 99]) {
      none += run([], seed).length;
      lp += run([{ id: "landing_page", tier: "freelance" }], seed).length;
      const lo = run([{ id: "company_profile", tier: "direct" }, { id: "landing_page", tier: "direct" }], seed);
      const hi = run([{ id: "company_profile", tier: "agency" }, { id: "landing_page", tier: "agency" }], seed);
      wonLow += lo.filter((x) => x.won).length; allLow += lo.length; wonHigh += hi.filter((x) => x.won).length; allHigh += hi.length;
    }
    expect(lp).toBeGreaterThan(none);
    expect(wonHigh / allHigh).toBeGreaterThan(wonLow / allLow);
  }, 180_000);
});

describe("저장 물량과 선물 시즌 (DESIGN 10-34)", () => {
  it("업체·기업 발주가 내 선물 세트 보관분을 가져가지 않아 연말에도 온라인 선물 세트가 팔림", () => {
    const ds = simulate(c, m, { ...scenario(), seed: 42 }).days;
    expect(ds.filter((d) => d.year === 2 && d.month === 12).reduce((a, d) => a + d.gift.sets, 0)).toBeGreaterThan(0);
  }, 120_000);

  it("연말·설 예약이 같은 재고로 겹쳐 받아지지 않음: 예약 취소 없음", () => {
    const s = { ...scenario(), years: 3 };
    s.player.giftSets = s.player.giftSets.map((g) => ({ ...g, preorder: true }));
    const ds = simulate(c, m, s).days;
    expect(ds.reduce((a, d) => a + d.gift.preorders, 0)).toBeGreaterThan(0);
    expect(ds.reduce((a, d) => a + d.gift.cancelled, 0)).toBe(0);
  }, 120_000);
});
