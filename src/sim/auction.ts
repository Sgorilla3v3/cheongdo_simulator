import type { AuctionMarket, Auctions, Crop } from "../content/schema.ts";
import { Rng } from "./rng.ts";

/** 산지 경락 비율 (소비자 기준가 대비 공판장 낙찰가): 작물별 값이 있으면 그것, 없으면 baseRate */
export function auctionRate(a: Auctions, crop: Crop | string): number {
  return a.priceModel.cropRates[typeof crop === "string" ? crop : crop.id]?.rate ?? a.priceModel.baseRate;
}

/** 공판장 경락가 기대값 = 기준가 × 도매 시세 지수 × 산지 경락 비율 × 시장 값 배수 (시장을 안 주면 산지 공판장 기준) */
export function expectedAuctionPrice(a: Auctions, crop: Crop, marketIndex: number, mk?: AuctionMarket): number {
  return crop.basePrice * marketIndex * auctionRate(a, crop) * (mk?.priceMultiplier ?? 1);
}

/** 오늘 경락가: 기대값 × 하루 변동 (품위·경매 분위기) */
export function auctionPrice(a: Auctions, crop: Crop, marketIndex: number, rng: Rng, mk?: AuctionMarket): number {
  return Math.max(0, Math.round(expectedAuctionPrice(a, crop, marketIndex, mk) * Math.max(0.3, rng.normal(1, a.priceModel.sd))));
}

/** 오늘 이 작물을 받는 공판장 전부 (순수취가 높은 순) */
/** 공판장에 1단위를 낼 때 기대 순수취가 = 경락 기대가 × (1 − 수수료) − 하차비 − 운송비 */
export function auctionNet(a: Auctions, mk: AuctionMarket, crop: Crop, marketIndex = 1): number {
  return expectedAuctionPrice(a, crop, marketIndex, mk) * (1 - mk.feeRate) - mk.handlingPerUnit - a.transportPerUnitKm * mk.distanceKm;
}

/**
 * 산지유통인 매입가 = 산지유통인이 되파는 도매시장(resellMarket)에서 얻을 순수취가 × priceRate.
 * 운송·수수료를 산지유통인이 떠안으므로, 값이 떨어지면 매입가는 더 크게 떨어지고 늘 그 시장 순수취가보다 낮음.
 */
export function collectorPrice(a: Auctions, col: { resellMarket: string; priceRate: number }, crop: Crop, marketIndex = 1): number {
  const mk = a.markets.find((x) => x.id === col.resellMarket);
  if (!mk) return 0;
  return Math.max(0, Math.round(auctionNet(a, mk, crop, marketIndex) * col.priceRate));
}

export function openAuctionMarkets(a: Auctions, crop: Crop, month: number, marketIndex = 1): AuctionMarket[] {
  const net = (mk: AuctionMarket) => auctionNet(a, mk, crop, marketIndex);
  return a.markets
    .filter((mk) => mk.active && mk.crops.includes(crop.id) && mk.openMonths.includes(month))
    .sort((x, y) => net(y) - net(x));
}

/** 한 번에 q단위를 낼 때 평균 경락가 배수: 오늘 이미 낸 양(used)에서 이어서 채운 비율만큼 깎임 */
export function bulkFactor(mk: AuctionMarket, used: number, q: number, capUnits: number): number {
  if (!mk.bulkDiscount || !Number.isFinite(capUnits) || capUnits <= 0) return 1;
  return 1 - mk.bulkDiscount * Math.min(1, (used + q / 2) / capUnits);
}

/** 오늘 이 작물을 받는 공판장 중 순수취가(수수료·하차비 뺀 값)가 가장 높은 곳 */
export function bestAuctionMarket(a: Auctions, crop: Crop, month: number, marketIndex = 1): AuctionMarket | undefined {
  return openAuctionMarkets(a, crop, month, marketIndex)[0];
}
