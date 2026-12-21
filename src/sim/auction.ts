import type { AuctionMarket, Auctions, Crop } from "../content/schema.ts";
import { Rng } from "./rng.ts";

/**
 * 공판장 경매 시세 기대값. 수확기 한가운데(물량이 몰릴 때)는 낮고, 첫물·끝물은 높습니다.
 */
export function expectedAuctionPrice(a: Auctions, crop: Crop, month: number): number {
  const ms = crop.harvestMonths;
  const i = ms.indexOf(month);
  let season = 1;
  if (i >= 0 && ms.length >= 3) {
    if (i === 0 || i === ms.length - 1) season = 1 + a.priceModel.edgePremium;
    else season = 1 - a.priceModel.peakDiscount;
  }
  return crop.basePrice * a.priceModel.baseRate * season;
}

export function auctionPrice(a: Auctions, crop: Crop, month: number, rng: Rng): number {
  return Math.max(0, Math.round(expectedAuctionPrice(a, crop, month) * Math.max(0.3, rng.normal(1, a.priceModel.sd))));
}

/** 오늘 이 작물을 받는 공판장 중 기대 순수취가가 가장 높은 곳 */
export function bestAuctionMarket(a: Auctions, crop: Crop, month: number): AuctionMarket | undefined {
  const base = expectedAuctionPrice(a, crop, month);
  return a.markets
    .filter((mk) => mk.active && mk.crops.includes(crop.id) && mk.openMonths.includes(month))
    .sort((x, y) => (base * (1 - y.feeRate) - y.handlingPerUnit) - (base * (1 - x.feeRate) - x.handlingPerUnit))[0];
}
