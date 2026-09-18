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
    # 요소별 겹침용 임베딩을 저장한다
    vecs = store.get_artifact(out.assessment_id, "block_vectors")
    assert vecs and vecs["blocks"] and set(vecs["evidence"]) == {e.evidence_id for e in out.evidence}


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
        # 심사항목마다 심사위원 A·B가 독립적으로 심사한다
        assert sorted(rv.seat for rv in r.reviews) == ["A", "B"]
        assert all(rv.rationale for rv in r.reviews)
    assert len(out.judge_panel) == 6
    assert {j.criterion for j in out.judge_panel} == {"창의성", "실현가능성", "사회적가치"}
    assert out.rubric_spec.sources[0].kind == "upload"


def _write_contest(storage, tenant, text):
    up = storage.sign_upload(tenant, "contest", "c.md", "md")
    name = up["object_uri"].removeprefix("local://")
    (storage.root / name).parent.mkdir(parents=True, exist_ok=True)
    (storage.root / name).write_text(text, encoding="utf-8")
    return up["object_uri"]


def test_seat_count_follows_weight_share(tmp_path):
    _, store, storage, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    uri = _write_contest(storage, "t1", "# 공모전\n- 창의성 (40점)\n- 실현가능성 (20점)\n- 사회적가치 (20점)\n- 완성도 (20점)\n")
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "contest": {"file": uri}, "analysis_scope": ["patent"]}))
    store.create(a)
    out = pipe.run(a.assessment_id)

    by_name = {r.criterion: r for r in out.rubric_evaluation}
    assert by_name["창의성"].panel_size == 3 and sorted(v.seat for v in by_name["창의성"].reviews) == ["A", "B", "C"]
    assert by_name["창의성"].weight_share == pytest.approx(0.4)
    for name in ("실현가능성", "사회적가치", "완성도"):
        assert by_name[name].panel_size == 2
    assert len(out.judge_panel) == 9


def test_even_weights_keep_two_judges(tmp_path):
    _, store, storage, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    uri = _write_contest(storage, "t1", "# 공모전\n- 창의성 (40점)\n- 실현가능성 (30점)\n- 사회적가치 (30점)\n")
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "contest": {"file": uri}, "analysis_scope": ["patent"]}))
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert all(r.panel_size == 2 for r in out.rubric_evaluation)


def test_point_spread_conflict_rechecks_heavy_criterion_only(tmp_path):
    from brainpartner.analyst import JudgeReviewOut
    from brainpartner.fake_analyst import judge_review

    _, store, storage, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    calls: list[tuple[str, str]] = []

    def spread(p, role):
        out = judge_review(p, role)
        name, seat = p["criterion"]["name"], p["seat"]
        calls.append((name, seat))
        # 40점 항목: 24 / 18 / 22 → 6점 차(총 100점 × 5% = 5점 이상) → 충돌
        # 20점 항목: 12 / 8 → 4점 차 → 충돌 아님(배점 대비로는 20%지만 절대 점수 차가 작음)
        table = {"창의성": {"A": 24, "B": 18, "C": 22}, "실현가능성": {"A": 12, "B": 8}}
        if name in table:
            out["score"] = table[name][seat]
        return out

    pipe.llm.register(JudgeReviewOut, spread)
    uri = _write_contest(storage, "t1", "# 공모전\n- 창의성 (40점)\n- 실현가능성 (20점)\n- 사회적가치 (20점)\n- 완성도 (20점)\n")
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "contest": {"file": uri}, "analysis_scope": ["patent"]}))
    store.create(a)
    out = pipe.run(a.assessment_id)

    by_name = {r.criterion: r for r in out.rubric_evaluation}
    assert by_name["창의성"].label == "conflicting" and by_name["창의성"].score is None
    assert by_name["실현가능성"].label != "conflicting" and by_name["실현가능성"].score == 10.0
    rechecks = [e.detail for e in out.audit if e.event.startswith("recheck_round_")]
    assert rechecks and all(d == "창의성" for d in rechecks)
    # 1차 심사 9건 + 재심사 라운드마다 창의성 3건만
    first_round = calls[:9]
    assert len({c for c in first_round}) == 9
    assert all(name == "창의성" for name, _ in calls[9:])


def test_usage_is_metered_across_worker_threads(tmp_path):
    from brainpartner import usage

    class CountingProvider(StaticProvider):
        def search(self, queries):
            usage.track("kipris_requests", len(queries))
            return super().search(queries)

    _, store, _, pipe = make_pipeline(tmp_path, [CountingProvider("kipris", "patent", [patent()])])
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "analysis_scope": ["patent"]}))
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert out.usage.kipris_requests >= 1
    assert store.get(a.assessment_id).usage.kipris_requests == out.usage.kipris_requests


def test_structured_output_schemas_avoid_gemini_unsupported_constraints():
    """Gemini는 객체 배열의 maxItems를 거부한다(400 INVALID_ARGUMENT, 2026-09-15 확인)."""
    from brainpartner import analyst

    def walk(node, path):
        if isinstance(node, dict):
            if node.get("type") == "array" and "maxItems" in node:
                items = node.get("items", {})
                assert not ("$ref" in items or items.get("type") == "object"), f"object array with maxItems at {path}"
            for k, v in node.items():
                walk(v, f"{path}/{k}")
        elif isinstance(node, list):
            for i, v in enumerate(node):
                walk(v, f"{path}[{i}]")

    for name in ["JudgePanelOut", "JudgeReviewOut", "ContestDocumentChoiceOut", "RelevanceOut", "JudgmentsOut",
                 "ImprovementsOut", "DisputeOut", "QueryPlanOut"]:
        walk(getattr(analyst, name).model_json_schema(), name)


def test_panel_generation_failure_uses_default_judges(tmp_path):
    from brainpartner.analyst import JudgePanelOut

    _, store, storage, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])

    def boom(p, r):
        raise RuntimeError("400 INVALID_ARGUMENT")

    pipe.llm.register(JudgePanelOut, boom)
    up = storage.sign_upload("t1", "contest", "c.md", "md")
    name = up["object_uri"].removeprefix("local://")
    (storage.root / name).parent.mkdir(parents=True, exist_ok=True)
    (storage.root / name).write_text("# 공모전\n- 창의성 (50점)\n- 실현가능성 (50점)\n", encoding="utf-8")
    req = AssessmentCreate.model_validate({"idea": IDEA, "contest": {"file": up["object_uri"]}, "analysis_scope": ["patent"]})
    a = Assessment(tenant_id="t1", request=req)
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert out.status.value in ("completed", "withheld"), out.error
    assert len(out.judge_panel) == 4 and all(r.reviews for r in out.rubric_evaluation)
    assert any("기본 심사위원" in n for n in out.uncertainty_notes)


def _docx_bytes(lines):
    import io

    import docx

    d = docx.Document()
    for line in lines:
        d.add_paragraph(line)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def test_contest_site_analysis_follows_attachment(tmp_path, monkeypatch):
    from brainpartner import contest, net

    page_html = (
        "<html><head><title>2026 캠퍼스 혁신 공모전</title></head><body>"
        "<p>대학생 대상 아이디어 공모전입니다. 접수 기간과 문의처 안내.</p>"
        '<a href="/files/apply_form.hwp">참가 신청서 양식</a>'
        '<a href="/files/notice.docx">공모 요강 첨부</a>'
        "</body></html>"
    ).encode()
    notice = _docx_bytes(["2026 캠퍼스 혁신 공모전 요강", "- 창의성 (50점)", "- 실현가능성 (50점)"])

    def fake_fetch(url, timeout=15.0, max_redirects=5):
        if url.endswith("notice.docx"):
            return net.FetchResult(url, 200, "application/octet-stream", notice)
        if url.endswith("apply_form.hwp"):
            raise AssertionError("신청서 양식은 받지 않아야 한다")
        text, title, desc, _ = net.html_to_text(page_html)
        return net.FetchResult(url, 200, "text/html", page_html, text=text, title=title, description=desc)

    monkeypatch.setattr(contest.net, "fetch", fake_fetch)
    _, store, _, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    from brainpartner.analyst import ContestDocumentChoiceOut

    # 모델은 번호만 고른다: 1번(요강 첨부)
    pipe.llm.register(ContestDocumentChoiceOut, lambda p, r: {"page_has_rubric": False, "attachment_indices": [1, 99]})
    req = AssessmentCreate.model_validate({"idea": IDEA, "contest": {"url": "https://contest.example.com/notice/1"}, "analysis_scope": ["patent"]})
    a = Assessment(tenant_id="t1", request=req)
    store.create(a)
    out = pipe.run(a.assessment_id)

    assert out.rubric_spec and [c.name for c in out.rubric_spec.criteria] == ["창의성", "실현가능성"]
    used = [s for s in out.rubric_spec.sources if s.status == "used"]
    assert [s.kind for s in used] == ["attachment"]
    assert used[0].url == "https://contest.example.com/files/notice.docx"  # URL은 페이지 HTML에서 온 값
    assert out.rubric_spec.quotes_verified_against_original
    assert len(out.judge_panel) == 4


def test_contest_js_page_falls_back_to_url_context(tmp_path, monkeypatch):
    from brainpartner import contest, net

    shell = b"<html><head><title>app</title></head><body><div id=root></div></body></html>"
    monkeypatch.setattr(contest.net, "fetch", lambda url, **kw: net.FetchResult(url, 200, "text/html", shell, text="", title="app"))
    _, store, _, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    url = "https://spa.example.com/contest/7"
    pipe.llm.url_texts[url] = "2026 SPA 공모전\n심사 기준\n- 기술성 (60점)\n- 사업성 (40점)"
    req = AssessmentCreate.model_validate({"idea": IDEA, "contest": {"url": url}, "analysis_scope": ["patent"]})
    a = Assessment(tenant_id="t1", request=req)
    store.create(a)
    out = pipe.run(a.assessment_id)

    assert [c.name for c in out.rubric_spec.criteria] == ["기술성", "사업성"]
    assert out.rubric_spec.sources[0].kind == "url_context"
    assert not out.rubric_spec.quotes_verified_against_original
    assert any("모델이 읽은 텍스트" in n for n in out.uncertainty_notes)


def test_contest_page_without_rubric_reports_failure(tmp_path, monkeypatch):
    from brainpartner import contest, net

    shell = b"<html><body></body></html>"
    monkeypatch.setattr(contest.net, "fetch", lambda url, **kw: net.FetchResult(url, 200, "text/html", shell))
    _, store, _, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    req = AssessmentCreate.model_validate({"idea": IDEA, "contest": {"url": "https://empty.example.com/"}, "analysis_scope": ["patent"]})
    a = Assessment(tenant_id="t1", request=req)
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert out.rubric_spec is None and out.rubric_evaluation == []
    assert any("요강을 찾지 못했습니다" in n for n in out.uncertainty_notes)


def test_unscorable_criterion_label_drops_score(tmp_path):
    from brainpartner.analyst import JudgeReviewOut
    from brainpartner.fake_analyst import judge_review

    _, store, storage, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])

    def uncertain(p, role):
        out = judge_review(p, role)
        if p["criterion"]["name"] == "창의성":
            out["label"] = "insufficient_evidence"
        return out

    pipe.llm.register(JudgeReviewOut, uncertain)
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
