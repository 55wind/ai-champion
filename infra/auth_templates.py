"""Identity Platform 이메일 템플릿(브랜드 발신 이름·한국어 본문·로고)과 비밀번호 정책 설정.

사용: python infra/auth_templates.py <PROJECT_ID> [--site https://...]

제약 (2026-09-16 확인)
- 제목(subject)은 Google 기본 SMTP에서 API로 바꿀 수 없다(EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED).
- 비밀번호 재설정 메일 본문도 바꿀 수 없다(피싱 방지). 발신 이름만 바꾼다.
- 템플릿 여러 개를 한 요청에 묶으면 거부되므로 템플릿별로 나눠 보낸다.
"""

from __future__ import annotations

import json
import subprocess
import sys
import urllib.request

BRAND = "브레인파트너"
TAGLINE = "근거 기반 아이디어 판단 및 공모전 사전평가"
API = "https://identitytoolkit.googleapis.com/admin/v2/projects"


def body_html(site: str, heading: str, message: str, button: str, footnote: str) -> str:
    return f"""<div style="margin:0;padding:24px 0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px;">
    <div style="margin-bottom:24px;">
      <img src="{site}/logo-email.png" width="36" height="36" alt="{BRAND}" style="vertical-align:middle;border-radius:9px;">
      <span style="font-size:18px;font-weight:700;color:#18181b;vertical-align:middle;padding-left:8px;">{BRAND}</span>
    </div>
    <h1 style="font-size:20px;font-weight:700;color:#18181b;margin:0 0 12px;">{heading}</h1>
    <p style="font-size:14px;line-height:22px;color:#52525b;margin:0 0 24px;">{message}</p>
    <p style="margin:0 0 24px;">
      <a href="%LINK%" style="display:inline-block;background:#F97316;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:10px;">{button}</a>
    </p>
    <p style="font-size:12px;line-height:20px;color:#71717a;margin:0 0 8px;">버튼이 열리지 않으면 아래 주소를 브라우저에 붙여 넣어 주세요.</p>
    <p style="font-size:12px;line-height:20px;color:#71717a;word-break:break-all;margin:0 0 24px;"><a href="%LINK%" style="color:#F97316;">%LINK%</a></p>
    <p style="font-size:12px;line-height:20px;color:#a1a1aa;margin:0 0 4px;">계정: %EMAIL%</p>
    <p style="font-size:12px;line-height:20px;color:#a1a1aa;margin:0;">{footnote}</p>
    <p style="font-size:12px;line-height:20px;color:#a1a1aa;margin:16px 0 0;">{BRAND} · {TAGLINE}</p>
  </div>
</div>"""


def token() -> str:
    return subprocess.run(
        ["gcloud", "auth", "print-access-token"], capture_output=True, text=True, check=True, shell=True
    ).stdout.strip()


def call(method: str, url: str, access_token: str, project: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": f"Bearer {access_token}",
        "x-goog-user-project": project,
        "Content-Type": "application/json; charset=utf-8",
    })
    with urllib.request.urlopen(req) as res:
        return json.loads(res.read().decode("utf-8"))


def ensure_brand(project: str, access: str, support_email: str) -> None:
    """메일 제목·본문의 %APP_NAME%은 OAuth 동의 화면의 앱 이름을 쓴다.

    설정하지 않으면 프로젝트 ID가 그대로 노출된다(예: "Reset your password for project-997c...").
    """
    brands = call("GET", f"https://iap.googleapis.com/v1/projects/{project}/brands", access, project).get("brands", [])
    if brands:
        print(f"brand: {brands[0].get('applicationTitle')} (이미 설정됨 — 변경은 콘솔에서)")
        return
    brand = call("POST", f"https://iap.googleapis.com/v1/projects/{project}/brands", access, project,
                 {"supportEmail": support_email, "applicationTitle": BRAND})
    print("brand created:", brand.get("applicationTitle"))


def main() -> None:
    project = sys.argv[1]
    site = next((a.split("=", 1)[1] for a in sys.argv[2:] if a.startswith("--site=")), f"https://{project}.web.app")
    access = token()
    base = f"{API}/{project}/config"
    support = next((a.split("=", 1)[1] for a in sys.argv[2:] if a.startswith("--support-email=")), "pioneerpgw@gmail.com")
    ensure_brand(project, access, support)

    templates = {
        "verifyEmailTemplate": (
            body_html(site, "이메일 주소를 확인해 주세요",
                      f"아래 버튼을 누르면 이메일 인증이 끝나고 {BRAND}로 돌아옵니다. 인증을 마치면 아이디어 파일 업로드와 검증 요청을 할 수 있어요.",
                      "이메일 인증하기",
                      "본인이 요청하지 않았다면 이 메일을 무시하세요."),
            True,
        ),
        "changeEmailTemplate": (
            body_html(site, "로그인 이메일이 변경되었습니다",
                      f"{BRAND} 로그인 이메일이 %NEW_EMAIL% 로 변경되었습니다. 본인이 변경하지 않았다면 아래 버튼으로 되돌릴 수 있어요.",
                      "변경 취소하기",
                      "본인이 변경했다면 이 메일을 무시하세요."),
            True,
        ),
        # 본문 수정 불가 — 발신 이름만 적용
        "resetPasswordTemplate": (None, False),
    }

    for name, (html, can_edit_body) in templates.items():
        template: dict = {"senderLocalPart": "noreply", "senderDisplayName": BRAND, "replyTo": "noreply"}
        fields = ["senderDisplayName", "senderLocalPart", "replyTo"]
        if can_edit_body and html:
            template.update({"body": html, "bodyFormat": "HTML"})
            fields += ["body", "bodyFormat"]
        mask = ",".join(f"notification.sendEmail.{name}.{f}" for f in fields)
        call("PATCH", f"{base}?updateMask={mask}", access, project, {"notification": {"sendEmail": {name: template}}})
        print(f"applied {name}: {', '.join(fields)}")

    call("PATCH", f"{base}?updateMask=passwordPolicyConfig", access, project, {"passwordPolicyConfig": {
        # 웹 web/src/lib/password.ts 규칙과 같게 유지한다.
        "passwordPolicyEnforcementState": "ENFORCE",
        "forceUpgradeOnSignin": False,
        "passwordPolicyVersions": [{"customStrengthOptions": {
            "minPasswordLength": 8, "maxPasswordLength": 128,
            "containsUppercaseCharacter": True, "containsLowercaseCharacter": True,
            "containsNonAlphanumericCharacter": True,
        }}],
    }})
    print("applied passwordPolicyConfig")

    cfg = call("GET", base, access, project)
    send = cfg["notification"]["sendEmail"]
    for name in templates:
        t = send[name]
        print(f"{name} | 발신이름={t.get('senderDisplayName')} | 제목(고정)={t['subject']} | 로고={'logo-email.png' in t.get('body', '')}")
    print("비밀번호 정책:", json.dumps(cfg["passwordPolicyConfig"]["passwordPolicyVersions"][0]["customStrengthOptions"], ensure_ascii=False))


if __name__ == "__main__":
    main()
