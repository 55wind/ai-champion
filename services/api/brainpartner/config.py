"""환경 설정.

모델 ID는 코드에 고정하지 않고 환경 변수로 관리한다(기획서 §8.1).
RUNTIME=local 은 GCP 없이 로컬 파일·스레드·가짜 LLM으로 전체 흐름을 재현한다.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="BP_", env_file=".env", extra="ignore")

    runtime: Literal["local", "gcp"] = "local"
    auth_mode: Literal["dev", "firebase"] = "dev"
    llm_provider: Literal["fake", "gemini"] = "fake"

    # Google Cloud
    gcp_project: str = ""
    gcp_region: str = "asia-northeast3"
    # Agent Platform(구 Vertex AI) 모델 호출 위치. 서울 리전 미지원 모델은 배포 시 확인해 설정.
    llm_location: str = "global"
    upload_bucket: str = ""
    report_bucket: str = ""
    pubsub_topic: str = "assessments"
    firestore_database: str = "(default)"
    documentai_processor: str = ""  # projects/.../locations/.../processors/...
    documentai_location: str = "asia-northeast3"
    parser_url: str = ""  # Cloud Run Document Parser(KORDOC) 내부 URL
    ranking_config: str = ""  # Vertex AI Ranking API 설정 (선택)
    database_url: str = ""  # Cloud SQL for PostgreSQL + pgvector (선택)

    # 모델 설정값
    # 2026-09-15 project-997c0b43-cf4f-49ad-932 / location=global 에서 호출 확인한 GA 모델.
    # 배포 시점에 목록을 다시 확인하고 환경 변수로 교체한다.
    # gemini-3.8-flash는 dev 프로젝트에서 429·지연이 잦아 기본값에서 제외했다.
    model_structure: str = "gemini-3.5-flash"
    model_expand: str = "gemini-3.5-flash-lite"
    model_judge: str = "gemini-2.5-pro"
    model_critic: str = "gemini-3.5-flash"  # 판단 모델과 다른 세대·계열
    model_search_grounding: str = "gemini-3.5-flash-lite"
    model_embedding: str = "gemini-embedding-2"
    model_fallback: str = "gemini-2.5-flash"
    llm_max_output_tokens: int = 16384
    llm_max_concurrency: int = 4
    grounding_max_concurrency: int = 2
    grounding_queries_per_source: int = 2

    # 외부 검색
    kipris_api_key: str = ""
    openalex_mailto: str = ""
    search_timeout_s: float = 20.0
    max_results_per_query: int = 8
    max_candidates_per_source: int = 12
    verify_http: bool = True

    # 로컬 실행
    local_data_dir: str = ".localdata"
    public_api_base_url: str = "http://localhost:8080"
    cors_origins: str = "http://localhost:5173"

    # 업로드 제한 (§10.2)
    max_upload_bytes: int = 20 * 1024 * 1024
    allowed_extensions: str = "pdf,hwp,hwpx,hwpml,docx,pptx,txt,md"

    # 재평가 (§7.3)
    max_reconcile_rounds: int = 2
    score_conflict_threshold: float = 0.25  # 배점 대비 평가자 점수 차 비율

    @property
    def allowed_ext_set(self) -> set[str]:
        return {e.strip().lower() for e in self.allowed_extensions.split(",") if e.strip()}

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
