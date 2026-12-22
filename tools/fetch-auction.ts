/**
 * 공판장·도매시장 경락 정산 자료 수집 (aT 전국 공영도매시장 정산정보, 공공데이터포털 15141809)
 *
 * 내 컴퓨터에서 실행합니다. 이 API는 해외 IP(클라우드 서버)를 받지 않는 경우가 있어 클라우드 세션에서는 연결이 끊깁니다.
 * 인증키는 공공데이터포털 마이페이지의 "일반 인증키(Decoding)"를 환경변수로 넣습니다. 채팅·파일에 적지 않습니다.
 *
 *   # 1) 코드 찾기: 하루치 전체를 받아 시장·품목 코드표를 만듦 (반시·복숭아·대추·미나리가 든 줄을 화면에 보여 줌)
 *   DATA_GO_KR_KEY=... npm run fetch-auction -- discover 2025-10-15
 *
 *   # 2) 받기: 품목 코드(대분류+중분류 4자리)와 기간. 시장을 안 주면 전국 시장을 다 받음
 *   DATA_GO_KR_KEY=... npm run fetch-auction -- fetch --items 0602,0603 --from 2023-01-01 --to 2025-12-31
 *   DATA_GO_KR_KEY=... npm run fetch-auction -- fetch --items 0602 --markets 220001 --from 2024-09-01 --to 2024-12-31
 *
 * 결과
 * - data/auction/codes-<날짜>.csv : 시장·법인·품목 코드표 (discover)
 * - data/auction/<품목코드>.csv  : 날짜 × 시장 × 품목 × 등급별 거래량(kg)·금액·kg당 평균·최저·최고가 (fetch). 같은 날짜를 다시 받으면 덮어씀
 *
 * 하루 호출 한도는 개발계정 10,000건입니다. 한 달 × 한 품목 × 전국이 보통 1~10건입니다.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const URL = "https://apis.data.go.kr/B552845/katSale/trades";
const OUT = join(import.meta.dirname, "..", "data", "auction");
const PAGE = 1000;
const TARGETS = ["감", "반시", "복숭아", "대추", "미나리", "사과", "배"];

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

/** 하루치 전체로 코드표 만들기. 응답 필드 이름도 화면에 보여 줌 */
async function discover(day: string) {
  console.log(`${day} 하루치 전국 정산 자료를 받습니다...`);
  const rows = await all({ "trd_clcln_ymd::EQ": day });
  if (!rows.length) { console.log("자료가 없습니다. 경매가 있었던 평일 날짜로 다시 해 보세요."); return; }
  console.log(`받은 행 ${rows.length.toLocaleString()} · 호출 ${calls}건`);
  console.log("응답 필드:", Object.keys(rows[0]!).join(", "));
  const nameFields = Object.keys(rows[0]!).filter((k) => k.endsWith("_nm") || k.endsWith("_cd"));
  const groups = new Map<string, { row: Row; n: number; kg: number }>();
  for (const r of rows) {
    const k = nameFields.filter((f) => /mrkt|corp|lclsf|mclsf|sclsf/.test(f)).map((f) => r[f]).join("|");
    const g = groups.get(k) ?? { row: r, n: 0, kg: 0 };
    g.n++; g.kg += Number(r.unit_tot_qty) || 0;
    groups.set(k, g);
  }
  const cols = nameFields.filter((f) => /mrkt|corp|lclsf|mclsf|sclsf/.test(f));
  mkdirSync(OUT, { recursive: true });
  const path = join(OUT, `codes-${day}.csv`);
  writeCsv(path, [...cols, "행 수", "거래량"], [...groups.values()].map((g) => [...cols.map((f) => g.row[f]), g.n, Math.round(g.kg)]));
  console.log(`코드표: ${path}`);
  const hits = [...groups.values()].filter((g) => cols.some((f) => f.endsWith("_nm") && TARGETS.some((t) => (g.row[f] ?? "").includes(t))));
  console.log(`\n관심 품목이 든 줄 (${TARGETS.join("·")}):`);
  for (const g of hits.slice(0, 80)) console.log("  " + cols.map((f) => `${f}=${g.row[f]}`).join(" ") + ` (${g.n}행, ${Math.round(g.kg).toLocaleString()}kg)`);
  const markets = new Map<string, string>();
  for (const g of groups.values()) markets.set(g.row.whsl_mrkt_cd ?? "?", g.row.whsl_mrkt_nm ?? g.row.corp_nm ?? "");
  console.log(`\n시장 ${markets.size}곳:`, [...markets].map(([c, n]) => `${c} ${n}`).join(" · "));
}

const HEADER = ["날짜", "시장코드", "시장", "품목코드", "품목", "품종", "등급", "거래량kg", "금액원", "kg당평균", "kg당최저", "kg당최고", "건수"];

/** 기간·품목(·시장)별로 받아 날짜 × 시장 × 품목 × 품종 × 등급으로 묶음. kg 단위 거래만 씀 (정정 거래 제외) */
async function fetchRange(items: string[], markets: string[], from: string, to: string) {
  mkdirSync(OUT, { recursive: true });
  for (const item of items) {
    const path = join(OUT, `${item}.csv`);
    const keep = new Map<string, string[]>();
    for (const r of readCsv(path)) keep.set(r.slice(0, 7).join("|"), r);
    let skipped = 0, added = 0;
    for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1, 1)) {
      const start = d.toISOString().slice(0, 10);
      const endD = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      const end = (endD > new Date(`${to}T00:00:00Z`) ? new Date(`${to}T00:00:00Z`) : endD).toISOString().slice(0, 10);
      for (const mk of markets.length ? markets : [""]) {
        const cond: Record<string, string> = {
          "trd_clcln_ymd::GTE": start, "trd_clcln_ymd::LTE": end,
          "gds_lclsf_cd::EQ": item.slice(0, 2), "gds_mclsf_cd::EQ": item.slice(2, 4),
        };
        if (mk) cond["whsl_mrkt_cd::EQ"] = mk;
        const rows = await all(cond);
        const agg = new Map<string, { k: string[]; kg: number; won: number; lo: number; hi: number; n: number }>();
        for (const r of rows) {
          const qty = Number(r.unit_tot_qty), tot = Number(r.totprc), unit = Number(r.unit_qty);
          if (r.unit_nm !== "kg" || !(qty > 0) || !(tot > 0) || !(unit > 0)) { skipped++; continue; }
          const k = [r.trd_clcln_ymd!, r.whsl_mrkt_cd!, r.whsl_mrkt_nm ?? "", item, r.gds_mclsf_nm ?? "", r.gds_sclsf_nm ?? "", (r.grd_nm ?? "").trim() || "."];
          const id = k.join("|");
          const a = agg.get(id) ?? { k, kg: 0, won: 0, lo: Infinity, hi: 0, n: 0 };
          a.kg += qty; a.won += tot; a.n++;
          const lo = Number(r.lwprc) / unit, hi = Number(r.hgprc) / unit;
          if (lo > 0) a.lo = Math.min(a.lo, lo);
          if (hi > 0) a.hi = Math.max(a.hi, hi);
          agg.set(id, a);
        }
        for (const [id, a] of agg) {
          keep.set(id, [...a.k, Math.round(a.kg), Math.round(a.won), Math.round(a.won / a.kg), Number.isFinite(a.lo) ? Math.round(a.lo) : "", a.hi ? Math.round(a.hi) : "", a.n].map(String));
          added++;
        }
        console.log(`  ${item} ${start}~${end}${mk ? ` 시장 ${mk}` : ""}: 원본 ${rows.length.toLocaleString()}행 → ${agg.size}줄 (누적 호출 ${calls})`);
      }
      writeCsv(path, HEADER, [...keep.values()].sort((a, b) => a.join("|").localeCompare(b.join("|"))));
    }
    console.log(`${path}: ${keep.size.toLocaleString()}줄 (이번에 ${added} 추가·갱신, kg 아님·정정 거래 ${skipped}행 제외)`);
  }
}

const [cmd, ...rest] = process.argv.slice(2);
const opt = (name: string) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? rest[i + 1] : undefined; };
if (cmd === "discover") await discover(rest[0] ?? "2025-10-15");
else if (cmd === "fetch") {
  const items = (opt("items") ?? "").split(",").filter(Boolean);
  if (!items.length || !opt("from") || !opt("to")) { console.error("예: npm run fetch-auction -- fetch --items 0602 --from 2024-01-01 --to 2024-12-31 [--markets 110001,220001]"); process.exit(1); }
  await fetchRange(items, (opt("markets") ?? "").split(",").filter(Boolean), opt("from")!, opt("to")!);
} else {
  console.error("명령: discover <날짜> | fetch --items <코드,...> --from <날짜> --to <날짜> [--markets <코드,...>]");
  process.exit(1);
}
console.log(`호출 ${calls}건`);
