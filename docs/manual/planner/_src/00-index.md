# 기획자 노트

청도 농장 경영 시뮬레이션의 규칙을 **창업 순서대로** 설명합니다. 밸런스를 맞추거나 새 시스템을 기획할 때, "이 숫자가 어디서 나와서 어디로 가는지"를 따라갈 수 있게 쓰는 것이 목표입니다.

- 코드 구조와 함수는 개발자 문서(`docs/manual/dev/`, 작성 예정)에서 다룹니다.
- 결정의 이유와 과거 실험 결과는 설계 기록(`docs/DESIGN.md`)에 있습니다.
- 이 노트의 숫자는 모두 `npm run manual`이 실제 데이터와 시뮬레이션으로 채웁니다. 본문을 고칠 때는 `_src/` 아래 파일을 고치세요.

## 예시 농장

모든 장은 같은 농장을 따라갑니다: `content/scenarios/{{EX}}.json` (시드 {{exS.seed}}, {{exS.years}}년).

| 항목 | 값 |
|---|---|
| 농장주 | {{exS.player.profile.age}}세, 영농 경력 {{exS.player.profile.farmingYears}}년, 귀농 교육 {{exS.player.profile.educationHours}}시간 |
| 가족 노동 | {{exS.player.profile.family.map(x => `${x.name} 월 ${x.maxHoursPerMonth}시간`).join(" + ")}} |
| 면적 | {{n(Object.values(exS.player.plots).reduce((a,b)=>a+(b??0),0))}}a ({{f(Object.values(exS.player.plots).reduce((a,b)=>a+(b??0),0)/100)}}ha), 모두 임차 |
| 과수원 나이 | {{exS.player.orchardAgeYears}}년 (다 자란 나무) |
| 시작 현금 | {{man(exS.player.profile.startingCash)}} |
| 저장 장비 | {{exS.player.storage.equipment.map(e => eq(e.id).name + (e.subsidized ? " (보조)" : "")).join(", ")}} |
| 가격 전략 | {{intel(exS.player.pricing.intel).name}} · {{brand(exS.player.pricing.brand).name}} |

## 목차

| 장 | 창업 단계 | 다루는 규칙 |
|---|---|---|
| [01. 한 판의 흐름](01-overview.md) | 전체 | 게임 달력, 하루 정산 순서, 예시 농장 2년 연표 |
| [02. 귀농 준비](02-preparation.md) | 시작 전 | 땅, 가족 노동, 작목 고르기, 지원사업·대출 |
| [03. 첫 수확](03-first-harvest.md) | 개인 | 수확량, 시세, 일손, 공판장, 산지유통인 |
| [04. 사업자 등록과 로컬 판로](04-local.md) | 사업자 등록 | 직매장, 유통업체 납품 |
| [05. 온라인 판매 시작](05-online.md) | 통신판매업 | 고객 풀, 퍼널, 구매 공식, 광고, 품절 |
| [06. 가격 정하기](06-pricing.md) | 통신판매업 이후 | 정보 수준, 가격 비교 노출, 기준가 기억 |
| [07. 단골과 브랜드](07-brand.md) | 오픈마켓·브랜드 | 고객 관리 채널, 브랜드 전략, 시즌 이벤트 |
| [08. 규모 키우기](08-scale.md) | 성장 | 면적, 계절근로자, 정보 도구 |
| [09. 투자: 저장고](09-storage.md) | 성장 | 보관 장비, 저장 전략, 현금과 감가상각 |
| [10. 한 해 결산 읽기](10-closing.md) | 매년 | 손익표, 이상 신호 |
| [부록 A. 공식 모음](a-formulas.md) | | 모든 계산식 한곳에 |
| [부록 B. 현실 기준값과 출처](b-reality.md) | | 밸런스 비교 기준, 확인 상태 |
| [부록 C. 밸런스 조정 체크리스트](c-checklist.md) | | 값을 바꾸기 전후에 볼 것 |
| [부록 D. 게임 툴팁 후보](d-tooltips.md) | | 구조를 알면 이득 보는 곳 (툴팁 문구 초안) |

## 각 장의 틀

1. **현실에서는** — 실제 농가가 어떻게 하는지
2. **게임 규칙** — 공식과 판정 순서
3. **예시 계산** — 예시 농장 숫자를 한 단계씩
4. **조정 값** — 파일 · 필드 · 지금 값
5. **선택과 손익** — 플레이어가 무엇을 바꾸면 무엇이 달라지는지
6. **확인 상태** — 근거와 추정치
