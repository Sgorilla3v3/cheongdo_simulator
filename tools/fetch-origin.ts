/**
 * 산지공판장 경매 자료 수집 (aT 전국 산지공판장 거래정보 조회, 공공데이터포털 15156054)
 *
 * 청도 농협 공판장처럼 도매시장 밖 산지공판장의 경매 한 건 단위 자료입니다. 내 컴퓨터에서 실행합니다 (해외 IP 차단).
 * 인증키는 저장소 폴더 .env의 DATA_GO_KR_ORIGIN_KEY (비우면 DATA_GO_KR_KEY).
 *
 *   npm run fetch-origin -- auto --push                 # 받을 연도를 물어봄 (Enter = 2024). 청도 공판장 3곳을 받고 GitHub에 올림
 *   npm run fetch-origin -- auto --years 2024-2025 --push   # 묻지 않고 바로
 *   npm run fetch-origin -- auto --halls 6228200903,... --push   # 공판장 코드를 직접 줄 때
 *
 * 명세서(첨부 xlsx): 서비스 URL .../originTrialHall/dealings, 정산일자(YYYYMMDD)와 공판장코드 필수.
 * 기본 공판장은 청도 3곳(청도농협, 청도농협경매식집하장, 대구경북능금농협청도지소). 다른 곳은 data/origin/halls.csv에서 코드를 찾아 --halls로.
 *
 * 결과
 * - data/origin/api.json        : 찾은 기능 경로·날짜 형식·응답 필드·고른 공판장
 * - data/origin/halls.csv       : 공판장 코드표 (코드 없이 부를 수 있을 때)
 * - data/origin/<공판장코드>.csv : 관심 품목(복숭아·단감·떫은감·대추·미나리) 경매 원본 행 (경매 한 건 = 한 행)
 * - data/origin/fetched.csv     : 받은 (날짜·공판장). 다시 실행하면 건너뜀
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = join(import.meta.dirname, "..");
// --url 로 요청 주소 전체를 주면 그 주소를 씀 (마이페이지 활용신청 현황·명세서에 있는 주소, ? 앞까지)
const URL_ARG = (() => { const i = process.argv.indexOf("--url"); return i >= 0 ? process.argv[i + 1]?.split("?")[0]?.replace(/\/+$/, "") : undefined; })();
let BASE = URL_ARG ?? "https://apis.data.go.kr/B552845/originTrialHall/dealings"; // 명세서 서비스 URL
const OUT = join(ROOT, "data", "origin");
const PAGE = 1000;
const OPS = ["", "trades"];

// .env 읽기 (DATA_GO_KR_*KEY=값)
const ENV_FILE = join(ROOT, ".env");
if (existsSync(ENV_FILE)) {
  for (const line of readFileSync(ENV_FILE, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = line.match(/^\s*(DATA_GO_KR_[A-Z_]*KEY)\s*=\s*["']?([^"'\s]+)["']?\s*$/);
    if (m && !process.env[m[1]!]) process.env[m[1]!] = m[2];
  }
}
const key = process.env.DATA_GO_KR_ORIGIN_KEY || process.env.DATA_GO_KR_KEY;
if (!key) { console.error(`인증키가 없습니다. ${ENV_FILE} 에 DATA_GO_KR_KEY=인증키 를 적어 주세요.`); process.exit(1); }

type Row = Record<string, string>;
type Api = { base?: string; op: string; dateFmt: "compact" | "dash"; fields?: string[]; halls?: string[]; hallNames?: Record<string, string> };
class ApiError extends Error { constructor(public kind: "noService" | "limit" | "key" | "param" | "other", msg: string) { super(msg); } }
let calls = 0;

const fmt = (day: string, f: Api["dateFmt"]) => (f === "compact" ? day.replaceAll("-", "") : day);

async function call(op: string, cond: Record<string, string>, page: number, rows = PAGE): Promise<{ rows: Row[]; total: number }> {
  const params = new URLSearchParams({ serviceKey: key!, returnType: "json", pageNo: String(page), numOfRows: String(rows) });
  for (const [k, v] of Object.entries(cond)) params.set(`cond[${k}]`, v);
  const url = `${BASE}${op ? `/${op}` : ""}?${params}`;
  for (let attempt = 0; ; attempt++) {
    calls++;
    let text = "";
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      text = await res.text();
    } catch (e) {
      if (attempt >= 2) throw new ApiError("other", `접속 실패: ${(e as Error).message}`);
      console.warn(`  다시 시도 (${(e as Error).message.slice(0, 100)})`);
      await new Promise((ok) => setTimeout(ok, 5000 * 2 ** attempt));
      continue;
    }
    if (/NO_OPENAPI_SERVICE/.test(text)) throw new ApiError("noService", "기능 경로 없음");
    if (/LIMITED_NUMBER_OF_SERVICE_REQUESTS|EXCEEDS_LIMIT/.test(text)) throw new ApiError("limit", "하루 호출 한도");
    if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_ACCESS_DENIED|UNREGISTERED_IP/.test(text)) throw new ApiError("key", text.slice(0, 300));
    let json: any;
    try { json = JSON.parse(text); } catch { throw new ApiError("other", `JSON이 아닌 응답: ${text.slice(0, 300)}`); }
    const r = json.response ?? json;
    const code = String(r.header?.resultCode ?? "0");
    if (code === "03") return { rows: [], total: 0 };
    if (code === "22") throw new ApiError("limit", "하루 호출 한도");
    if (code !== "0" && code !== "00") throw new ApiError(code === "10" || code === "11" ? "param" : "other", `resultCode ${code} ${r.header?.resultMsg ?? ""}`);
    const box = r.body?.items;
    let out = (box && typeof box === "object" && !Array.isArray(box) ? box.item : box) ?? [];
    if (!Array.isArray(out)) out = [out];
    return { rows: out, total: Number(r.body?.totalCount ?? out.length) };
  }
}

async function all(op: string, cond: Record<string, string>, maxPages = 200): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const { rows, total } = await call(op, cond, page);
    out.push(...rows);
    if (!rows.length || out.length >= total) break;
  }
  return out;
}

/** 이 행의 공판장 코드·이름 (응답 영문명을 몰라서 값 모양으로 찾음) */
const hallCode = (r: Row) => String(r.trhl_cd ?? Object.entries(r).find(([k]) => /trhl.*cd|hall.*cd/i.test(k))?.[1] ?? "");
const hallName = (r: Row) => String(r.trhl_nm ?? Object.entries(r).find(([k]) => /(trhl|hall|whsl_mrkt|mrkt).*nm/i.test(k))?.[1] ?? "");

/**
 * 청도 공판장 (명세서 첨부 코드표, data/origin/halls.csv)
 * 경북 청도 주변: 경산농협공판장 5158200100, 대구경북원예농협 5048201400, 밀양농협공판장지점 6158204838
 */
const CHEONGDO_HALLS: Record<string, string> = { "1108230054": "청도농협", "6158201146": "청도농협경매식집하장", "5158200978": "대구경북능금농협청도지소" };
/** 관심 품목 (상품 대분류+중분류): 복숭아·단감·떫은감(과실)·대추·떫은감(특용)·미나리 */
const DEFAULT_ITEMS = ["0604", "0605", "0606", "0702", "0712", "1009"];
// --items 0608,0603 처럼 다른 품목을 받을 수 있음 (받은 기록은 품목 묶음별로 따로)
const ITEMS_ARG = (() => { const i = process.argv.indexOf("--items"); return i >= 0 ? process.argv[i + 1]?.split(",").filter(Boolean) : undefined; })();
const ITEM_CODES = new Set(ITEMS_ARG ?? DEFAULT_ITEMS);
const doneKey = (day: string, hall: string) => (ITEMS_ARG ? `${day}|${hall}|${[...ITEM_CODES].sort().join("+")}` : `${day}|${hall}`);
const wanted = (r: Row) => ITEM_CODES.has(`${r.gds_lclsf_cd ?? ""}${r.gds_mclsf_cd ?? ""}`);

const csvCell = (v: unknown) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** 기능 경로·날짜 형식 찾기 */
async function probe(day: string, halls: string[]): Promise<Api> {
  const apiPath = join(OUT, "api.json");
  if (existsSync(apiPath) && !URL_ARG) { const saved: Api = JSON.parse(readFileSync(apiPath, "utf8")); if (saved.base) BASE = saved.base; return saved; }
  console.log(`[1/3] 기능 경로 찾기 (${BASE})`);
  for (const op of URL_ARG ? [""] : OPS) {
    for (const dateFmt of ["compact"] as const) { // 명세서: YYYYMMDD
      const cond: Record<string, string> = { "clcln_ymd::EQ": fmt(day, dateFmt) };
      if (halls[0]) cond["trhl_cd::EQ"] = halls[0];
      try {
        const { rows, total } = await call(op, cond, 1, 10);
        console.log(`  /${op} (날짜 ${fmt(day, dateFmt)}): 응답 있음, ${total}행`);
        return { base: BASE, op, dateFmt, fields: rows[0] ? Object.keys(rows[0]) : undefined };
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        if (e.kind === "noService") { console.log(`  /${op}: 없음`); break; }
        if (e.kind === "param") { console.log(`  /${op}: 응답 있음 (${e.message}), 공판장 코드가 필요할 수 있음`); return { base: BASE, op, dateFmt }; }
        throw e;
      }
    }
  }
  throw new ApiError("noService", "기능 경로를 찾지 못했습니다");
}

/** 공판장 코드 없이 하루치를 받아 공판장 코드표를 만들고, 이름에 '청도'가 든 곳을 고름 */
async function findHalls(api: Api, days: string[]): Promise<{ codes: string[]; names: Record<string, string> }> {
  console.log("[2/3] 청도 공판장 찾기 (공판장 코드 없이 하루치 받기)");
  const seen = new Map<string, { name: string; n: number; cheongdo: number }>();
  for (const day of days) {
    let rows: Row[];
    try { rows = await all(api.op, { "clcln_ymd::EQ": fmt(day, api.dateFmt) }, 30); }
    catch (e) { if (e instanceof ApiError && e.kind === "param") return { codes: [], names: {} }; throw e; }
    if (rows[0] && !api.fields) api.fields = Object.keys(rows[0]);
    for (const r of rows) {
      const c = hallCode(r); if (!c) continue;
      const s = seen.get(c) ?? { name: hallName(r), n: 0, cheongdo: 0 };
      s.n++; if (Object.values(r).some((v) => typeof v === "string" && v.includes("청도"))) s.cheongdo++;
      seen.set(c, s);
    }
    console.log(`  ${day}: ${rows.length.toLocaleString()}행, 공판장 ${seen.size}곳`);
  }
  writeFileSync(join(OUT, "halls.csv"), ["공판장코드,이름,행 수,청도 들어간 행", ...[...seen].map(([c, s]) => [c, s.name, s.n, s.cheongdo].map(csvCell).join(","))].join("\n") + "\n");
  const pick = [...seen].filter(([, s]) => s.name.includes("청도"));
  return { codes: pick.map(([c]) => c), names: Object.fromEntries(pick.map(([c, s]) => [c, s.name])) };
}

function* days(from: string, to: string) {
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0) yield d.toISOString().slice(0, 10); // 일요일 건너뜀
  }
}

async function fetchRange(api: Api, halls: string[], from: string, to: string) {
  const donePath = join(OUT, "fetched.csv");
  const done = new Set(existsSync(donePath) ? readFileSync(donePath, "utf8").trim().split("\n").slice(1) : []);
  if (!existsSync(donePath)) writeFileSync(donePath, "날짜|공판장\n");
  let kept = 0, got = 0;
  for (const hall of halls) {
    const path = join(OUT, `${hall}.csv`);
    let header: string[] | undefined = existsSync(path) ? readFileSync(path, "utf8").split("\n", 1)[0]!.split(",") : undefined;
    for (const day of days(from, to)) {
      if (done.has(doneKey(day, hall))) continue;
      const rows = await all(api.op, { "clcln_ymd::EQ": fmt(day, api.dateFmt), "trhl_cd::EQ": hall });
      got += rows.length;
      const keep = rows.filter(wanted);
      if (keep.length) {
        if (!header) { header = Object.keys(keep[0]!); writeFileSync(path, header.join(",") + "\n"); }
        appendFileSync(path, keep.map((r) => header!.map((h) => csvCell(r[h])).join(",")).join("\n") + "\n");
        kept += keep.length;
      }
      appendFileSync(donePath, `${doneKey(day, hall)}\n`);
      if (day.endsWith("-01") || day.endsWith("-15")) console.log(`  ${hall} ${day}까지 · 받은 행 ${got.toLocaleString()}, 관심 품목 ${kept.toLocaleString()} · 호출 ${calls}`);
    }
  }
  console.log(`받은 행 ${got.toLocaleString()} 중 관심 품목 ${kept.toLocaleString()}행 저장 (${OUT})`);
}

function gitPush() {
  const changed = execFileSync("git", ["status", "--porcelain", "data/origin"], { cwd: ROOT, encoding: "utf8" }).trim();
  if (!changed) { console.log("올릴 새 자료가 없어 push하지 않았습니다."); return; }
  const git = (...a: string[]) => execFileSync("git", a, { stdio: "inherit", cwd: ROOT });
  try {
    git("add", "data/origin");
    git("commit", "-m", "산지공판장 경매 자료 (npm run fetch-origin -- auto)");
    git("push");
    console.log("GitHub에 올렸습니다.");
  } catch {
    console.error("git 커밋·push 실패. 바뀐 것이 없거나, git config user.name/user.email 설정이나 로그인이 필요할 수 있습니다.");
  }
}

/** 받을 기간 고르기: --year 2025 · --years 2024-2025 · --from/--to, 없으면 물어봄 (Enter = 기본값) */
async function pickRange(args: string[], def: string): Promise<{ from: string; to: string }> {
  const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
  const yesterday = new Date(Date.now() - 86_400_000 + 9 * 3_600_000).toISOString().slice(0, 10);
  const clamp = (d: string) => (d > yesterday ? yesterday : d);
  if (opt("from") || opt("to")) return { from: opt("from") ?? "2024-01-01", to: clamp(opt("to") ?? yesterday) };
  let ans = opt("years") ?? opt("year");
  if (!ans && process.stdin.isTTY) {
    const { createInterface } = await import("node:readline/promises");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    ans = (await rl.question(`받을 연도를 입력하세요 (예: 2025 · 2024-2025 · 2025-03~2025-06, Enter = ${def}): `)).trim();
    rl.close();
  }
  ans = ans || def;
  const m = ans.match(/^(\d{4})(?:-(\d{2}))?\s*(?:[-~]\s*(\d{4})(?:-(\d{2}))?)?$/);
  if (!m) { console.error(`기간을 알아듣지 못했습니다: ${ans}`); process.exit(1); }
  const [, y1, m1, y2, m2] = m;
  const endOfMonth = (y: string, mo: string) => new Date(Date.UTC(Number(y), Number(mo), 0)).toISOString().slice(0, 10);
  const from = `${y1}-${m1 ?? "01"}-01`;
  const to = y2 ? (m2 ? endOfMonth(y2, m2) : `${y2}-12-31`) : m1 ? endOfMonth(y1!, m1) : `${y1}-12-31`;
  const r = { from, to: clamp(to) };
  if (r.from > r.to) { console.error(`받을 수 있는 날짜가 없습니다 (${r.from} ~ ${r.to}). 어제까지만 받을 수 있습니다.`); process.exit(1); }
  console.log(`기간: ${r.from} ~ ${r.to}`);
  return r;
}

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
if (args[0] !== "auto") { console.error("명령: auto [--year 2025 | --years 2024-2025 | --from 2024-01-01 --to 2024-12-31] [--halls 코드,코드] [--push]"); process.exit(1); }
const { from, to } = await pickRange(args, "2024");
let halls = (opt("halls") ?? "").split(",").filter(Boolean);
mkdirSync(OUT, { recursive: true });
let api: Api | undefined;
try {
  api = await probe("2024-10-15", halls.length ? halls : Object.keys(CHEONGDO_HALLS));
  writeFileSync(join(OUT, "api.json"), JSON.stringify(api, null, 2));
  console.log(`  기능 경로 /${api.op}, 날짜 형식 ${api.dateFmt === "compact" ? "YYYYMMDD" : "YYYY-MM-DD"}`);
  if (!halls.length) halls = api.halls ?? Object.keys(CHEONGDO_HALLS);
  if (!halls.length) {
    const found = await findHalls(api, ["2024-10-15", "2024-03-14", "2024-07-25"]);
    halls = found.codes; api.halls = halls; api.hallNames = found.names;
    writeFileSync(join(OUT, "api.json"), JSON.stringify(api, null, 2));
    if (!halls.length) {
      console.error("\n청도 공판장 코드를 찾지 못했습니다. 공판장 코드 없이는 부를 수 없거나, 이름에 '청도'가 든 공판장이 없습니다.");
      console.error("API 페이지 첨부 파일(코드 정보)에서 청도 공판장 코드를 찾아 --halls 코드,코드 로 넣어 주세요. data/origin/halls.csv 도 확인해 보세요.");

    } else console.log(`  고른 공판장: ${halls.map((c) => `${c} ${found.names[c]}`).join(" · ")}`);
  }
  if (halls.length) {
    console.log(`[3/3] ${from} ~ ${to} 받기 (공판장 ${halls.length}곳 × 약 ${[...days(from, to)].length}일)`);
    await fetchRange(api, halls, from, to);
  }
} catch (e) {

  if (e instanceof ApiError && e.kind === "limit") console.error("\n하루 호출 한도에 닿았습니다. 받은 만큼 저장했습니다. 내일 같은 명령을 다시 실행하면 이어 받습니다.");
  else if (e instanceof ApiError && e.kind === "key") console.error(`\n인증키가 이 API에 아직 등록되지 않았습니다. 데이터포털에서 '전국 산지공판장 거래정보 조회' 활용신청을 했는지, 승인 뒤 1~2시간 지났는지 확인해 주세요.\n${e.message}`);
  else if (e instanceof ApiError && e.kind === "noService") console.error(`\n이 주소에는 서비스가 없습니다 (${BASE}).\n데이터포털 마이페이지 → 활용신청 현황 → 이 API → 요청 주소(또는 명세서의 "요청주소")를 찾아 이렇게 실행해 주세요:\n  npm run fetch-origin -- auto --url https://apis.data.go.kr/.../... --push`);
  else console.error("\n오류:", (e as Error).message);
}
console.log(`호출 ${calls}건`);
if (args.includes("--push") && existsSync(OUT)) gitPush();
