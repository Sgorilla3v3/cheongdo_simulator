import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadContent, loadMarketing } from "../src/content/load.ts";
import { harvestsPerSeason, toGameDays } from "../src/sim/calendar.ts";
import { auctionRate } from "../src/sim/auction.ts";
import { CONTENT, ROOT } from "./paths.ts";

const m = loadMarketing(CONTENT);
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
L.push("", "## 생산 기간", "");
L.push("| 작물 | 유형 | 첫 수확까지 (실제 → 게임) | 재수확 간격 | 시즌 수확 횟수 | 단위 | 보관 (게임일) |");
L.push("|---|---|---|---|---|---|---|");
for (const cr of c.crops) {
  const first = cr.kind === "perennial"
    ? `묘목 ${cr.yearsToFirstHarvest}년 (게임 ${cr.yearsToFirstHarvest}년)`
    : `${cr.growDays}일 → ${toGameDays(cal, cr.growDays)}일`;
  const regrow = cr.regrowDays ? `${cr.regrowDays}일 → ${toGameDays(cal, cr.regrowDays)}일` : "-";
  L.push(`| ${cr.name} | ${cr.kind === "perennial" ? "여러해살이" : "한해살이"} | ${first} | ${regrow} | ${harvestsPerSeason(cal, cr)} | ${cr.unit} | ${toGameDays(cal, cr.shelfLifeDays)} |`);
}
L.push("", "## 10a(300평) 기준 경제 수치 (밭 1칸 = 1a, 근거는 아래 수치 근거 참고)", "");
L.push("경영비는 자재·기계·기타이며 노동비와 판매비는 따로 계산합니다. 경락 기대가 = 기준가 × 산지 경락 비율.", "");
L.push("| 작물 | 연 수량 | 연 판매 단위 | 소비자 기준가 | 경락 기대가 | 경락 기준 조수입 | 경영비 | 노동 시간 | 단위당 경영비 |");
L.push("|---|---|---|---|---|---|---|---|---|");
for (const cr of c.crops) {
  const rate = auctionRate(m.auctions, cr);
  const units = cr.yieldPerPlot * harvestsPerSeason(cal, cr) * 10;
  const f = cr.farming;
  const won = (n: number) => Math.round(n).toLocaleString();
  L.push(`| ${cr.name} | ${f ? `${won(f.yieldKgPer10a)}kg` : "-"} | ${won(units)} | ${won(cr.basePrice)} | ${won(cr.basePrice * rate)} | ${won(units * cr.basePrice * rate)} | ${won(cr.operatingCostPerPlot * 10)} | ${won(cr.laborHoursPerPlot * 10)}시간 | ${won(cr.productionCost)} |`);
}
L.push("", "## 수치 근거", "");
L.push("경영비는 소득조사 경영비에서 고용노동비·토지임차료·감가상각을 뺀 값입니다 (게임은 셋을 따로 계산). 원장이 없는 작목은 소득조사 경영비 × 0.8로 환산했습니다. ✔ = 2025 농산물소득자료집 원장으로 맞춘 작목.", "");
for (const cr of c.crops) L.push(`- **${cr.name}**${cr.farming?.verified ? " ✔" : ""}: ${cr.farming?.source ?? "직접 입력"}`);
L.push("", "## 메모", "");
for (const cr of c.crops) L.push(`- **${cr.name}**: ${cr.note}${cr.verified ? "" : " _(재배력 미검증)_"}`);
const out = join(ROOT, "docs/crop-calendar.md");
writeFileSync(out, L.join("\n") + "\n");
console.log(L.join("\n"));
