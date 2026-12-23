import type { Content, Crop, Scenario } from "../content/schema.ts";
import { Rng, clamp, hashSeed } from "./rng.ts";

export type Channel = "online" | "local";

/** NPC와 플레이어가 같은 구조를 씁니다. 멀티플레이에서는 다른 플레이어가 isPlayer=true로 추가됩니다. */
export interface Seller {
  id: string;
  typeId: string; // NPC 유형 id 또는 "player"
  name: string;
  isPlayer: boolean;
  channels: Channel[];
  crops: Set<string>;
  priceMultiplier: number;
  attributes: Float64Array; // factor 순서. rating은 판매 중 갱신
  ratingIndex: number;
  ratingCount: number;
  customerShippingFee: number;
  stockPerDay: number; // -1 무제한 (NPC)
  /** 그날 도매 물량에서 사 오는 몫 (유통업체, DESIGN 10-29) */
  supplyShare?: number;
  sellsOutOfSeason: boolean;
  exposure: number;
  /** 며칠마다 가격을 다시 정하는지 */
  repriceEveryDays: number;
  /** 시세 변화를 가격에 반영하는 정도 (0 = 고정가) */
  marketFollow: number;
  /** 농가 풀에서 온 판매자 */
  farmId?: string;
}

function attributesFrom(c: Content, src: Record<string, number>, r?: Rng): Float64Array {
  const a = new Float64Array(c.factors.length);
  c.factors.forEach((f, i) => {
    const v = src[f.id] ?? f.baseline;
    a[i] = r ? clamp(v + r.normal(0, 0.05), 0, 1) : v;
  });
  return a;
}

export function generateNpcSellers(c: Content, worldSeed: number): Seller[] {
  const ratingIndex = c.factors.findIndex((f) => f.id === "rating");
  const out: Seller[] = [];
  for (const t of c.sellerTypes) {
    const crops = new Set<string>(
      c.crops.filter((cr) => t.categories.includes(cr.category) || t.crops.includes(cr.id)).map((cr) => cr.id),
    );
    for (let k = 0; k < t.count; k++) {
      const r = new Rng(hashSeed(worldSeed, "seller", t.id, k));
      out.push({
        id: `${t.id}#${k + 1}`, typeId: t.id, name: `${t.name} ${k + 1}`, isPlayer: false,
        channels: t.channels, crops,
        priceMultiplier: Math.max(0.3, r.normal(t.priceMultiplier.mean, t.priceMultiplier.sd)),
        attributes: attributesFrom(c, t.attributes, r),
        ratingIndex, ratingCount: 50,
        customerShippingFee: t.customerShippingFee, stockPerDay: t.stockPerDay, supplyShare: t.supplyShare,
        sellsOutOfSeason: t.sellsOutOfSeason, exposure: t.exposure,
        repriceEveryDays: t.repriceEveryDays, marketFollow: t.marketFollow,
      });
    }
  }
  return out;
}

export function createPlayerSeller(c: Content, s: Scenario, id = "player#1"): Seller {
  return {
    id, typeId: "player", name: s.player.name, isPlayer: true,
    channels: [], // 통신판매업 신고 단계부터 ["online"]
    crops: new Set(Object.keys(s.player.plots).filter((k) => (s.player.plots[k] ?? 0) > 0)),
    priceMultiplier: s.player.priceMultiplier,
    attributes: attributesFrom(c, s.player.attributes),
    ratingIndex: c.factors.findIndex((f) => f.id === "rating"),
    ratingCount: 3,
    customerShippingFee: s.player.customerShippingFee,
    stockPerDay: 0, sellsOutOfSeason: false,
    exposure: 0, // 플레이어 노출은 고객의 퍼널 단계로 결정
    // 플레이어 가격은 simulation.ts의 가격 정보 수준·브랜드 전략으로 정함
    repriceEveryDays: 1,
    marketFollow: 0,
  };
}

export const cropMap = (c: Content) => new Map<string, Crop>(c.crops.map((x) => [x.id, x]));
