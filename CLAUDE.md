# CLAUDE.md

청도 농장 창업 게임의 **경제 시뮬레이터**입니다 (TypeScript, Node 22). 화면은 아직 없고, `content/` 데이터와 `src/sim/` 시뮬레이터, 기획자 노트를 만듭니다. 대화와 문서는 한국어로 씁니다.

## 시작할 때

저장소는 하나입니다: https://github.com/Sgorilla3v3/cheongdo_simulator (기본 브랜치 `main`). 내 컴퓨터(외장 디스크)와 클라우드 세션이 같은 저장소를 씁니다.

### 내 컴퓨터 (내장 디스크 또는 외장 디스크)

처음 한 번: `docs/SETUP.md` (아무 폴더에 clone, 사용자 이름 설정, 외장 디스크 형식 주의). 그 뒤로는 저장소 폴더 안에서 아래를 실행합니다.

작업마다:

```bash
git pull
npm ci          # package-lock.json이 바뀌었을 때만
npm run typecheck && npm test && npm run validate
```

끝나면 커밋하고 `git push`. 클라우드에서 이어 할 일이 있으면 꼭 push 합니다. 클라우드 세션은 GitHub에 있는 것만 받습니다.

### 클라우드 세션 (claude.ai/code)

- 새 세션을 시작할 때 저장소 `Sgorilla3v3/cheongdo_simulator`를 선택합니다. 세션 컨테이너는 끝나면 사라지므로 **작업은 커밋하고 push 해야 남습니다.**
- 환경에 설치 스크립트가 없으면 먼저 `npm ci`를 실행합니다.
- 내 컴퓨터에서 push하지 않은 작업은 클라우드에서 보이지 않습니다.
- 자료 조사용으로 허용된 사이트: 농사로(nongsaro.go.kr), 원예산업신문(hortinews.kr) 등. 그 밖의 사이트는 환경 설정에서 허용해야 합니다.

## 명령

| 명령 | 하는 일 |
|---|---|
| `npm run typecheck` | 타입 검사 |
| `npm test` | 테스트 (vitest) |
| `npm run validate` | `content/` 데이터 오류·경고 (`-- --all`이면 미검증 추정치 경고까지) |
| `npm run sim -- orchard-storage` | 예시 농장 시뮬레이션과 손익표 (시나리오 이름: default, orchard, orchard-storage, orchard-gift …. 예시 농장은 과수 4종, `orchard-mixed`는 8종 비교용) |
| `npm run report -- orchard-gift` | 시드 42·7·99 보고서를 `docs/reports/`에 씀 (`--years 3`, `--seeds 42,7`) |
| `npm run balance` | 밸런스 기준표 (부록 C). 정보 수준은 시드 10개 (약 1분), 실패가 있으면 종료 코드 1 |
| `npm run manual` | 기획자 노트 숫자 다시 채우기. `-- --check`는 낡았으면 실패 |
| `npm run crops` | `docs/crop-calendar.md` 다시 만들기 |

## 바꾼 뒤 꼭 할 것

1. `npm run typecheck && npm test && npm run validate`
2. 데이터·공식을 바꿨으면 `npm run manual`, `npm run crops`로 문서를 다시 만들고 `npm run manual -- --check`가 통과하는지 확인합니다. 생성된 `docs/manual/planner/*.md`는 직접 고치지 않습니다. 원본은 `docs/manual/planner/_src/`입니다.
3. 숫자가 바뀌는 결정은 `docs/DESIGN.md` 10장에 절을 추가합니다: 문제 → 원인 → 바꾼 것 → 결과(시드 42 / 7 / 99, 2년) 표.
4. 끝낸 일은 `docs/ROADMAP.md`에서 지우거나 고치고, 맨 위 "마지막 갱신" 시각을 고칩니다. 밸런스 기준은 `docs/manual/planner/c-checklist.md`의 "기준" 표를 따르고, `npm run balance`로 잽니다.
5. **작업 기록**: 커밋할 때, 숫자가 바뀌는 결정을 했을 때, 보고서를 만들었을 때 `docs/WORKLOG.md`에 한 줄을 더합니다 (KST 일자·시각, 커밋, 한 일, 기록 위치). DESIGN 10장 새 절 제목에도 `(YYYY-MM-DD HH:MM KST)`를 붙입니다. 시각은 `TZ=Asia/Seoul date +"%Y-%m-%d %H:%M"`.

## 구조와 규칙

- **데이터는 `content/*.json`**에 두고, 스키마(`src/content/schema.ts`, zod)와 검증(`src/content/validate.ts`)을 함께 고칩니다. 코드에 숫자를 박지 않습니다.
- 요인 값(배수·비율·증가분)은 데이터에 **평균**으로 적고, 해마다 달라지는 값은 `content/variation.json`에 범위를 적습니다 (시뮬레이터가 해마다 범위 안에서 뽑음).
- 추정치는 `verified: false`와 출처·근거 메모(`_note`, `shelfNote` 등)를 남깁니다. 확인된 값은 바꾸지 말고 다른 곳에서 맞춥니다.
- **시간**: 한 달 = 게임 7일(`calendar.daysPerMonth`), 게임 하루 = 실제 약 4.3일, 하루는 오전·오후 2회차(`sessionsPerDay`). 보관 일수·배송 일수는 **실제 일수**로 적고, 노화는 실제 일수로 쌓습니다 (반올림 금지).
- **손익**은 농촌진흥청 소득조사 방식입니다: 조수입 − 경영비 = 농업소득. 자가노동비와 지원금은 따로 둡니다. 새 비용·매출은 `DayRecord`에 기록하고 손익표 두 곳(`tools/simulate.ts`, `tools/manual.ts`의 `T.pnl`)에 줄을 넣습니다.
- 여러 시드(42, 7, 99)에서 결론이 같은 방향인지 확인합니다. 시드 42는 반시 풍년 해입니다.
- 기획자 노트에서 결과에 따라 방향이 바뀌는 문장은 `{{ }}` 식으로 데이터에서 계산합니다. 문장은 자동으로 바뀌지 않으니 숫자가 바뀌면 읽어 봅니다.

## 문서

- `docs/OVERVIEW.md`: 동작 로직 그림 (점검용). 흐름을 바꾸면 함께 고칩니다
- `docs/DESIGN.md`: 설계 결정과 실험 결과
- `docs/manual/planner/`: 기획자 노트 (창업 단계 순)
- `docs/ROADMAP.md`: 추가 개발 목록 (맨 위에 마지막 갱신 시각)
- `docs/WORKLOG.md`: 작업 기록 (KST 시각 순)
- `docs/reports/`: 시나리오 보고서 (`npm run report`가 만듦)
- `docs/SETUP.md`: 내 컴퓨터 환경 구성
- `docs/api/`: 외부 자료 API 명세서와 요약 (공판장 경락 자료)
