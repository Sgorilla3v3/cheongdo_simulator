import type { Content, Crop, Scenario } from "../content/schema.ts";
import { dateOf, harvestsPerSeason, inSeason, toGameDays } from "./calendar.ts";
import { generateCustomers, type Customer } from "./customers.ts";
import { Rng, clamp } from "./rng.ts";
import { createPlayerSeller, generateNpcSellers, type Channel, type Seller } from "./sellers.ts";

interface Listing {
  seller: Seller;
  crop: Crop;
  cropIdx: number;
  channel: Channel;
  price: number;
  stock: number;
  ref: number; // 고객 기준가
}

interface Batch { qty: number; expiresDay: number }

export interface PlayerStats {
  produced: number;
  productionCost: number;
  onlineUnits: number;
  onlineRevenue: number; // 고객 결제액(택배비 포함)
  localUnits: number;
  localRevenue: number;
  platformFees: number;
  packaging: number;
  shipping: number;
  ads: number;
  spoiledUnits: number;
  newCustomers: number;
  repeatOrders: number;
  followers: number;
  rating: number;
  profit: number;
  monthlyRevenue: number[];
}

export interface SimResult {
  days: number;
  customers: number;
  player: PlayerStats;
  sellers: { id: string; typeId: string; name: string; units: number; revenue: number; rating: number }[];
  byCrop: Record<string, { name: string; totalUnits: number; playerUnits: number }>;
  byPersona: Record<string, { name: string; customers: number; orders: number; playerOrders: number; spend: number }>;
  unmetByCategory: Record<string, number>;
  elapsedMs: number;
}

export function simulate(c: Content, s: Scenario, opts: { days?: number } = {}): SimResult {
  const t0 = performance.now();
  const cal = c.calendar;
  const days = opts.days ?? Math.round(s.years * 12 * cal.daysPerMonth);
  const rng = new Rng(s.seed);
  const eco = c.economy;

  const customers = generateCustomers(c, s.seed, s.customers);
  const npc = generateNpcSellers(c, s.seed);
  const player = createPlayerSeller(c, s);
  const sellers = [...npc, player];

  const catIdx = new Map(c.categories.map((x, i) => [x.id, i]));
  const cropIdx = new Map(c.crops.map((x, i) => [x.id, i]));
  const fIdx = (id: string) => c.factors.findIndex((f) => f.id === id);
  const qualityI = fIdx("quality");
  const freshI = fIdx("freshness");
  const baselines = Float64Array.from(c.factors.map((f) => f.baseline));

  // 플레이어 재고
  const inventory = new Map<string, Batch[]>();
  const carry = new Map<string, number>();

  const ps: PlayerStats = {
    produced: 0, productionCost: 0, onlineUnits: 0, onlineRevenue: 0, localUnits: 0, localRevenue: 0,
    platformFees: 0, packaging: 0, shipping: 0, ads: 0, spoiledUnits: 0, newCustomers: 0,
    repeatOrders: 0, followers: 0, rating: 0, profit: 0, monthlyRevenue: new Array(12).fill(0),
  };
  const sellerStats = new Map(sellers.map((x) => [x.id, { units: 0, revenue: 0 }]));
  const byCrop: SimResult["byCrop"] = Object.fromEntries(c.crops.map((x) => [x.id, { name: x.name, totalUnits: 0, playerUnits: 0 }]));
  const byPersona: SimResult["byPersona"] = Object.fromEntries(
    c.personas.map((p) => [p.id, { name: p.name, customers: 0, orders: 0, playerOrders: 0, spend: 0 }]),
  );
  for (const cu of customers) byPersona[cu.persona.id]!.customers++;
  const unmet: Record<string, number> = Object.fromEntries(c.categories.map((x) => [x.id, 0]));

  const stockOf = (crop: string) => (inventory.get(crop) ?? []).reduce((a, b) => a + b.qty, 0);
  const takeOldest = (crop: string, n: number) => {
    const bs = inventory.get(crop) ?? [];
    while (n > 0 && bs.length) {
      const b = bs[0]!;
      const k = Math.min(n, b.qty);
      b.qty -= k; n -= k;
      if (b.qty === 0) bs.shift();
    }
  };

  let today = 0;
  let adBoost = 0;
  for (let day = 0; day < days; day++) {
    today = day;
    const date = dateOf(cal, day);
    const mIdx = date.month - 1;

    // 1) 플레이어 생산 (시뮬레이터에서는 제때 심었다고 가정; 나무는 이미 결실기)
    for (const [cropId, plots] of Object.entries(s.player.plots)) {
      const crop = c.crops[cropIdx.get(cropId)!]!;
      if (!plots || !inSeason(crop, date.month)) continue;
      const perDay = (plots * crop.yieldPerPlot * harvestsPerSeason(cal, crop)) / (crop.harvestMonths.length * cal.daysPerMonth);
      const acc = (carry.get(cropId) ?? 0) + perDay;
      const units = Math.floor(acc);
      carry.set(cropId, acc - units);
      if (units > 0) {
        if (!inventory.has(cropId)) inventory.set(cropId, []);
        inventory.get(cropId)!.push({ qty: units, expiresDay: day + toGameDays(cal, crop.shelfLifeDays) });
        ps.produced += units;
        ps.productionCost += units * crop.productionCost;
      }
    }

    // 2) 오늘의 상품 목록 (판매처·품목군별)
    const groups = new Map<string, Listing[]>();
    for (const sel of sellers) {
      for (const ch of sel.channels) {
        for (const cropId of sel.crops) {
          const ci = cropIdx.get(cropId)!;
          const crop = c.crops[ci]!;
          const season = inSeason(crop, date.month);
          let stock: number;
          if (sel.isPlayer) {
            stock = stockOf(cropId);
          } else {
            if (!season && !sel.sellsOutOfSeason) continue;
            stock = sel.stockPerDay < 0 ? Infinity : sel.stockPerDay;
          }
          if (stock <= 0) continue;
          const ref = crop.basePrice * (season ? 1 : eco.outOfSeasonPriceMultiplier);
          const key = `${ch}:${catIdx.get(crop.category)}`;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key)!.push({ seller: sel, crop, cropIdx: ci, channel: ch, price: Math.round(ref * sel.priceMultiplier), stock, ref });
        }
      }
    }

    // 3) 광고
    adBoost = 0;
    if (s.player.registeredOnline && s.player.adBudgetPerDay > 0) {
      ps.ads += s.player.adBudgetPerDay;
      adBoost = (eco.ads.maxExposureBoost * s.player.adBudgetPerDay) / (s.player.adBudgetPerDay + eco.ads.halfSaturationPerDay);
    }

    // 4) 고객 구매 결정
    const events = cal.events.filter((e) => e.month === date.month && e.days.includes(date.day));
    const order = rng.shuffle(customers.slice());
    for (const cu of order) {
      const mult = events.reduce((m, e) => (cu.persona.tags.includes(e.tag) ? m * e.needMultiplier : m), 1);
      for (let ci = 0; ci < c.categories.length; ci++) {
        if (cu.needRate[ci] === 0) continue;
        cu.need[ci] = Math.min(3, cu.need[ci]! + cu.needRate[ci]! * mult);
        if (cu.need[ci]! < 1) continue;
        const channel: Channel = rng.next() < cu.onlinePreference ? "online" : "local";
        const cands = groups.get(`${channel}:${ci}`);
        const best = cands ? choose(cu, cands, channel) : undefined;
        if (!best) { unmet[c.categories[ci]!.id]!++; continue; }
        buy(cu, best.l, best.surplus);
        cu.need[ci]! -= 1;
      }
    }

    // 5) 관계 감소
    for (const cu of customers) {
      for (const [sid, v] of cu.relation) {
        const floor = cu.follows.has(sid) ? eco.crm.followRelation * 0.5 : 0;
        cu.relation.set(sid, Math.max(floor, v - eco.crm.relationDecayPerDay));
      }
    }

    // 6) 유통기한 임박 재고 → 로컬 매장 도매, 지난 재고 → 폐기
    for (const [cropId, bs] of inventory) {
      const crop = c.crops[cropIdx.get(cropId)!]!;
      let cap = eco.localStore.dailyCapPerCrop;
      for (const b of bs) {
        if (b.expiresDay - day <= s.player.localSellWhenDaysLeft && cap > 0) {
          const k = Math.min(cap, b.qty);
          const rev = k * Math.round(crop.basePrice * eco.localStore.wholesaleRate);
          ps.localUnits += k; ps.localRevenue += rev; ps.monthlyRevenue[mIdx] = (ps.monthlyRevenue[mIdx] ?? 0) + rev;
          byCrop[cropId]!.playerUnits += k; byCrop[cropId]!.totalUnits += k;
          b.qty -= k; cap -= k;
        }
        if (b.expiresDay <= day) { ps.spoiledUnits += b.qty; b.qty = 0; }
      }
      inventory.set(cropId, bs.filter((b) => b.qty > 0));
    }
  }

  function choose(cu: Customer, cands: Listing[], channel: Channel) {
    let best: { l: Listing; surplus: number } | undefined;
    for (const l of cands) {
      if (l.stock <= 0) continue;
      const sel = l.seller;
      if (channel === "online" && !cu.follows.has(sel.id)) {
        const p = sel.exposure + (sel.isPlayer ? adBoost : 0);
        if (rng.next() >= p) continue;
      }
      const cost = l.price + sel.customerShippingFee;
      if (cost > cu.budget) continue;
      let score = 1;
      for (let f = 0; f < cu.weights.length; f++) score += cu.weights[f]! * (sel.attributes[f]! - baselines[f]!);
      score += cu.relationWeight * (cu.relation.get(sel.id) ?? 0);
      const wtp = l.ref * (cu.persona.cropAffinity[l.crop.id] ?? 1) * score;
      const surplus = wtp - cu.priceSensitivity * cost + rng.normal(0, 0.03 * l.ref);
      if (surplus > 0 && (!best || surplus > best.surplus)) best = { l, surplus };
    }
    return best;
  }

  function buy(cu: Customer, l: Listing, surplus: number) {
    const sel = l.seller;
    l.stock -= 1;
    const paid = l.price + sel.customerShippingFee;
    const st = sellerStats.get(sel.id)!;
    st.units++; st.revenue += paid;
    byCrop[l.crop.id]!.totalUnits++;
    const bp = byPersona[cu.persona.id]!;
    bp.orders++; bp.spend += paid;

    const q = qualityI >= 0 ? sel.attributes[qualityI]! : 0.5;
    const fr = freshI >= 0 ? sel.attributes[freshI]! : 0.5;
    const sat = clamp(0.5 + (q - 0.5) + 0.5 * (fr - 0.5) + (0.5 * surplus) / l.ref, 0, 1);
    if (sel.ratingIndex >= 0 && rng.next() < cu.persona.reviewPropensity) {
      const r = sel.attributes[sel.ratingIndex]!;
      sel.attributes[sel.ratingIndex] = (r * sel.ratingCount + sat) / (sel.ratingCount + 1);
      sel.ratingCount++;
    }

    const rel = cu.relation.get(sel.id) ?? 0;
    let next = rel;
    if (cu.boughtFrom.has(sel.id)) {
      next += eco.crm.repeatRelation;
      if (sel.isPlayer) ps.repeatOrders++;
    } else {
      cu.boughtFrom.add(sel.id);
      if (sel.isPlayer) ps.newCustomers++;
    }
    if (sat > 0.6 && !cu.follows.has(sel.id) && rng.next() < cu.persona.followPropensity) {
      cu.follows.add(sel.id);
      next += eco.crm.followRelation;
    }
    cu.relation.set(sel.id, Math.min(eco.crm.maxRelation, next));

    if (sel.isPlayer) {
      takeOldest(l.crop.id, 1);
      ps.onlineUnits++; ps.onlineRevenue += paid;
      ps.platformFees += paid * (eco.platformFeeRate + eco.paymentFeeRate);
      ps.packaging += eco.packagingCostPerUnit;
      ps.shipping += eco.shippingCostPerUnit;
      { const mi = Math.floor(today / cal.daysPerMonth) % 12; ps.monthlyRevenue[mi] = (ps.monthlyRevenue[mi] ?? 0) + paid; }
      byCrop[l.crop.id]!.playerUnits++;
      bp.playerOrders++;
    }
  }

  ps.followers = customers.filter((cu) => cu.follows.has(player.id)).length;
  ps.rating = player.ratingIndex >= 0 ? player.attributes[player.ratingIndex]! : 0;
  ps.profit = ps.onlineRevenue + ps.localRevenue - ps.productionCost - ps.platformFees - ps.packaging - ps.shipping - ps.ads;

  return {
    days,
    customers: customers.length,
    player: ps,
    sellers: sellers.map((x) => ({
      id: x.id, typeId: x.typeId, name: x.name,
      units: sellerStats.get(x.id)!.units, revenue: sellerStats.get(x.id)!.revenue,
      rating: x.ratingIndex >= 0 ? x.attributes[x.ratingIndex]! : 0,
    })),
    byCrop, byPersona, unmetByCategory: unmet,
    elapsedMs: performance.now() - t0,
  };
}
