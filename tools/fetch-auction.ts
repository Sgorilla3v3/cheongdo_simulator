/**
 * 공판장·도매시장 경락 정산 자료 수집 (aT 전국 공영도매시장 정산정보, 공공데이터포털 15141809)
 *
 * 내 컴퓨터에서 실행합니다. 이 API는 해외 IP(클라우드 서버)를 받지 않는 경우가 있어 클라우드 세션에서는 연결이 끊깁니다.
 * 인증키는 공공데이터포털 마이페이지의 "일반 인증키(Decoding)"를 환경변수로 넣습니다. 채팅·파일에 적지 않습니다.
 *
 * API 규격(명세서 xlsx): 도매시장코드(whsl_mrkt_cd)와 거래정산일자(trd_clcln_ymd, 하루)는 필수, 기간 검색은 없음.
 * 그래서 시장 × 하루씩 부릅니다.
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

const URL = "https://apis.data.go.kr/B552845/katSale/trades";
const OUT = join(import.meta.dirname, "..", "data", "auction");
const PAGE = 1000;
const TARGETS = ["감", "반시", "복숭아", "대추", "미나리", "사과", "배"];
/**
 * 후보 도매시장 코드 (확인 안 됨, discover로 자료가 있는지 확인). 대구·경북권과 서울 가락이 청도 출하의 주 판로.
 * 공식 코드는 aT 농축수산물 표준코드 API(공공데이터포털 15141818)에 있음
 */
const CANDIDATE_MARKETS = ["110001", "110008", "210001", "210009", "220001", "220002", "230001", "230003", "240001", "250001", "250003", "260101", "310101", "310401", "330101", "340101", "350101", "350301", "360301", "370101", "370401", "380101", "380201"];

const key = process.env.DATA_GO_KR_KEY;
if (!key) {
  console.error("환경변수 DATA_GO_KR_KEY에 공공데이터포털 인증키(Decoding)를 넣어 주세요. 예: DATA_GO_KR_KEY=... npm run fetch-auction -- discover 2025-10-15");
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

/** 후보 시장마다 하루치를 받아 코드표 만들기. 응답 필드 이름도 화면에 보여 줌 */
async function discover(day: string, markets: string[]) {
  const rows: Row[] = [];
  for (const mk of markets) {
    const got = await all({ "whsl_mrkt_cd::EQ": mk, "trd_clcln_ymd::EQ": day });
    console.log(`  시장 ${mk}: ${got.length ? `${got[0]!.whsl_mrkt_nm ?? ""} ${got.length.toLocaleString()}행` : "자료 없음"}`);
    rows.push(...got);
  }
  if (!rows.length) { console.log("자료가 없습니다. 경매가 있었던 평일 날짜로 다시 해 보세요. 인증키·IP 문제면 위에 오류가 나옵니다."); return; }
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

const [cmd, ...rest] = process.argv.slice(2);
const opt = (name: string) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
const list = (name: string) => (opt(name) ?? "").split(",").filter(Boolean);
if (cmd === "discover") await discover(rest[0] && !rest[0].startsWith("--") ? rest[0] : "2025-10-15", list("markets").length ? list("markets") : CANDIDATE_MARKETS);
else if (cmd === "fetch") {
  if (!list("items").length || !list("markets").length || !opt("from") || !opt("to")) { console.error("예: npm run fetch-auction -- fetch --markets 110001,220001 --items 0602 --from 2024-01-01 --to 2024-12-31"); process.exit(1); }
  await fetchRange(list("items"), list("markets"), opt("from")!, opt("to")!);
} else {
  console.error("명령: discover <날짜> [--markets <코드,...>] | fetch --markets <코드,...> --items <코드,...> --from <날짜> --to <날짜>");
  process.exit(1);
}
console.log(`호출 ${calls}건`);
