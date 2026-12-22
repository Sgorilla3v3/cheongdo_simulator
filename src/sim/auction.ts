import type { AuctionMarket, Auctions, Crop } from "../content/schema.ts";
import { Rng } from "./rng.ts";

/** 공판장 경락가 기대값 = 기준가 × 도매 시세 지수 × 산지 경락 비율 */
export function expectedAuctionPrice(a: Auctions, crop: Crop, marketIndex: number): number {
  return crop.basePrice * marketIndex * a.priceModel.baseRate;
}

/** 오늘 경락가: 기대값 × 하루 변동 (품위·경매 분위기) */
export function auctionPrice(a: Auctions, crop: Crop, marketIndex: number, rng: Rng): number {
  return Math.max(0, Math.round(expectedAuctionPrice(a, crop, marketIndex) * Math.max(0.3, rng.normal(1, a.priceModel.sd))));
}

/** 오늘 이 작물을 받는 공판장 전부 (순수취가 높은 순) */
export function openAuctionMarkets(a: Auctions, crop: Crop, month: number, marketIndex = 1): AuctionMarket[] {
  const base = expectedAuctionPrice(a, crop, marketIndex);
  const net = (mk: AuctionMarket) => base * (1 - mk.feeRate) - mk.handlingPerUnit - a.transportPerUnitKm * mk.distanceKm;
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
