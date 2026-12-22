# 08. 규모 키우기

## 현실에서는

농사일은 혼자 할 수 없다는 것이 정설입니다. 과수원 규모를 키우면 적과·수확기 일손이 가장 먼저 막힙니다. 일손은 가족 → 공공형 계절근로(농협이 하루 단위로 보내 줌) → 인력사무소 일용 → **외국인 계절근로자(E-8) 직접 고용** 순으로 늘립니다. E-8은 지자체 배정을 받아 3~8개월 계약하고, 숙소를 줘야 하며, **일이 없는 날에도 계약 시간만큼 임금을 줍니다.** 그래서 일이 몰리는 기간이 길고 규모가 커야 이득입니다.

## 게임 규칙

### 외국인 계절근로자 (E-8)

{{(() => { const w = eco.labor.seasonalWorker; return [
`- 시나리오 \`labor.seasonalWorkers\`에 \`{ count, startMonth, months }\`로 적습니다. ${w.minMonths}~${w.maxMonths}개월, 최대 ${w.maxWorkers}명.`,
`- 1명 비용: 시급 ${won(w.wagePerHour)} × 월 ${w.contractHoursPerMonth}시간 = **${won(w.wagePerHour * w.contractHoursPerMonth)}** + 숙소 ${won(w.housingPerMonth)} = 월 **${won(w.wagePerHour * w.contractHoursPerMonth + w.housingPerMonth)}**, 처음 한 번 ${won(w.setupCostPerWorker)} (항공·보험 등)`,
`- 계약 시간은 매일 1/${cal.daysPerMonth}씩 일에 씁니다. 그날 일이 적으면 남은 시간은 그냥 사라지고 임금은 나갑니다.`,
`- 시간당 실제 비용 = 월 비용 ÷ 실제로 일한 시간. 일이 계약 시간의 절반이면 시간당 비용이 두 배입니다.`,
`- 필요 서류: ${w.requires.join(", ")}`,
].join("\n"); })()}}

### 일손 배분 (다시)

가족 → 계약한 E-8 → 하루 단위 인력(싼 순) → 못 한 작업. 못 한 비율만큼 오늘 수확을 놓칩니다 (03장).

### 규모를 키우는 다른 방법

| 방법 | 지금 게임에서 | 효과 |
|---|---|---|
| 밭 칸 수 늘림 | 시나리오 `plots` | 수량·경영비·노동이 비례해 늘어남. 임차료도 늘어남 |
| 가격 정보 도구 | `pricing.intel` (06장) | 자동 수집은 통신판매업, 데이터 연동은 오픈마켓 단계부터 |
| 대형마트·백화점 납품 | 품질 조건 (04장) | 큰 한도, 늦은 정산 |
| 저장고 | 09장 | 제철 뒤 판매 |
| 땅 매입, 새 과수원 조성, 가공 | 아직 없음 | 성장 모듈 예정 |

## 예시 계산

### 부부 vs 혼자, 규모를 키우면 (2년 차, 시드 {{exS.seed}})

같은 예시 농장에서 가족 구성과 면적만 바꿔 돌립니다.

{{(() => { const solo = [{ name: "나", maxHoursPerMonth: 250 }]; const cases = [
  ["부부 · 지금 면적", s => {}, "scale:couple:1"],
  ["혼자 · 지금 면적", s => { s.player.profile.family = solo; }, "scale:solo:1"],
  ["부부 · 면적 2배", s => { for (const k in s.player.plots) s.player.plots[k] *= 2; }, "scale:couple:2"],
  ["부부 · 2배 + E-8 2명 (9~11월)", s => { for (const k in s.player.plots) s.player.plots[k] *= 2; s.player.labor.seasonalWorkers = [{ count: 2, startMonth: 9, months: 3 }]; }, "scale:couple:2:e8"],
  ["혼자 · 2배 + E-8 2명 (9~11월)", s => { s.player.profile.family = solo; for (const k in s.player.plots) s.player.plots[k] *= 2; s.player.labor.seasonalWorkers = [{ count: 2, startMonth: 9, months: 3 }]; }, "scale:solo:2:e8"],
]; return table(["경우", "필요 노동", "가족", "E-8", "일용", "못 한 작업", "고용 노동비", "농업소득", "자가노동비", "순수익"], cases.map(([label, mut, key]) => { const y = year(run(EX, mut, key), 2); const hired = y.cost("seasonalLabor") + y.cost("dayLabor"); return [label, n(y.labor.required), n(y.labor.family), n(y.labor.seasonal), n(y.labor.day), n(y.labor.shortage), man(hired), man(y.income), man(y.familyLaborCost), `**${man(y.income - y.familyLaborCost)}**`]; })); })()}}

(시간 단위. 순수익 = 농업소득 − 자가노동비.)

{{(() => { const solo = [{ name: "나", maxHoursPerMonth: 250 }]; const dbl = s => { for (const k in s.player.plots) s.player.plots[k] *= 2; }; const cp1 = year(run(EX, s => {}, "scale:couple:1"), 2); const so1 = year(run(EX, s => { s.player.profile.family = solo; }, "scale:solo:1"), 2); const cp2 = year(run(EX, dbl, "scale:couple:2"), 2); const cp2e = year(run(EX, s => { dbl(s); s.player.labor.seasonalWorkers = [{ count: 2, startMonth: 9, months: 3 }]; }, "scale:couple:2:e8"), 2); const so2e = year(run(EX, s => { s.player.profile.family = solo; dbl(s); s.player.labor.seasonalWorkers = [{ count: 2, startMonth: 9, months: 3 }]; }, "scale:solo:2:e8"), 2); const w = eco.labor.seasonalWorker; const contract = 2 * 3 * w.contractHoursPerMonth; return [
"읽는 법:",
`- **부부는 지금 면적을 고용 없이** 감당합니다. 혼자면 같은 일 중 ${n(so1.labor.day)}시간을 일용으로 사야 하고, 농업소득이 ${man(cp1.income - so1.income)} 줄어듭니다. 이 면적에서는 일용을 다 구해 놓친 수확은 ${n(so1.labor.shortage)}시간입니다.`,
`- 면적을 2배로 하면 부부도 수확기에 일손이 모자라 ${n(cp2.labor.shortage)}시간어치 작업을 못 합니다 (그만큼 수확을 놓침).`,
`- 9~11월에 E-8 2명을 쓰면 못 한 작업이 ${n(cp2e.labor.shortage)}시간으로 줄지만, 농업소득은 ${cp2e.income >= cp2.income ? `${man(cp2e.income - cp2.income)} 늘어나는 데 그칩니다` : `오히려 ${man(cp2.income - cp2e.income)} 줄어듭니다`}. 계약 ${n(contract)}시간 중 실제로 일한 것은 ${n(cp2e.labor.seasonal)}시간(${pct(cp2e.labor.seasonal / contract)})뿐입니다. 아래 달별 표를 보세요.`,
`- 혼자서 2배 면적을 하면 순수익은 부부와 비슷해 보이지만(자가노동비가 적어서), 농업소득은 ${man(cp2e.income - so2e.income)} 적고 못 한 작업은 ${n(so2e.labor.shortage)}시간으로 두 배입니다. 남에게 돈을 주고 일을 맡기는 구조라 일손을 못 구하는 해에는 크게 흔들립니다.`,
].join("\n"); })()}}

### 부부 · 2배 + E-8 2명 (9~11월): 2년 차 달별 일손

{{(() => { const r = run(EX, s => { for (const k in s.player.plots) s.player.plots[k] *= 2; s.player.labor.seasonalWorkers = [{ count: 2, startMonth: 9, months: 3 }]; }, "scale:couple:2:e8"); const w = eco.labor.seasonalWorker; return table(["달", "필요", "가족", "E-8 (계약 대비)", "일용", "못 한 작업"], Array.from({ length: 12 }, (_, i) => { const s = month(r, 13 + i); const e8 = s.labor.seasonal; const inContract = i + 1 >= 9 && i + 1 <= 11; return [`${i + 1}월`, n(s.labor.required), n(s.labor.family), inContract ? `${n(e8)} (${pct(e8 / (2 * w.contractHoursPerMonth))})` : "—", n(s.labor.day), s.labor.shortage > 0 ? `**${n(s.labor.shortage)}**` : "0"]; })); })()}}

- 일이 몰리는 달은 **5~6월(적과·복숭아 수확 시작)과 10~11월(반시 수확)** 두 번입니다. 9월은 가족만으로 충분해 E-8이 놉니다.
- E-8은 최소 {{eco.labor.seasonalWorker.minMonths}}개월 계약이라 두 번의 피크를 한 계약으로 덮기 어렵습니다. 봄 피크는 일용, 가을 피크는 E-8 (10~12월)로 나누거나, 반대로 4~11월 장기 계약으로 1명을 두는 선택지가 생깁니다. **계약 시기를 작물 달력에 맞추는 것**이 E-8 고용의 핵심 결정입니다.
- 게임 UI에서는 이 표(달별 필요 노동 vs 가족 시간)를 계약 화면에 그대로 보여 주는 것을 권합니다.

## 조정 값

| 파일 · 필드 | 지금 값 | 뜻 |
|---|---|---|
| `economy.json` `labor.seasonalWorker` | 위 설명 | E-8 시급, 계약 시간, 숙소, 초기 비용, 기간, 인원 |
| `economy.json` `labor.dayLabor[]` · `peakMonths` | 03장 표 | 하루 단위 인력 |
| 시나리오 `profile.family` · `labor.seasonalWorkers` · `plots` | | 가족, E-8 계약, 면적 |

## 선택과 손익

| 선택 | 좋아지는 것 | 나빠지는 것 |
|---|---|---|
| E-8 계약 | 수확기 일손 확보, 일용보다 싼 시급 | 일 없는 날 임금, 숙소, 배정 신청 |
| 계약 기간을 짧게 | 노는 시간 감소 | 봄 적과·가을 수확을 둘 다 못 덮음 |
| 면적 확대 | 매출, 공판장 물량 | 임차료, 일손, 저장·판로 한도 |
| 가족 1명 더 (부모) | 자가노동으로 해결 | 자가노동비 |

## 확인 상태

- E-8 조건(체류 최대 8개월, 고용주당 인원, 최저임금 이상, 숙소 제공)은 법무부 제도 기준. 인원 한도와 숙소비는 추정치.
- 일용 시급·가용 시간은 추정치 (`labor.verified: false`).
