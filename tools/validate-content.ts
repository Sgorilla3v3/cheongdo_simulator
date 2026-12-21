import { join } from "node:path";
import { loadContent, loadMarketing, loadScenario } from "../src/content/load.ts";
import { validateContent, validateMarketing } from "../src/content/validate.ts";
import { CONTENT, arg } from "./paths.ts";

const c = loadContent(arg("content") ?? CONTENT);
const scenario = loadScenario(arg("scenario") ?? join(CONTENT, "scenarios/default.json"));
const issues = [...validateContent(c, scenario), ...validateMarketing(c, loadMarketing(arg("content") ?? CONTENT))];
const errors = issues.filter((i) => i.level === "error");
const warns = issues.filter((i) => i.level === "warn");
console.log(`작물 ${c.crops.length} · 페르소나 ${c.personas.length} · 판매자 유형 ${c.sellerTypes.length} · 결정 요인 ${c.factors.length} · 품목군 ${c.categories.length}`);
const showAll = process.argv.includes("--all");
const quiet = (i: { msg: string }) => !showAll && (i.msg.includes("미검증") || i.msg.includes("반응도 없음"));
for (const i of errors) console.log(`  ✗ ${i.msg}`);
for (const i of warns.filter((w) => !quiet(w))) console.log(`  ! ${i.msg}`);
const hidden = warns.filter(quiet).length;
if (hidden) console.log(`  (미검증 추정치 경고 ${hidden}건 생략, --all 로 표시)`);
console.log(errors.length ? `오류 ${errors.length}건` : "오류 없음");
process.exit(errors.length ? 1 : 0);
