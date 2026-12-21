import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadContent } from "../src/content/load.ts";
import { harvestsPerSeason, toGameDays } from "../src/sim/calendar.ts";
import { CONTENT, ROOT } from "./paths.ts";

const c = loadContent(CONTENT);
const cal = c.calendar;
const catName = new Map(c.categories.map((x) => [x.id, x.name]));
const L: string[] = [];
L.push("# 작물 재배력 (자동 생성: `npm run crops`)", "");
L.push(`게임 달력: 1년 12개월, 한 달 = 게임 ${cal.daysPerMonth}일 (실제 ${cal.realDaysPerMonth}일 ≈ 게임 1일 ${(cal.realDaysPerMonth / cal.daysPerMonth).toFixed(1)}일)`, "");
L.push("범례: 🌱 심기 · 🧺 수확 · 🌱🧺 둘 다", "");
L.push("| 작물 | 품목군 | 청도 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |");
L.push("|---|---|---|" + "---|".repeat(12));
for (const cr of c.crops) {
  const cells = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const p = cr.plantMonths.includes(m), h = cr.harvestMonths.includes(m);
    return p && h ? "🌱🧺" : p ? "🌱" : h ? "🧺" : "";
  });
  L.push(`| ${cr.name} | ${catName.get(cr.category)} | ${cr.cheongdo ? "●" : ""} | ${cells.join(" | ")} |`);
}
L.push("", "## 생산 기간과 경제 수치", "");
L.push("| 작물 | 유형 | 첫 수확까지 (실제 → 게임) | 재수확 간격 | 시즌 수확 횟수 | 단위 | 밭 1칸 수확량 | 기준가 | 생산 단가 | 마진율 | 보관 (게임일) |");
L.push("|---|---|---|---|---|---|---|---|---|---|---|");
for (const cr of c.crops) {
  const first = cr.kind === "perennial"
    ? `묘목 ${cr.yearsToFirstHarvest}년 (게임 ${cr.yearsToFirstHarvest}년)`
    : `${cr.growDays}일 → ${toGameDays(cal, cr.growDays)}일`;
  const regrow = cr.regrowDays ? `${cr.regrowDays}일 → ${toGameDays(cal, cr.regrowDays)}일` : "-";
  const margin = (((cr.basePrice - cr.productionCost) / cr.basePrice) * 100).toFixed(0);
  L.push(`| ${cr.name} | ${cr.kind === "perennial" ? "여러해살이" : "한해살이"} | ${first} | ${regrow} | ${harvestsPerSeason(cal, cr)} | ${cr.unit} | ${cr.yieldPerPlot} | ${cr.basePrice.toLocaleString()} | ${cr.productionCost.toLocaleString()} | ${margin}% | ${toGameDays(cal, cr.shelfLifeDays)} |`);
}
L.push("", "## 메모", "");
for (const cr of c.crops) L.push(`- **${cr.name}**: ${cr.note}${cr.verified ? "" : " _(재배력 미검증)_"}`);
const out = join(ROOT, "docs/crop-calendar.md");
writeFileSync(out, L.join("\n") + "\n");
console.log(L.join("\n"));
