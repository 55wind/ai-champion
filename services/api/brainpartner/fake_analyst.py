"""GCP 자격 증명 없이 로컬·테스트에서 파이프라인을 끝까지 돌리는 결정적 핸들러.

실제 판단 품질을 흉내 내지 않는다. 계약(스키마·키 참조·인용 규칙)을 검증하기 위한 용도다.
"""

from __future__ import annotations

import re

from .analyst import (
    DisputeOut,
    ImprovementsOut,
    JudgmentsOut,
    QueryPlanOut,
    RelevanceOut,
    ContestDocumentChoiceOut,
    JudgePanelOut,
    JudgeReviewOut,
)
from .llm import FakeLLM
from .models import IdeaSpec, RubricSpec
from .rerank import tokenize

_SENT = re.compile(r"(?<=[.!?。])\s+|\n+")
_TECH = ["AI", "인공지능", "머신러닝", "딥러닝", "LLM", "IoT", "블록체인", "센서", "앱", "플랫폼", "드론", "로봇", "카메라", "GPS", "빅데이터", "클라우드"]


def _sentences(text: str) -> list[str]:
    return [s.strip() for s in _SENT.split(text or "") if len(s.strip()) > 3]


def idea_spec(p: dict, _role: str) -> dict:
    sents = _sentences(p["description"])
    tech = [t for t in _TECH if t.lower() in p["description"].lower()]
    claims = [s for s in sents if any(k in s for k in ("차별", "기존", "달리", "최초", "유일"))]
    missing = []
    if not any(k in p["description"] for k in ("대상", "사용자", "학생", "고객", "주민", "이용자")):
        missing.append("대상 사용자가 명확하지 않습니다.")
    if not claims:
        missing.append("기존 방식과의 차별점 주장이 없습니다.")
    return {
        "problem": sents[0] if sents else p["title"],
        "mechanism": sents[1] if len(sents) > 1 else "",
        "technology": tech,
        "users": [],
        "claims": claims[:3],
        "missing_or_ambiguous": missing,
        # 숫자와 설문·측정 표현이 함께 있는 문장을 사용자 제공 근거로 본다
        "user_evidence": [s for s in sents if re.search(r"\d", s) and re.search(r"설문|조사|통계|측정|인터뷰|명", s)][:8],
    }


def rubric_spec(p: dict, _role: str) -> dict:
    text = p["contest_text"]
    criteria = []
    for line in text.splitlines():
        m = re.search(r"^\s*[-*•]?\s*([가-힣A-Za-z·\s]{2,20}?)\s*[\(:：]\s*(\d{1,3})\s*점", line)
        if m:
            criteria.append({"name": m.group(1).strip(), "weight": float(m.group(2)), "quoted_text": line.strip()})
    title = next((l.strip("# ").strip() for l in text.splitlines() if l.strip()), "")
    return {"contest_title": title[:80], "has_official_weights": bool(criteria), "criteria": criteria}


def query_plan(p: dict, _role: str) -> dict:
    idea = p["idea"]
    base = p["title"]
    tech = idea.get("technology", [])
    return {
        "ko_terms": [base] + tech,
        "en_terms": [],
        "broader_terms": [],
        "ipc_cpc_candidates": [],
        "patent_queries_ko": [base],
        "patent_queries_en": [base],
        "paper_queries": [base],
        "market_queries": [base],
        "contest_queries": [base],
    }


def relevance(p: dict, _role: str) -> dict:
    idea = p["idea"]
    idea_toks = set(tokenize(" ".join([idea.get("problem", ""), idea.get("mechanism", ""), " ".join(idea.get("technology", []))])))
    items = []
    for c in p["candidates"]:
        toks = set(tokenize(c["title"] + " " + c["text"]))
        rel = len(idea_toks & toks) / max(1, len(idea_toks))
        span = ""
        for s in _sentences(c["text"]):
            if set(tokenize(s)) & idea_toks and len(s) >= 10:
                span = s[:300]
                break
        items.append({
            "candidate_key": c["key"], "document_type": "contest_award" if ("수상" in c["text"] and "공모전" in c["text"]) else "other", "relevance": round(min(1.0, rel * 1.5), 3),
            "overlapping_axes": ["problem"] if rel > 0.2 else [], "differing_axes": ["users"], "supporting_span": span,
        })
    return {"items": items}


def judgments(p: dict, role: str) -> dict:
    ev = p["evidence"]
    cov = {c["type"]: c["status"] for c in p["coverage"]}
    out = []
    for axis, types in [("patent_paper_similarity", {"patent", "paper"}), ("market_overlap", {"market"}), ("contest_overlap", {"contest"})]:
        hits = [e for e in ev if e["source_type"] in types and e["verification_status"] == "verified" and (e["relevance"] or 0) >= 0.6]
        weak = [e for e in ev if e["source_type"] in types]
        if hits:
            label = "confirmed" if role == "judge" else "possible"
        elif weak:
            label = "possible"
        elif any(cov.get(t) not in (None, "ok") for t in types):
            label = "search_incomplete"
        else:
            label = "insufficient_evidence"
        out.append({"axis": axis, "label": label, "evidence_keys": [e["evidence_key"] for e in (hits or weak)][:5],
                    "counterevidence_keys": [], "rationale": f"관련 근거 {len(weak)}건 중 검증·고관련 {len(hits)}건."})
    out.append({"axis": "contest_fit", "label": "possible" if p.get("rubric") else "insufficient_evidence",
                "evidence_keys": [], "counterevidence_keys": [], "rationale": "요강 심사항목과 아이디어 구조를 대조했습니다." if p.get("rubric") else "공모전 요강이 없습니다."})
    out.append({"axis": "feasibility", "label": "possible" if p.get("team_context") else "insufficient_evidence",
                "evidence_keys": [], "counterevidence_keys": [], "rationale": "사용자 제공 일정·예산·역량 정보 기준." if p.get("team_context") else "일정·예산·팀 역량 정보가 제공되지 않았습니다."})
    out.append({"axis": "demand_evidence", "label": "insufficient_evidence", "evidence_keys": [], "counterevidence_keys": [],
                "rationale": "수요를 뒷받침하는 통계·조사 자료가 제시되지 않았습니다."})
    return {"judgments": out}


def contest_choice(p: dict, _role: str) -> dict:
    picks = [l["index"] for l in p["links"] if l["file_type"] or "요강" in l["text"] or "공고" in l["text"]][:3]
    return {"page_has_rubric": "심사" in p["page_text"], "attachment_indices": picks, "reason": "키워드 기반"}


def judge_panel(p: dict, _role: str) -> dict:
    roles = {"A": ("실무 전문가", "요강 문구 충족 여부"), "B": ("검증 심사위원", "근거의 충분성"), "C": ("사용자 관점 심사위원", "현장 적용성")}
    judges = []
    for c in p["rubric"]["criteria"]:
        for seat in p["seats"].get(c["name"], ["A", "B"]):
            title, perspective = roles[seat]
            judges.append({"criterion": c["name"], "seat": seat, "name": f"심사위원 {seat} · {c['name']} {title}",
                           "expertise": f"{c['name']} {title}", "perspective": perspective,
                           "focus_points": [c.get("quoted_text") or c["name"]]})
    return {"judges": judges}


def judge_review(p: dict, _role: str) -> dict:
    w = p["criterion"].get("weight")
    ratio = {"A": 0.6, "B": 0.55, "C": 0.58}[p["seat"]]
    return {
        "label": "possible", "score": round(w * ratio, 1) if w else None,
        "rationale": f"{p['judge']['name']}: 요강 문구 대비 부분 충족.",
        "deductions": ["정량 근거가 제시되지 않았습니다."],
        "missing_evidence": [f"'{p['criterion']['name']}' 항목을 입증할 자료"],
        "evidence_keys": [e["evidence_key"] for e in p["evidence"][:1]],
    }


def disputes(p: dict, _role: str) -> dict:
    return {"issues": [{"axis": c["axis"], "cause": "interpretation", "focused_queries": [], "note": "근거 해석 차이"} for c in p["conflicts"]]}


def improvements(p: dict, _role: str) -> dict:
    items = []
    for j in p["judgments"]:
        if j["label"] in ("insufficient_evidence", "search_incomplete", "conflicting"):
            items.append({"priority": len(items) + 1, "target": j["axis"], "gap": j["rationale"],
                          "verification": "해당 판단에 필요한 자료를 확보했는지 확인하세요."})
    return {"items": items}


def build_fake_llm() -> FakeLLM:
    llm = FakeLLM()
    llm.register(IdeaSpec, idea_spec)
    llm.register(RubricSpec, rubric_spec)
    llm.register(QueryPlanOut, query_plan)
    llm.register(RelevanceOut, relevance)
    llm.register(JudgmentsOut, judgments)
    llm.register(ContestDocumentChoiceOut, contest_choice)
    llm.register(JudgePanelOut, judge_panel)
    llm.register(JudgeReviewOut, judge_review)
    llm.register(DisputeOut, disputes)
    llm.register(ImprovementsOut, improvements)
    return llm
