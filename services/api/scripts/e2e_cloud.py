"""배포 환경 E2E: Identity Platform 테스트 계정 → signed URL 업로드 → 검증 요청 → 폴링 → 리포트.

사용: python scripts/e2e_cloud.py <API_URL> <FIREBASE_WEB_API_KEY> [contest_file]
"""

from __future__ import annotations

import sys
import time
import uuid
from pathlib import Path

import httpx

api, key = sys.argv[1].rstrip("/"), sys.argv[2]
contest_path = Path(sys.argv[3]) if len(sys.argv) > 3 else None

email = f"e2e-{uuid.uuid4().hex[:8]}@example.com"
r = httpx.post(f"https://identitytoolkit.googleapis.com/v1/accounts:signUp?key={key}",
               json={"email": email, "password": uuid.uuid4().hex, "returnSecureToken": True})
r.raise_for_status()
H = {"Authorization": f"Bearer {r.json()['idToken']}"}
c = httpx.Client(timeout=60)

assert c.get(f"{api}/v1/assessments").status_code == 401, "unauthenticated must be rejected"

contest = {}
if sys.argv[3:] and sys.argv[3].startswith("http"):
    # 공모전 사이트 URL: 서버가 사이트를 분석해 요강을 찾는다.
    contest = {"url": sys.argv[3]}
    contest_path = None
if contest_path:
    data = contest_path.read_bytes()
    s = c.post(f"{api}/v1/uploads:sign", headers=H,
               json={"filename": contest_path.name, "size": len(data), "purpose": "contest"}).json()
    put = c.put(s["upload_url"], headers=s["headers"], content=data)
    print("upload", put.status_code)
    put.raise_for_status()
    contest = {"file": s["object_uri"]}

body = {
    "idea": {
        "title": "시각장애인용 AI 카메라 스마트 지팡이",
        "description": "시각장애인은 흰지팡이만으로는 머리 높이의 장애물이나 움직이는 자전거를 인지하기 어렵다. "
        "지팡이 손잡이에 소형 카메라와 온디바이스 객체 인식 모델을 넣어 전방 장애물의 종류와 거리를 판단하고, "
        "방향별 진동 패턴으로 알려준다. 기존 초음파 지팡이는 거리만 알려주지만 우리는 사물 종류까지 구분한다.",
        "team_context": "학부생 4명(임베디드 2, AI 1, 디자인 1), 개발 기간 4개월, 예산 300만원",
    },
    "contest": contest,
    "analysis_scope": ["patent", "paper", "market", "contest_archive"],
}
a = c.post(f"{api}/v1/assessments", headers=H, json=body)
print("create", a.status_code)
a.raise_for_status()
aid = a.json()["assessment_id"]
t0 = time.time()
last = None
while True:
    cur = c.get(f"{api}/v1/assessments/{aid}", headers=H).json()
    running = [s["key"] for s in cur["stages"] if s["status"] == "running"]
    if (cur["status"], running) != last:
        print(f"{int(time.time() - t0):4d}s", cur["status"], running)
        last = (cur["status"], running)
    if cur["status"] not in ("queued", "running"):
        break
    if time.time() - t0 > 2400:
        raise SystemExit("timeout")
    time.sleep(10)

print("error:", cur.get("error"))
for cov in cur["coverage"]:
    print("cov", cov["source_name"], cov["status"], cov["result_count"], (cov.get("error") or "")[:100])
ev = cur["evidence"]
print("evidence", len(ev), {k: sum(e["verification_status"] == k for e in ev) for k in ("verified", "failed", "unavailable")})
for e in ev:
    print("  ev", e["source_type"], e["verification_status"], e["relevance"], e["title"][:50], e["url"][:80], e["verification_failures"])
for j in cur["judgments"]:
    print("J", j["axis"], j["label"], j["evaluator_labels"])
spec = cur.get("rubric_spec") or {}
print("rubric", spec.get("contest_title"), "weights", spec.get("has_official_weights"), "quotes_verified", spec.get("quotes_verified_against_original"))
for s in spec.get("sources", []):
    print("  source", s["kind"], s["status"], s["title"][:40], s["url"][:90], s["note"][:80])
panel = {j["judge_id"]: j for j in cur.get("judge_panel", [])}
for rr in cur["rubric_evaluation"]:
    print("R", rr["criterion"], rr["weight"], rr["score"], rr["label"])
    for rv in rr.get("reviews", []):
        j = panel.get(rv["judge_id"], {})
        print("   ", rv["seat"], j.get("name", "")[:40], "|", j.get("expertise", "")[:40], "|", rv["score"], rv["label"], "|", rv["rationale"][:80])
print("disagreement", cur["disagreement"])
for i in cur["improvements"]:
    print("I", i["priority"], i["target"], "|", i["gap"][:90])
print("audit", [(x["stage"], x["event"]) for x in cur["audit"]][-6:])
rep = c.get(f"{api}/v1/assessments/{aid}/report.md", headers=H)
print("report", rep.status_code, len(rep.text))
print("id", aid)
