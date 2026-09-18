"""QA 종합보고서(2026-09-15) §9 권장 회귀 테스트."""

from __future__ import annotations

import pytest

from brainpartner.config import Settings
from brainpartner.identity import classify_source_type, dedupe_candidates, identity_keys
from brainpartner.models import Assessment, AssessmentCreate, Evidence, JudgeProfile
from brainpartner.net import html_to_text
from brainpartner.pipeline import aggregate_score
from brainpartner.search.base import Candidate
from brainpartner.storage import UploadRejected, validate_upload
from brainpartner.verify import run_gate, span_in_source
from tests.test_pipeline import IDEA, StaticProvider, make_pipeline, patent

GP_URL = "https://patents.google.com/patent/KR20210022385A/ko"
PATENT_TEXT = "본 발명은 버스 정류장에서 시각장애인에게 하차 정보를 음성으로 안내하는 교통약자 버스 승하차 알림 시스템에 관한 것이다."


def cand(source_name, source_type, url, text=PATENT_TEXT, title="교통약자 버스 승하차 알림", **raw):
    from urllib.parse import urlparse

    p = urlparse(url)
    return Candidate(source_type, source_name, f"{p.netloc}{p.path}", title, url, text, "2021-02-26", raw=raw)


# ---------- H1 ----------


def test_same_url_from_different_channels_is_one_document():
    a = cand("google_patents", "patent", GP_URL)
    b = cand("web_contest", "contest", GP_URL)
    assert identity_keys(a) & identity_keys(b)
    assert len(dedupe_candidates([a, b])) == 1


def test_kipris_and_google_patents_share_publication_key():
    k = Candidate("patent", "kipris", "1020200103589", "알림", "https://doi.or.kr/10.8080/1020200103589", PATENT_TEXT,
                  raw={"openNumber": "1020210022385"})
    g = cand("google_patents", "patent", GP_URL, text="전혀 다른 요약문으로 내용 유사도에 기대지 않는다. " * 3)
    assert identity_keys(k) & identity_keys(g)


def test_different_articles_on_same_path_are_not_merged():
    t1 = "인천시가 시각장애인을 위한 버스 하차 알림 시범사업을 시작한다고 밝혔다. 정류장마다 비콘을 설치한다." * 2
    t2 = "인천 연수구 도서관이 주말 독서 프로그램을 운영한다. 어린이와 보호자가 함께 참여할 수 있다." * 2
    a = cand("web_market", "market", "https://www.incheontoday.com/news/articleView.html?idxno=300971", text=t1, title="버스 알림")
    b = cand("web_market", "market", "https://www.incheontoday.com/news/articleView.html?idxno=300972", text=t2, title="독서")
    assert len(dedupe_candidates([a, b])) == 2
    c = cand("web_contest", "contest", "https://incheontoday.com/news/articleView.html?utm_source=x&idxno=300971", text=t1, title="버스 알림")
    assert len(dedupe_candidates([a, c])) == 1  # 추적 파라미터·www 차이는 같은 문서


def test_same_wire_story_on_two_outlets_is_content_duplicate():
    story = ("시각장애인이 스마트폰 앱으로 탑승할 버스를 미리 알리면 기사 단말기에 알림이 표시되는 서비스가 전국으로 확대된다. "
             "국토교통부는 올해 하반기부터 광역버스에도 적용한다고 밝혔다.")
    a = cand("web_market", "market", "https://v.daum.net/v/20250101000000001", text=story, title="버스 탑승 알림 확대")
    b = cand("web_contest", "contest", "https://news.tf.co.kr/read/life/2150000.htm", text=story + " (더팩트)", title="버스 탑승 알림 서비스 확대")
    assert len(dedupe_candidates([a, b])) == 1


def test_patent_and_app_store_pages_are_never_contest():
    gp = cand("web_contest", "contest", GP_URL)
    assert classify_source_type(gp, "contest_award")[0] == "patent"
    app = cand("web_contest", "contest", "https://play.google.com/store/apps/details?id=kr.bus.helper",
               text="교통약자 버스승하차도우미 앱. 2024 공모전 대상 수상")
    assert classify_source_type(app, "contest_award")[0] == "market"


def test_news_without_award_record_is_not_contest():
    news = cand("web_contest", "contest", "https://www.shinailbo.co.kr/news/articleView.html?idxno=1",
                text="시각장애인 버스 하차 알림 서비스가 도입된다. 시는 정류장 50곳에 장치를 설치한다.")
    assert classify_source_type(news, "news")[0] == "market"
    award = cand("web_contest", "contest", "https://univ.example.ac.kr/notice/99",
                 text="2025 교통약자 이동편의 아이디어 공모전에서 버스 하차 알림 서비스가 최우수상을 수상했다.")
    assert classify_source_type(award, "contest_award")[0] == "contest"
    assert classify_source_type(award, "news")[0] == "market"  # 모델이 수상 기록으로 보지 않으면 수상작 아님


def test_gate_flags_duplicate_across_channels_and_rounds():
    a = cand("google_patents", "patent", GP_URL)
    b = cand("web_contest", "contest", GP_URL)
    originals = {f"{c.source_name}:{c.identifier}": c for c in (a, b)}
    span = "시각장애인에게 하차 정보를 음성으로 안내하는"
    evs = [
        Evidence(source_type="patent", source_name=a.source_name, source_identifier=a.identifier, url=a.url, published_at="2021-02-26", supporting_span=span, relevance=0.9),
        Evidence(source_type="patent", source_name=b.source_name, source_identifier=b.identifier, url=b.url, published_at="2021-02-26", supporting_span=span, relevance=0.7),
    ]
    run_gate(evs, originals, None, check_http=False)
    assert evs[0].verification_status != "failed"
    assert evs[1].verification_status == "failed" and any("중복" in f for f in evs[1].verification_failures)


def test_pipeline_reclassifies_contest_channel_patent(tmp_path):
    gp = cand("web_contest", "contest", GP_URL, text="시각장애인용 AI 카메라 지팡이. 카메라와 인공지능으로 장애물을 인식해 진동으로 알려준다.")
    _, store, _, pipe = make_pipeline(tmp_path, [StaticProvider("web_contest", "contest", [gp])])
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "analysis_scope": ["contest_archive"]}))
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert out.evidence and all(e.source_type != "contest" for e in out.evidence)
    assert out.evidence[0].source_type == "patent" and out.evidence[0].classification_note


# ---------- H2 ----------


def test_user_provided_evidence_reaches_judges(tmp_path):
    idea = {**IDEA, "description": IDEA["description"] + " 시각장애인연합회 회원 52명 설문에서 71%가 머리 높이 장애물 충돌을 경험했다."}
    _, store, _, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": idea, "analysis_scope": ["patent"]}))
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert any("52명" in u for u in out.idea_spec.user_evidence)
    judge_prompts = [p for name, p in pipe.llm.prompts if name == "JudgmentsOut"]
    assert judge_prompts and all("52명" in p and "user_provided_evidence" in p for p in judge_prompts)


def test_fabricated_user_evidence_is_dropped(tmp_path):
    from brainpartner.fake_analyst import idea_spec
    from brainpartner.models import IdeaSpec

    _, store, _, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()])])
    pipe.llm.register(IdeaSpec, lambda p, r: {**idea_spec(p, r), "user_evidence": ["사용자 1,000명 설문에서 95%가 구매 의사를 밝혔다."]})
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "analysis_scope": ["patent"]}))
    store.create(a)
    out = pipe.run(a.assessment_id)
    assert out.idea_spec.user_evidence == []


# ---------- M1·M2·M3·M4 ----------


def test_score_rounding_is_half_up():
    assert aggregate_score([15, 15.5]) == 15.3
    assert aggregate_score([22, 22, 25]) == 23.0
    assert aggregate_score([14, 10]) == 12.0


@pytest.mark.parametrize("span", [
    "버스 정류장에서 시각장애인에게 … 음성으로 안내하는",
    "본 발명은 버스 정류장에서...하차 정보를...승하차 알림 시스템",
    "“본 발명은” (중략) 교통약자 버스 승하차 알림 시스템에 관한 것이다.",
])
def test_ellipsis_quotes_match_in_order(span):
    assert span_in_source(span, PATENT_TEXT)


def test_ellipsis_quotes_out_of_order_fail():
    assert not span_in_source("승하차 알림 시스템 … 본 발명은 버스 정류장에서", PATENT_TEXT)


def test_published_date_from_article_text():
    html = "<html><head><title>중구 소식</title></head><body><div class='byline'>기사입력 2025.05.08 10:12</div><p>중구가 ...</p></body></html>"
    assert html_to_text(html)[3] == "2025-05-08"
    ld = '<html><head><script type="application/ld+json">{"@type":"NewsArticle","datePublished":"2025-04-16T09:00:00+09:00"}</script></head><body>본문</body></html>'
    assert html_to_text(ld)[3] == "2025-04-16"
    deep = "<html><body><p>" + "가" * 700 + " 행사는 2030.01.01에 열린다.</p></body></html>"
    assert html_to_text(deep)[3] is None  # 본문 깊은 곳 사건 일자는 공개일로 쓰지 않는다


def test_kipris_alt_url_used_when_doi_unreachable(monkeypatch):
    from brainpartner import verify

    alt = "https://www.kipris.or.kr/khome/detail/newWindow.do?tab=biblio&applno=1020230012345"
    p = patent()
    p.raw = {"alt_url": alt}
    monkeypatch.setattr(verify, "check_access", lambda url, attempts=2: "ok" if url == alt else "unreachable")
    ev = Evidence(source_type="patent", source_name="kipris", source_identifier=p.identifier, url=p.url,
                  published_at="2023-08-01", supporting_span="카메라 영상을 인공지능으로 분석하여")
    run_gate([ev], {f"kipris:{p.identifier}": p}, None, check_http=True)
    assert ev.verification_status == "verified" and ev.url == alt


# ---------- L1 ----------


def test_all_conflicting_axes_are_listed(tmp_path):
    from brainpartner.analyst import JudgmentsOut
    from brainpartner.fake_analyst import judgments

    def split(p, role):
        out = judgments(p, role)
        for j in out["judgments"]:
            if j["axis"] in ("contest_overlap", "demand_evidence"):
                j["label"] = "confirmed" if role == "judge" else "insufficient_evidence"
        return out

    _, store, _, pipe = make_pipeline(tmp_path, [StaticProvider("kipris", "patent", [patent()]), StaticProvider("web_contest", "contest", [AWARD])])
    pipe.llm.register(JudgmentsOut, split)
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "analysis_scope": ["patent", "contest_archive"]}))
    store.create(a)
    out = pipe.run(a.assessment_id)
    notes = " ".join(out.uncertainty_notes)
    assert "공모전 중복성" in notes and "수요 근거" in notes


# ---------- 수상 기록이 없으면 수상작 영역을 결과에서 뺀다 ----------

AWARD = cand(
    "web_contest", "contest", "https://univ.example.ac.kr/notice/77",
    text="2025 캠퍼스 아이디어 공모전에서 카메라와 인공지능으로 장애물을 인식해 진동으로 알려주는 시각장애인 지팡이가 최우수상을 수상했다.",
    title="공모전 수상작 발표",
)
NOT_AWARD = cand(
    "web_contest", "contest", "https://play.google.com/store/apps/details?id=kr.cane",
    text="카메라와 인공지능으로 장애물을 인식해 진동으로 알려주는 시각장애인 지팡이 앱",
    title="스마트 지팡이 앱",
)


def _run(tmp_path, providers, scope):
    _, store, _, pipe = make_pipeline(tmp_path, providers)
    a = Assessment(tenant_id="t1", request=AssessmentCreate.model_validate({"idea": IDEA, "analysis_scope": scope}))
    store.create(a)
    return pipe.run(a.assessment_id)


def _assert_contest_hidden(out):
    assert "contest_archive" in out.omitted_sections
    assert all(j.axis != "contest_overlap" for j in out.judgments)
    assert all(e.source_type != "contest" for e in out.evidence)
    assert all(c.source_type != "contest" for c in out.coverage)
    from brainpartner.report import render_markdown

    md = render_markdown(out)
    assert "공모전 중복성" not in md and "수상작" not in md


def test_contest_section_hidden_when_no_award_found(tmp_path):
    out = _run(tmp_path, [StaticProvider("kipris", "patent", [patent()]), StaticProvider("web_contest", "contest", [NOT_AWARD])],
               ["patent", "contest_archive"])
    _assert_contest_hidden(out)
    assert any(e.event == "contest_archive_omitted" for e in out.audit)  # 검색 수행 사실은 감사 로그에만


def test_contest_section_hidden_when_not_in_scope(tmp_path):
    _assert_contest_hidden(_run(tmp_path, [StaticProvider("kipris", "patent", [patent()])], ["patent"]))


def test_contest_section_shown_when_award_found(tmp_path):
    out = _run(tmp_path, [StaticProvider("web_contest", "contest", [AWARD])], ["contest_archive"])
    assert out.omitted_sections == []
    assert any(e.source_type == "contest" for e in out.evidence)
    assert any(j.axis == "contest_overlap" for j in out.judgments)


# ---------- L2·L3·L5 ----------


def test_upload_rules_per_purpose_and_type():
    s = Settings()
    assert validate_upload(s, "idea.pptx", 100, "idea") == "pptx"
    with pytest.raises(UploadRejected, match="공모전 요강"):
        validate_upload(s, "rubric.pptx", 100, "contest")
    with pytest.raises(UploadRejected, match="일치하지 않습니다"):
        validate_upload(s, "a.pdf", 100, "contest", "application/x-msdownload")
    assert validate_upload(s, "a.pdf", 100, "contest", "application/pdf; charset=binary") == "pdf"
    assert validate_upload(s, "a.hwp", 100, "contest", "") == "hwp"
    with pytest.raises(UploadRejected, match="비어 있거나"):
        validate_upload(s, "a.pdf", 0, "idea")
    with pytest.raises(UploadRejected, match="20MB"):
        validate_upload(s, "a.pdf", 50 * 1024 * 1024, "idea")


# ---------- 심사위원 표시: 가상 경력 금지 ----------


def test_judge_profile_strips_fabricated_credentials():
    """모델이나 과거 기록이 경력·직함·소속을 넣어도 읽는 시점에 지운다."""
    j = JudgeProfile(
        judge_id="J1A", criterion="기술 혁신성", seat="A",
        name="김○○ 박사 · 15년 경력 임베디드 전문가",
        expertise="15년 경력 임베디드 하드웨어 책임연구원",
        perspective="한국전자통신연구원 재직 경험을 바탕으로 기술 완성도를 본다",
    )
    assert j.name == "심사위원 A"
    assert j.expertise == "임베디드 하드웨어"
    for banned in ("경력", "박사", "책임연구원", "재직"):
        assert banned not in j.expertise
        assert banned not in j.perspective


def test_judge_profile_falls_back_to_criterion_when_only_credentials():
    j = JudgeProfile(judge_id="J2B", criterion="사업화 가능성", seat="B", expertise="대표이사")
    assert j.expertise == "사업화 가능성"
    assert j.name == "심사위원 B"


def test_judge_profile_keeps_plain_domain():
    j = JudgeProfile(judge_id="J3C", criterion="현장 적용성", seat="C",
                     expertise="노인 돌봄 정책", perspective="실제 수혜자가 쓸 수 있는지 확인한다")
    assert j.expertise == "노인 돌봄 정책"
    assert j.perspective == "실제 수혜자가 쓸 수 있는지 확인한다"


def test_judge_profile_strips_trailing_years_and_cuts_on_word_boundary():
    """배포 기록에서 발견: '창업 경력 10년'(숫자가 뒤), 40자에서 단어 중간 절단."""
    j = JudgeProfile(judge_id="J1A", criterion="창의성", seat="A",
                     expertise="사회적 약자를 위한 AI 서비스 기획 및 소셜 벤처 창업 경력 10년")
    assert "10년" not in j.expertise and "경력" not in j.expertise
    long = JudgeProfile(judge_id="J2B", criterion="확산성", seat="B",
                        expertise="지자체 및 공공기관의 복지 정책 수립 및 공공 서비스 전국 확산 사업 전문가")
    assert len(long.expertise) <= 40
    assert not long.expertise.endswith((" 전", "및"))
    assert long.expertise.split()[-1] in "지자체 및 공공기관의 복지 정책 수립 및 공공 서비스 전국 확산 사업 전문가".split()


# ---------- 업로드 파일 이름: 저장 경로의 내부 ID를 보여주지 않는다 ----------


def test_uploaded_contest_shows_original_file_name_not_storage_id():
    from brainpartner.pipeline import display_file_name

    assert display_file_name("2026 공모전 요강.hwpx") == "2026 공모전 요강.hwpx"
    assert display_file_name(r"C:\Users\me\요강.pdf") == "요강.pdf"
    assert display_file_name(None) == ""
    assert AssessmentCreate.model_validate(
        {"idea": {"title": "t", "description": "x" * 30}, "contest": {"file": "gs://b/t/1a76fc6b.hwpx", "file_name": "요강.hwpx"}}
    ).contest.file_name == "요강.hwpx"
