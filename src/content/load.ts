import { deriveCrop } from "./derive.ts";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  CalendarSchema, CategorySchema, CropSchema, EconomySchema, FactorSchema,
  PersonaSchema, ScenarioSchema, FarmerPersonaSchema, FarmsSchema, SellerTypeSchema, RegionsSchema, StagesSchema, AdChannelsSchema, AuctionsSchema, FunnelSchema, SupportProgramsSchema, GradesSchema,
  type Content, type Scenario, type Marketing,
  PricingSchema, StorageEquipmentSchema, VariationSchema, ChannelsSchema,
} from "./schema.ts";

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

/** 배열 파일에서 목록을 꺼냅니다. `{ "crops": [...] }` 형태와 맨 배열 형태를 모두 받습니다. */
function list(raw: unknown, key: string): unknown[] {
  if (Array.isArray(raw)) return raw;
  const v = (raw as Record<string, unknown>)[key];
  if (!Array.isArray(v)) throw new Error(`'${key}' 배열이 없습니다`);
  return v;
}

/** 확장 폴더 content/<kind>/*.json 의 항목들 (파일 이름 순) */
function extras(dir: string, kind: string, key: string): unknown[] {
  const sub = join(dir, kind);
  if (!existsSync(sub)) return [];
  return readdirSync(sub)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .flatMap((f) => {
      const raw = readJson(join(sub, f));
      return Array.isArray(raw) || (raw as Record<string, unknown>)[key] ? list(raw, key) : [raw];
    });
}

/** 항목마다 형식 검사. 오류 메시지에 종류와 id를 붙입니다. */
function parseItems<T extends z.ZodTypeAny>(schema: T, items: unknown[], label: string): z.infer<T>[] {
  return items.map((item, i) => {
    const r = schema.safeParse(item);
    if (!r.success) {
      const id = (item as { id?: string }).id ?? `#${i}`;
      throw new Error(`${label} '${id}' 형식 오류:\n${z.prettifyError(r.error)}`);
    }
    return r.data as z.infer<T>;
  });
}

/**
 * content/ 디렉터리를 읽습니다. 확장용 하위 폴더(content/<kind>/*.json)도 합칩니다.
 * 예: content/crops/apple.json 을 추가하면 코드 수정 없이 작물이 늘어납니다.
 */
export function loadContent(dir: string): Content {
  const extra = (kind: string, key: string) => extras(dir, kind, key);
  const parseAll = <T extends z.ZodTypeAny>(schema: T, items: unknown[], label: string) => parseItems(schema, items, label);

  const calendar = CalendarSchema.parse(readJson(join(dir, "calendar.json")));
  return {
    calendar,
    categories: parseAll(CategorySchema, [...list(readJson(join(dir, "categories.json")), "categories"), ...extra("categories", "categories")], "품목군"),
    factors: parseAll(FactorSchema, [...list(readJson(join(dir, "factors.json")), "factors"), ...extra("factors", "factors")], "결정 요인"),
    crops: parseAll(CropSchema, [...list(readJson(join(dir, "crops.json")), "crops"), ...extra("crops", "crops")], "작물")
      .map((crop) => deriveCrop(crop, calendar)),
    personas: parseAll(PersonaSchema, [...list(readJson(join(dir, "personas.json")), "personas"), ...extra("personas", "personas")], "페르소나"),
    sellerTypes: parseAll(SellerTypeSchema, [...list(readJson(join(dir, "sellerTypes.json")), "sellerTypes"), ...extra("sellerTypes", "sellerTypes")], "판매자 유형"),
    farmerPersonas: parseAll(FarmerPersonaSchema, [...list(readJson(join(dir, "farmerPersonas.json")), "farmerPersonas"), ...extra("farmerPersonas", "farmerPersonas")], "농가 성향"),
    farms: FarmsSchema.parse(readJson(join(dir, "farms.json"))),
    economy: EconomySchema.parse(readJson(join(dir, "economy.json"))),
    storage: parseAll(StorageEquipmentSchema, [...list(readJson(join(dir, "storage.json")), "equipment"), ...extra("storage", "equipment")], "보관 장비"),
    channels: ChannelsSchema.parse(readJson(join(dir, "channels.json"))),
    variation: existsSync(join(dir, "variation.json")) ? parseItems(VariationSchema, list(readJson(join(dir, "variation.json")), "variation"), "변동 범위") : [],
  };
}

export function loadScenario(path: string): Scenario {
  return ScenarioSchema.parse(readJson(path));
}

/**
 * 지역·사업 단계·광고 채널·공판장·퍼널·지원사업 데이터.
 * 목록형 데이터는 Content처럼 확장 폴더로 늘릴 수 있습니다:
 * content/adChannels/*.json, content/auctions/*.json (공판장), content/supportPrograms/*.json,
 * content/intelLevels/*.json (가격 정보 수준), content/brandStrategies/*.json (브랜드 전략)
 */
export function loadMarketing(dir: string): Marketing {
  const ads = AdChannelsSchema.parse(readJson(join(dir, "adChannels.json")));
  ads.channels.push(...parseItems(AdChannelsSchema.shape.channels.element, extras(dir, "adChannels", "channels"), "광고 채널"));
  const auctions = AuctionsSchema.parse(readJson(join(dir, "auctions.json")));
  auctions.markets.push(...parseItems(AuctionsSchema.shape.markets.element, extras(dir, "auctions", "markets"), "공판장"));
  const support = SupportProgramsSchema.parse(readJson(join(dir, "supportPrograms.json"))).programs;
  support.push(...parseItems(SupportProgramsSchema.shape.programs.element, extras(dir, "supportPrograms", "programs"), "지원사업"));
  const pricing = PricingSchema.parse(readJson(join(dir, "pricing.json")));
  pricing.intelLevels.push(...parseItems(PricingSchema.shape.intelLevels.element, extras(dir, "intelLevels", "intelLevels"), "가격 정보 수준"));
  pricing.intelLevels.sort((a, b) => a.level - b.level);
  pricing.brandStrategies.push(...parseItems(PricingSchema.shape.brandStrategies.element, extras(dir, "brandStrategies", "brandStrategies"), "브랜드 전략"));
  return {
    pricing,
    grades: GradesSchema.parse(readJson(join(dir, "grades.json"))),
    regions: RegionsSchema.parse(readJson(join(dir, "regions.json"))),
    stages: StagesSchema.parse(readJson(join(dir, "businessStages.json"))).stages.sort((a, b) => a.order - b.order),
    ads,
    auctions,
    funnel: FunnelSchema.parse(readJson(join(dir, "funnel.json"))),
    support,
  };
}
