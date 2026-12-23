/**
 * 공판장·도매시장 경락 정산 자료 수집 (aT 전국 공영도매시장 정산정보, 공공데이터포털 15141809)
 *
 * 내 컴퓨터에서 실행합니다. 이 API는 해외 IP(클라우드 서버)를 받지 않는 경우가 있어 클라우드 세션에서는 연결이 끊깁니다.
 * 인증키는 공공데이터포털 마이페이지의 "일반 인증키(Decoding)"를 환경변수로 넣습니다. 채팅·파일에 적지 않습니다.
 *
 * API 규격(명세서 xlsx): 도매시장코드(whsl_mrkt_cd)와 거래정산일자(trd_clcln_ymd, 하루)는 필수, 기간 검색은 없음.
 * 그래서 시장 × 하루씩 부릅니다.
 *
 *   # 한 번에 (추천): 인증키를 물어보고, 시장·품목 코드를 찾아 2024~2025년을 받고, GitHub에 올림
 *   npm run fetch-auction -- auto --push        # 받을 연도를 물어봄 (Enter = 2024). --years 2024-2025 로 바로 줄 수도 있음
 *
 *   # 1) 코드 찾기: 후보 시장 코드마다 그날 자료를 받아, 자료가 있는 시장과 품목 코드표를 만듦 (감·복숭아·대추·미나리 줄을 보여 줌)
 *   DATA_GO_KR_KEY=... npm run fetch-auction -- discover 2025-10-15
 *   DATA_GO_KR_KEY=... npm run fetch-auction -- discover 2025-10-15 --markets 110001,220001
 *
 *   # 2) 받기: 시장 코드, 품목 코드(대분류+중분류 4자리), 기간
 *   DATA_GO_KR_KEY=... npm run fetch-auction -- fetch --markets 110001,220001 --items 0602,0603 --from 2023-01-01 --to 2025-12-31
 *
 * 결과
 * - data/auction/codes-<날짜>.csv : 시장·법인·품목 코드표 (discover)
 * - data/auction/<품목코드>.csv  : 날짜 × 시장 × 품목 × 등급별 거래량(kg)·금액·kg당 평균·최저·최고가 (fetch). 같은 날짜를 다시 받으면 덮어씀
 *
 * 하루 호출 한도는 개발계정 10,000건입니다. 시장 하나 × 하루 × 품목 하나가 보통 1건이라, 3년 × 시장 2곳 × 품목 2개는 약 4,000건입니다.
 * 한도에 닿으면 멈추고, 같은 명령을 다음 날 다시 실행하면 받은 날짜는 건너뜁니다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const URL = "https://apis.data.go.kr/B552845/katSale/trades";
const OUT = join(import.meta.dirname, "..", "data", "auction");
const PAGE = 1000;
const TARGETS = ["감", "반시", "복숭아", "대추", "미나리", "사과", "배"];
/**
 * 후보 도매시장 코드 (확인 안 됨, discover로 자료가 있는지 확인). 대구·경북권과 서울 가락이 청도 출하의 주 판로.
 * 공식 코드는 aT 농축수산물 표준코드 API(공공데이터포털 15141818)에 있음
 */
const CANDIDATE_MARKETS = ["110001", "110008", "210001", "210009", "220001", "220002", "230001", "230003", "240001", "250001", "250003", "260101", "310101", "310401", "330101", "340101", "350101", "350301", "360301", "370101", "370401", "380101", "380201"];

/** 인증키: 환경변수가 없으면 화면에 안 보이게 물어봄 (파일에 저장하지 않음) */
async function askHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) return "";
  process.stdout.write(question);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  return new Promise((done) => {
    let s = "";
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off("data", onData); process.stdout.write("\n"); done(s.trim()); return; }
        if (c === "\u0003") process.exit(130);
        if (c === "\u007f" || c === "\b") s = s.slice(0, -1); else s += c;
      }
    };
    process.stdin.on("data", onData);
  });
}
// 저장소 폴더의 .env 파일. .gitignore에 있어 GitHub에 올라가지 않음 (.env.example 참고)
//   DATA_GO_KR_KEY=        공영도매시장 정산정보 (katSale)
//   DATA_GO_KR_ORIGIN_KEY= 산지공판장 거래정보 (originTrialHall). 비우면 DATA_GO_KR_KEY를 씀
const ENV_FILE = join(import.meta.dirname, "..", ".env");
if (existsSync(ENV_FILE)) {
  for (const line of readFileSync(ENV_FILE, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const m = line.match(/^\s*(DATA_GO_KR_[A-Z_]*KEY)\s*=\s*["']?([^"'\s]+)["']?\s*$/);
    if (m && !process.env[m[1]!]) process.env[m[1]!] = m[2];
  }
  if (!process.env.DATA_GO_KR_KEY) console.warn(`${ENV_FILE}에 DATA_GO_KR_KEY=... 줄이 없습니다.`);
}
const key = process.env.DATA_GO_KR_KEY || await askHidden("공공데이터포털 인증키(Decoding)를 붙여 넣고 Enter (화면에 안 보임, 안 되면 .env 파일을 쓰세요): ");
if (!key) {
  console.error(`인증키가 없습니다. 저장소 폴더에 .env 파일을 만들고 한 줄 적어 주세요: DATA_GO_KR_KEY=인증키\n  (${ENV_FILE})`);
  process.exit(1);
}

type Row = Record<string, string>;
let calls = 0;

async function call(cond: Record<string, string>, page: number): Promise<{ rows: Row[]; total: number }> {
  const params = new URLSearchParams({ serviceKey: key!, returnType: "json", pageNo: String(page), numOfRows: String(PAGE) });
  for (const [k, v] of Object.entries(cond)) params.set(`cond[${k}]`, v);
  for (let attempt = 0; ; attempt++) {
    calls++;
    try {
      const res = await fetch(`${URL}?${params}`, { signal: AbortSignal.timeout(60_000) });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      let json: any;
      try { json = JSON.parse(text); } catch { throw new Error(`JSON이 아닌 응답 (인증키나 IP 문제일 수 있음): ${text.slice(0, 200)}`); }
      const r = json.response ?? {};
      const code = String(r.header?.resultCode ?? "0");
      if (code === "03") return { rows: [], total: 0 }; // 데이터 없음
      if (code !== "0" && code !== "00") throw new Error(`resultCode ${code} ${r.header?.resultMsg ?? ""}`);
      const box = r.body?.items;
      let rows = (box && typeof box === "object" && !Array.isArray(box) ? box.item : box) ?? [];
      if (!Array.isArray(rows)) rows = [rows];
      return { rows, total: Number(r.body?.totalCount ?? 0) };
    } catch (e) {
      if (attempt >= 2) throw e;
      console.warn(`  다시 시도 (${(e as Error).message.slice(0, 120)})`);
      await new Promise((ok) => setTimeout(ok, 5000 * 2 ** attempt));
    }
  }
}

async function all(cond: Record<string, string>, onPage?: (rows: Row[]) => void): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 1; ; page++) {
    const { rows, total } = await call(cond, page);
    out.push(...rows);
    onPage?.(rows);
    if (!rows.length || out.length >= total) return out;
  }
}

const csvCell = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const writeCsv = (path: string, header: string[], rows: unknown[][]) =>
  writeFileSync(path, [header.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n") + "\n");
function readCsv(path: string): string[][] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8").trim().split("\n").slice(1).map((line) => {
    const cells: string[] = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ",") { cells.push(cur); cur = ""; } else cur += ch;
    }
    cells.push(cur);
    return cells;
  });
}

/** 후보 시장마다 하루치를 받아 코드표 만들기. 응답 필드 이름도 화면에 보여 줌. 받은 원본 행을 돌려줌 */
async function discover(day: string, markets: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (const mk of markets) {
    const got = await all({ "whsl_mrkt_cd::EQ": mk, "trd_clcln_ymd::EQ": day });
    console.log(`  시장 ${mk}: ${got.length ? `${got[0]!.whsl_mrkt_nm ?? ""} ${got.length.toLocaleString()}행` : "자료 없음"}`);
    rows.push(...got);
  }
  if (!rows.length) { console.log("자료가 없습니다. 경매가 있었던 평일 날짜로 다시 해 보세요. 인증키·IP 문제면 위에 오류가 나옵니다."); return rows; }
  console.log(`받은 행 ${rows.length.toLocaleString()} · 호출 ${calls}건`);
  console.log("응답 필드:", Object.keys(rows[0]!).join(", "));
  const cols = ["whsl_mrkt_cd", "whsl_mrkt_nm", "corp_cd", "corp_nm", "gds_lclsf_cd", "gds_lclsf_nm", "gds_mclsf_cd", "gds_mclsf_nm", "gds_sclsf_cd", "gds_sclsf_nm"];
  const groups = new Map<string, { row: Row; n: number; kg: number }>();
  for (const r of rows) {
    const k = cols.map((f) => r[f]).join("|");
    const g = groups.get(k) ?? { row: r, n: 0, kg: 0 };
    g.n++; if (r.unit_nm === "kg") g.kg += Number(r.unit_tot_qty) || 0;
    groups.set(k, g);
  }
  mkdirSync(OUT, { recursive: true });
  const path = join(OUT, `codes-${day}.csv`);
  writeCsv(path, [...cols, "행 수", "거래량kg"], [...groups.values()].map((g) => [...cols.map((f) => g.row[f]), g.n, Math.round(g.kg)]));
  console.log(`코드표: ${path}`);
  const hits = [...groups.values()].filter((g) => ["gds_mclsf_nm", "gds_sclsf_nm"].some((f) => TARGETS.some((x) => (g.row[f] ?? "").includes(x))));
  console.log(`\n관심 품목이 든 줄 (${TARGETS.join("·")}):`);
  for (const g of hits.slice(0, 80)) console.log(`  시장 ${g.row.whsl_mrkt_cd} ${g.row.whsl_mrkt_nm} · ${g.row.corp_nm} · 품목코드 ${g.row.gds_lclsf_cd}${g.row.gds_mclsf_cd} ${g.row.gds_mclsf_nm} / ${g.row.gds_sclsf_nm} (${g.n}행, ${Math.round(g.kg).toLocaleString()}kg)`);
  return rows;
}

/** 관심 품목 → 품목 중분류·소분류 이름이 이 중 하나와 같거나, contains 중 하나를 포함하면 그 품목 코드를 받음 ("감귤"이 "감"에 걸리지 않게) */
const AUTO_ITEMS: Record<string, { exact: string[]; contains: string[] }> = {
  "감(반시)": { exact: ["감", "단감", "떫은감"], contains: ["반시", "홍시", "연시", "대봉"] },
  복숭아: { exact: [], contains: ["복숭아", "천도"] },
  대추: { exact: [], contains: ["대추"] },
  미나리: { exact: [], contains: ["미나리"] },
};
/** 이름에 관심 품목 말이 들어 있어도 다른 작물인 것 (대추방울토마토, 양미나리=셀러리, 향미나리=파세리) */
const NOT_ITEM = /방울토마토|대추방울|셀러리|파세리|양미나리|향미나리|감귤|감자/;
const matchItem = (r: Row) => [r.gds_mclsf_nm ?? "", r.gds_sclsf_nm ?? ""].some((nm) => NOT_ITEM.test(nm)) ? undefined
  : Object.entries(AUTO_ITEMS).find(([, w]) => [r.gds_mclsf_nm ?? "", r.gds_sclsf_nm ?? ""].some((nm) =>
  w.exact.includes(nm.trim()) || w.contains.some((x) => nm.includes(x))));
/** 품목마다 거래가 많은 날 (코드 찾기용) */
const SAMPLE_DAYS = ["2025-10-15", "2025-07-25", "2025-03-14"];

/** 한 번에: 시장·품목 코드를 찾고 기간 자료를 받은 뒤 (원하면) GitHub에 올림 */
/** 쓸 품목 코드 (이름이 비슷한 다른 작물 0806·1304·1308 제외) */
const GOOD_ITEMS = new Set(["0604", "0605", "0606", "0702", "0712", "1009"]);

async function auto(from: string, to: string, topMarkets: number, push: boolean, rediscover: boolean) {
  const choicePath = join(OUT, "auto-choice.txt");
  if (!rediscover && existsSync(choicePath)) {
    // 지난번에 고른 시장·품목을 그대로 씀 (코드 찾기 호출을 아낌). 다시 고르려면 --rediscover
    const txt = readFileSync(choicePath, "utf8");
    const line = (k: string) => (txt.match(new RegExp(`^${k}: (.*)$`, "m"))?.[1] ?? "").split(",").filter(Boolean);
    const codes = line("품목").filter((c) => GOOD_ITEMS.has(c)), markets = line("시장");
    if (codes.length && markets.length) {
      console.log(`지난번에 고른 시장 ${markets.join(",")} · 품목 ${codes.join(",")} 로 받습니다 (다시 고르려면 --rediscover)`);
      try { await fetchRange(codes, markets, from, to); }
      catch (e) { console.error(`\n멈춤: ${(e as Error).message}\n받은 만큼은 저장했습니다. 한도 때문이면 내일 같은 명령으로 이어 받습니다.`); }
      if (push) gitPush();
      return;
    }
  }
  console.log(`[1/3] 자료가 있는 시장 찾기 (${SAMPLE_DAYS[0]})`);
  const first = await discover(SAMPLE_DAYS[0]!, CANDIDATE_MARKETS);
  const live = [...new Set(first.map((r) => r.whsl_mrkt_cd!))];
  if (!live.length) { console.error("자료가 있는 시장이 없습니다. 위 오류(인증키·접속)를 확인해 주세요."); process.exit(1); }
  const rows = [...first];
  for (const day of SAMPLE_DAYS.slice(1)) { console.log(`  ${day} 품목 확인`); rows.push(...await discover(day, live)); }
  console.log(`\n[2/3] 품목 코드와 시장 고르기`);
  const items = new Map<string, string>(); // 코드 → 이름
  const volume = new Map<string, number>(); // 시장 → 관심 품목 거래량
  const names = new Map<string, string>();
  for (const r of rows) {
    const nm = `${r.gds_mclsf_nm ?? ""} ${r.gds_sclsf_nm ?? ""}`;
    const hit = matchItem(r);
    if (!hit) continue;
    items.set(`${r.gds_lclsf_cd}${r.gds_mclsf_cd}`, `${hit[0]}: ${nm.trim()}`);
    if (r.unit_nm === "kg") volume.set(r.whsl_mrkt_cd!, (volume.get(r.whsl_mrkt_cd!) ?? 0) + (Number(r.unit_tot_qty) || 0));
    names.set(r.whsl_mrkt_cd!, r.whsl_mrkt_nm ?? "");
  }
  // 품목 코드는 중분류 단위: 같은 코드에 여러 소분류(품종)가 있으면 한 번만 받음
  const codes = [...new Set([...items.keys()])];
  const markets = [...volume].sort((a, b) => b[1] - a[1]).slice(0, topMarkets).map(([m]) => m);
  for (const c of codes) console.log(`  품목 ${c} ${[...items].filter(([k]) => k === c).map(([, v]) => v).join(", ")}`);
  console.log(`  시장 (관심 품목 거래량 상위 ${topMarkets}곳): ${markets.map((m) => `${m} ${names.get(m)}`).join(" · ")}`);
  writeFileSync(join(OUT, "auto-choice.txt"), `품목: ${codes.join(",")}\n시장: ${markets.join(",")}\n기간: ${from} ~ ${to}\n${[...items].map(([k, v]) => `${k} ${v}`).join("\n")}\n${markets.map((m) => `${m} ${names.get(m)}`).join("\n")}\n`);
  if (!codes.length) { console.error("관심 품목 코드를 못 찾았습니다. 코드표(data/auction/codes-*.csv)를 보고 fetch 명령으로 직접 받아 주세요."); process.exit(1); }
  console.log(`\n[3/3] ${from} ~ ${to} 받기 (예상 호출 약 ${Math.round(daysBetween(from, to) * 6 / 7 * markets.length * codes.length).toLocaleString()}건, 하루 한도 10,000건. 한도에 닿으면 내일 같은 명령으로 이어 받음)`);
  try { await fetchRange(codes.filter((c) => GOOD_ITEMS.has(c)), markets, from, to); }
  catch (e) { console.error(`\n멈춤: ${(e as Error).message}\n받은 만큼은 저장했습니다. 한도 때문이면 내일 같은 명령으로 이어 받습니다.`); }
  if (push) gitPush();
  else console.log("\nGitHub에 올리려면: git add data/auction && git commit -m \"공판장 경락 자료\" && git push");
}
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000 + 1;

function gitPush() {
  const changed = execFileSync("git", ["status", "--porcelain", "data/auction"], { cwd: join(import.meta.dirname, ".."), encoding: "utf8" }).trim();
  if (!changed) { console.log("올릴 새 자료가 없어 push하지 않았습니다."); return; }
  const git = (...a: string[]) => execFileSync("git", a, { stdio: "inherit", cwd: join(import.meta.dirname, "..") });
  try {
    git("add", "data/auction");
    git("commit", "-m", "공판장 경락 자료 (npm run fetch-auction -- auto)");
    git("push");
    console.log("GitHub에 올렸습니다. 클라우드 세션에서 git pull 하면 이어서 쓸 수 있습니다.");
  } catch {
    console.error("git 커밋·push에 실패했습니다. 바뀐 것이 없거나 로그인이 필요할 수 있습니다. 직접 git push 해 주세요.");
  }
}

const HEADER = ["날짜", "시장코드", "시장", "품목코드", "품목", "품종", "등급", "거래량kg", "금액원", "kg당평균", "kg당최저", "kg당최고", "건수"];

/** 시장 × 하루씩 받아 날짜 × 시장 × 품목 × 품종 × 등급으로 묶음. kg 단위 거래만 씀 (정정 거래 제외). 이미 받은 (날짜, 시장)은 건너뜀 */
async function fetchRange(items: string[], markets: string[], from: string, to: string) {
  mkdirSync(OUT, { recursive: true });
  const files = new Map(items.map((item) => {
    const keep = new Map<string, string[]>();
    for (const r of readCsv(join(OUT, `${item}.csv`))) keep.set(r.slice(0, 7).join("|"), r);
    return [item, keep] as const;
  }));
  // 받은 (날짜|시장|품목) 기록: 자료가 없던 날도 다시 부르지 않게
  const donePath = join(OUT, "fetched.csv");
  const done = new Set(readCsv(donePath).map((r) => r.join("|")));
  const save = () => {
    for (const [item, keep] of files) writeCsv(join(OUT, `${item}.csv`), HEADER, [...keep.values()].sort((a, b) => a.join("|").localeCompare(b.join("|"))));
    writeCsv(donePath, ["날짜", "시장코드", "품목코드"], [...done].sort().map((x) => x.split("|")));
  };
  let skipped = 0, days = 0;
  try {
    for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
      const day = d.toISOString().slice(0, 10);
      if (d.getUTCDay() === 0) continue; // 일요일은 경매 없음
      for (const mk of markets) for (const item of items) {
        if (done.has(`${day}|${mk}|${item}`)) continue;
        const rows = await all({ "whsl_mrkt_cd::EQ": mk, "trd_clcln_ymd::EQ": day, "gds_lclsf_cd::EQ": item.slice(0, 2), "gds_mclsf_cd::EQ": item.slice(2, 4) });
        const keep = files.get(item)!;
        const agg = new Map<string, { k: string[]; kg: number; won: number; lo: number; hi: number; n: number }>();
        for (const r of rows) {
          const qty = Number(r.unit_tot_qty), tot = Number(r.totprc), unit = Number(r.unit_qty);
          if (r.unit_nm !== "kg" || !(qty > 0) || !(tot > 0) || !(unit > 0)) { skipped++; continue; }
          const k = [day, mk, r.whsl_mrkt_nm ?? "", item, r.gds_mclsf_nm ?? "", r.gds_sclsf_nm ?? "", (r.grd_nm ?? "").trim() || "."];
          const id = k.join("|");
          const a = agg.get(id) ?? { k, kg: 0, won: 0, lo: Infinity, hi: 0, n: 0 };
          a.kg += qty; a.won += tot; a.n++;
          const lo = Number(r.lwprc) / unit, hi = Number(r.hgprc) / unit;
          if (lo > 0) a.lo = Math.min(a.lo, lo);
          if (hi > 0) a.hi = Math.max(a.hi, hi);
          agg.set(id, a);
        }
        for (const [id, a] of agg) keep.set(id, [...a.k, Math.round(a.kg), Math.round(a.won), Math.round(a.won / a.kg), Number.isFinite(a.lo) ? Math.round(a.lo) : "", a.hi ? Math.round(a.hi) : "", a.n].map(String));
        done.add(`${day}|${mk}|${item}`);
        days++;
      }
      if (d.getUTCDate() === 1 || d.getUTCDay() === 6) { save(); console.log(`  ${day}까지 (호출 ${calls}건)`); }
    }
  } finally {
    save();
  }
  for (const [item, keep] of files) console.log(`${join(OUT, `${item}.csv`)}: ${keep.size.toLocaleString()}줄`);
  console.log(`이번에 받은 (날짜·시장·품목) ${days}건, kg 아님·정정 거래 ${skipped}행 제외`);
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

const [cmd, ...rest] = process.argv.slice(2);
const opt = (name: string) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
const list = (name: string) => (opt(name) ?? "").split(",").filter(Boolean);
if (cmd === "discover") await discover(rest[0] && !rest[0].startsWith("--") ? rest[0] : "2025-10-15", list("markets").length ? list("markets") : CANDIDATE_MARKETS);
else if (cmd === "auto") { const r = await pickRange(rest, "2024"); await auto(r.from, r.to, Number(opt("top") ?? 3), rest.includes("--push"), rest.includes("--rediscover")); }
else if (cmd === "fetch") {
  if (!list("items").length || !list("markets").length || !opt("from") || !opt("to")) { console.error("예: npm run fetch-auction -- fetch --markets 110001,220001 --items 0602 --from 2024-01-01 --to 2024-12-31"); process.exit(1); }
  await fetchRange(list("items"), list("markets"), opt("from")!, opt("to")!);
} else {
  console.error("명령: auto [--from 2024-01-01 --to 2025-12-31 --top 3 --push] | discover <날짜> [--markets <코드,...>] | fetch --markets <코드,...> --items <코드,...> --from <날짜> --to <날짜>");
  process.exit(1);
}
console.log(`호출 ${calls}건`);
