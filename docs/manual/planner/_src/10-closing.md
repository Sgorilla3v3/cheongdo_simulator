# 10. 한 해 결산 읽기

## 현실에서는

농촌진흥청 소득조사는 농가 손익을 **조수입 − 경영비 = 농업소득**으로 봅니다. 가족 노동은 경영비에 넣지 않고, 따로 자가노동비로 평가해 "남의 돈으로 일을 시켰다면 얼마가 남는가"(순수익)를 봅니다. 지원금은 영농 성과가 아니라 이전소득입니다. 게임 손익표는 이 틀을 그대로 따릅니다. 실제 귀농인이 결산서를 읽는 법을 익히는 것이 게임의 교육 목표 중 하나입니다.

## 게임 규칙: 손익표의 줄

예시 농장 2년 차 손익표입니다. 시뮬레이터 리포트(`npm run sim -- {{EX}}`)의 [연간 손익]과 같은 항목입니다.

{{T.pnl(Y2)}}

| 비율 | 공식 | 예시 농장 2년 차 |
|---|---|---|
| 소득률 | 농업소득 ÷ 조수입 | {{pct(Y2.incomeRate, 1)}} |
| 판매비 비율 | 판매비 ÷ 조수입 | {{pct(Y2.sellCost / Y2.revenue, 1)}} |
| 광고비 비율 | 광고·홍보 ÷ 조수입 | {{pct(Y2.cost("marketing") / Y2.revenue, 1)}} |
| 10a당 농업소득 | 농업소득 ÷ (면적 ÷ 10a) | {{man(Y2.income / (Object.values(exS.player.plots).reduce((a, b) => a + (b ?? 0), 0) / 10))}} |
| 가족 노동 시간당 소득 | 농업소득 ÷ 가족 노동 시간 | {{won(Y2.income / Y2.labor.family)}} |
| 온라인 비중 | 온라인 매출 ÷ 조수입 | {{pct(Y2.rev.online / Y2.revenue, 1)}} |

## 예시 계산: 소득조사와 비교

같은 면적을 **모두 공판장 평년 시세로 팔았을 때**(소득자료집의 가정) 작물별 소득입니다.

{{(() => { let rev = 0, cost = 0, dep = 0; const rows = []; const high = []; for (const [id, plots] of Object.entries(exS.player.plots)) { if (!plots) continue; const cr = crop(id); const units = cr.yieldPerPlot * harvestsPerSeason(cal, cr) * plots; const r = units * cr.basePrice * m.auctions.priceModel.baseRate; const k = cr.operatingCostPerPlot * plots; const d = (cr.depreciationPerPlot ?? eco.fixedCosts.depreciationPer10aYear / 10) * plots; rev += r; cost += k; dep += d; const rate = (r - k - d) / r; if (rate > 0.7) high.push(`${cr.name} ${pct(rate)}`); rows.push([cr.name, `${plots}a`, n(units), man(r), man(k), man(d), man(r - k - d), pct(rate), cr.farming?.verified ? "확인" : "추정"]); } rows.push(["**합계**", "", "", `**${man(rev)}**`, `**${man(cost)}**`, `**${man(dep)}**`, `**${man(rev - cost - dep)}**`, `**${pct((rev - cost - dep) / rev)}**`, ""]); return [table(["작물", "면적", "평년 수량", "평년 조수입", "작물 경영비", "감가상각", "소득", "소득률", "자료"], rows), "", high.length ? `> **기획 메모 — 소득률이 70%를 넘는 작물**: ${high.join(", ")}. 자료집 과수 소득률(복숭아 약 52%, 고용 노동 포함)보다 크게 높습니다. 특히 **청도반시**는 수량은 청도 통계, 비용은 단감 값을 빌려 와 조수입(기준가 × ${m.auctions.priceModel.baseRate}, kg당 ${won(crop("bansi").basePrice * m.auctions.priceModel.baseRate / crop("bansi").farming.unitKg)})과 비용의 출처가 다릅니다. 반시 산지 단가를 확인해 기준가를 낮추거나, 떫은감 경영비 자료를 찾아 맞추는 것을 권합니다. 예시 농장 소득의 큰 몫이 반시에서 나오므로 영향이 큽니다.` : ""].join("\n"); })()}}

- 자료집에서 가져온 작물의 "작물 경영비"는 자료집 경영비에서 **고용 노동비와 감가상각을 대략 뺀 값**입니다. 두 항목은 게임에서 따로 계산합니다 (고용은 실제로 쓴 만큼, 감가상각은 위 열). 그래서 고용 없이 가족만으로 하는 예시 농장은 자료집보다 소득률이 높게 나옵니다.
- 예시 농장은 여기에 판매비·임차료·고정비·저장고·광고를 더 쓰는 대신 온라인·직매장·저장으로 더 받습니다. 그 결과가 2년 차 소득률 {{pct(Y2.incomeRate, 1)}}입니다.

## 이상 신호

결산을 볼 때 아래 신호가 보이면 밸런스나 플레이어 전략에 문제가 있다는 뜻입니다. 게임에서는 결산 화면의 조언 카드로 쓸 수 있습니다.

{{(() => { const sig = [
  ["현금이 마이너스", Math.min(...exR.days.map(d => d.cash)) < 0, `최저 ${man(Math.min(...exR.days.map(d => d.cash)))}`, "설치·광고를 미루거나 대출. 수확 전 달의 고정비를 확인"],
  ["품절로 놓친 주문이 많음", Y2.lostAdOrders > 50, `2년 차 ${n(Y2.lostAdOrders)}건`, "수확 없는 달 광고 중단, 온라인 예비 일수 늘리기, 저장"],
  ["산지유통인 비중이 큼", Y2.units.collector / Y2.units.produced > 0.1, `수량의 ${pct(Y2.units.collector / Y2.units.produced, 1)}`, "판로 한도 부족. 공판장 사용, 납품처 추가, 저장"],
  ["못 한 작업이 있음", Y2.labor.shortage > 0, `${n(Y2.labor.shortage)}시간`, "일용·E-8 계약 시기 조정 (08장)"],
  ["광고비 비율이 10% 이상", Y2.cost("marketing") / Y2.revenue > 0.1, pct(Y2.cost("marketing") / Y2.revenue, 1), "채널별 첫 구매당 비용 비교 (05장)"],
  ["브랜드 신뢰가 떨어짐", Y2.equityEnd < Y1.equityEnd, `${f(Y1.equityEnd)} → ${f(Y2.equityEnd)}`, "품질에 비해 비싼 브랜드, 실망 주문 (07장)"],
  ["저장고가 놂", Y2.storage.placed === 0 && exS.player.storage.equipment.length > 0, `넣은 단위 ${n(Y2.storage.placed)}`, "흉년이면 정상. 연속이면 넣는 기준 확인 (09장)"],
]; return table(["신호", "예시 농장 2년 차", "값", "볼 곳"], sig.map(([name, on, val, hint]) => [name, on ? "**있음**" : "없음", val, hint])); })()}}

## 조정 값

이 장은 새 값을 두지 않습니다. 손익표 항목은 `tools/simulate.ts`의 리포트와 `tools/manual.ts`의 `T.pnl`이 같은 기록(`DayRecord.cost`)을 읽습니다. 새 비용을 추가하면 두 곳 모두에 줄을 넣어야 합니다.

## 확인 상태

- 손익 구조(조수입·경영비·농업소득·자가노동비)는 농촌진흥청 농산물소득조사의 정의를 따릅니다.
- 시뮬레이터 리포트의 [연간 손익]은 여러 해 시나리오에서 **전 기간 합계**를 보여 줍니다 (이름과 다름, 고칠 예정). 이 노트는 해마다 나눠 보여 줍니다.
