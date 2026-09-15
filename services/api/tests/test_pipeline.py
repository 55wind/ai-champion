from __future__ import annotations

import pytest

from brainpartner.config import Settings
from brainpartner.fake_analyst import build_fake_llm
from brainpartner.models import Assessment, AssessmentCreate, Evidence, SourceCoverage
from brainpartner.pipeline import Pipeline
from brainpartner.search.base import Candidate
from brainpartner.storage import LocalStorage
from brainpartner.store import FileStore
from brainpartner.verify import run_gate, span_in_source

IDEA = {
    "title": "시각장애인 보행 보조 스마트 지팡이",
    "description": "시각장애인은 보행 중 장애물을 인지하기 어렵다. 카메라와 AI 인공지능 모델로 전방 장애물을 인식해 진동으로 알려준다. "
    "기존 초음파 지팡이와 달리 사물 종류까지 구분한다.",
}

PATENT_TEXT = "본 발명은 카메라 영상을 인공지능으로 분석하여 시각장애인에게 장애물을 진동으로 알려주는 지팡이에 관한 것이다."
PAPER_TEXT = "We present an AI camera cane that detects obstacles for visually impaired users."


class StaticProvider:
    def __init__(self, name, source_type, cands, status="ok"):
        self.name, self.source_type, self._c, self._s = name, source_type, cands, status
        self.calls = 0

    def search(self, queries):
        self.calls += 1
        cov = SourceCoverage(source_name=self.name, source_type=self.source_type, status=self._s, queries=queries,
                             result_count=len(self._c) if self._s == "ok" else 0)
        return (list(self._c) if self._s == "ok" else []), cov


def make_pipeline(tmp_path, providers, contest_text=None):
    settings = Settings(local_data_dir=str(tmp_path), verify_http=False)
    store = FileStore(str(tmp_path))
    storage = LocalStorage(settings)
    llm = build_fake_llm()
    pipe = Pipeline(settings, store, storage, llm, providers_factory=lambda scope: providers)
    return settings, store, storage, pipe


def patent():
    return Candidate("patent", "kipris", "1020230012345", "시각장애인용 AI 지팡이", "https://doi.org/10.8080/1020230012345",
                     PATENT_TEXT, "2023-08-01")


def test_full_pipeline_completes_with_verified_evidence(tmp_path):
    providers = [
        StaticProvider("kipris", "patent", [patent()]),
        StaticProvider("openalex", "paper", [], status="failed"),
    ]
    _, store, storage, pipe = make_pipeline(tmp_path, providers)
    req = AssessmentCreate.model_validate({"idea": IDEA, "analysis_scope": ["patent", "paper"]})
    a = Assessment(tenant_id="t1", request=req)
    store.create(a)
    out = pipe.run(a.assessment_id)

    assert out.status.value in ("completed", "withheld"), out.error
    assert all(s.status == "done" for s in out.stages)
    assert out.idea_spec and out.idea_spec.problem
    # 식별자·URL은 검색 원본과 동일해야 한다
    assert out.evidence and out.evidence[0].source_identifier == "1020230012345"
    assert out.evidence[0].url == "https://doi.org/10.8080/1020230012345"
    # 장애가 난 소스는 커버리지에 드러난다
    assert any(c.source_name == "openalex" and c.status == "failed" for c in out.coverage)
    axes = {j.axis: j for j in out.judgments}
    assert "patent_paper_similarity" in axes
    # 단일 종합 점수 없음: 축 판단 score는 항상 None
    assert all(j.score is None for j in out.judgments)
    assert any("1년 6개월" in n for n in out.uncertainty_notes)
    assert out.report_uri and storage.root.joinpath(out.report_uri.removeprefix("local://")).exists()


def test_pipeline_is_idempotent_on_redelivery(tmp_path):
    prov = StaticProvider("kipris", "patent", [patent()])
    _, store, _, pipe = make_pipeline(tmp_path, [prov])
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "analysis_scope": ["patent"]}))
    store.create(a)
    pipe.run(a.assessment_id)
    again = pipe.run(a.assessment_id)  # 종료 상태 → 재실행하지 않음
    assert prov.calls == 1
    assert again.status.value in ("completed", "withheld")


def test_redelivery_while_running_is_not_acked(tmp_path):
    from brainpartner.pipeline import LeaseHeld

    _, store, _, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "analysis_scope": ["patent"]}))
    store.create(a)
    assert store.acquire_lease(a.assessment_id, 600) is not None  # 다른 Worker가 실행 중
    with pytest.raises(LeaseHeld):
        pipe.run(a.assessment_id)


def test_normalize_date():
    from brainpartner.net import normalize_date

    assert normalize_date("2024-07-29T10:00:00+09:00") == "2024-07-29"
    assert normalize_date("20230801") == "2023-08-01"
    assert normalize_date("2021.3") == "2021-03"
    assert normalize_date("Apr 10th 2") is None
    assert normalize_date("Mon, 13 Mar 2024 10:00:00 GMT") == "2024-03-13"


def test_rubric_without_weights_produces_no_scores(tmp_path):
    _, store, storage, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    up = storage.sign_upload("t1", "contest", "c.md", "md")
    name = up["object_uri"].removeprefix("local://")
    (storage.root / name).parent.mkdir(parents=True, exist_ok=True)
    (storage.root / name).write_text("# 공모전\n심사 기준: 창의성, 실현가능성\n", encoding="utf-8")
    req = AssessmentCreate.model_validate({"idea": IDEA, "contest": {"file": up["object_uri"]}, "analysis_scope": ["patent"]})
    a = Assessment(tenant_id="t1", request=req)
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert out.rubric_spec is not None
    assert all(r.score is None for r in out.rubric_evaluation)


def test_rubric_with_weights_scores_within_bounds(tmp_path):
    _, store, storage, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    up = storage.sign_upload("t1", "contest", "c.md", "md")
    name = up["object_uri"].removeprefix("local://")
    (storage.root / name).parent.mkdir(parents=True, exist_ok=True)
    (storage.root / name).write_text("# 2026 캡스톤 공모전\n- 창의성 (40점)\n- 실현가능성 (30점)\n- 사회적가치 (30점)\n", encoding="utf-8")
    req = AssessmentCreate.model_validate({"idea": IDEA, "contest": {"file": up["object_uri"]}, "analysis_scope": ["patent"]})
    a = Assessment(tenant_id="t1", request=req)
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert out.rubric_spec.has_official_weights
    assert [r.criterion for r in out.rubric_evaluation] == ["창의성", "실현가능성", "사회적가치"]
    for r in out.rubric_evaluation:
        assert r.score is not None and 0 <= r.score <= r.weight


def test_unscorable_criterion_label_drops_score(tmp_path):
    from brainpartner.fake_analyst import rubric_eval

    _, store, storage, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])

    def uncertain(p, role):
        out = rubric_eval(p, role)
        out["items"][0]["label"] = "insufficient_evidence"
        return out

    from brainpartner.analyst import RubricEvalOut

    pipe.llm.register(RubricEvalOut, uncertain)
    up = storage.sign_upload("t1", "contest", "c.md", "md")
    name = up["object_uri"].removeprefix("local://")
    (storage.root / name).parent.mkdir(parents=True, exist_ok=True)
    (storage.root / name).write_text("# 공모전\n- 창의성 (40점)\n- 실현가능성 (60점)\n", encoding="utf-8")
    req = AssessmentCreate.model_validate({"idea": IDEA, "contest": {"file": up["object_uri"]}, "analysis_scope": ["patent"]})
    a = Assessment(tenant_id="t1", request=req)
    store.create(a)
    out = pipe.run(a.assessment_id)
    first, second = out.rubric_evaluation
    assert first.label == "insufficient_evidence" and first.score is None
    assert second.score is not None


def test_other_tenant_file_is_rejected(tmp_path):
    _, store, storage, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    up = storage.sign_upload("other", "idea", "x.txt", "txt")
    req = AssessmentCreate.model_validate({"idea": {**IDEA, "optional_file": up["object_uri"]}, "analysis_scope": ["patent"]})
    a = Assessment(tenant_id="t1", request=req)
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert any("아이디어 파일" in n for n in out.uncertainty_notes)


# ---------- 근거 게이트 ----------


def _ev(**kw):
    base = dict(source_type="patent", source_name="kipris", source_identifier="1020230012345",
                url="https://doi.org/10.8080/1020230012345", published_at="2023-08-01",
                supporting_span="카메라 영상을 인공지능으로 분석하여 시각장애인에게 장애물을 진동으로 알려주는")
    base.update(kw)
    return Evidence(**base)


def test_gate_verifies_real_quote():
    orig = {"kipris:1020230012345": patent()}
    [ev] = run_gate([_ev()], orig, None, check_http=False)
    assert ev.verification_status == "unavailable"  # HTTP 미확인이지만 규칙 실패 없음
    assert not [f for f in ev.verification_failures if "인용" in f]


def test_gate_rejects_fabricated_identifier_and_quote():
    orig = {"kipris:1020230012345": patent()}
    [fake_id] = run_gate([_ev(source_identifier="1020999999999")], orig, None, check_http=False)
    assert fake_id.verification_status == "failed"
    assert "식별자가 검색 결과 원본에 없음" in fake_id.verification_failures
    [fake_span] = run_gate([_ev(supporting_span="이 특허는 블록체인으로 결제를 처리하는 방법을 개시한다")], orig, None, check_http=False)
    assert fake_span.verification_status == "failed"


def test_gate_flags_duplicate_documents():
    orig = {"kipris:1020230012345": patent()}
    evs = run_gate([_ev(), _ev()], orig, None, check_http=False)
    assert evs[1].verification_status == "failed"
    assert any("중복" in f for f in evs[1].verification_failures)


def test_span_normalization():
    assert span_in_source("AI  camera cane that detects", PAPER_TEXT)
    assert not span_in_source("짧음", PAPER_TEXT)
