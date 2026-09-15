"""데모 계정에 테스트 데이터를 만든다(실제 배포 API 호출).

사용: python scripts/seed_demo.py <API_URL> <FIREBASE_WEB_API_KEY> <email> <password> <out.json>

만드는 데이터
1. 스마트 지팡이 v1 — 배점 있는 요강 HWPX 업로드(40/20/20/20: 40점 항목 심사위원 3명)
2. 스마트 지팡이 v2 — v1을 보완한 새 버전(버전 비교)
3. 캠퍼스 분실물 매칭 — 실제 공모전 사이트 URL 분석(배점 없는 요강)
4. 반려식물 관리 IoT — 공모전 없이 유사 사례만
완료 후 검증별 호출량(usage)을 out.json에 저장해 비용 산정에 쓴다.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import httpx

API, KEY, EMAIL, PASSWORD, OUT = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3], sys.argv[4], Path(sys.argv[5])
IDT = "https://identitytoolkit.googleapis.com/v1/accounts"
HERE = Path(__file__).parent


def token() -> str:
    r = httpx.post(f"{IDT}:signInWithPassword?key={KEY}", json={"email": EMAIL, "password": PASSWORD, "returnSecureToken": True})
    if r.status_code != 200:
        r = httpx.post(f"{IDT}:signUp?key={KEY}", json={"email": EMAIL, "password": PASSWORD, "returnSecureToken": True})
    r.raise_for_status()
    return r.json()["idToken"]


c = httpx.Client(timeout=60)


def headers() -> dict:
    return {"Authorization": f"Bearer {token()}"}


def upload(path: Path) -> str:
    data = path.read_bytes()
    s = c.post(f"{API}/v1/uploads:sign", headers=headers(), json={"filename": path.name, "size": len(data), "purpose": "contest"})
    s.raise_for_status()
    s = s.json()
    c.put(s["upload_url"], headers=s["headers"], content=data).raise_for_status()
    return s["object_uri"]


def create(body: dict) -> str:
    r = c.post(f"{API}/v1/assessments", headers=headers(), json=body)
    r.raise_for_status()
    return r.json()["assessment_id"]


def wait(ids: list[str], limit_s: int = 2700) -> dict[str, dict]:
    t0, done, last = time.time(), {}, {}
    while len(done) < len(ids) and time.time() - t0 < limit_s:
        h = headers()
        for aid in ids:
            if aid in done:
                continue
            a = c.get(f"{API}/v1/assessments/{aid}", headers=h).json()
            running = [s["key"] for s in a["stages"] if s["status"] == "running"]
            state = (a["status"], tuple(running))
            if last.get(aid) != state:
                print(f"{int(time.time() - t0):4d}s {a['request']['idea']['title'][:18]} v{a['version']} {a['status']} {running}", flush=True)
                last[aid] = state
            if a["status"] not in ("queued", "running"):
                done[aid] = a
        time.sleep(15)
    return done


CANE = {
    "title": "시각장애인용 AI 카메라 스마트 지팡이",
    "description": "시각장애인은 흰지팡이만으로는 머리 높이의 장애물이나 움직이는 자전거를 인지하기 어렵다. "
    "지팡이 손잡이에 소형 카메라와 온디바이스 객체 인식 모델을 넣어 전방 장애물의 종류와 거리를 판단하고, "
    "방향별 진동 패턴으로 알려준다. 기존 초음파 지팡이는 거리만 알려주지만 우리는 사물 종류까지 구분한다.",
    "team_context": "학부생 4명(임베디드 2, AI 1, 디자인 1), 개발 기간 4개월, 예산 300만원",
}
CANE_V2 = {
    **CANE,
    "description": CANE["description"]
    + " 보완: 시각장애인 보행 사고 설문(시각장애인연합회 회원 52명, 71%가 머리 높이 장애물 충돌 경험)을 근거로 수요를 제시하고, "
    "기존 스마트 지팡이 제품과 달리 자전거·킥보드 같은 이동 장애물의 접근 방향을 좌·우·정면 3단계 진동으로 구분한다. "
    "YOLO 경량 모델을 Raspberry Pi Zero 2 W에서 초당 8프레임으로 동작시킨 시제품 측정값을 첨부한다.",
    "team_context": CANE["team_context"] + ", 시각장애인 보행 지도사 1명 자문, 시제품 1차 제작 완료",
}
LOST = {
    "title": "캠퍼스 분실물 AI 사진 매칭 서비스",
    "description": "대학생들은 캠퍼스에서 물건을 잃어버려도 학과 사무실·도서관·학생회 등 여러 곳에 흩어진 분실물 정보를 일일이 확인해야 한다. "
    "습득자가 사진을 올리면 이미지 임베딩으로 분실 신고와 자동 매칭해 알림을 보내고, 건물 단위 위치 정보로 후보를 좁힌다. "
    "기존 게시판과 달리 검색 없이 자동 매칭된다.",
    "team_context": "3인 팀, 8주, 예산 50만원",
}
PLANT = {
    "title": "1인 가구 반려식물 자동 관리 IoT 화분",
    "description": "1인 가구는 출장·야근으로 반려식물 물주기를 놓쳐 식물을 자주 죽인다. 화분에 토양 수분·조도 센서와 소형 펌프를 넣고, "
    "식물 종류별 생육 데이터로 급수 시점을 자동 판단한다. 기존 자동 급수기와 달리 스마트폰 사진으로 잎 상태를 분석해 과습·병해 징후를 알려준다.",
}

if __name__ == "__main__":
    scope = ["patent", "paper", "market", "contest_archive"]
    contest_uri = upload(HERE / "demo" / "contest_ai_social.hwpx")
    first = [
        create({"idea": CANE, "contest": {"file": contest_uri}, "analysis_scope": scope}),
        create({"idea": LOST, "contest": {"url": "https://www.motir.go.kr/kor/article/ATCLc01b2801b/71251/view"}, "analysis_scope": scope}),
    ]
    results = wait(first)
    cane_v1 = first[0]
    second = [
        create({"idea": CANE_V2, "contest": {"file": contest_uri}, "analysis_scope": scope, "parent_assessment_id": cane_v1}),
        create({"idea": PLANT, "analysis_scope": ["patent", "paper", "market"]}),
    ]
    results.update(wait(second))

    summary = []
    for aid, a in results.items():
        stages = {s["key"]: (s["started_at"], s["finished_at"]) for s in a["stages"]}
        summary.append({
            "assessment_id": aid, "title": a["request"]["idea"]["title"], "version": a["version"], "status": a["status"],
            "error": a.get("error"), "created_at": a["created_at"], "updated_at": a["updated_at"],
            "criteria": [(r["criterion"], r["weight"], r.get("panel_size"), r["score"], r["label"]) for r in a["rubric_evaluation"]],
            "judges": len(a.get("judge_panel", [])), "evidence": len(a["evidence"]),
            "reconcile_rounds": a["disagreement"]["rounds"], "usage": a.get("usage"), "stages": stages,
        })
        print(json.dumps(summary[-1], ensure_ascii=False)[:1500], flush=True)
    OUT.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print("saved", OUT)
