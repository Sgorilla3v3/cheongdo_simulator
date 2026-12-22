# 개발 환경 구성 (외장 디스크)

이 저장소는 클라우드 세션에서 만들어 아직 GitHub에 올리지 않았습니다. 전체 기록은 **git 번들 파일**(`cheongdo-farm.bundle`) 하나로 옮깁니다. 번들은 커밋 기록이 모두 들어 있는 저장소 파일이고, 그대로 `git clone` 할 수 있습니다.

## 1. 준비물

| 도구 | 버전 | 확인 |
|---|---|---|
| Git | 2.30 이상 | `git --version` |
| Node.js | 22 이상 (개발은 22.23) | `node -v` |

**외장 디스크 형식:** macOS는 APFS, Windows는 NTFS를 권장합니다. exFAT·FAT32는 심볼릭 링크를 지원하지 않아 `npm install`이 `node_modules/.bin`을 만들지 못하고 실패할 수 있습니다. Git 자체는 exFAT에서도 동작합니다.

## 2. 번들에서 저장소 만들기

외장 디스크 이름이 macOS에서 `/Volumes/WORK`, Windows에서 `E:`라고 가정합니다. 번들 파일은 다운로드 폴더에 있다고 가정합니다.

macOS / Linux:

```bash
cd /Volumes/WORK
```

```bash
git clone ~/Downloads/cheongdo-farm.bundle cheongdo-farm
```

Windows (PowerShell):

```bash
E:
```

```bash
git clone $HOME\Downloads\cheongdo-farm.bundle cheongdo-farm
```

확인:

```bash
cd cheongdo-farm
```

```bash
git log --oneline -5
```

## 3. 내 이름으로 커밋하도록 설정

지금까지의 커밋 작성자는 Claude입니다. 이 저장소에서 내가 커밋할 때 쓸 이름을 정합니다.

```bash
git config user.name "내 이름"
```

```bash
git config user.email "내 이메일"
```

번들에서 clone하면 `origin`이 번들 파일을 가리킵니다. 나중에 GitHub 저장소를 만들면 바꿉니다.

```bash
git remote set-url origin https://github.com/<계정>/cheongdo-farm.git
```

```bash
git push -u origin main
```

## 4. 설치와 확인

```bash
npm install
```

```bash
npm run typecheck && npm test && npm run validate
```

모두 통과하면 테스트 106개 통과, 검증 "오류 없음"이 나옵니다.

## 5. 자주 쓰는 명령

| 명령 | 하는 일 |
|---|---|
| `npm run sim -- orchard-storage` | 예시 농장 시뮬레이션과 손익표 |
| `npm run validate` | `content/` 데이터 오류·경고 |
| `npm test` | 테스트 |
| `npm run crops` | `docs/crop-calendar.md` 다시 만들기 |
| `npm run manual` | 기획자 노트 숫자 다시 채우기 (`-- --check`는 바뀐 게 있으면 실패) |

## 6. 폴더 구조

| 폴더 | 내용 |
|---|---|
| `content/` | 게임 데이터 JSON (작물·페르소나·판매처·지원사업·저장 장비·시나리오) |
| `src/content/` | 데이터 스키마(zod)·불러오기·검증 |
| `src/sim/` | 시뮬레이터 (하루 단위: 생산 → 주문 → 출하 → 정산) |
| `tools/` | 명령줄 도구 (시뮬레이션, 검증, 설명서 생성) |
| `tests/` | vitest 테스트 |
| `docs/DESIGN.md` | 설계 결정과 실험 결과 |
| `docs/manual/planner/` | 기획자 노트 (`_src/`가 원본, 나머지는 생성됨) |
| `docs/ROADMAP.md` | 추가로 개발할 내용 |

## 7. 번들로 다시 옮기기 (GitHub 없이)

다른 컴퓨터로 옮길 때는 번들을 다시 만듭니다.

```bash
git bundle create ../cheongdo-farm.bundle --all
```

받는 쪽에서 이미 clone해 둔 저장소가 있으면 새 커밋만 가져옵니다.

```bash
git pull ../cheongdo-farm.bundle main
```
