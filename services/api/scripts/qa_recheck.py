"""QA 재현 검증을 같은 입력으로 새 버전을 만들어 다시 실행하고, 수정 효과를 비교한다.

사용: python scripts/qa_recheck.py <API_URL> <FIREBASE_WEB_API_KEY> <email> <password> <parent_id>...
"""

from __future__ import annotations

import json
import sys
import time

import httpx

API, KEY, EMAIL, PASSWORD = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3], sys.argv[4]
PARENTS = sys.argv[5:]
c = httpx.Client(timeout=60)


def headers() -> dict:
    r = httpx.post(f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={KEY}",
                   json={"email": EMAIL, "password": PASSWORD, "returnSecureToken": True})
    r.raise_for_status()
    return {"Authorization": f"Bearer {r.json()['idToken']}"}


def summarize(a: dict) -> dict:
    ev = a["evidence"]
    by_type: dict[str, int] = {}
    for e in ev:
        by_type[e["source_type"]] = by_type.get(e["source_type"], 0) + 1
    urls = [e["url"] for e in ev if e["verification_status"] != "failed"]
    dup_failed = sum(any("중복" in f for f in e["verification_failures"]) for e in ev)
    quote_failed = sum(any("인용 구간" in f for f in e["verification_failures"]) for e in ev)
    no_date = sum(1 for e in ev if not e["published_at"])
    j = {x["axis"]: (x["label"], x["rationale"][:160]) for x in a["judgments"]}
    return {
        "version": a["version"], "status": a["status"], "evidence": len(ev), "by_type": by_type,
        "contest_evidence": [(e["title"][:40], e["url"][:70], e.get("classification_note", "")) for e in ev if e["source_type"] == "contest"],
        "reclassified": [(e["title"][:30], e["source_name"], e["source_type"], e.get("classification_note", "")) for e in ev if e.get("classification_note")][:8],
        "duplicate_urls_among_accepted": len(urls) - len(set(urls)), "dup_failed": dup_failed,
        "quote_failed": quote_failed, "no_published_date": no_date,
        "user_evidence": (a.get("idea_spec") or {}).get("user_evidence"),
        "demand_evidence": j.get("demand_evidence"), "contest_overlap": j.get("contest_overlap"),
        "rubric": [(r["criterion"], r["score"], r["label"], r.get("evaluator_scores")) for r in a["rubric_evaluation"]],
        "notes": a["uncertainty_notes"],
    }


h = headers()
created = []
for pid in PARENTS:
    parent = c.get(f"{API}/v1/assessments/{pid}", headers=h).json()
    body = {**parent["request"], "parent_assessment_id": pid}
    r = c.post(f"{API}/v1/assessments", headers=h, json=body)
    r.raise_for_status()
    created.append((pid, r.json()["assessment_id"]))
    print("created", r.json()["assessment_id"], "from", pid, flush=True)

t0 = time.time()
pending = {new for _, new in created}
while pending and time.time() - t0 < 2700:
    time.sleep(20)
    h = headers()
    for new in list(pending):
        a = c.get(f"{API}/v1/assessments/{new}", headers=h).json()
        if a["status"] not in ("queued", "running"):
            pending.discard(new)
            print(f"{int(time.time() - t0)}s done {new} {a['status']}", flush=True)

h = headers()
for pid, new in created:
    before = summarize(c.get(f"{API}/v1/assessments/{pid}", headers=h).json())
    after = summarize(c.get(f"{API}/v1/assessments/{new}", headers=h).json())
    print("=" * 30, pid, "→", new)
    print("BEFORE", json.dumps(before, ensure_ascii=False, indent=1))
    print("AFTER ", json.dumps(after, ensure_ascii=False, indent=1), flush=True)
