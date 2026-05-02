# ACME 1촌 인재풀 탐색기 (MVP)

ACME 내부용 링크드인 1촌 인재풀 로컬 탐색기입니다. 홍길동/홍길동2 두 계정의 구글 시트를 머지하고, Gemini 2.0 Flash로 포지션·직군을 정규화한 뒤 필터/검색/내보내기를 제공합니다. 전 구간 로컬에서 단독 실행됩니다. 인증은 없습니다.

## 스택

- Next.js 14 (App Router) + TypeScript + Tailwind
- Prisma + SQLite (`./data/talent-pool.db`)
- Google Sheets API (`googleapis`)
- Google Gemini 2.0 Flash (`@google/generative-ai`, 무료 티어)
- TanStack Table v8 + react-virtual

## 최초 실행 순서

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 준비
copy .env.example .env     # (Windows) / mac: cp .env.example .env
# .env 를 열어 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GEMINI_API_KEY 를 채웁니다.

# 3. Prisma 준비 (최초 1회 — schema.prisma로부터 마이그레이션 자동 생성)
npx prisma generate
npx prisma migrate dev --name init
# → prisma/migrations/{timestamp}_init/migration.sql 자동 생성
# → ./data/talent-pool.db 빈 DB 자동 생성

# 4. 개발 서버 실행
npm run dev
# → http://localhost:3000
```

## 환경변수 (.env)

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — Google Cloud Console OAuth 2.0 클라이언트
- `GOOGLE_REDIRECT_URI` — 기본값 `http://localhost:3000/api/auth/google/callback`
- `SHEET_ID_OWNER1` — 홍길동 계정 구글 시트 ID (기본값 미리 세팅됨)
- `SHEET_ID_OWNER2` — 홍길동2 계정 구글 시트 ID (기본값 미리 세팅됨)
- `GEMINI_API_KEY` — Google AI Studio (<https://aistudio.google.com/apikey>)에서 무료 발급
- `DATABASE_URL` — 기본값 `file:./data/talent-pool.db` 그대로 두면 됩니다.

### Google OAuth 발급 가이드 (최초 1회)

1. <https://console.cloud.google.com/> 접속 → 프로젝트 생성
2. `API 및 서비스` → `사용 설정된 API` → **Google Sheets API** 사용 설정
3. `OAuth 동의 화면` → `외부` 선택, 앱 이름/이메일 입력, 스코프에 `.../auth/spreadsheets.readonly` 추가, 테스트 사용자에 본인 구글 계정 등록
4. `사용자 인증 정보` → `OAuth 클라이언트 ID 만들기` → 유형 `웹 애플리케이션`
5. 승인된 리디렉션 URI: `http://localhost:3000/api/auth/google/callback`
6. 클라이언트 ID/Secret을 `.env`에 붙여넣기

### 최초 OAuth 동의 흐름

1. `npm run dev` 후 <http://localhost:3000/admin> 접속
2. **구글 시트 권한 동의하기** 버튼 클릭 → 구글 로그인 → 권한 승인
3. 리다이렉트 후 `./data/google-token.json` 이 자동 저장됨 (이후 재인증 불필요)

## 기본 사용 흐름

1. `/admin` → **두 시트 동기화 실행**: 홍길동/홍길동2 `1촌 목록`·`1촌 메시지` 탭을 읽어 머지·전화/이메일 추출·메시지 저장
2. `/admin` → **정규화 1배치 실행**: 한 번에 최대 50명씩 Gemini로 포지션/직군 정규화 (분당 14회 제한). 남은 건수가 0이 될 때까지 버튼을 여러 번 누르면 됩니다. 같은 원본 텍스트는 캐시되어 재호출되지 않습니다.
3. `/admin` → **Sales Navigator CSV 업로드**: 연차/rawProfile 최신화. 매칭 안 되는 행은 `owner=기타` 로 신규 추가됩니다.
4. `/` 메인 화면에서 좌측 필터 + 상단 검색바로 인재 탐색. 행 클릭 시 우측 드로어에서 상세/키워드 생성/직군 보정/메모 편집.
5. 상단 우측 **JSON 추출 (선택)** / **JSON 추출 (현재 결과)** 로 `[YYYY-MM-DD]LinkedinUsers.json` 다운로드.

### 분할 정규화 팁

- 대량 인재풀(수백~수천 명)은 한 번에 끝내지 못합니다. 관리자 화면의 **정규화 1배치** 버튼을 반복해서 눌러주세요 (또는 메인 화면의 **정규화 계속**).
- 진행률 바가 관리자 페이지에 표시됩니다.
- 실패한 사람은 다음 배치에서 재시도됩니다.

## 주요 폴더

```
src/app          — 라우트(page/admin) + API 라우트
src/lib          — db / google-sheets / gemini / merge / extract / csv-parser / rate-limiter
src/components   — ListView / Filters / DetailDrawer / RoleBadge / ExportButton
prisma           — schema.prisma
data             — SQLite & OAuth 토큰 저장(gitignore)
```

## 현재 미구현 / 추후

- 자연어(LLM) 검색 — 현재는 텍스트 부분일치만 지원
- 계정별 권한/로그인 — 로컬 단독 실행으로 인증 없음
- 연차 수동 편집 UI (현재는 CSV 업로드로만 갱신)
- 대화 타임라인 고급 검색/하이라이트
- 시트 증분 동기화(현재는 rowHash 기반으로 변경 감지만 하며 upsert는 전체 실행)
- 내보내기 시 notes 필드는 의도적으로 항상 제외됩니다.

## 트러블슈팅

- **"GEMINI_API_KEY 환경변수가 없습니다"** → `.env` 작성 후 `npm run dev` 재시작
- **"구글 OAuth 토큰이 없습니다"** → `/admin` → 구글 시트 권한 동의하기
- **정규화가 너무 느림** → Gemini 무료 티어는 분당 15회 RPM 한도. 본 앱은 안전마진 14회로 제한되어 있어 50명 처리에 ~3~4분 소요
- **SQLite 파일을 초기화하고 싶음** → `./data/talent-pool.db` 삭제 후 `npx prisma migrate dev`
- **"prisma/migrations 폴더가 없습니다"** → 정상입니다. 본 저장소는 마이그레이션 SQL을 포함하지 않으며, 최초 `npx prisma migrate dev --name init` 실행 시 schema.prisma로부터 자동 생성됩니다.

