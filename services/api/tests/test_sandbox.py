from __future__ import annotations

from brainpartner import sandbox
from brainpartner.models import Assessment, AssessmentCreate, Evidence, IdeaSpec
from brainpartner.sandbox import BlockState, SandboxRequest
from brainpartner.store import FileStore

# 단어마다 축 하나를 쓰는 결정적 임베딩: 블록과 근거가 어떤 단어를 공유하는지가 곧 유사도다.
VOCAB = ["카메라", "시각장애인", "고령자", "진동", "지팡이", "장애물", "보행", "음성"]


class KeywordLLM:
    def __init__(self):
        self.embedded: list[str] = []

    def embed(self, texts):
        self.embedded += texts
        out = []
        for t in texts:
            v = [1.0 if w in t else 0.0 for w in VOCAB] + [0.3]  # 공통 성분: 영벡터 방지
            out.append(v)
        return out


def make_assessment() -> Assessment:
    req = AssessmentCreate.model_validate({"idea": {"title": "스마트 지팡이", "description": "시각장애인 보행 보조 지팡이 아이디어 설명입니다."}})
    a = Assessment(tenant_id="t1", request=req)
    a.idea_spec = IdeaSpec(
        problem="시각장애인은 보행 중 장애물을 인지하기 어렵다",
        mechanism="전방 장애물을 인식해 진동으로 알린다",
        technology=["카메라", "진동 모터"],
        users=["시각장애인"],
        claims=["사물 종류까지 구분"],
    )
    ev = lambda eid, title: Evidence(evidence_id=eid, source_type="patent", source_name="kipris",
                                     source_identifier=eid, title=title, url=f"https://example.com/{eid}")
    a.evidence = [
        ev("cam1", "카메라 영상 분석 장치"),
        ev("cam2", "카메라 촬영 모듈"),
        ev("blind", "시각장애인 보행 지팡이 장애물 진동"),
        ev("vib", "진동 알림 지팡이"),
    ]
    return a


def run(a, art, llm, blocks=()):
    return sandbox.evaluate(a, art, SandboxRequest(blocks=list(blocks)), llm, "kw")


def test_baseline_everything_overlaps_and_toggle_drops_camera_only_cases():
    a, llm = make_assessment(), KeywordLLM()
    art, ev_vecs = sandbox.build_artifact(a, llm, "kw")
    assert set(ev_vecs) == {"cam1", "cam2", "blind", "vib"}

    base = run(a, art, llm)
    assert base.count == base.baseline_count == 4
    cam = next(b for b in base.blocks if b.text == "카메라")
    by_id = {it.evidence_id: it for it in base.items}
    # 카메라 특허가 겹친 이유는 대부분 '카메라' 블록이다
    assert by_id["cam1"].baseline_contributions[0].block_id == cam.id
    assert by_id["cam1"].baseline_contributions[0].share >= 0.8

    off = run(a, art, llm, [BlockState(id=cam.id, enabled=False)])
    got = {it.evidence_id: it.overlapping for it in off.items}
    assert got == {"cam1": False, "cam2": False, "blind": True, "vib": True}
    assert off.count == 2 and off.baseline_count == 4
    assert off.counts_by_type["patent"] == [2, 4]
    # 토글만으로는 새 임베딩이 없다(검색·임베딩 호출 0)
    assert off.embedded_texts == 0


def test_editing_user_block_embeds_only_changed_text():
    a, llm = make_assessment(), KeywordLLM()
    art, _ = sandbox.build_artifact(a, llm, "kw")
    before = len(llm.embedded)
    users = next(b for b in run(a, art, llm).blocks if b.axis == "users")
    res = run(a, art, llm, [BlockState(id=users.id, text="고령자")])
    assert llm.embedded[before:] == ["고령자"]
    assert res.embedded_texts == 1
    blk = next(b for b in res.blocks if b.id == users.id)
    assert blk.edited and blk.text == "고령자" and blk.original_text == "시각장애인"
    # 같은 문구는 캐시에서 재사용
    run(a, art, llm, [BlockState(id=users.id, text="고령자")])
    assert len(llm.embedded) == before + 1


def test_all_blocks_off_means_no_overlap():
    a, llm = make_assessment(), KeywordLLM()
    art, _ = sandbox.build_artifact(a, llm, "kw")
    blocks = run(a, art, llm).blocks
    res = run(a, art, llm, [BlockState(id=b.id, enabled=False) for b in blocks])
    assert res.count == 0 and all(not it.contributions for it in res.items)


def test_too_many_edits_rejected():
    a, llm = make_assessment(), KeywordLLM()
    a.idea_spec.technology = [f"기술{i}" for i in range(15)]
    art, _ = sandbox.build_artifact(a, llm, "kw")
    blocks = [b for b in run(a, art, llm).blocks if b.axis == "technology"]
    try:
        run(a, art, llm, [BlockState(id=b.id, text=b.text + " 변경") for b in blocks])
    except ValueError:
        return
    raise AssertionError("expected ValueError")


def test_pack_roundtrip_and_artifact_reuse(tmp_path):
    v = [0.125, -0.5, 0.333]
    assert all(abs(x - y) < 1e-3 for x, y in zip(sandbox.unpack(sandbox.pack(v)), v))
    a, llm = make_assessment(), KeywordLLM()
    store = FileStore(str(tmp_path))
    store.create(a)
    sandbox.load_or_prepare(a, store, llm, "kw")
    n = len(llm.embedded)
    sandbox.load_or_prepare(a, store, llm, "kw")
    assert len(llm.embedded) == n  # 저장된 벡터를 재사용
    sandbox.load_or_prepare(a, store, llm, "other-model")
    assert len(llm.embedded) > n  # 모델이 바뀌면 다시 계산


def test_user_added_block_counts_only_when_attached():
    a, llm = make_assessment(), KeywordLLM()
    art, _ = sandbox.build_artifact(a, llm, "kw")
    cam = next(b for b in run(a, art, llm).blocks if b.text == "카메라")
    off = [BlockState(id=cam.id, enabled=False)]
    # 카메라를 빼고 같은 뜻의 조각을 새로 붙이면 카메라 특허가 다시 겹친다
    res = run(a, art, llm, off + [BlockState(id="user:1", text="카메라 모듈", axis="technology")])
    got = {it.evidence_id: it.overlapping for it in res.items}
    assert got["cam1"] and got["cam2"]
    added = next(b for b in res.blocks if b.id == "user:1")
    assert added.added and added.enabled and added.axis == "technology"
    assert any(c.block_id == "user:1" for c in next(it for it in res.items if it.evidence_id == "cam1").contributions)
    # 꾸러미에 둔(꺼진) 조각은 계산에 들어가지 않는다
    res2 = run(a, art, llm, off + [BlockState(id="user:1", text="카메라 모듈", enabled=False)])
    assert not {it.evidence_id: it.overlapping for it in res2.items}["cam1"]


def test_unknown_ids_without_prefix_are_ignored():
    a, llm = make_assessment(), KeywordLLM()
    art, _ = sandbox.build_artifact(a, llm, "kw")
    res = run(a, art, llm, [BlockState(id="hack", text="카메라")])
    assert all(b.id != "hack" for b in res.blocks)
