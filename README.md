# 브레인파트너 (BrainPartner)

근거 기반 아이디어 판단 및 공모전 사전평가 서비스. 기획 문서: [브레인파트너_통합기획서_GCP.md](브레인파트너_통합기획서_GCP.md)

사용자가 이미 가진 아이디어를 특허·논문·제품·과거 수상작 근거와 공모전 공식 심사 기준으로 판단한다. 아이디어를 생성하지 않고, 검색 범위와 불확실성을 숨기지 않는다.

## 구성

```
web/               React + Vite, daangn Seed Design(@seed-design/react·css) — Firebase Hosting
services/api/      FastAPI (Python 3.11) — Cloud Run API(BP_ROLE=api) / Worker(BP_ROLE=worker) 같은 이미지
  brainpartner/
    pipeline.py      §6 9단계 상태 머신 (멱등 실행 키·임대, 단계 산출물 저장)
    analyst.py       LLM 작업 프롬프트와 출력 스키마 (후보는 key로만 참조, 식별자 생성 금지)
    search/          KIPRIS Plus · OpenAlex · Google 검색 그라운딩(제품·해외 특허·수상작)
    rerank.py        중복 제거 → BM25 + 임베딩 RRF → (선택) Vertex AI Ranking API
    verify.py        §7.4 근거 게이트 규칙 엔진
    sandbox.py       요소별 겹침 재계산(검색 없음)
    disagreement.py  §7.3 복수 평가자 불일치 측정
    documents.py     KORDOC(HWP·HWPX) / Document AI(PDF·OOXML) / 로컬 폴백, 공모전 URL 수집(SSRF 차단)
    store.py         Firestore(gcp) / 파일(local)
services/parser/   Node.js + KORDOC — Cloud Run Document Parser (내부 전용)
infra/             setup.sh(프로젝트·IAM·버킷·Pub/Sub), deploy.sh(빌드·배포)
```

요청 흐름(§9.4): `POST /v1/assessments` → Firestore `queued` → Pub/Sub → 인증된 push → Worker 파이프라인 → 결과 저장 → 웹이 2초 간격으로 상태 조회.

## 로컬 개발

```bash
# API + 스레드 Worker (GCP 없이 FakeLLM)
cd services/api
py -3.11 -m venv .venv && .venv/Scripts/pip install -e ".[dev]"
.venv/Scripts/python -m pytest
.venv/Scripts/uvicorn brainpartner.app:app --port 8080   # BP_ROLE 기본값 all

# 실제 Gemini + 실제 검색으로 1건 실행 (gcloud auth application-default login 필요)
BP_LLM_PROVIDER=gemini BP_GCP_PROJECT=project-997c0b43-cf4f-49ad-932 .venv/Scripts/python scripts/e2e_local.py

# 한글 문서 파서
cd services/parser && npm ci && npm test && PORT=8091 npm start   # BP_PARSER_URL=http://127.0.0.1:8091

# 웹 (목 데이터: VITE_USE_MOCK=true)
cd web && npm install && npm run dev
```

주요 환경 변수(`BP_` 접두사, `brainpartner/config.py`): `RUNTIME`(local|gcp), `AUTH_MODE`(dev|firebase), `LLM_PROVIDER`(fake|gemini), `MODEL_*`(모델 ID는 설정값으로 관리), `KIPRIS_API_KEY`(Secret Manager), `PARSER_URL`, `DOCUMENTAI_PROCESSOR`, `RANKING_CONFIG`.

## GCP 배포 (dev: `project-997c0b43-cf4f-49ad-932`, asia-northeast3)

```bash
PROJECT_ID=project-997c0b43-cf4f-49ad-932 bash infra/setup.sh        # 최초 1회: API·IAM·Firestore·버킷·Pub/Sub
PROJECT_ID=project-997c0b43-cf4f-49ad-932 bash infra/cloudsql.sh     # 최초 1회: Cloud SQL DB·사용자·database-url 시크릿
PROJECT_ID=project-997c0b43-cf4f-49ad-932 bash infra/deploy.sh all   # parser → worker → api → pubsub → web
```

| 구성요소 | 주소 |
|---|---|
| 웹 | https://project-997c0b43-cf4f-49ad-932.web.app |
| API | https://bp-api-593719494218.asia-northeast3.run.app |
| Worker / Parser | Cloud Run `bp-worker`, `bp-parser` (IAM 인증 전용) |
| DB | Cloud SQL `bp-pg-dev` (PostgreSQL 16 + pgvector), Firestore `(default)` |

- LLM 호출 위치는 `global`(Agent Platform). 모델: structure·critic `gemini-3.5-flash`, expand·grounding `gemini-3.5-flash-lite`, judge `gemini-2.5-pro`, fallback `gemini-2.5-flash`, embedding `gemini-embedding-2` (2026-09-15 호출 확인). `gemini-3.8-flash`는 dev 프로젝트에서 429와 지연이 잦아 기본값에서 뺐다.
- 웹 배포는 `infra/hosting-deploy.mjs`가 gcloud 자격 증명으로 Firebase Hosting REST API를 호출한다(대화형 `firebase login` 불필요).
- 클라우드 E2E: `python scripts/e2e_cloud.py <API_URL> <FIREBASE_WEB_API_KEY> [요강파일]` — 2026-09-15 기준 1건 약 6분(검색·재검색 2라운드 포함).
- 로그인은 현재 임시 비활성화 상태다. 다시 열 때 `VITE_ENABLE_LOGIN=true`로 빌드하면 Identity Platform 이메일/비밀번호 인증을 사용한다. Google 로그인은 콘솔에서 제공업체를 켠 뒤 `VITE_ENABLE_GOOGLE_SIGNIN=true`.
- 웹 첫 화면은 서비스 소개이며, `기능 둘러보기`는 현재 탭에서만 목 데이터를 사용하는 공개 체험 세션을 시작한다. 로그인 사용자는 실제 API를 사용한다.
- KIPRIS 키 등록: `printf '%s' "$KEY" | gcloud secrets versions add kipris-api-key --data-file=-` (키가 없으면 국내 특허 검색은 `skipped`로 표시된다).

## 요소별 겹침

결과 화면의 `요소별 겹침` 탭. 구조표 항목(문제·사용자·방식·기술·차별점)이 엔트리식 블록으로 나온다. 조각을 다른 줄로 옮기거나 꾸러미로 빼고, 줄을 떼어 놓거나 다시 붙이고, 새 조각을 만들 수 있다. '아이디어' 머리 블록에 붙은 줄의 조각만 계산에 들어간다. 조작은 사용자가 하고 시스템은 대안을 제안하지 않는다(§4.2).

검색은 다시 하지 않는다. 리포트 단계에서 항목·근거 임베딩을 `block_vectors` 산출물로 저장하고, 이력 저장(pgvector)도 같은 근거 벡터를 쓴다. 문구를 바꾸거나 새로 만든 조각만 새로 임베딩한다. 계산식은 `sandbox.py` 모듈 설명 참조. 결과는 추정치이며, 공식 판단은 `이대로 다시 검증`으로 새 버전을 돌려 얻는다.

`GET /v1/assessments/{id}/block-sandbox`, `POST …/block-sandbox` `{"blocks":[{"id":"technology:0","enabled":false},{"id":"users:0","text":"고령자"},{"id":"user:1","text":"음성 안내","axis":"technology"}]}`

## 판단 원칙 (코드에서 강제하는 것)

- 근거 URL·식별자는 검색 원본에서만 복사, 인용 구간은 원문 대조 — 실패 시 `근거 검증 실패`로 남김
- `confirmed`는 검증된 근거가 있어야 함, 관련 소스가 전부 실패하면 `search_incomplete`
- 축별 판단을 하나의 점수로 합치지 않음, 공식 배점이 없으면 점수 없음(비가중 체크리스트)
- 평가자 2명 독립 평가 → 충돌 시 원인 분석·재검색 최대 2회 → 남으면 `conflicting`/판단 유보
- 업로드·웹 문서는 `<untrusted_data>`로 격리, LLM 출력은 스키마 검증 후 미지 필드 폐기
