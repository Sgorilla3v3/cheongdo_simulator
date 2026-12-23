import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { simulate } from "../src/sim/simulation.ts";

const DIR = join(import.meta.dirname, "../content");
const c = loadContent(DIR);
const m = loadMarketing(DIR);
const scenario = (name = "default") => loadScenario(join(DIR, `scenarios/${name}.json`));

describe("과수 나무 나이", () => {
  it("새로 심은 과수원(0년)은 첫해 과일 수확이 없고, 한해살이 작물은 수확됨", () => {
    const s = scenario();
    s.player.orchardAgeYears = 0;
    s.player.plots = { ...s.player.plots, potato: 5 }; // 한해살이 작물 (기본 시나리오는 과수만, DESIGN 10-31)
    const r = simulate(c, m, s);
    const perennial = c.crops.filter((x) => x.kind === "perennial" && x.yearsToFirstHarvest > 0).map((x) => x.id);
    for (const id of perennial) if (s.player.plots[id]) expect(r.cropUnits[id]!.player).toBe(0);
    expect(r.cropUnits.potato!.player).toBeGreaterThan(0);
  });
});

describe("고객 관리 채널", () => {
  it("채널마다 운영 가능한 사업 단계 이후에만 가입", () => {
    const s = scenario();
    s.player.stages = [{ month: 1, stage: "individual" }];
    // 미등록 개인: 온라인 판매가 없으니 온라인 고객도 없고 카카오·찜 가입도 없음
    const r = simulate(c, m, s);
    expect(r.customers.filter((x) => x.crm.has("kakao") || x.crm.has("naver_zzim")).length).toBe(0);
  });

  it("가입한 채널 효과(이탈 유예)가 쌓임: 가입 고객의 이탈률이 더 낮음", () => {
    const r = simulate(c, m, scenario("orchard"));
    const buyers = r.customers.filter((x) => x.orders > 0);
    const joined = buyers.filter((x) => x.crm.size > 0);
    const none = buyers.filter((x) => x.crm.size === 0);
    expect(joined.length).toBeGreaterThan(0);
    const churn = (a: typeof buyers) => a.filter((x) => x.stage === "churned").length / Math.max(1, a.length);
    expect(churn(joined)).toBeLessThanOrEqual(churn(none));
    expect(r.days.reduce((a, d) => a + Object.values(d.crmJoins).reduce((x, y) => x + y, 0), 0))
      .toBe(r.customers.reduce((a, x) => a + x.crm.size, 0));
  });
});

describe("캠페인 기간", () => {
  it("7일짜리 광고의 고객은 여러 날에 나눠 들어옴", () => {
    const s = scenario();
    s.player.campaigns = [{ channel: "instagram_ads", budget: 1_000_000, everyDays: 84, fromMonth: 3 }];
    const r = simulate(c, m, s);
    const days = new Set(r.customers.filter((x) => x.acquiredBy === "instagram_ads").map((x) => x.acquiredDay));
    expect(days.size).toBeGreaterThan(1);
    expect(Math.max(...days) - Math.min(...days)).toBeLessThan(m.ads.channels.find((x) => x.id === "instagram_ads")!.campaignDays);
  });
});

describe("공판장 운송비", () => {
  it("운송·하차비 = 출하량 × (하차비 + km당 운송비 × 거리)", () => {
    const r = simulate(c, m, scenario("orchard"));
    for (const d of r.days) {
      const expected = d.auctionSales.reduce((a, x) => {
        const mk = m.auctions.markets.find((k) => k.id === x.market)!;
        return a + x.qty * (mk.handlingPerUnit + m.auctions.transportPerUnitKm * mk.distanceKm);
      }, 0);
      expect(d.cost.handling).toBeCloseTo(expected, 6);
    }
  });
});
