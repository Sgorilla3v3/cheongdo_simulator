import { z } from "zod";

const Month = z.number().int().min(1).max(12);
const Unit01 = z.number().min(0).max(1);
const Dist = z.object({ mean: z.number(), sd: z.number().min(0) });

export const CalendarSchema = z.object({
  daysPerMonth: z.number().int().min(1),
  realDaysPerMonth: z.number().int().min(1),
  events: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      month: Month,
      days: z.array(z.number().int().min(1)),
      tag: z.string(),
      needMultiplier: z.number().min(0),
    }),
  ),
});

export const CategorySchema = z.object({ id: z.string(), name: z.string() });

export const FactorSchema = z.object({ id: z.string(), name: z.string(), baseline: Unit01 });

export const CropSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  cheongdo: z.boolean(),
  kind: z.enum(["annual", "perennial"]),
  plantMonths: z.array(Month).min(1),
  harvestMonths: z.array(Month).min(1),
  /** 실제 일수: 심은 뒤 첫 수확까지 (한해살이) */
  growDays: z.number().int().min(0),
  /** 묘목을 심은 뒤 첫 수확까지 햇수 (여러해살이) */
  yearsToFirstHarvest: z.number().int().min(0),
  /** 실제 일수: 수확기 안에서 다시 수확하기까지, 0이면 한 번만 */
  regrowDays: z.number().int().min(0),
  unit: z.string(),
  yieldPerPlot: z.number().positive(),
  basePrice: z.number().positive(),
  productionCost: z.number().min(0),
  shelfLifeDays: z.number().int().positive(),
  note: z.string().default(""),
  verified: z.boolean().default(false),
});

export const PersonaSchema = z.object({
  id: z.string(),
  name: z.string(),
  share: z.number().positive(),
  tags: z.array(z.string()).default([]),
  needRate: z.record(z.string(), z.number().min(0)),
  priceSensitivity: Dist,
  weights: z.record(z.string(), Dist),
  relationWeight: Dist,
  budgetPerOrder: Dist,
  onlinePreference: Dist,
  cropAffinity: z.record(z.string(), z.number().positive()).default({}),
  followPropensity: Unit01,
  reviewPropensity: Unit01,
});

export const SellerTypeSchema = z.object({
  id: z.string(),
  name: z.string(),
  count: z.number().int().min(0),
  channels: z.array(z.enum(["online", "local"])).min(1),
  categories: z.array(z.string()).default([]),
  crops: z.array(z.string()).default([]),
  priceMultiplier: Dist,
  attributes: z.record(z.string(), Unit01),
  customerShippingFee: z.number().min(0),
  /** -1 = 무제한 */
  stockPerDay: z.number().int().min(-1),
  sellsOutOfSeason: z.boolean(),
  exposure: Unit01,
});

export const EconomySchema = z.object({
  platformFeeRate: Unit01,
  paymentFeeRate: Unit01,
  packagingCostPerUnit: z.number().min(0),
  shippingCostPerUnit: z.number().min(0),
  localStore: z.object({ wholesaleRate: Unit01, dailyCapPerCrop: z.number().int().min(0) }),
  ads: z.object({ maxExposureBoost: Unit01, halfSaturationPerDay: z.number().positive() }),
  crm: z.object({
    followRelation: Unit01,
    repeatRelation: Unit01,
    relationDecayPerDay: Unit01,
    maxRelation: z.number().positive(),
  }),
  outOfSeasonPriceMultiplier: z.number().positive(),
});

export const ScenarioSchema = z.object({
  seed: z.number().int(),
  customers: z.number().int().min(1),
  years: z.number().min(0.1),
  player: z.object({
    name: z.string(),
    registeredOnline: z.boolean(),
    plots: z.record(z.string(), z.number().min(0)),
    attributes: z.record(z.string(), Unit01),
    priceMultiplier: z.number().positive(),
    customerShippingFee: z.number().min(0),
    adBudgetPerDay: z.number().min(0),
    initialExposure: Unit01,
    localSellWhenDaysLeft: z.number().int().min(0),
  }),
});

export type Calendar = z.infer<typeof CalendarSchema>;
export type Category = z.infer<typeof CategorySchema>;
export type Factor = z.infer<typeof FactorSchema>;
export type Crop = z.infer<typeof CropSchema>;
export type Persona = z.infer<typeof PersonaSchema>;
export type SellerType = z.infer<typeof SellerTypeSchema>;
export type Economy = z.infer<typeof EconomySchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;

export interface Content {
  calendar: Calendar;
  categories: Category[];
  factors: Factor[];
  crops: Crop[];
  personas: Persona[];
  sellerTypes: SellerType[];
  economy: Economy;
}
