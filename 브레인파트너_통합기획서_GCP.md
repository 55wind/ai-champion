# 브레인파트너 (BrainPartner)

> **근거 기반 아이디어 판단 및 공모전 사전평가 서비스**
> 문서 버전 0.2 / 통합·재검증일 2026-09-15 / 구축 환경: Google Cloud

---

## 1. 서비스 요약

브레인파트너는 사용자가 직접 작성한 아이디어와 공모전 요강을 입력하면 다음 두 가지 판단을 제공하는 서비스다.

1. 특허·논문·제품·서비스·과거 수상작에서 유사 사례를 찾아 중복 위험과 차이를 근거로 설명한다.
2. 공모전의 실제 심사 기준과 배점에 따라 아이디어를 모의 평가하고, 감점 근거와 보완 우선순위를 제시한다.

브레인파트너는 아이디어를 대신 생성하지 않는다. 공모전 추천, 새로운 사업 아이디어 제안, 기획서 자동 작성도 핵심 범위에서 제외한다. 서비스의 역할은 사용자가 이미 가진 아이디어를 더 정확하게 판단하도록 돕는 것이다.

> **범위 고지:** 본 서비스는 아이디어 단계의 유사 사례 탐색과 중복 위험 스크리닝을 지원한다. 특허의 신규성·진보성·침해 여부에 관한 법률 의견이나 실제 공모전 결과를 보장하지 않는다.

---

## 2. 문제 정의

| 문제 | 현재 상황 | 브레인파트너의 대응 |
|---|---|---|
| 유사 사례 확인의 분산 | 특허, 논문, 앱, 제품, 뉴스, 수상작을 각각 검색해야 함 | 하나의 아이디어 구조에서 출처 유형별로 검색하고 비교 |
| 검색어 작성의 어려움 | 일상어와 특허·논문 용어가 달라 중요한 결과를 놓치기 쉬움 | 국문·영문 동의어와 기술 용어, IPC/CPC 후보를 확장 |
| 출처 없는 AI 판단 | 범용 LLM이 존재하지 않는 사례나 식별자를 생성할 수 있음 | 검색 결과 원본에서만 URL·문헌 ID를 인용하고 별도 검증 |
| 제출 전 평가 부족 | 공개된 심사표가 있어도 자기 아이디어를 냉정하게 적용하기 어려움 | 공식 심사항목별 점수, 감점 근거, 증거 부족을 분리 제시 |
| 과도한 확신 | 검색 결과가 없다는 이유로 아이디어가 새롭다고 단정하기 쉬움 | 검색 범위, 실패한 소스, 미공개 특허 가능성을 함께 표시 |

무료 특허 검색 수단은 이미 존재한다. 브레인파트너의 차별점은 무료 검색의 존재를 부정하는 것이 아니라, 비전문 사용자가 아이디어 구조화부터 검색, 비교, 공모전 기준 평가까지 재현 가능한 흐름으로 수행하도록 돕는 데 있다.

---

## 3. 목표 사용자

1. **1차 사용자:** 공모전·해커톤을 준비하는 대학생과 동아리 팀
2. **2차 사용자:** 예비창업자와 창업동아리
3. **3차 사용자:** 캡스톤디자인·연구 과제 제안서를 준비하는 학생과 연구자
4. **확장 사용자:** 사내 아이디어 공모전의 1차 검토를 수행하는 기업·기관

---

## 4. 제품 범위

### 4.1 포함 기능

- 자유 서술 아이디어 또는 기획서 파일 입력
- 공모전 요강 URL·PDF·HWP·HWPX·DOCX 입력
- 아이디어 5축 구조화
- 특허·논문·제품·서비스·수상작 유사 사례 검색
- 출처 유형별 유사성 및 중복 위험 판단
- 공모전 공식 심사 기준별 모의 평가
- 평가자 불일치와 검색 불완전성 표시
- 근거 링크, 인용 구간, 검색 일시가 포함된 리포트
- 아이디어 버전별 평가 변화 비교

### 4.2 제외 기능

- 새로운 아이디어 자동 생성
- 유사 사례를 피하기 위한 대체 아이디어 생성
- 공모전 자동 추천 및 역매칭
- 기획서 본문 자동 작성
- 특허 청구항 또는 명세서 초안 작성
- 실제 수상 가능성의 확률 예측
- 법률 자문 또는 특허 침해 감정

보완 피드백은 새로운 해결책을 만들어 주는 방식이 아니라, "시장 근거가 부족함", "핵심 메커니즘이 선행사례와 겹침", "팀 역량 증빙이 없음"과 같이 판단 근거와 부족 요소를 알려주는 방식으로 제한한다.

---

## 5. 입력과 출력

### 5.1 입력

```json
{
  "idea": {
    "title": "string",
    "description": "string",
    "optional_file": "object_uri"
  },
  "contest": {
    "url": "string | null",
    "file": "object_uri | null"
  },
  "analysis_scope": ["patent", "paper", "market", "contest_archive"]
}
```

아이디어는 다음 5축으로 구조화한다.

- 해결하려는 문제(Problem)
- 해결 방식과 핵심 메커니즘(Mechanism)
- 기술 요소(Technology)
- 대상 사용자(User)
- 사용자가 주장하는 차별점(Claim)

### 5.2 출력

| 출력 | 내용 |
|---|---|
| 아이디어 구조표 | 5축 요약과 모호하거나 빠진 정보 |
| 유사 사례 목록 | 출처, 공개일, 식별자, 겹치는 축, 다른 축, 원문 링크 |
| 출처별 판단 | 특허·논문 선행사례, 시장 중복, 수상작 중복을 별도로 표시 |
| 공모전 모의 평가 | 공식 심사항목별 점수, 감점 근거, 증거 부족 |
| 불확실성 정보 | 검색 실패 소스, 근거 부족, 평가자 불일치 |
| 보완 우선순위 | 점수를 올릴 가능성이 큰 부족 자료와 검증 항목 |

---

## 6. 핵심 처리 파이프라인

```text
[1] 입력 검증 및 문서 격리
    파일 형식·크기 검사, 악성 입력 차단, 외부 문서를 비신뢰 데이터로 표시

[2] 아이디어·요강 구조화
    IdeaSpec과 RubricSpec JSON 생성

[3] 검색 질의 확장
    국문·영문 동의어, 상위개념, 기술 용어, IPC/CPC 후보 생성

[4] 출처별 병렬 검색
    특허 / 논문 / 제품·서비스 / 웹 / 과거 수상작

[5] 후보 정규화와 재정렬
    식별자 중복 제거, BM25·임베딩 검색, cross-encoder 재정렬

[6] 근거 정합성 검사
    URL·문헌 ID 존재 여부, 공개일, 인용 구간, 수집 문서 포함 여부 검사

[7] 독립 평가
    출처별 유사성 판단과 공식 공모전 기준 평가

[8] 불일치 처리
    근거 차이 분석, 선택적 재검색, 최대 2회 재평가

[9] 리포트 생성
    구조화 결과를 변경하지 않고 사용자용 보고서로 표현
```

검색과 판단을 분리한다. 모델은 검색 질의와 후보 관련성 판단을 보조하지만, URL·특허번호·논문 식별자를 새로 만들어서는 안 된다.

---

## 7. 판단 체계

### 7.1 출처별 판단 분리

| 판단 축 | 질문 | 필수 근거 |
|---|---|---|
| 특허·논문 유사성 | 핵심 기술 구성이 공개 문헌과 얼마나 겹치는가 | 문헌 ID, 공개일, 대응 구성 |
| 시장 중복성 | 같은 문제와 사용자를 같은 방식으로 해결하는 제품이 있는가 | 공식 제품 페이지 또는 신뢰 가능한 공개 자료 |
| 공모전 중복성 | 같은 공모전 또는 유사 공모전 수상작과 핵심 구성이 겹치는가 | 공고·수상작 원문 |
| 공고 적합도 | 아이디어가 공식 심사항목과 제출 조건을 충족하는가 | 공고의 항목·배점·문구 |
| 실현가능성 | 일정·예산·팀 역량으로 구현 가능한가 | 사용자가 제공한 일정·예산·역량 정보 |
| 수요 근거 | 문제와 대상 사용자의 수요가 외부 자료로 확인되는가 | 통계·조사·공식 자료 |

특허 문헌의 존재는 제품 출시를 의미하지 않고, 제품의 존재는 특허법상 신규성 판단과 동일하지 않다. 따라서 하나의 "유일성 점수"로 합치지 않는다.

### 7.2 상태 중심 출력

각 판단은 먼저 다음 상태 중 하나로 반환한다.

- `confirmed`: 근거와 함께 유사 또는 충족이 확인됨
- `possible`: 관련 가능성이 있으나 핵심 구성 확인이 더 필요함
- `insufficient_evidence`: 판단에 필요한 근거가 부족함
- `conflicting`: 평가 또는 근거가 상충함
- `search_incomplete`: 검색 소스 장애나 호출 제한이 발생함

0에서 100까지의 점수는 공모전의 공식 배점처럼 기준이 명확한 경우에만 사용한다. 배점표가 없으면 유사 공모전의 배점을 자동으로 추정하지 않고, 비가중 체크리스트를 제공하거나 사용자 확인을 받는다.

### 7.3 복수 평가와 불일치

- 평가자는 서로의 결과를 보지 않고 같은 근거와 루브릭으로 판단한다.
- 공급자가 다르다는 이유만으로 오류가 독립적이라고 가정하지 않는다.
- 아이디어 한 건에서는 라벨 충돌, 점수 범위, 중앙절대편차, 근거 ID 겹침률을 측정한다.
- Krippendorff's alpha는 여러 아이디어로 구성된 평가 세트에서만 운영 지표로 사용한다.
- 단순 토론으로 합의를 강제하지 않는다. 불일치는 먼저 검색 누락과 근거 해석 차이로 분해한다.
- 두 차례 재검색·재평가 후에도 충돌하면 단일 점수 대신 판단 유보와 쟁점을 제시한다.

### 7.4 근거 게이트

다음 조건을 모두 통과해야 사용자 리포트의 확정 주장으로 표시한다.

1. 식별자나 URL이 검색 결과 원본에 존재한다.
2. 원문 접근 상태와 수집 시각이 기록되어 있다.
3. 인용 구간이 실제로 주장을 지지한다.
4. 공개일과 아이디어의 기준 시점이 비교되어 있다.
5. 동일 문서를 중복 근거로 계산하지 않는다.

실패한 주장을 조용히 삭제하지 않는다. `근거 검증 실패` 상태와 실패 사유를 감사 로그에 남긴다.

---

## 8. 모델 전략

### 8.1 역할별 모델 배치

| 역할 | 우선 방식 | 이유 |
|---|---|---|
| 문서·아이디어 구조화 | Gemini Enterprise Agent Platform의 비용 효율형 Gemini 모델 | 구조화 출력과 운영 단순성 |
| 검색 질의 확장 | 비용 효율형 모델 또는 검증된 국내 sLM | 호출량이 많고 한국어 기술 용어가 중요 |
| 후보 1차 분류 | 임베딩·cross-encoder 중심, 필요 시 sLM | 생성 모델 호출량 최소화 |
| 최종 유사성 판단 | Gemini Enterprise Agent Platform의 고성능 Gemini 모델 | 근거 비교와 지시 이행 품질 우선 |
| 비판 평가 | 다른 모델 계열 또는 별도 검증 프롬프트 | 동일 오류의 반복 여부 확인 |
| 근거 검사 | 규칙 엔진 + 제한된 모델 검사 | 식별자·URL 검증을 모델에 맡기지 않음 |

정확한 Gemini 모델 ID는 배포 시점의 Gemini Enterprise Agent Platform GA 목록과 리전 지원을 확인해 설정값으로 관리한다. 모델 이름을 코드와 기획서에 고정하지 않는다.

### 8.2 국내 sLM 후보

| 후보 | 규모 | 라이선스 | 브레인파트너의 평가 용도 | 판단 |
|---|---:|---|---|---|
| NAVER HyperCLOVA X SEED Text Instruct | 0.5B / 1.5B | 전용 SEED 라이선스 | 구조화·검색어 확장 | 우선 실험군. 상용·표시·경쟁 서비스 조건 검토 필요 |
| Kakao Kanana-2 Instruct | 1.3B / 3B | Kanana Open License | 검색어 확장·관련성 분류 | 우선 실험군. 3B를 먼저 평가 |
| Kakao Kanana 1.5 Instruct | 2.1B / 8B | Apache 2.0 | 상용 배포 비교군 | 이전 세대지만 라이선스가 단순함 |
| KT Mi:dm 2.0 Mini Instruct | 2.3B | MIT | 구조화·분류 비교군 | 상용 MVP 후보로 검증 가치가 높음 |
| SKT A.X 4.0 Light | 7B | Apache 2.0 | 더 강한 검색 보조·예비 평가 | 품질 비교군. Qwen2.5 기반 계보 기록 필요 |
| LG EXAONE 4.0 | 1.2B | EXAONE 1.2-NC | 연구·교육 비교군 | 상용 기본값에서 제외 |
| Upstage Solar Mini Instruct | 10.7B | CC BY-NC 4.0 | 비상업 비교군 | 상용 기본값에서 제외 |
| Upstage Solar Pro 2 | 31B, 기업용 sLLM | 계약형 | 온프레미스·고품질 옵션 | 견적·GPU·데이터 조건 확인 후 판단 |

### 8.3 GCP에서의 sLM 운영 원칙

- MVP는 Gemini Enterprise Agent Platform의 관리형 모델을 사용해 검색 품질과 사용자 가치를 먼저 검증한다.
- sLM은 동일 검증 세트에서 정확도·지연·메모리·비용·라이선스를 비교한 후 도입한다.
- 1개 GPU에 적합한 모델은 Cloud Run GPU를 검토할 수 있다. Cloud Run GPU는 요청이 없을 때 0으로 축소할 수 있지만, GPU 종류와 지원 리전은 배포 시점에 다시 확인한다.
- 서울 리전에서 필요한 GPU가 제공되지 않으면 데이터 국외 이동을 임의로 허용하지 않는다. GKE·Compute Engine 또는 관리형 모델을 포함해 리전과 보안 요건을 먼저 비교한다.
- sLM은 최종 법적 판단자가 아니라 고빈도 전처리와 검색 보조 역할부터 적용한다.

---

## 9. Google Cloud 아키텍처

이 문서는 현재 명칭인 **Gemini Enterprise Agent Platform**과 축약형 **Agent Platform**을 사용한다. 기존 자료의 **Vertex AI**는 같은 제품 계열의 이전 명칭이며, 일부 API 경로와 클라이언트 라이브러리에는 이전 식별자가 전환 기간 동안 남을 수 있다.

### 9.1 MVP 구성

```text
[Web Client]
Firebase Hosting
      |
      | HTTPS + 사용자 인증
      v
[Cloud Run API]
FastAPI, 요청 검증, 작업 생성
      |
      +----> [Firestore] 작업 상태·진행률
      |
      +----> [Cloud Storage] 업로드 원문·최종 리포트
      |
      v
[Pub/Sub]
인증된 push subscription
      |
      v
[Cloud Run Worker]
상태 머신형 검증 파이프라인
      |
      +----> [Gemini Enterprise Agent Platform] Gemini·임베딩
      +----> [Cloud SQL for PostgreSQL] 메타데이터·pgvector
      +----> [Document AI] PDF·이미지·OOXML 파싱
      +----> [Cloud Run Document Parser] KORDOC 기반 HWP·HWPX·HWPML 파싱
      +----> [External APIs] KIPRIS·논문·웹 검색

[공통]
IAM, Secret Manager, Cloud KMS, Cloud Logging, Monitoring, Trace
```

### 9.2 서비스 매핑

| 계층 | GCP 서비스 | 역할 | MVP 판단 |
|---|---|---|---|
| 프론트엔드 | Firebase Hosting | 웹 앱 정적 배포 | 사용 |
| 사용자 인증 | Firebase Authentication 또는 Identity Platform | 개인·기관 계정 인증 | 사용 |
| API | Cloud Run | 요청 접수, 권한 검사, 조회 API | 사용 |
| 비동기 큐 | Pub/Sub | 수 분짜리 검증 작업 전달과 재시도 | 사용 |
| 작업 실행 | Cloud Run Worker | 검색·평가 파이프라인 실행 | 사용 |
| 진행 상태 | Firestore | 작업 상태와 단계별 진행률 | 사용 |
| 관계형·벡터 데이터 | Cloud SQL for PostgreSQL + pgvector | 근거 메타데이터, 검색 인덱스, 평가 이력 | 사용 |
| 파일 | Cloud Storage | 업로드와 리포트 저장 | 사용 |
| LLM·임베딩 | Gemini Enterprise Agent Platform | 구조화, 판단, 임베딩 | 사용 |
| 일반 문서 파싱 | Document AI | PDF·이미지·HTML·DOCX·PPTX·XLSX 처리 | 사용 |
| 한글 문서 파싱 | Cloud Run Document Parser + KORDOC | HWP·HWPX·HWPML을 Markdown과 구조화 블록으로 변환 | 사용 |
| 비밀 | Secret Manager | 외부 API 키와 설정 | 사용 |
| 암호화 | Cloud KMS | 필요한 경우 고객 관리 키 적용 | 단계적 적용 |
| 분석 | BigQuery | 품질·비용·사용 지표 분석 | P2 이후 |
| 캐시 | Memorystore for Redis | 반복 검색·컨텍스트 캐시 | 트래픽 증가 후 |
| 고급 오케스트레이션 | Workflows 또는 Gemini Enterprise Agent Platform의 Agent Runtime | 복잡한 장기 흐름·세션 관리 | MVP 이후 검토 |

Cloud SQL for PostgreSQL은 pgvector 확장과 HNSW 인덱스를 지원하므로 초기 규모에서는 별도 벡터 데이터베이스가 필요하지 않다. AlloyDB나 Gemini Enterprise Agent Platform의 Vector Search는 검색량과 코퍼스가 실제 병목이 된 후 검토한다.

### 9.3 문서 처리 결정

Google Document AI의 공식 지원 목록에는 PDF, 이미지, HTML과 DOCX·PPTX·XLSX 같은 OOXML이 포함되지만 HWP·HWPX는 포함되지 않는다. 한글 문서는 MIT 라이선스의 KORDOC을 사용하는 전용 파서로 처리한다.

1. 사용자가 HWP·HWPX·HWPML을 Cloud Storage에 업로드한다.
2. Cloud Run Worker가 내부 인증으로 Node.js 기반 Cloud Run Document Parser를 호출한다.
3. KORDOC이 문서를 Markdown, 구조화 블록, 표, 메타데이터로 변환한다.
4. 파싱 결과를 공통 DocumentSpec 스키마로 정규화한 뒤 원본과 함께 버전을 기록한다.
5. 암호화·DRM·손상 문서처럼 정상 파싱되지 않는 입력은 성공으로 간주하지 않고, 사용자에게 비암호화 파일이나 PDF 재업로드를 요청한다.

KORDOC 서비스는 외부 공개 호출을 허용하지 않고 동일 Google Cloud 프로젝트 내부에서만 접근하게 한다. 패키지 버전은 잠금 파일로 고정하고, 실제 공모전 문서 회귀 테스트를 통과한 경우에만 갱신한다. 스캔 PDF와 이미지 OCR은 계속 Document AI가 담당한다.

### 9.4 비동기 요청 흐름

```text
1. POST /v1/assessments
2. Cloud Run API가 입력·권한을 검사하고 assessment_id 생성
3. Firestore에 queued 상태 저장
4. Pub/Sub가 인증된 요청으로 Cloud Run Worker 호출
5. Worker가 단계별 상태와 검색 커버리지를 갱신
6. 결과를 Cloud SQL과 Cloud Storage에 저장
7. 클라이언트는 상태 API 또는 Firestore 구독으로 진행률 확인
8. 완료·실패·판단 유보 상태를 명확히 구분
```

Pub/Sub는 적어도 한 번 전달될 수 있으므로 Worker는 `assessment_id`를 기준으로 멱등성을 보장해야 한다. 재시도 시 같은 작업이 중복 과금되거나 리포트가 두 번 생성되지 않도록 단계별 실행 키를 저장한다.

---

## 10. 데이터와 보안 설계

### 10.1 데이터 분류

| 등급 | 예시 | 저장 원칙 |
|---|---|---|
| 기밀 사용자 데이터 | 아이디어 원문, 미공개 기획서 | 테넌트 격리, 암호화, 제한된 보관 기간 |
| 사용자 평가 데이터 | 구조화 결과, 점수, 피드백 | 사용자·프로젝트 범위에서만 조회 |
| 공개 근거 데이터 | 특허 서지, 공개 논문, 제품 URL | 출처·수집일·라이선스 기록 |
| 운영 데이터 | 지연, 오류, 토큰, 비용 | 아이디어 원문을 제거하거나 비식별화 |

### 10.2 필수 보안 통제

- dev·stg·prod Google Cloud 프로젝트 분리
- API, Worker, 배치 작업별 서비스 계정 분리와 최소 권한 IAM
- 공개 API 키 금지, Secret Manager 사용
- Cloud Storage signed URL과 업로드 크기·확장자 제한
- `tenant_id` 기반 행 수준 접근 통제와 서버 측 권한 검사
- 사용자 아이디어를 전역 검색 인덱스나 다른 사용자의 근거 코퍼스에 병합하지 않음
- 로그에 아이디어 원문, 인증 토큰, 외부 API 키를 기록하지 않음
- 삭제 요청과 보관 기간을 Cloud Storage 수명주기와 데이터베이스 삭제 작업으로 구현
- 외부 모델·검색 공급자의 보관, 학습 미사용, 데이터 위치 조건을 계약으로 확인
- KORDOC 파서 컨테이너의 의존성 잠금, 취약점 검사, 지원 형식별 회귀 테스트 수행

### 10.3 프롬프트 인젝션 방어

- 업로드 문서와 웹페이지의 텍스트는 명령이 아니라 비신뢰 데이터로 표시한다.
- 검색 에이전트가 사용할 수 있는 도구와 도메인을 허용 목록으로 제한한다.
- 문서에서 발견된 URL이나 도구 호출 지시를 자동 실행하지 않는다.
- LLM이 생성한 특허번호·논문 ID·URL을 근거로 채택하지 않는다.
- 구조화 출력 스키마를 검사하고 예상하지 못한 필드는 폐기한다.
- 인젝션 탐지 로그는 남기되 사용자 원문 전체를 보안 로그에 복사하지 않는다.

---

## 11. 핵심 데이터 구조

```json
{
  "assessment_id": "uuid",
  "tenant_id": "uuid",
  "idea_spec": {
    "problem": "string",
    "mechanism": "string",
    "technology": ["string"],
    "users": ["string"],
    "claims": ["string"]
  },
  "rubric_spec": {
    "source_id": "string",
    "criteria": [
      {"name": "string", "weight": 0, "quoted_text": "string"}
    ]
  },
  "evidence": [
    {
      "evidence_id": "uuid",
      "source_type": "patent|paper|market|contest",
      "source_identifier": "string",
      "url": "string",
      "published_at": "date|null",
      "supporting_span": "string",
      "retrieved_at": "timestamp",
      "verification_status": "verified|failed|unavailable"
    }
  ],
  "judgments": [
    {
      "axis": "string",
      "label": "confirmed|possible|insufficient_evidence|conflicting|search_incomplete",
      "score": "number|null",
      "evidence_ids": ["uuid"],
      "counterevidence_ids": ["uuid"],
      "rationale": "string"
    }
  ]
}
```

---

## 12. 개발 로드맵

| 단계 | 기간 | 범위 | 완료 기준 |
|---|---|---|---|
| Phase 0. 컨시어지 검증 | 2주 | 사람이 보조한 리포트 30건, 사용자 인터뷰 | 유사 사례 관련성 라벨과 핵심 사용 시나리오 확보 |
| Phase 1. GCP MVP | 6주 | 아이디어 입력, KIPRIS·웹·제품 검색, 근거 리포트 | 인용 존재율 100%, 검색 로그 재현, p95 처리시간 측정 |
| Phase 2. 공모전 평가 | 4주 | 요강 파싱, 공식 배점 기반 모의 평가 | 필드별 추출 F1과 사람 평가자 기준선 보고 |
| Phase 3. 모델 비교 | 4주 | 네이버·카카오·KT·SKT sLM과 Agent Platform 관리형 모델 비교 | 정확도·지연·비용·메모리·라이선스 표 완성 |
| Phase 4. 신뢰성 고도화 | 4주 | 복수 평가, 불일치 재검색, 감사 로그, 버전 비교 | 고위험 오탐률과 판단 유보 품질 목표 충족 |
| Phase 5. 기관 확장 | 상시 | 테넌트 관리, 기관 대시보드, 보안·감사 기능 | 유료 파일럿과 운영 SLA 검증 |

---

## 13. 성과지표

### 13.1 검색·판단 품질

| 지표 | 정의 | 초기 목표 |
|---|---|---|
| Recall@10 | 전문가가 관련 있다고 표시한 유사 사례의 상위 10건 회수율 | 기준선 측정 후 확정 |
| Precision@10 | 상위 10건 중 실제 관련 사례 비율 | 0.8 이상 목표 |
| 근거 식별자 유효율 | 인용 URL·특허번호·논문 ID가 실제 존재하는 비율 | 1.0 |
| 근거 지지 정밀도 | 인용 구간이 해당 주장을 실제 지지하는 비율 | 0.95 이상 목표 |
| 고위험 오탐률 | "매우 유사" 판정 중 전문가가 무관하다고 본 비율 | 0.05 이하 목표 |
| 요강 추출 F1 | 심사항목·배점·제출물·자격 요건의 필드별 F1 | 0.9 이상 목표 |

### 13.2 운영·사용자 지표

| 지표 | 의미 |
|---|---|
| p50·p95 처리시간 | 평균이 아닌 사용자 체감 지연 관리 |
| 요청당 원가 | Agent Platform 모델, 검색 API, 컴퓨팅을 포함한 실제 원가 |
| 검색 불완전율 | 호출 제한·소스 장애로 일부 검색이 누락된 비율 |
| 재검증률 | 사용자가 아이디어를 보완한 뒤 다시 평가한 비율 |
| 근거 열람률 | 사용자가 원문 링크와 인용 구간을 확인한 비율 |
| 판단 번복률 | 사람 검토 후 고위험 판정이 변경된 비율 |

아이디어 폐기율 자체는 성공 지표로 사용하지 않는다. 좋은 아이디어를 잘못 포기시키는 오탐의 비용이 크기 때문이다.

---

## 14. 비즈니스 모델

- **Free:** 월 제한 횟수의 기본 검증과 요약 리포트
- **Pro:** 출처 확대, 상세 비교, 공모전 기준 평가, 버전 비교
- **Team:** 팀별 프로젝트, 공유 리포트, 역할 기반 접근 제어
- **B2B/B2G:** 기관 공모전의 중복 탐지와 1차 검토 보조, 전용 보관 정책

"무제한 검증"은 초기 상품 문구로 사용하지 않는다. 요청당 검색·모델 비용이 발생하므로 요금제별 공정 사용량과 추가 사용 단가를 둔다.

---

## 15. 주요 리스크와 대응

| 리스크 | 영향 | 대응 |
|---|---|---|
| 최근 특허의 미공개 기간 | 관련 출원이 검색되지 않을 수 있음 | 검색 결과 없음과 신규성을 구분하고 1년 6개월 공개 공백 고지 |
| 유사 사례 오탐 | 사용자가 좋은 아이디어를 포기할 수 있음 | 단일 종합 점수 금지, 근거·겹침 축·반대 근거 병기 |
| 검색 누락 | 거짓 확신 발생 | 소스별 성공 여부, 검색식, 검색 일시 공개 |
| 모의 심사 과신 | 실제 결과와 다른 기대 형성 | 공식 배점만 사용하고 예상 합격 확률 제공 금지 |
| 모델 합의의 공통 오류 | 여러 모델이 같은 오답에 합의 | 사람 라벨 검증 세트, 근거 검사, 모델 계보 기록 |
| 데이터 유출 | 사용자 신뢰·사업 경쟁력 훼손 | 테넌트 격리, 최소 보관, 공급자 계약 확인, 외부 전송 고지 |
| HWP 처리 제약 | 암호화·DRM·손상 파일 또는 복잡한 개체에서 누락 발생 | KORDOC 형식별 회귀 테스트, 파싱 경고 노출, 실패 시 비암호화 파일·PDF 재업로드 요청 |
| API 호출량·비용 | 지연 또는 적자 | 캐시, 단계별 예산, 최대 검색 수, 선택적 재평가 |
| 모델 라이선스 | 상용 배포 제한 | 배포 전 라이선스 승인표와 모델 버전 고정 |
| 프롬프트 인젝션 | 외부 문서가 에이전트 행동을 변경 | 비신뢰 데이터 격리, 도구 허용 목록, 스키마 검증 |

---

## 16. 최종 제품 정의

> 브레인파트너는 사용자가 제시한 아이디어를 특허·논문·시장·수상작 근거와 공모전의 공식 심사 기준으로 판단하는 서비스다. 새로운 아이디어를 생성하지 않으며, 검색 범위와 불확실성을 숨기지 않는다. Google Cloud의 관리형 인프라를 이용해 비동기 검색, 근거 검증, 모의 평가, 감사 가능한 리포트를 제공한다.

---

## 참고자료

### Google Cloud

- Vertex AI 계열 제품의 Gemini Enterprise Agent Platform 명칭 변경표. https://docs.cloud.google.com/gemini-enterprise-agent-platform/vertex-ai-name-changes
- Cloud Run 개요와 scale to zero. https://docs.cloud.google.com/run/docs/overview/what-is-cloud-run
- Cloud Run GPU 지원과 리전. https://docs.cloud.google.com/run/docs/configuring/services/gpu
- Cloud SQL for PostgreSQL의 임베딩·pgvector 지원. https://docs.cloud.google.com/sql/docs/postgres/generate-manage-vector-embeddings
- Pub/Sub push subscription과 Cloud Run 인증. https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions
- Document AI 지원 파일 형식. https://docs.cloud.google.com/document-ai/docs/file-types
- Cloud Storage 수명주기 관리. https://docs.cloud.google.com/storage/docs/lifecycle
- Gemini Enterprise Agent Platform의 Google 모델 목록. https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/google-models
- Gemini Enterprise Agent Platform의 텍스트 임베딩. https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/embeddings/get-text-embeddings

### 국내 모델·문서 처리

- KORDOC 저장소와 사용법. https://github.com/chrisryugj/kordoc
- KORDOC 패키지 정보와 MIT 라이선스. https://github.com/chrisryugj/kordoc/blob/main/package.json
- Upstage Solar Mini 소개. https://www.upstage.ai/blog/en/introducing-solar-mini-compact-yet-powerful
- Upstage SOLAR-10.7B-Instruct-v1.0 모델 카드. https://huggingface.co/upstage/SOLAR-10.7B-Instruct-v1.0
- Upstage Solar Pro 2 소개. https://www.upstage.ai/blog/en/solar-pro-2-launch
- NAVER HyperCLOVA X SEED 1.5B 모델 카드. https://huggingface.co/naver-hyperclovax/HyperCLOVAX-SEED-Text-Instruct-1.5B
- Kakao Kanana-2 1.3B 모델 카드. https://huggingface.co/kakaocorp/kanana-2-1.3b-instruct
- Kakao Kanana 1.5 Apache 2.0 공개 안내. https://www.kakaocorp.com/page/detail/11566?lang=KOR
- KT Mi:dm 2.0 Mini 모델 카드. https://huggingface.co/K-intelligence/Midm-2.0-Mini-Instruct
- LG EXAONE 4.0 1.2B 모델 카드. https://huggingface.co/LGAI-EXAONE/EXAONE-4.0-1.2B
- SKT A.X 4.0 Light 모델 카드. https://huggingface.co/skt/A.X-4.0-Light

### 데이터·법률·평가 연구

- KIPRIS Plus 서비스 소개. https://plus.kipris.or.kr/portal/main/contents.do?menuNo=200024
- 공공데이터포털 KIPRIS Plus 특허·실용 공개·등록공보 REST API. https://www.data.go.kr/data/15065437/openapi.do
- 국가법령정보센터 특허법 제64조. https://www.law.go.kr/LSW/lsLawLinkInfo.do?lsJoLnkSeq=900482636&chrClsCd=010202
- Rating Roulette: Self-Inconsistency in LLM-As-A-Judge Frameworks. https://arxiv.org/abs/2510.27106
- When LLMs Agree, Are They Right? https://arxiv.org/abs/2607.08065
