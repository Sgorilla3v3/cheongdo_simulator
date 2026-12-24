import type { Content, Crop } from "../content/schema.ts";
import type { Buyer } from "./customers.ts";
import type { Channel, Seller } from "./sellers.ts";

export interface Listing {
  seller: Seller;
  crop: Crop;
  channel: Channel;
  categoryIndex: number;
  price: number;
  ref: number; // 고객 기준가
  stock: number;
  /** 이 상품의 요인 값 (플레이어는 재고 신선도를 반영) */
  attributes: Float64Array;
  /** 선물 세트 (선물 시즌의 선물 고객만 봄) */
  gift?: boolean;
  /**
   * 포장·선물 값 (원물 값 ref 위에 얹히는 몫, 일반 상품은 0). 포장 요인(scope package)은 이 몫에만 곱함.
   * 원물 요인(품질·신선도·원산지)은 ref에만 곱하므로, 선물 포장이 과일 요인의 가산을 부풀리지 않음
   */
  packageRef?: number;
  /** 상품 가산 (브랜드 전략·선물 세트 디자인): 과일 값을 바꾸지 않고 상품 전체에 Σ 고객 가중 × 가산을 더함 */
  productBonus?: Float64Array;
  /** 명절 예약 상품: 이 날(게임 일) 출하 */
  preorderDay?: number;
}

export interface BuyContext {
  relation: number; // 이 판매자와의 관계
  trustPenalty: number; // 퍼널 단계에 따른 신뢰 감점
  priceSensitivityMultiplier: number;
  extraShipping: number; // 지역 추가 운임 (제주 등)
  deliveryDays: number;
  budgetMultiplier: number; // 명절 등 이벤트 예산 배수
  cropBoost: ReadonlySet<string>; // 이벤트 기간에 특히 찾는 작물
  /** 이 고객이 이 작물에 지난번 낸 가격 (없으면 NaN) */
  rememberedPrice: number;
  /** 기준가에 섞는 기억 가격 비중, 오른 가격을 더 아깝게 느끼는 정도 */
  memoryWeight: number;
  lossAversion: number;
  /** 판매자 브랜드가 이 고객에게 더하는 점수 (예: 명절 선물 고객에게 선물 브랜드) */
  brandBoost: number;
}

export const NEUTRAL: BuyContext = {
  relation: 0, trustPenalty: 0, priceSensitivityMultiplier: 1, extraShipping: 0, deliveryDays: 1,
  budgetMultiplier: 1, cropBoost: new Set(), rememberedPrice: NaN, memoryWeight: 0, lossAversion: 0, brandBoost: 0,
};

/**
 * 구매 이득(원). 0보다 크면 살 의향이 있습니다.
 * 기준가   = (1 − 기억 비중) × 시세 기준가 + 기억 비중 × 지난번 낸 가격 (기억이 있을 때)
 * 지불의사 = 기준가 × 작물선호 × (1 + Σ 가중치 × (요인값 − 기준값) + 관계 − 신뢰감점)
 * 이득     = 지불의사 − 가격민감도 × (판매가 + 택배비 + 추가 운임 + 손실회피 × 지난번보다 오른 금액)
 */
/** 고객이 이 상품에 두는 기준 값 전체 (원물 + 포장·선물 몫) */
export const valueRef = (l: Listing): number => l.ref + (l.packageRef ?? 0);

export function surplus(c: Content, b: Buyer, l: Listing, ctx: BuyContext, freshnessIndex: number): number {
  const cost = l.price + l.seller.customerShippingFee + (l.channel === "online" ? ctx.extraShipping : 0);
  if (cost > b.budget * ctx.budgetMultiplier) return -Infinity;
  const remembered = Number.isNaN(ctx.rememberedPrice) ? undefined : ctx.rememberedPrice;
  const ref = remembered === undefined ? l.ref : (1 - ctx.memoryWeight) * l.ref + ctx.memoryWeight * remembered;
  const rise = remembered === undefined ? 0 : Math.max(0, l.price - remembered);
  // 상품 전체 항(관계·신뢰·이벤트·평점·브랜드 가산) + 원물 항(과일 값에만) + 포장 항(포장 값에만)
  let whole = b.relationWeight * ctx.relation - ctx.trustPenalty + ctx.brandBoost, raw = 0, pack = 0;
  for (let f = 0; f < b.weights.length; f++) {
    let a = l.attributes[f]!;
    if (f === freshnessIndex && l.channel === "online") a = Math.max(0, a - 0.05 * (ctx.deliveryDays - 1));
    const term = b.weights[f]! * (a - c.factors[f]!.baseline);
    const scope = c.factors[f]!.scope;
    if (scope === "listing") whole += term; else if (scope === "package") pack += term; else raw += term;
    if (l.productBonus) whole += b.weights[f]! * l.productBonus[f]!;
  }
  const boost = ctx.cropBoost.has(l.crop.id) ? 1.2 : 1;
  const wtp = (b.persona.cropAffinity[l.crop.id] ?? 1) * boost * (ref * (1 + whole + raw) + (l.packageRef ?? 0) * (1 + whole + pack));
  return wtp - b.priceSensitivity * ctx.priceSensitivityMultiplier * (cost + ctx.lossAversion * rise);
}

/**
 * 확률 선택(로짓)의 상품 무게 (DESIGN 10-32): 노출 × exp(값 대비 이득 ÷ 온도). 예산 초과(이득 −∞)면 0.
 * 사지 않음 무게와 함께 나누면 몫이 됩니다
 */
export function choiceWeight(v: number, ref: number, temperature: number, exposure: number): number {
  if (v === -Infinity || exposure <= 0) return 0;
  return exposure * Math.exp(Math.max(-50, Math.min(50, v / (temperature * ref))));
}

/** 구매 후 만족도 0~1: 품질·신선도와 가격 대비 이득 */
/** 받은 뒤 만족도. arrivedFreshness를 주면 상품 정보의 신선도 대신 받은 상품의 신선도로 셈 */
export function satisfaction(l: Listing, surplusValue: number, qualityIndex: number, freshnessIndex: number, arrivedFreshness?: number): number {
  const q = qualityIndex >= 0 ? l.attributes[qualityIndex]! : 0.5;
  const fr = arrivedFreshness ?? (freshnessIndex >= 0 ? l.attributes[freshnessIndex]! : 0.5);
  return Math.min(1, Math.max(0, 0.5 + (q - 0.5) + 0.5 * (fr - 0.5) + (0.5 * surplusValue) / valueRef(l)));
}
