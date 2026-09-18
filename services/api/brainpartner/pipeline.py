"""상태 머신형 검증 파이프라인 (§6, §9.4).

각 단계는 완료되면 산출물을 저장하므로 Pub/Sub 재전달 시 완료된 단계를 건너뛴다.
외부 과금이 발생하는 단계(검색·평가·리포트)는 claim_step 실행 키로 중복 실행을 막는다.
"""

from __future__ import annotations

import json
import logging
from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Callable
from urllib.parse import urlparse

from .analyst import Analyst, AxisJudgmentOut
from .config import Settings
from .contest import ContestAnalyzer
from .disagreement import measure
from .documents import DocumentParser, ParseFailed
from .history import HistoryRepository
from .llm import LLM
from .models import (
    Assessment,
    AssessmentStatus,
    AuditEntry,
    ContestSource,
    CriterionEvaluation,
    JudgeProfile,
    JudgeReview,
    Evidence,
    IdeaSpec,
    ImprovementItem,
    Judgment,
    QueryPlan,
    RubricSpec,
    SourceCoverage,
    utcnow,
)
from .identity import DuplicateIndex, classify_source_type
from . import sandbox
from .rerank import dedupe, rerank
from .report import render_markdown
from .search.base import Candidate
from .search.providers import build_providers
from .storage import BlobStorage
from .store import AssessmentStore
from .usage import ContextThreadPool, UsageMeter, metering
from .verify import run_gate

log = logging.getLogger(__name__)

LEASE_SECONDS = 15 * 60
RELEVANCE_THRESHOLD = 0.35
TOP_K_PER_SOURCE = 6

AXIS_SOURCES = {
    "patent_paper_similarity": {"patent", "paper"},
    "market_overlap": {"market"},
    "contest_overlap": {"contest"},
}
HIGH_STAKE_AXES = set(AXIS_SOURCES)
CONSERVATIVE_ORDER = ["conflicting", "search_incomplete", "insufficient_evidence", "possible", "confirmed"]


def display_file_name(name: str | None) -> str:
    """사용자가 올린 원래 파일 이름만 보여준다. 없으면 빈 문자열(저장 경로의 내부 ID는 노출하지 않음)."""
    base = (name or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    return base[:120]


class LeaseHeld(RuntimeError):
    """다른 실행이 임대를 보유 중. Pub/Sub가 나중에 재전달하도록 non-2xx로 응답한다."""


class Pipeline:
    def __init__(
        self,
        settings: Settings,
        store: AssessmentStore,
        storage: BlobStorage,
        llm: LLM,
        parser: DocumentParser | None = None,
        providers_factory: Callable[[list[str]], list] | None = None,
        history: HistoryRepository | None = None,
    ):
        self.settings = settings
        self.history = history
        self.store = store
        self.storage = storage
        self.llm = llm
        self.analyst = Analyst(llm)
        self.parser = parser or DocumentParser(settings)
        self.contest_analyzer = ContestAnalyzer(self.parser, llm, self.analyst)
        self.providers_factory = providers_factory or (lambda scope: build_providers(settings, llm, scope))

    # ---------- 실행 제어 ----------

    def run(self, assessment_id: str) -> Assessment | None:
        a = self.store.acquire_lease(assessment_id, LEASE_SECONDS)
        if a is None:
            current = self.store.get(assessment_id)
            if current is not None and current.status.value not in ("completed", "withheld", "failed"):
                # 다른 Worker가 실행 중이다. 메시지를 ack하지 않도록 호출자에게 알린다.
                raise LeaseHeld(assessment_id)
            log.info("skip: terminal or missing", extra={"assessment_id": assessment_id})
            return current
        a.status = AssessmentStatus.running
        a.models_used = {r: self.llm.model_for(r) for r in ("structure", "expand", "judge", "critic")}
        self._audit(a, "pipeline", "started", f"attempt={a.attempts}")
        self.store.save(a)
        # 재시도로 이어서 실행해도 이전 시도의 호출량을 누적한다.
        meter = UsageMeter(a.usage)
        with metering(meter):
            return self._run_stages(a, meter)

    def _run_stages(self, a: Assessment, meter: UsageMeter) -> Assessment:
        stages: list[tuple[str, Callable[[Assessment], None]]] = [
            ("validate", self._validate),
            ("structure", self._structure),
            ("expand", self._expand),
            ("search", self._search),
            ("rerank", self._rerank),
            ("verify", self._verify),
            ("evaluate", self._evaluate),
            ("reconcile", self._reconcile),
            ("report", self._report),
        ]
        for key, fn in stages:
            stage = next(s for s in a.stages if s.key == key)
            if stage.status in ("done", "skipped"):
                continue
            stage.status = "running"
            stage.started_at = utcnow()
            # 단계마다 임대를 연장해, 긴 검색 중 재전달된 메시지가 중복 실행하지 않게 한다.
            a.lease_expires_at = utcnow() + timedelta(seconds=LEASE_SECONDS)
            self.store.save(a)
            try:
                fn(a)
                if stage.status == "running":
                    stage.status = "done"
                stage.finished_at = utcnow()
                a.usage = meter.stats.model_copy(deep=True)
                self.store.save(a)
            except Exception as e:
                stage.status = "failed"
                stage.finished_at = utcnow()
                a.status = AssessmentStatus.failed
                a.error = _user_error(e)
                a.usage = meter.stats.model_copy(deep=True)
                a.lease_expires_at = None
                self._audit(a, key, "failed", type(e).__name__)
                log.exception("stage failed", extra={"assessment_id": a.assessment_id, "stage": key})
                self.store.save(a)
                return a
        a.lease_expires_at = None
        a.usage = meter.stats.model_copy(deep=True)
        self.store.save(a)
        return a

    def _audit(self, a: Assessment, stage: str, event: str, detail: str = "") -> None:
        a.audit.append(AuditEntry(stage=stage, event=event, detail=detail[:500]))

    def _stage(self, a: Assessment, key: str):
        return next(s for s in a.stages if s.key == key)

    # ---------- [1] 입력 검증 및 문서 격리 ----------

    def _validate(self, a: Assessment) -> None:
        req = a.request
        docs: dict = {"idea_file_text": "", "contest_text": "", "contest_source": "", "warnings": []}
        if req.idea.optional_file:
            try:
                data = self.storage.read(req.idea.optional_file, a.tenant_id)
                spec = self.parser.parse_bytes(data, req.idea.optional_file.rsplit("/", 1)[-1])
                docs["idea_file_text"] = spec.markdown[:60000]
                docs["warnings"] += spec.warnings
                self._audit(a, "validate", "idea_file_parsed", spec.parser)
            except (ParseFailed, PermissionError, ValueError) as e:
                a.uncertainty_notes.append(f"아이디어 파일을 해석하지 못해 설명 텍스트만 사용했습니다: {e}")
                self._audit(a, "validate", "idea_file_failed", type(e).__name__)
        if req.contest.file or req.contest.url:
            try:
                if req.contest.file:
                    data = self.storage.read(req.contest.file, a.tenant_id)
                    name = req.contest.file.rsplit("/", 1)[-1]
                    spec = self.parser.parse_bytes(data, name)
                    docs["contest_source"] = req.contest.file
                    docs["contest_text"] = spec.markdown[:120000]
                    docs["contest_sources"] = [ContestSource(url=req.contest.file, kind="upload", title=display_file_name(req.contest.file_name), parser=spec.parser).model_dump()]
                    docs["warnings"] += spec.warnings
                    self._audit(a, "validate", "contest_parsed", spec.parser)
                else:
                    # 공모전 사이트를 분석해 본문·첨부에서 요강을 찾는다.
                    found = self.contest_analyzer.analyze_url(str(req.contest.url))
                    docs["contest_source"] = str(req.contest.url)
                    docs["contest_text"] = found.markdown[:120000]
                    docs["contest_sources"] = [s.model_dump() for s in found.sources]
                    docs["contest_model_extracted"] = found.model_extracted
                    docs["warnings"] += found.warnings
                    self._audit(a, "validate", "contest_site_analyzed",
                                ", ".join(f"{s.kind}:{s.status}" for s in found.sources))
            except (ParseFailed, PermissionError, ValueError) as e:
                a.uncertainty_notes.append(f"공모전 요강을 해석하지 못해 모의 평가를 수행하지 않았습니다: {e}")
                self._audit(a, "validate", "contest_failed", type(e).__name__)
        for w in docs["warnings"]:
            a.uncertainty_notes.append(f"문서 파싱 경고: {w}")
        self.store.put_artifact(a.assessment_id, "documents", docs)

    # ---------- [2] 구조화 ----------

    def _structure(self, a: Assessment) -> None:
        docs = self.store.get_artifact(a.assessment_id, "documents") or {}
        idea = a.request.idea
        with ContextThreadPool(max_workers=2) as ex:
            f_idea = ex.submit(
                self.analyst.structure_idea, idea.title, idea.description,
                docs.get("idea_file_text", ""), idea.team_context or "",
            )
            f_rubric = (
                ex.submit(self.analyst.structure_rubric, docs.get("contest_source", ""), docs["contest_text"])
                if docs.get("contest_text") else None
            )
            a.idea_spec = f_idea.result()
            # 사용자 제공 근거는 원문에 실제로 있는 문장만 남긴다(모델이 만든 수치 차단).
            from .verify import span_in_source

            source = f"{idea.description}\n{docs.get('idea_file_text', '')}\n{idea.team_context or ''}"
            kept = [u for u in a.idea_spec.user_evidence if span_in_source(u, source)]
            if len(kept) != len(a.idea_spec.user_evidence):
                self._audit(a, "structure", "user_evidence_unverified_dropped", f"{len(a.idea_spec.user_evidence) - len(kept)}건")
            a.idea_spec.user_evidence = kept
            if f_rubric:
                rubric = f_rubric.result()
                # 인용 문구가 요강에 없으면 배점을 신뢰하지 않는다.
                from .verify import span_in_source

                for c in rubric.criteria:
                    if c.quoted_text and not span_in_source(c.quoted_text, docs["contest_text"]):
                        self._audit(a, "structure", "rubric_quote_unverified", c.name)
                        c.quoted_text = ""
                if not any(c.weight for c in rubric.criteria):
                    rubric.has_official_weights = False
                    for c in rubric.criteria:
                        c.weight = None
                rubric.sources = [ContestSource.model_validate(s) for s in docs.get("contest_sources", [])]
                rubric.quotes_verified_against_original = not docs.get("contest_model_extracted", False)
                a.rubric_spec = rubric
                if not rubric.criteria:
                    a.uncertainty_notes.append("요강에서 심사항목을 찾지 못했습니다. 모의 평가는 생략됩니다.")
                elif not rubric.has_official_weights:
                    a.uncertainty_notes.append("공식 배점이 확인되지 않아 점수 대신 비가중 체크리스트로 평가했습니다.")

    # ---------- [3] 질의 확장 ----------

    def _expand(self, a: Assessment) -> None:
        assert a.idea_spec
        out = self.analyst.expand_queries(a.idea_spec, a.request.idea.title)
        clean = lambda xs: [x.strip()[:120] for x in xs if x and x.strip()]  # noqa: E731
        a.query_plan = QueryPlan(
            ko_terms=clean(out.ko_terms),
            en_terms=clean(out.en_terms),
            broader_terms=clean(out.broader_terms),
            ipc_cpc_candidates=clean(out.ipc_cpc_candidates),
            queries={
                # 그라운딩 검색은 호출 비용·할당량이 크므로 질의 수를 제한한다(§15 API 호출량).
                "kipris": clean(out.patent_queries_ko)[:4],
                "google_patents": clean(out.patent_queries_en)[: self.settings.grounding_queries_per_source],
                "openalex": clean(out.paper_queries)[:4],
                "web_market": clean(out.market_queries)[: self.settings.grounding_queries_per_source],
                "web_contest": clean(out.contest_queries)[: self.settings.grounding_queries_per_source],
            },
        )
        for name, qs in a.query_plan.queries.items():
            if not qs:
                a.query_plan.queries[name] = [a.request.idea.title]

    # ---------- [4] 출처별 병렬 검색 ----------

    def _run_providers(self, providers: list, queries: dict[str, list[str]]) -> tuple[list[Candidate], list[SourceCoverage]]:
        def one(p):
            return p.search(queries.get(p.name) or [])

        with ContextThreadPool(max_workers=max(1, len(providers))) as ex:
            results = list(ex.map(one, providers))
        cands = [c for cs, _ in results for c in cs]
        return cands, [cov for _, cov in results]

    def _search(self, a: Assessment) -> None:
        assert a.query_plan
        if not self.store.claim_step(a.assessment_id, "search"):
            if self.store.get_artifact(a.assessment_id, "candidates") is not None:
                self._audit(a, "search", "skipped_duplicate_delivery")
                return
        providers = self.providers_factory(list(a.request.analysis_scope))
        cands, coverage = self._run_providers(providers, a.query_plan.queries)
        a.coverage = coverage
        self.store.put_artifact(a.assessment_id, "candidates", {"items": [_cand_to_dict(c) for c in cands]})
        failed = [c for c in coverage if c.status != "ok"]
        self._audit(a, "search", "done", f"candidates={len(cands)} failed_sources={[c.source_name for c in failed]}")

    # ---------- [5] 재정렬 + 후보 판단 ----------

    def _idea_query_text(self, a: Assessment) -> str:
        s = a.idea_spec or IdeaSpec()
        return " ".join([a.request.idea.title, s.problem, s.mechanism, " ".join(s.technology), " ".join(s.claims)])

    def _candidates_to_evidence(
        self, a: Assessment, cands: list[Candidate], known: list[Candidate] | None = None,
    ) -> list[Evidence]:
        """known: 이미 근거로 채택된 문서의 원본. 재검색 회차에서 같은 문서를 다시 채택하지 않는다."""
        assert a.idea_spec
        cands = dedupe(cands)
        if known:
            index = DuplicateIndex()
            for i, k in enumerate(known):
                index.add(k, f"known{i}")
            before = len(cands)
            cands = [c for c in cands if index.find(c) is None]
            if before != len(cands):
                self._audit(a, "reconcile", "duplicates_skipped", f"{before - len(cands)}건")
        by_type: dict[str, list[Candidate]] = {}
        for c in cands:
            by_type.setdefault(c.source_type, []).append(c)
        ranked: list[Candidate] = []
        for items in by_type.values():
            ranked += [c for c, _ in rerank(self.settings, self.llm, self._idea_query_text(a), items, TOP_K_PER_SOURCE)]
        if not ranked:
            return []
        keyed = {f"C{i + 1}": c for i, c in enumerate(ranked)}
        payload = [
            {"key": k, "source_type": c.source_type, "host": urlparse(c.url).hostname or "", "title": c.title, "text": c.text[:2500]}
            for k, c in keyed.items()
        ]
        out = self.analyst.assess_candidates(a.idea_spec, payload)
        evidence: list[Evidence] = []
        for item in out.items:
            c = keyed.get(item.candidate_key)
            if c is None:
                self._audit(a, "rerank", "unknown_candidate_key_discarded", item.candidate_key)
                continue
            if item.relevance < RELEVANCE_THRESHOLD:
                continue
            # 출처 유형은 검색 채널이 아니라 문서의 실제 성격으로 정한다(QA H1).
            source_type, note = classify_source_type(c, item.document_type)
            if source_type != c.source_type:
                self._audit(a, "rerank", "source_type_reclassified", f"{c.source_name}:{c.source_type}→{source_type} ({note})")
            evidence.append(
                Evidence(
                    source_type=source_type,
                    classification_note=note,
                    source_name=c.source_name,
                    # 식별자·URL은 검색 원본에서만 복사한다.
                    source_identifier=c.identifier,
                    title=c.title,
                    url=c.url,
                    published_at=c.published_at,
                    snippet=c.text[:600],
                    supporting_span=item.supporting_span[:400],
                    relevance=round(item.relevance, 3),
                    overlapping_axes=list(item.overlapping_axes),
                    differing_axes=list(item.differing_axes),
                )
            )
        return sorted(evidence, key=lambda e: e.relevance or 0, reverse=True)

    def _rerank(self, a: Assessment) -> None:
        raw = (self.store.get_artifact(a.assessment_id, "candidates") or {}).get("items", [])
        cands = [_cand_from_dict(d) for d in raw]
        a.evidence = self._candidates_to_evidence(a, cands)

    # ---------- [6] 근거 게이트 ----------

    def _originals(self, a: Assessment) -> dict[str, Candidate]:
        raw = (self.store.get_artifact(a.assessment_id, "candidates") or {}).get("items", [])
        return {f"{d['source_name']}:{d['identifier']}": _cand_from_dict(d) for d in raw}

    def _verify(self, a: Assessment) -> None:
        run_gate(a.evidence, self._originals(a), a.request.idea.reference_date, self.settings.verify_http)
        for ev in a.evidence:
            if ev.verification_status == "failed":
                self._audit(a, "verify", "근거 검증 실패", f"{ev.evidence_id[:8]}: {'; '.join(ev.verification_failures)}")

    # ---------- [7] 독립 평가 ----------

    def _evidence_payload(self, a: Assessment) -> tuple[list[dict], dict[str, str]]:
        key_to_id: dict[str, str] = {}
        payload = []
        for i, ev in enumerate(a.evidence):
            k = f"E{i + 1}"
            key_to_id[k] = ev.evidence_id
            payload.append({
                "evidence_key": k, "source_type": ev.source_type, "title": ev.title,
                "published_at": ev.published_at, "relevance": ev.relevance,
                "overlapping_axes": ev.overlapping_axes, "differing_axes": ev.differing_axes,
                "supporting_span": ev.supporting_span, "verification_status": ev.verification_status,
            })
        return payload, key_to_id

    def _evaluate_both(
        self, a: Assessment, dispute_notes: str = "",
        previous_reviews: list[dict] | None = None, recheck: list[str] | None = None,
    ) -> dict:
        """축별 판단(평가자 2명)과 심사위원 패널 심사를 수행한다.

        recheck가 주어지면 해당 심사항목만 다시 심사하고 나머지는 이전 심사를 유지한다.
        """
        assert a.idea_spec
        evidence, _ = self._evidence_payload(a)
        coverage = [{"source": c.source_name, "type": c.source_type, "status": c.status, "results": c.result_count} for c in a.coverage]
        team = a.request.idea.team_context or ""
        rubric = a.rubric_spec if a.rubric_spec and a.rubric_spec.criteria else None
        with ContextThreadPool(max_workers=4) as ex:
            with_contest = "contest_archive" not in a.omitted_sections
            fj = ex.submit(self.analyst.judge_axes, "judge", a.idea_spec, evidence, coverage, team, rubric, dispute_notes, with_contest)
            fc = ex.submit(self.analyst.judge_axes, "critic", a.idea_spec, evidence, coverage, team, rubric, dispute_notes, with_contest)
            reviews: list[dict] = []
            if rubric:
                only = set(recheck) if recheck is not None else None
                fresh = self._panel_reviews(a, evidence, dispute_notes, only)
                if only is not None and previous_reviews:
                    reviews = [r for r in previous_reviews if r["criterion"] not in only] + fresh
                else:
                    reviews = fresh
            return {
                "judge": [j.model_dump() for j in fj.result().judgments],
                "critic": [j.model_dump() for j in fc.result().judgments],
                "rubric_reviews": reviews,
            }

    # ---------- 심사위원 패널 ----------

    def _weight_shares(self, a: Assessment) -> dict[str, float | None]:
        crits = a.rubric_spec.criteria if a.rubric_spec else []
        total = sum(c.weight for c in crits if c.weight)
        return {c.name: (c.weight / total if (c.weight and total) else None) for c in crits}

    def _seats_for(self, a: Assessment) -> dict[str, list[str]]:
        """배점 비중이 큰 항목에 심사위원을 더 배치한다. 불일치를 측정하려면 최소 2명이 필요하다(§7.3)."""
        shares = self._weight_shares(a)
        n = len(shares) or 1
        seats: dict[str, list[str]] = {}
        for name, share in shares.items():
            big = (
                share is not None
                and share >= self.settings.panel_three_seat_share
                and share >= self.settings.panel_three_seat_relative / n
            )
            seats[name] = ["A", "B", "C"] if big else ["A", "B"]
        return seats

    def _ensure_panel(self, a: Assessment) -> list[JudgeProfile]:
        """심사항목마다 요강 문구와 배점 비중에 맞춘 심사위원을 만든다. 산출물로 저장해 재평가 때 재사용한다."""
        assert a.rubric_spec
        if a.judge_panel:
            return a.judge_panel
        saved = self.store.get_artifact(a.assessment_id, "judge_panel")
        if saved is not None:
            a.judge_panel = [JudgeProfile.model_validate(j) for j in saved["judges"]]
            return a.judge_panel
        docs = self.store.get_artifact(a.assessment_id, "documents") or {}
        seats = self._seats_for(a)
        try:
            judges = self.analyst.build_judge_panel(a.rubric_spec, docs.get("contest_text", ""), seats).judges
        except Exception as e:
            # 패널 설계가 실패해도 심사는 요강 문구 기반 기본 심사위원으로 계속한다.
            log.warning("judge panel generation failed: %s", type(e).__name__)
            self._audit(a, "evaluate", "judge_panel_failed", type(e).__name__)
            a.uncertainty_notes.append("심사위원 구성을 생성하지 못해 요강 문구 기반 기본 심사위원으로 심사했습니다.")
            judges = []
        generated = {(j.criterion, j.seat): j for j in judges}
        panel: list[JudgeProfile] = []
        default_perspective = {
            "A": "요강 문구 충족 여부를 직접 판단",
            "B": "근거의 충분성을 엄격하게 검토",
            "C": "실제 사용자·수혜자 관점에서 확인",
        }
        for i, crit in enumerate(a.rubric_spec.criteria):
            for seat in seats[crit.name]:
                g = generated.get((crit.name, seat))
                if g is None:
                    # 모델이 빠뜨린 자리는 요강 문구만으로 기본 심사위원을 채운다(항목 누락 방지).
                    self._audit(a, "evaluate", "judge_persona_defaulted", f"{crit.name}/{seat}")
                panel.append(JudgeProfile(
                    # name·expertise는 JudgeProfile 검증기가 '심사위원 {seat}' + 분야명으로 정리한다(가상 경력 금지).
                    judge_id=f"J{i + 1}{seat}",
                    criterion=crit.name,
                    seat=seat,
                    expertise=g.expertise if g else crit.name,
                    perspective=g.perspective if g else default_perspective[seat],
                    focus_points=list(g.focus_points) if g else ([crit.quoted_text] if crit.quoted_text else []),
                    model=self.llm.model_for("critic" if seat == "B" else "judge"),
                ))
        a.judge_panel = panel
        self.store.put_artifact(a.assessment_id, "judge_panel", {"judges": [p.model_dump() for p in panel]})
        self._audit(a, "evaluate", "judge_panel_created", f"judges={len(panel)}")
        return panel

    def _panel_reviews(
        self, a: Assessment, evidence: list[dict], dispute_notes: str, only: set[str] | None = None,
    ) -> list[dict]:
        assert a.rubric_spec and a.idea_spec
        panel = [j for j in self._ensure_panel(a) if only is None or j.criterion in only]
        criteria = {c.name: c.model_dump() for c in a.rubric_spec.criteria}
        team = a.request.idea.team_context or ""

        def one(judge: JudgeProfile) -> dict:
            crit = criteria[judge.criterion]
            try:
                r = self.analyst.review_criterion(
                    judge.seat, judge.model_dump(), crit, a.idea_spec, evidence, team,
                    a.request.idea.description, dispute_notes,
                )
                weight = crit.get("weight")
                score = r.score if (weight and r.score is not None) else None
                return {
                    "judge_id": judge.judge_id, "seat": judge.seat, "criterion": judge.criterion,
                    "label": r.label, "score": max(0.0, min(float(weight), score)) if score is not None else None,
                    "rationale": r.rationale, "deductions": r.deductions,
                    "missing_evidence": r.missing_evidence, "evidence_keys": r.evidence_keys,
                }
            except Exception as e:
                # 한 심사위원의 실패가 전체 심사를 막지 않도록 판단 불가로 기록한다.
                log.warning("judge review failed: %s", type(e).__name__)
                return {
                    "judge_id": judge.judge_id, "seat": judge.seat, "criterion": judge.criterion,
                    "label": "insufficient_evidence", "score": None,
                    "rationale": f"심사위원 응답을 받지 못했습니다({type(e).__name__}).",
                    "deductions": [], "missing_evidence": [], "evidence_keys": [],
                }

        with ContextThreadPool(max_workers=max(1, self.settings.llm_max_concurrency)) as ex:
            return list(ex.map(one, panel))

    def _omit_contest_archive_if_empty(self, a: Assessment) -> None:
        """수상작 검색을 했지만 실제 수상 기록(검증 실패 제외)이 없으면 수상작 영역을 결과에서 뺀다.

        '근거 부족' 같은 판단도 만들지 않도록 평가 전에 결정한다. 수행 사실은 감사 로그에 남긴다.
        """
        if "contest_archive" in a.omitted_sections:
            return
        if "contest_archive" not in a.request.analysis_scope:
            # 사용자가 수상작 검색을 고르지 않았으면 해당 판단도 만들지 않는다.
            a.omitted_sections.append("contest_archive")
            return
        found = [e for e in a.evidence if e.source_type == "contest" and e.verification_status != "failed"]
        if found:
            return
        dropped = [e for e in a.evidence if e.source_type == "contest"]
        a.evidence = [e for e in a.evidence if e.source_type != "contest"]
        searched = [c for c in a.coverage if c.source_type == "contest"]
        a.coverage = [c for c in a.coverage if c.source_type != "contest"]
        a.omitted_sections.append("contest_archive")
        self._audit(
            a, "evaluate", "contest_archive_omitted",
            f"수상작 검색 {len(searched)}회, 결과 {sum(c.result_count for c in searched)}건, "
            f"수상 기록으로 확인된 근거 0건(검증 실패 {len(dropped)}건 제외)",
        )

    def _evaluate(self, a: Assessment) -> None:
        self._omit_contest_archive_if_empty(a)
        if not self.store.claim_step(a.assessment_id, "evaluate"):
            if self.store.get_artifact(a.assessment_id, "evaluations") is not None:
                return
        evals = self._evaluate_both(a)
        self.store.put_artifact(a.assessment_id, "evaluations", evals)

    # ---------- [8] 불일치 처리 ----------

    def _reconcile(self, a: Assessment) -> None:
        assert a.idea_spec
        evals = self.store.get_artifact(a.assessment_id, "evaluations") or {}
        weights = {c.name: c.weight for c in (a.rubric_spec.criteria if a.rubric_spec else [])}
        conflicts: list[dict] = []
        rounds = 0
        while True:
            skip = {"contest_overlap"} if "contest_archive" in a.omitted_sections else set()
            metrics, conflicts = measure(
                [AxisJudgmentOut.model_validate(x) for x in evals.get("judge", []) if x["axis"] not in skip],
                [AxisJudgmentOut.model_validate(x) for x in evals.get("critic", []) if x["axis"] not in skip],
                evals.get("rubric_reviews", []), weights, self.settings.score_conflict_total_ratio,
            )
            metrics.rounds = rounds
            a.disagreement = metrics
            if not conflicts or rounds >= self.settings.max_reconcile_rounds:
                break
            rounds += 1
            disputes = self.analyst.analyze_disputes(a.idea_spec, conflicts)
            self._audit(a, "reconcile", f"round_{rounds}", json.dumps([d.model_dump() for d in disputes.issues], ensure_ascii=False)[:500])
            gaps = [d for d in disputes.issues if d.cause == "search_gap" and d.focused_queries]
            gap_queries = [q for d in gaps for q in d.focused_queries][:2]
            # 충돌한 축과 관련된 출처만 다시 검색한다(비용·지연 제한, §15).
            gap_types = {t for d in gaps for t in AXIS_SOURCES.get(d.axis, set())}
            providers = [p for p in self.providers_factory(list(a.request.analysis_scope)) if p.source_type in gap_types]
            if gap_queries and providers:
                cands, cov = self._run_providers(providers, {p.name: gap_queries for p in providers})
                existing = self.store.get_artifact(a.assessment_id, "candidates") or {"items": []}
                existing["items"] += [_cand_to_dict(c) for c in cands]
                self.store.put_artifact(a.assessment_id, "candidates", existing)
                for c in cov:
                    c.source_name = f"{c.source_name}(재검색{rounds})"
                a.coverage += cov
                originals = self._originals(a)
                known = [o for e in a.evidence if (o := originals.get(f"{e.source_name}:{e.source_identifier}"))]
                # 채널·회차가 달라도 같은 문서(식별자·내용)는 다시 근거로 채택하지 않는다(QA H1).
                new_ev = self._candidates_to_evidence(a, cands, known=known)
                run_gate(a.evidence + new_ev, originals, a.request.idea.reference_date, self.settings.verify_http)
                a.evidence += new_ev
            notes = "; ".join(f"{d.axis}: {d.cause} {d.note}" for d in disputes.issues)
            # 충돌한 심사항목만, 배점이 큰 순서로 상한까지 다시 심사한다(conflicts는 배점 내림차순 정렬).
            recheck = [c["axis"] for c in conflicts if c["kind"] == "criterion"][: self.settings.max_recheck_criteria]
            if recheck:
                self._audit(a, "reconcile", f"recheck_round_{rounds}", ", ".join(recheck))
            evals = self._evaluate_both(
                a, dispute_notes=notes, previous_reviews=evals.get("rubric_reviews", []), recheck=recheck,
            )
            self.store.put_artifact(a.assessment_id, f"evaluations_round{rounds}", evals)

        _, key_to_id = self._evidence_payload(a)
        a.judgments = self._merge_judgments(a, evals, conflicts, key_to_id)
        a.rubric_evaluation = self._merge_rubric(a, evals, conflicts)
        # 남은 충돌을 모두 열거한다(QA L1). 유사 사례 축의 충돌만 전체 판단 유보 사유가 된다.
        from .report import AXES

        high = [AXES.get(c["axis"], c["axis"]) for c in conflicts if c["kind"] == "axis" and c["axis"] in HIGH_STAKE_AXES]
        other_axes = [AXES.get(c["axis"], c["axis"]) for c in conflicts if c["kind"] == "axis" and c["axis"] not in HIGH_STAKE_AXES]
        criteria = [c["axis"] for c in conflicts if c["kind"] == "criterion"]
        if high:
            a.uncertainty_notes.append(
                f"{rounds}회 재검색·재평가 후에도 유사 사례 판단이 상충해 판단을 유보합니다: {', '.join(high)}"
            )
        if other_axes:
            a.uncertainty_notes.append(
                f"평가자 판단이 상충한 기타 축(판단 유보 사유는 아니며 해당 축만 '평가 상충'으로 표시): {', '.join(other_axes)}"
            )
        if criteria:
            a.uncertainty_notes.append(f"심사위원 판단이 상충한 심사항목(점수 미표시): {', '.join(criteria)}")

    def _merge_judgments(self, a: Assessment, evals: dict, conflicts: list[dict], key_to_id: dict[str, str]) -> list[Judgment]:
        conflict_axes = {c["axis"] for c in conflicts if c["kind"] == "axis"}
        judge = {x["axis"]: AxisJudgmentOut.model_validate(x) for x in evals.get("judge", [])}
        critic = {x["axis"]: AxisJudgmentOut.model_validate(x) for x in evals.get("critic", [])}
        verified = {e.evidence_id for e in a.evidence if e.verification_status == "verified"}
        cov_status: dict[str, list[str]] = {}
        for c in a.coverage:
            cov_status.setdefault(c.source_type, []).append(c.status)
        out: list[Judgment] = []
        axes = ["patent_paper_similarity", "market_overlap", "contest_overlap", "contest_fit", "feasibility", "demand_evidence"]
        if "contest_archive" in a.omitted_sections:
            axes.remove("contest_overlap")
        for axis in axes:
            j, c = judge.get(axis), critic.get(axis)
            if not j and not c:
                continue
            labels = [x.label for x in (j, c) if x]
            ids = lambda keys: [key_to_id[k] for k in keys if k in key_to_id]  # noqa: E731
            ev_ids = sorted(set(ids((j.evidence_keys if j else []) + (c.evidence_keys if c else []))))
            counter = sorted(set(ids((j.counterevidence_keys if j else []) + (c.counterevidence_keys if c else []))))
            if axis in conflict_axes:
                label = "conflicting"
                rationale = f"[평가자 A] {j.rationale if j else '-'}\n[평가자 B] {c.rationale if c else '-'}"
            else:
                label = min(labels, key=CONSERVATIVE_ORDER.index)  # 더 보수적인 라벨 채택
                rationale = (j or c).rationale  # type: ignore[union-attr]
            # 규칙: confirmed는 검증된 근거가 있어야 한다.
            if label == "confirmed" and not (set(ev_ids) & verified):
                label = "possible"
                rationale += "\n(검증된 근거가 없어 '가능성 있음'으로 조정)"
            # 규칙: 관련 소스가 전부 실패·생략되면 검색 불완전.
            srcs = AXIS_SOURCES.get(axis)
            if srcs and label != "conflicting":
                statuses = [s for t in srcs for s in cov_status.get(t, [])]
                if statuses and all(s != "ok" for s in statuses):
                    label = "search_incomplete"
                elif not statuses:
                    label = "insufficient_evidence"
                    rationale = "분석 범위에서 제외된 출처입니다."
            out.append(Judgment(
                axis=axis, label=label, score=None, evidence_ids=ev_ids, counterevidence_ids=counter,
                rationale=rationale, evaluator_labels={k: v.label for k, v in (("A", j), ("B", c)) if v},
            ))
        return out

    def _merge_rubric(self, a: Assessment, evals: dict, conflicts: list[dict]) -> list[CriterionEvaluation]:
        if not a.rubric_spec or not a.rubric_spec.criteria:
            return []
        _, key_to_id = self._evidence_payload(a)
        conflict_names = {c["axis"] for c in conflicts if c["kind"] == "criterion"}
        shares = self._weight_shares(a)
        grouped: dict[str, list[dict]] = {}
        for r in evals.get("rubric_reviews", []):
            grouped.setdefault(r["criterion"], []).append(r)
        out = []
        for crit in a.rubric_spec.criteria:
            group = sorted(grouped.get(crit.name, []), key=lambda r: r["seat"])
            if not group:
                out.append(CriterionEvaluation(
                    criterion=crit.name, weight=crit.weight, label="insufficient_evidence",
                    quoted_text=crit.quoted_text, weight_share=shares.get(crit.name),
                ))
                continue
            scores = {r["seat"]: r["score"] for r in group}
            valid = [s for s in scores.values() if s is not None]
            if crit.name in conflict_names:
                label, score = "conflicting", None
            else:
                label = min([r["label"] for r in group], key=CONSERVATIVE_ORDER.index)
                # 심사위원 스스로 상충·판단 불가로 본 항목은 점수를 내지 않는다(§7.3).
                scorable = label in ("confirmed", "possible")
                score = aggregate_score(valid) if (valid and crit.weight and scorable) else None
            reviews = [
                JudgeReview(
                    judge_id=r["judge_id"], seat=r["seat"], label=r["label"], score=r["score"],
                    rationale=r["rationale"], deductions=r["deductions"], missing_evidence=r["missing_evidence"],
                    evidence_ids=[key_to_id[k] for k in r.get("evidence_keys", []) if k in key_to_id],
                )
                for r in group
            ]
            out.append(CriterionEvaluation(
                criterion=crit.name, weight=crit.weight, score=score, label=label,
                deductions=_uniq([d for r in group for d in r["deductions"]]),
                missing_evidence=_uniq([m for r in group for m in r["missing_evidence"]]),
                quoted_text=crit.quoted_text, evaluator_scores=scores, reviews=reviews,
                weight_share=shares.get(crit.name), panel_size=len(group),
            ))
        return out

    # ---------- [9] 리포트 ----------

    def _report(self, a: Assessment) -> None:
        assert a.idea_spec
        if any(c.status != "ok" for c in a.coverage):
            a.uncertainty_notes.append("일부 검색 소스가 실패·생략되어 유사 사례가 누락되었을 수 있습니다(검색 커버리지 참조).")
        if "patent" in a.request.analysis_scope:
            a.uncertainty_notes.append(
                "특허 출원은 통상 출원일로부터 1년 6개월이 지나야 공개되므로, 최근 출원은 검색되지 않을 수 있습니다. "
                "검색 결과가 없다는 것이 신규성을 의미하지 않습니다."
            )
        failed = [e for e in a.evidence if e.verification_status == "failed"]
        if failed:
            a.uncertainty_notes.append(f"근거 검증에 실패한 사례 {len(failed)}건은 확정 근거로 사용하지 않았습니다.")
        a.uncertainty_notes = _uniq(a.uncertainty_notes)

        imp = self.analyst.prioritize_gaps(
            a.idea_spec,
            [j.model_dump(include={"axis", "label", "rationale"}) for j in a.judgments],
            [r.model_dump(include={"criterion", "weight", "score", "label", "deductions", "missing_evidence"}) for r in a.rubric_evaluation],
        )
        a.improvements = [
            ImprovementItem(priority=i + 1, target=x.target, gap=x.gap, verification=x.verification)
            for i, x in enumerate(sorted(imp.items, key=lambda x: x.priority)[:7])
        ]
        withheld = any(j.label == "conflicting" and j.axis in HIGH_STAKE_AXES for j in a.judgments)
        a.status = AssessmentStatus.withheld if withheld else AssessmentStatus.completed
        if self.store.claim_step(a.assessment_id, "report") or not a.report_uri:
            a.report_uri = self.storage.write_report(a.tenant_id, a.assessment_id, render_markdown(a))
        self._record_history(a, self._prepare_block_vectors(a))
        self._audit(a, "report", "done", a.status.value)

    def _prepare_block_vectors(self, a: Assessment) -> dict[str, list[float]]:
        """요소별 겹침용 임베딩 저장. 근거 벡터는 이력 저장에도 쓴다."""
        try:
            art, ev_vecs = sandbox.build_artifact(a, self.llm, sandbox.embedding_model_id(self.settings))
            self.store.put_artifact(a.assessment_id, sandbox.ARTIFACT, art)
            self._audit(a, "report", "block_vectors_saved", f"blocks={len(art['blocks'])} evidence={len(ev_vecs)}")
            return ev_vecs
        except Exception as e:
            # 결과는 막지 않는다. 탭을 처음 열 때 다시 계산한다.
            log.warning("block vectors failed: %s", type(e).__name__)
            self._audit(a, "report", "block_vectors_failed", type(e).__name__)
            return {}

    def _record_history(self, a: Assessment, ev_vecs: dict[str, list[float]] | None = None) -> None:
        if self.history is None:
            return
        try:
            ev_vecs = dict(ev_vecs or {})
            todo = [e for e in a.evidence if e.evidence_id not in ev_vecs]
            if todo:
                texts = [sandbox.evidence_text(e.title, e.supporting_span, e.snippet) for e in todo]
                ev_vecs.update({e.evidence_id: v for e, v in zip(todo, self.llm.embed(texts))})
            self.history.record(a, ev_vecs)
            self._audit(a, "report", "history_recorded", f"evidence={len(a.evidence)}")
        except Exception as e:
            # 이력 저장 실패가 사용자 결과를 막지 않도록 하되, 감사 로그에 남긴다.
            log.warning("history record failed: %s", type(e).__name__)
            self._audit(a, "report", "history_failed", type(e).__name__)


SCORE_POLICY = "심사위원 점수의 산술 평균을 소수 첫째 자리에서 반올림(0.05 이상 올림)"


def aggregate_score(scores: list[float]) -> float:
    """심사항목 점수 집계의 단일 규칙(QA M1). Python round()의 짝수 맞춤 반올림(15.25→15.2)을 쓰지 않는다."""
    mean = Decimal(str(sum(scores))) / Decimal(len(scores))
    return float(mean.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def _uniq(xs: list[str]) -> list[str]:
    seen: set[str] = set()
    return [x for x in xs if x and not (x in seen or seen.add(x))]


def _cand_to_dict(c: Candidate) -> dict:
    return {
        "source_type": c.source_type, "source_name": c.source_name, "identifier": c.identifier,
        "title": c.title, "url": c.url, "text": c.text[:4000], "published_at": c.published_at,
        "raw": {k: v for k, v in (c.raw or {}).items() if isinstance(v, (str, int, float, bool, type(None)))},
        "query": c.query,
    }


def _cand_from_dict(d: dict) -> Candidate:
    return Candidate(**d)


def _user_error(e: Exception) -> str:
    from .llm import LLMError

    if isinstance(e, ParseFailed):
        return str(e)
    if isinstance(e, LLMError):
        return "분석 모델 응답을 검증하지 못했습니다. 잠시 후 다시 시도해 주세요."
    return "검증 작업 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요."
