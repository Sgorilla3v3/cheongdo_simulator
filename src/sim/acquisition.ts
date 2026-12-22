import type { AdChannel, Content, Marketing, Region, Stage } from "../content/schema.ts";
import { Rng } from "./rng.ts";

/**
 * 잠재 고객 풀: 지역 × 페르소나 칸마다 "아직 나를 모르는 사람 수"(정수)만 저장합니다.
 * 획득된 고객만 개인 고객으로 생성되므로 풀이 커져도 메모리 부담이 없습니다.
 */
export interface LatentPool {
  regions: Region[];
  personaIds: string[];
  potential: number[][]; // [region][persona] 최대치
  latent: number[][]; // [region][persona] 남은 잠재 고객
}

export function createLatentPool(c: Content, m: Marketing): LatentPool {
  const sum = c.personas.reduce((s, p) => s + p.share, 0);
  const potential = m.regions.regions.map((r) => {
    const people = r.population * m.regions.scale;
    return c.personas.map((p) => Math.round((people * p.share) / sum));
  });
  return {
    regions: m.regions.regions,
    personaIds: c.personas.map((p) => p.id),
    potential,
    latent: potential.map((row) => row.slice()),
  };
}

/** 평균값에 랜덤 가중치를 곱한 뒤 정수로 자릅니다. */
export function toInt(expected: number, rng: Rng, sd: number, rounding: "stochastic" | "floor" | "round"): number {
  if (expected <= 0) return 0;
  // 평균이 1이 되도록 맞춘 로그정규 가중치
  const w = sd > 0 ? Math.exp(rng.normal(-(sd * sd) / 2, sd)) : 1;
  const x = expected * w;
  if (rounding === "floor") return Math.floor(x);
  if (rounding === "round") return Math.round(x);
  const f = Math.floor(x);
  return f + (rng.next() < x - f ? 1 : 0); // 확률적 반올림: 0.4명 → 40% 확률로 1명
}

/** 거리·배송일·추가 운임에 따른 판매 효율 (0~1) */
export function regionEfficiency(m: Marketing, ch: AdChannel, r: Region): number {
  const d = m.ads.distance;
  const byDistance = 1 / (1 + (ch.distanceSensitivity * r.distanceKm) / d.halfEfficiencyKm);
  const byDelivery = Math.max(0, 1 - d.deliveryDayPenalty * (r.deliveryDays - 1));
  const byShipping = Math.max(0, 1 - r.extraShipping / 20000);
  return byDistance * byDelivery * byShipping;
}

export interface CampaignCell { region: string; persona: string; reached: number; interested: number; customers: number }
export interface CampaignResult {
  channel: string;
  allowed: boolean;
  spend: number;
  reached: number; // 인지 (잠재 고객 중 광고를 본 사람)
  interested: number; // 관심 (클릭·문의)
  customers: number; // 첫 구매 고객
  cac: number | null;
  cells: CampaignCell[];
}

/**
 * 캠페인 한 번의 결과. 각 단계 기대값에 랜덤 가중치를 주고 정수로 잘라
 * 인지 → 관심 → 첫 구매 고객 수를 지역·페르소나별로 냅니다. pool.latent에서 획득 인원을 뺍니다.
 */
export function runCampaign(
  c: Content, m: Marketing, pool: LatentPool, channelId: string, budget: number, stage: Stage, rng: Rng,
  /** 브랜드 신뢰 등으로 전환율을 높이는 배수 */
  conversionMultiplier = 1,
): CampaignResult {
  const ch = m.ads.channels.find((x) => x.id === channelId);
  if (!ch) throw new Error(`없는 광고 채널: ${channelId}`);
  const minStage = m.stages.find((s) => s.id === ch.minStage)!;
  const empty: CampaignResult = { channel: ch.id, allowed: false, spend: 0, reached: 0, interested: 0, customers: 0, cac: null, cells: [] };
  if (stage.order < minStage.order) return empty;

  // 1) 총 도달 인원(노출 기준)과 비용
  let spend: number;
  let reach: number;
  if (ch.pricing === "fixed") {
    const units = ch.unitCost > 0 ? Math.floor(budget / ch.unitCost) : ch.unitsPerCampaign;
    spend = units * ch.unitCost;
    reach = units * ch.reachPerUnit;
  } else if (ch.pricing === "cpm") {
    spend = budget;
    reach = (budget / ch.unitCost) * 1000 * ch.reachPerUnit / 1000;
  } else {
    spend = budget;
    reach = budget / ch.unitCost / ch.clickRate; // 클릭당 과금: 클릭 수 = 도달 × 클릭률
  }
  if (reach <= 0) return { ...empty, allowed: true };

  // 2) 도달 인원을 지역·페르소나에 배분: 잠재 고객 수 × 그 채널을 쓰는 정도(반응도)
  //    예: 실버 고객은 SNS에 거의 없으므로 SNS 광고 도달이 적음
  const eligible = pool.regions.map((r) => ch.maxDistanceKm < 0 || r.distanceKm <= ch.maxDistanceKm);
  const weight = (ri: number, pi: number) => pool.latent[ri]![pi]! * (c.personas[pi]!.channelAffinity[ch.id] ?? 0);
  let total = 0;
  pool.regions.forEach((_, ri) => { if (eligible[ri]) c.personas.forEach((_, pi) => { total += weight(ri, pi); }); });
  if (total === 0) return { ...empty, allowed: true, spend };

  const { sd, rounding } = m.ads.randomWeight;
  const cells: CampaignCell[] = [];
  let R = 0, I = 0, C = 0;
  pool.regions.forEach((r, ri) => {
    if (!eligible[ri]) return;
    const eff = regionEfficiency(m, ch, r);
    c.personas.forEach((p, pi) => {
      const w = weight(ri, pi);
      if (w <= 0) return;
      const latent = pool.latent[ri]![pi]!;
      const pot = pool.potential[ri]![pi]!;
      const saturation = pot > 0 ? latent / pot : 0; // 남은 잠재 고객이 적을수록 효율 하락
      const cellReach = (reach * w) / total; // 실제 사람 기준 도달
      // 실제 광고 퍼널: 도달 × 클릭률 × 전환율 → 첫 구매. 구매자는 모두 잠재 고객 풀에서 나옴
      const expBuy = cellReach * ch.clickRate * ch.conversionRate * conversionMultiplier * stage.trustMultiplier * eff * saturation;
      const reached = Math.min(latent, toInt(cellReach * ch.targeting, rng, sd, rounding));
      const customers = Math.min(reached, toInt(expBuy, rng, sd, rounding));
      const interested = Math.min(reached, Math.max(customers, toInt(expBuy / m.ads.interestToPurchase, rng, sd, rounding)));
      pool.latent[ri]![pi] = latent - interested; // 관심 이상은 나를 알게 되어 잠재 고객 풀에서 빠짐
      R += reached; I += interested; C += customers;
      if (reached || customers) cells.push({ region: r.id, persona: p.id, reached, interested, customers });
    });
  });
  return { channel: ch.id, allowed: true, spend, reached: R, interested: I, customers: C, cac: C ? spend / C : null, cells };
}
