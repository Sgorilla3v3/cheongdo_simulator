# 개발 환경 구성 (내 컴퓨터 · 외장 디스크)

저장소: https://github.com/Sgorilla3v3/cheongdo_simulator (비공개)

저장소는 **아무 폴더에나** GitHub에서 clone해 씁니다. 내 컴퓨터 내장 디스크(예: `C:\work`, `~/work`)든 외장 디스크든 같습니다. 여러 곳에 받아 둬도 되고, 모두 GitHub와 pull·push로 맞춥니다. GitHub 없이 옮길 때는 **git 번들 파일**(`cheongdo-farm.bundle`)을 씁니다. 번들은 커밋 기록이 모두 들어 있는 저장소 파일이고, 그대로 `git clone` 할 수 있습니다 (7절).

## 1. 준비물

| 도구 | 버전 | 확인 |
|---|---|---|
| Git | 2.30 이상 | `git --version` |
| Node.js | 22 이상 (개발은 22.23) | `node -v` |

**외장 디스크 형식:** macOS는 APFS, Windows는 NTFS를 권장합니다. exFAT·FAT32는 심볼릭 링크를 지원하지 않아 `npm install`이 `node_modules/.bin`을 만들지 못하고 실패할 수 있습니다. Git 자체는 exFAT에서도 동작합니다.

## 2. 저장소 받기 (처음 한 번)

`git pull`은 **이미 받아 둔 저장소 폴더 안에서** 실행하는 명령입니다. 어느 저장소에서 받아 올지는 그 폴더에 저장된 주소(`origin`)가 정하므로 따로 고를 필요가 없습니다. 그 컴퓨터에 아직 저장소 폴더가 없으면 먼저 clone 합니다.

작업할 상위 폴더로 갑니다. 아래 중 하나:

내 컴퓨터, Windows (명령 프롬프트·PowerShell):

```bash
mkdir C:\work
```

```bash
cd C:\work
```

내 컴퓨터, macOS:

```bash
mkdir -p ~/work && cd ~/work
```

외장 디스크 (macOS `/Volumes/WORK`, Windows `E:`라고 가정):

```bash
cd /Volumes/WORK
```

```bash
E:
```

받습니다. 비공개 저장소라 처음에 GitHub 로그인을 물어봅니다 (Windows는 브라우저 로그인 창이 뜸, macOS는 GitHub 아이디와 개인 접근 토큰 또는 `gh auth login`):

```bash
git clone https://github.com/Sgorilla3v3/cheongdo_simulator.git
```

GitHub 대신 번들 파일로 받을 때는 위 명령 대신 이렇게 합니다.

```bash
git clone ~/Downloads/cheongdo-farm.bundle cheongdo_simulator
```

확인: 저장소 폴더로 들어가서 주소와 최근 커밋을 봅니다. `origin`이 `github.com/Sgorilla3v3/cheongdo_simulator`이면 맞습니다.

```bash
cd cheongdo_simulator
```

```bash
git remote -v
```

```bash
git log --oneline -5
```

**다음부터는** 이 폴더에 들어가서 `git pull`만 하면 됩니다 (예: `cd C:\work\cheongdo_simulator` 뒤 `git pull`). 외장 디스크에도 받아 두었다면 그 폴더는 그 폴더대로 pull 합니다. 한쪽에서 push한 것을 다른 쪽에서 pull로 받습니다.

## 3. 내 이름으로 커밋하도록 설정

지금까지의 커밋 작성자는 Claude입니다. 이 저장소에서 내가 커밋할 때 쓸 이름을 정합니다.

```bash
git config user.name "내 이름"
```

```bash
git config user.email "내 이메일"
```

작업 흐름: 작업 전 `git pull`, 커밋 뒤 `git push`. 클라우드 세션도 같은 저장소를 쓰므로, 양쪽에서 작업할 때는 시작 전에 꼭 pull 합니다. 번들로 받았다면 `origin`이 번들 파일을 가리키니 GitHub로 바꿉니다.

```bash
git remote set-url origin https://github.com/Sgorilla3v3/cheongdo_simulator.git
```

## 4. 설치와 확인

```bash
npm install
```

```bash
npm run typecheck && npm test && npm run validate
```

모두 통과하면 테스트가 전부 통과하고 검증 "오류 없음"이 나옵니다.

## 5. 자주 쓰는 명령

| 명령 | 하는 일 |
|---|---|
| `npm run sim -- orchard-storage` | 예시 농장 시뮬레이션과 손익표 |
| `npm run validate` | `content/` 데이터 오류·경고 |
| `npm test` | 테스트 |
| `npm run crops` | `docs/crop-calendar.md` 다시 만들기 |
| `npm run manual` | 기획자 노트 숫자 다시 채우기 (`-- --check`는 바뀐 게 있으면 실패) |

## 5-1. 공판장 경락 자료 받기 (내 컴퓨터에서)

aT 전국 공영도매시장 정산정보(공공데이터포털 15141809)를 받아 `data/auction/`에 저장합니다. 이 API는 클라우드 서버 IP를 받지 않는 경우가 있어 **내 컴퓨터에서** 실행합니다.

1. 공공데이터포털에서 "한국농수산식품유통공사_전국 공영도매시장 정산정보" 활용신청 → 마이페이지에서 **일반 인증키(Decoding)** 복사.
2. **인증키 넣기**: 저장소 폴더의 `.env.example`을 복사해 이름을 `.env`로 바꾸고, `DATA_GO_KR_KEY=` 뒤에 인증키를 붙여 넣어 저장합니다 (메모장 가능). `.env`는 `.gitignore`에 있어 GitHub에 올라가지 않습니다.
3. **한 번에 받기 (추천)**: 저장소 폴더에서 아래 한 줄을 실행합니다. 명령 프롬프트(cmd)·PowerShell·macOS 터미널 모두 같습니다.

```bash
npm run fetch-auction -- auto --push
```

   - `.env`가 없으면 인증키를 물어봅니다. Windows 명령 프롬프트에서는 붙여 넣기가 안 될 수 있으니 `.env`를 쓰세요.
   - 자료가 있는 시장을 찾고, 감(반시)·복숭아·대추·미나리 품목 코드를 찾아, 관심 품목 거래가 많은 시장 3곳의 2024~2025년을 받은 뒤 GitHub에 올립니다.
   - 하루 호출 한도(10,000건)에 닿으면 멈춥니다. 다음 날 같은 명령을 다시 실행하면 이어 받습니다.
   - 고른 시장·품목은 `data/auction/auto-choice.txt`에 남습니다. 기간·시장 수는 `--from 2023-01-01 --to 2025-12-31 --top 5`로 바꿉니다.

   아래는 직접 골라 받는 방법입니다. 인증키는 파일이나 채팅에 적지 말고, 물어볼 때 붙여 넣거나 환경변수로 넣습니다.

macOS·Linux (터미널):

```bash
export DATA_GO_KR_KEY='여기에 인증키'
npm run fetch-auction -- discover 2025-10-15
```

Windows (PowerShell):

```powershell
$env:DATA_GO_KR_KEY = '여기에 인증키'
npm run fetch-auction -- discover 2025-10-15
```

3. 이 API는 **시장 코드와 하루 날짜가 필수**입니다. `discover`는 후보 시장 코드마다 그날 자료를 받아 코드표(`data/auction/codes-2025-10-15.csv`)를 만들고, 자료가 있는 시장과 감·복숭아·대추·미나리 줄(품목 코드 = 대분류+중분류 4자리)을 화면에 보여 줍니다.
4. 시장·품목·기간을 정해 받습니다. 시장 × 하루씩 부르므로 3년 × 시장 2곳 × 품목 2개면 약 4,000건이고, 하루 한도(10,000건)에 닿으면 다음 날 같은 명령으로 이어 받습니다:

```bash
npm run fetch-auction -- fetch --markets 110001,220001 --items 0602,0603 --from 2023-01-01 --to 2025-12-31
```

5. 받은 파일을 커밋하고 push하면 클라우드 세션에서 시뮬레이터 값(경락 비율, 물량에 따른 값 변화, 등급별 값 차이)을 맞춥니다.

```bash
git add data/auction && git commit -m "공판장 경락 자료" && git push
```

### 5-2. 산지공판장 경매 자료 (청도 농협 공판장 등)

aT "전국 산지공판장 거래정보 조회"(공공데이터포털 15156054)를 따로 **활용신청**한 뒤, 저장소 폴더에서 실행합니다. 인증키는 `.env`의 `DATA_GO_KR_ORIGIN_KEY`(비우면 `DATA_GO_KR_KEY`)를 씁니다. 하루 호출 한도는 API마다 따로입니다.

```bash
npm run fetch-origin -- auto --push
```

- 기본 기간은 2024년입니다. 바꾸려면 `--from 2025-01-01 --to 2025-12-31`.
- 요청 주소 전체를 알면 `--url https://apis.data.go.kr/.../...`로 줍니다 (한 번 주면 `data/origin/api.json`에 남음). 없으면 처음 실행할 때 기능 경로와 날짜 형식을 몇 가지 시도해 맞는 것을 찾고, 이름에 "청도"가 든 공판장을 고릅니다 (`data/origin/api.json`, `halls.csv`).
- 공판장 코드를 못 찾으면 멈춥니다. 첨부 코드표에서 청도 공판장 코드를 찾아 `--halls 코드,코드`로 넣습니다.
- 한도에 닿으면 받은 만큼 저장하고 push합니다. 다음 날 같은 명령을 다시 실행하면 이어 받습니다.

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
