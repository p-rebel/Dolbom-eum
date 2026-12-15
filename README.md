# 돌봄e음

**[시연 사이트 열기](https://54-180-177-190.sslip.io/)** · [시연 영상 보기](https://youtu.be/TugMutPtbhA)

돌봄e음은 지역사회 통합돌봄의 신청부터 모니터링까지 한곳에서 체험할 수 있는 웹 서비스입니다. 돌봄이 필요한 분은 직접 신청할 수 있고, 가족이나 후견인이 대신 신청할 수도 있습니다. 담당자는 하나의 신청번호로 서류 검토, 지원계획 수립, 서비스 연계와 모니터링 기록을 관리합니다.

> **실제 기관에 접수되지 않는 시연용 서비스입니다.** 이름과 서명에는 가상 정보를 사용하고, 증빙에는 예시 자료만 첨부해 주세요.

## 온라인으로 신청해 보기

별도 설치 없이 시연 사이트에서 시작할 수 있습니다. 처음에는 가족이 대신 신청하는 예시를 따라 해 보세요.

1. **회원가입** — 홈에서 **로그인 → 신청자 회원가입**을 선택합니다. 계정명, 시연용 이름, 비밀번호(8~128자)를 입력하고 **가입하기**를 누릅니다.
2. **신청서 작성** — 가입한 계정으로 로그인하고 **가상 정보 불러오기**를 누릅니다. 대상자와 신청인 정보를 확인한 뒤 **동의와 증빙으로**를 선택합니다.
3. **동의와 증빙** — 항목별로 동의 여부를 선택하고 필요한 증빙을 준비했다는 확인란에 체크합니다. 예시 확인서를 그대로 사용하거나 [가상 증빙 사진](#증빙-사진과-신청서-대조하기)을 첨부할 수 있습니다.
4. **서명과 제출** — 제출 내용 확인란을 체크합니다. 각 서명란에서 **이름 입력**을 선택해 표시된 가상 성명을 입력하거나 **직접 그리기**로 가상의 서명을 그립니다. **서류 미리보기**에서 신청서와 동의서 PDF를 확인한 뒤 **가상 신청 제출**을 누릅니다.
5. **진행 상황 확인** — 제출하면 `SIM-`으로 시작하는 신청번호가 발급됩니다. **나의 신청 → 내 신청 현황**에서 처리 단계와 다음 절차를 확인할 수 있습니다.

### 작성 중에 멈추거나 보완 요청을 받았다면

- **임시저장**은 1단계 신청 정보만 저장합니다. 같은 계정으로 신청서 작성 화면을 다시 열고 **이어서 작성** 또는 **임시저장본 삭제**를 선택하세요. 수정한 내용은 다시 저장해 주세요.
- **동의 선택, 사진, 제출 확인, 서명**은 임시저장되지 않습니다. 서명한 뒤 신청 정보나 동의 여부를 바꾸면 제출 내용을 다시 확인하고 서명해야 합니다.
- **보완 요청**을 받으면 **내 신청 현황**에서 해당 신청을 열고 사유를 확인한 뒤 **보완 신청서 작성**을 누릅니다. 다시 제출해도 신청번호는 유지됩니다. **제출본**에서 차수별 신청 내용과 PDF를 볼 수 있습니다.

신규 신청서는 한 건까지 임시저장할 수 있습니다. 보완 신청서는 신청번호별로 따로 저장됩니다. 제출에 성공하면 해당 임시저장본이 삭제됩니다.

## 내 PC에서 신청자와 담당자 역할 체험하기

신청서를 제출한 뒤 담당자 계정으로 바꿔 접수와 후속 업무까지 확인하려면 로컬 시연을 실행하세요. 온라인 시연 사이트와 로컬 시연은 계정과 신청 내역을 공유하지 않습니다.

### 실행 방법

Git, Python 3.12 이상, Node.js 22.12 이상과 npm이 필요합니다. 처음 실행할 때는 인터넷에 연결해 주세요.

```sh
git clone https://github.com/p-rebel/Dolbom-eum.git
cd Dolbom-eum
python scripts/run_local_demo.py
```

이미 저장소가 있다면 `main` 브랜치에서 `git pull --ff-only origin main`으로 업데이트한 뒤 `python scripts/run_local_demo.py`를 실행하세요. 환경에 따라 `python` 대신 `python3` 또는 `py -3.12`를 사용할 수 있습니다.

스크립트가 프런트엔드를 빌드하고 SQLite에 시연 계정과 국민건강보험공단 서비스 목록을 준비합니다. 터미널에 주소와 비밀번호가 표시되면 [로컬 시연 화면](http://127.0.0.1:8080/)을 엽니다.

- 8080 포트를 사용 중이면 `python scripts/run_local_demo.py --port 8081`로 실행하고 터미널에 표시된 주소로 접속하세요.
- `Ctrl+C`로 종료해도 계정과 신청 내역은 `var/local-demo/demo.sqlite3`에 남습니다.

### 로컬 시연 계정

아래 계정은 **로컬 실행 터미널에 표시된 공통 비밀번호**를 사용합니다. 신청자는 홈 상단의 **로그인**, 담당자는 하단의 **담당자 시연 로그인**으로 들어갑니다.

| 역할 | 계정명 | 체험할 수 있는 업무 |
| --- | --- | --- |
| 신청자 | `demo-applicant-a` | 신청서 작성, 보완 제출, 진행 상황 확인 |
| 읍면동 담당자 | `demo-town-a` | 서류 검토, 접수, 사전조사, 지원계획 초안 작성, 모니터링 |
| 시군구 담당자 | `demo-district-a` | 판정 결과 기록, 지원계획 확정과 안내, 서비스 연계와 제공 현황 기록, 모니터링 후속 검토 |

본인 신청을 체험하려면 기본 신청자 계정으로 로그인하고 **본인 신청 → 내정보로 채워넣기**를 선택하세요. 계정에 등록된 가상 정보와 관할 지역이 자동으로 입력됩니다.

### 증빙 사진과 신청서 대조하기

**가상 정보 불러오기**로 채운 대상자의 주소는 `가상 A시 돌봄로 10`입니다. 문자 인식(OCR) 결과를 비교하려면 아래 사진 중 한 장을 내려받아 **가상 증빙 사진 직접 첨부**에서 선택하세요.

| 예시 사진 | 사진에 적힌 주소 | 예상 대조 결과 |
| --- | --- | --- |
| [모든 항목이 일치하는 사진](docs/assets/registration/evidence-match.jpg) | 가상 A시 돌봄로 10 | 성명, 생년월일, 가상 식별자, 주소 모두 일치 |
| [주소가 다른 사진](docs/assets/registration/evidence-address-mismatch.jpg) | 가상 A시 돌봄로 30 | 주소만 불일치 |

1. 신청서를 제출하고 신청번호를 기록합니다. 두 결과를 비교하려면 **다시 신청하기**를 눌러 같은 정보에 다른 사진을 첨부해 한 번 더 제출합니다.
2. 로그아웃한 뒤 읍면동 담당자 계정으로 로그인합니다. **온라인 신청 접수함**에서 신청번호를 검색해 최신 제출본을 엽니다.
3. 접수하기 전에 **증빙 원본 열기 (새 창)**로 사진을 보고 **OCR 자동 대조**를 누릅니다. 브라우저에서 사진의 글자를 읽고 신청서에 입력한 값과 비교합니다.
4. 흐리거나 누락된 항목은 **확인 필요**로 표시됩니다. 담당자는 **원본 확인**에서 직접 확인한 값과 메모를 저장할 수 있습니다.

사진 첨부는 선택 사항입니다. JPG, PNG, WebP 중 한 장(최대 8MB)을 사용할 수 있습니다. 형식이나 크기가 맞지 않으면 다른 사진을 선택하거나 **사진 없이 계속**을 누르세요. 이전에 선택한 자료가 있으면 **기존 증빙 유지**를 선택할 수 있습니다.

### 접수부터 모니터링까지

담당자는 관할 내 신청만 조회할 수 있습니다. **온라인 신청 접수함**에서는 신청번호나 대상자명으로 검색하고 보완 대기 건을 골라 볼 수 있습니다. 접수한 사례는 **신청 목록**에서 접수번호, 대상자명, 진행 상태로 찾습니다.

| 단계 | 처리 방법 |
| --- | --- |
| 서류 검토와 보완 | 담당자가 서류를 검토합니다. 보완이 필요하면 사유를 입력하고 **보완 요청**을 보냅니다. 신청자가 다시 제출한 뒤 최신 제출본을 확인합니다. |
| 접수 | 읍면동 담당자가 증빙 확인란을 체크하고 **시연 접수 처리**를 누릅니다. 같은 신청번호로 업무 사례가 생성됩니다. **업무 사례 보기**와 **원본 신청서 보기**로 두 화면을 오갈 수 있습니다. |
| 사전조사와 판정 | 읍면동 담당자가 공단 판정 또는 자체조사 경로를 선택합니다. 시군구 담당자가 판정 결과와 사유를 기록합니다. 판정 결과가 **지원 비해당**이면 이 단계에서 절차가 끝납니다. |
| 지원계획과 서비스 연계 | 읍면동 담당자가 지역별 공단 서비스 목록에서 필요한 서비스를 골라 지원계획 초안을 작성합니다. 시군구 담당자가 계획을 확정한 뒤 안내 내역과 서비스 연계 및 제공 현황을 기록합니다. |
| 모니터링 | 읍면동 담당자가 서비스 이용 상황을 차수별로 기록합니다. 변경하지 않은 항목은 직전 상태와 사유를 유지합니다. 후속 검토가 필요하면 시군구 담당자가 결과와 의견을 남깁니다. |

신청자는 **내 신청 현황**에서 최근 처리 시각과 지원 비해당 여부를 확인할 수 있습니다. 담당자 내부 메모는 신청자 화면에 표시되지 않습니다.

## 개발 환경 설정

프런트엔드와 API를 따로 실행할 때 사용하는 방법입니다. 아래 명령은 Windows PowerShell 기준입니다. 두 터미널 모두 저장소 루트에서 시작합니다.

### 1. API 서버 실행

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m app.db init
$env:DOLBOMEUM_DEMO_PASSWORD = Read-Host "로컬 시연 계정용 비밀번호를 입력하세요 (8자 이상)"
.\.venv\Scripts\python.exe -m app.db seed
Remove-Item Env:DOLBOMEUM_DEMO_PASSWORD
.\.venv\Scripts\python.exe -m app.db load-nhis
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

### 2. 프런트엔드 실행

새 터미널에서 실행합니다.

```powershell
Set-Location frontend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm ci
npm run dev
```

[개발 화면](http://127.0.0.1:5173/)을 열고 [API 연결 상태](http://127.0.0.1:5173/api/v1/health)를 확인합니다. 연결에 성공하면 `{"status":"ok"}`가 표시됩니다. 기본 설정에서는 `127.0.0.1`로 접속해야 로그인과 저장 요청이 처리됩니다.

<details>
<summary>환경 변수와 목업 모드</summary>

| 환경 변수 | 기본값 | 용도 |
| --- | --- | --- |
| `DOLBOMEUM_DB_PATH` | `var/dolbomeum.sqlite3` | 개발용 SQLite 파일 경로. 배포 시에는 저장소 밖의 고정 경로를 사용합니다. |
| `DOLBOMEUM_APP_ORIGINS` | `http://127.0.0.1:5173` | 변경 요청을 허용할 출처. 여러 주소는 쉼표로 구분합니다. |
| `DOLBOMEUM_COOKIE_SECURE` | `false` | HTTPS 서버에서는 `true`로 설정합니다. |
| `DOLBOMEUM_DEMO_PASSWORD` | 없음 | `app.db seed` 실행 시 기본 계정에 적용할 비밀번호입니다. 저장소에 커밋하지 마세요. |
| `DOLBOMEUM_API_PROXY_TARGET` | `http://127.0.0.1:8000` | Vite가 API 요청을 전달할 주소입니다. |
| `VITE_USE_MOCK_API` | `false` | `true`로 설정하면 담당자 화면에서 예시 응답을 사용합니다. |
| `VITE_SITE_URL` | 미설정 시 공유 주소와 이미지 태그 생략 | [예시 설정](frontend/.env.example)에 시연 사이트 주소가 들어 있습니다. 배포 주소가 바뀌면 빌드 전에 수정합니다. |

프런트엔드 설정은 `frontend/.env`에서 변경한 뒤 개발 서버를 다시 시작하세요. 목업 모드에서는 [예시 응답](frontend/src/api/mock.ts)으로 접수부터 지원계획 초안 작성까지 확인할 수 있습니다. 목업 전용 계정은 `demo-town-a`와 `demo-district-a`, 비밀번호는 `demo-password`입니다. 회원가입, 온라인 신청, 계획 확정 이후 업무와 통합 테스트에는 `VITE_USE_MOCK_API=false`를 사용합니다.

</details>

<details>
<summary>데이터베이스 관리와 기존 서버 업데이트</summary>

- `app.db init`은 기존 데이터를 유지하며 스키마를 갱신합니다. `init --reset`은 지정한 DB를 삭제하고 다시 생성하므로 기존 자료를 보존해야 할 때는 사용하지 마세요.
- `app.db seed`는 신청자 2명(`demo-applicant-a`, `demo-applicant-b`), 읍면동 담당자 3명(`demo-town-a`, `demo-town-a2`, `demo-town-b`), 시군구 담당자 2명(`demo-district-a`, `demo-district-b`)과 프로필 `DEMO-ELDER-01`을 생성하거나 갱신합니다.
- `app.db load-nhis`는 [공단 서비스 목록 v1.4](data/processed/nhis_services.csv)의 헤더, 행 수, ID 중복 여부를 검사한 뒤 `nhis_catalog`에 저장합니다. 전체 90,081건 중 89,738건이 조회 대상이며 343건은 숨김 처리됩니다.

기존 서버를 업데이트할 때는 `DOLBOMEUM_DB_PATH`를 확인한 뒤 `python -m app.db backup <백업 파일 경로>`로 백업합니다. 새 코드에서 같은 DB에 `app.db init`과 `app.db seed`를 실행합니다. 스키마 v7은 v6의 온라인 신청과 접수 사례 간 연결을 유지하면서 임시저장 테이블을 추가합니다. 프런트엔드와 API는 같은 버전으로 배포합니다.

</details>

### 3. 테스트와 빌드

저장소 루트에서 다음 명령을 실행합니다. 프런트엔드 의존성은 앞 단계에서 `npm ci`로 설치합니다.

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
Push-Location backend
..\.venv\Scripts\python.exe -m pytest -q
Pop-Location
npm --prefix frontend run build
```

[브라우저 회귀 검사](scripts/verify_application.py)는 별도의 임시 DB와 로컬 서버를 사용합니다. 모바일 크기의 Chromium에서 임시저장, 사진 오류 복구, 이름을 입력하는 서명 방식, 동의 재확인, 신청서 제출, 담당자 검색과 접수, 진행 안내를 확인합니다.

```powershell
.\.venv\Scripts\python.exe -m pip install playwright
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe scripts/verify_application.py
```

## 프로젝트 문서

| 문서 | 내용 |
| --- | --- |
| [프로젝트 기획서](docs/PROJECT_PLAN.md) · [실행 계획](PLAN.md) | 조사 범위, 담당자, 단계별 산출물과 인수 기준 |
| [1차 시연 설계](docs/design/README.md) | 업무 흐름, 화면 구성, 데이터 모델과 API |
| [데이터 설명서](data/DATA_DOCUMENTATION.md) | 자료 출처, 정제 과정, 주요 필드와 이용 조건 |
| [개발 환경 구축 기록](docs/development/DEV-01.md) · [작업 일정](docs/development/WORK_SCHEDULE.md) | 개발 환경, 작업 순서와 1차 시연 일정 |
| [조사 기록](docs/templates/research-record.md) · [인수인계](docs/templates/handoff-record.md) · [작업 관리](docs/templates/work-item.md) · [검증 기록](docs/templates/verification-record.md) | 팀에서 사용한 문서 양식 |

<details>
<summary>2026년 11월 1차 시연 준비 일정</summary>

| 날짜 | 계획한 작업 |
| --- | --- |
| 11월 12일 | 접수부터 지원계획 초안 조회까지 기능 통합 |
| 11월 13일 | 기본 사례와 서비스 미개시 사례의 화면 및 API 연결 |
| 11월 14일 | 첫 서버 배포와 검증 자료 인계 |
| 11월 15일 | 전체 시나리오 검증과 오류 수정 |
| 11월 16일 | 배포 후 최종 동작 확인 |
| 11월 17일 | 실행 안내, 시연 영상과 제출 자료 인계 |

</details>

## 참고 자료와 출처

- 보건복지부 [지역사회 통합돌봄 누리집](https://www.mohw.go.kr/integratedcare/) · [통합돌봄 한눈에 보기](https://www.mohw.go.kr/menu.es?mid=a60100000000) · [이용 안내](https://www.mohw.go.kr/menu.es?mid=a60200000000)
- 신청서와 동의서 PDF는 [보건복지부 공식 서식](https://www.mohw.go.kr/board.es?act=view&bid=0073&list_no=1489873&mid=a60401000000)에 가상 정보를 채워 만듭니다. 글꼴은 [나눔고딕](https://github.com/google/fonts/tree/cc39c4c2c304bc368c9b7c311ea2bcc6013299fe/ofl/nanumgothic)을 사용하며 [라이선스 전문](backend/app/assets/registration/OFL.txt)을 함께 제공합니다.
- [기획서의 통합돌봄 절차와 서비스 분류 도표](docs/PROJECT_PLAN.md#policy-reference)의 출처는 [이미지 안내](docs/assets/policy/README.md)에 정리했습니다.
- [홈 화면 사진](frontend/public/images/home-hero.jpg)과 [소개 그림](frontend/public/images/home-intro.png)은 ChatGPT로 생성했습니다. 사진은 링크 공유 미리보기에도 사용합니다.
