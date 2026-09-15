"""사용자 인증 (§9.2 Firebase Authentication).

tenant_id는 개인 사용자의 경우 Firebase uid, 기관 계정은 custom claim `tenant_id`를 사용한다.
"""

from __future__ import annotations

from dataclasses import dataclass

from fastapi import Depends, Header, HTTPException, status

from .config import Settings, get_settings


@dataclass(frozen=True)
class Principal:
    uid: str
    tenant_id: str
    email: str | None = None
    email_verified: bool = True


_firebase_app = None


def _firebase(settings: Settings):
    global _firebase_app
    if _firebase_app is None:
        import firebase_admin

        _firebase_app = firebase_admin.initialize_app(
            options={"projectId": settings.gcp_project} if settings.gcp_project else None
        )
    return _firebase_app


def get_principal(
    authorization: str | None = Header(default=None),
    x_dev_user: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> Principal:
    if settings.auth_mode == "dev":
        uid = (x_dev_user or "dev-user").strip()[:64] or "dev-user"
        return Principal(uid=uid, tenant_id=uid)

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "인증이 필요합니다.")
    token = authorization.split(" ", 1)[1]
    try:
        from firebase_admin import auth as fb_auth

        claims = fb_auth.verify_id_token(token, app=_firebase(settings))
    except Exception:
        # 토큰 값은 로그에 남기지 않는다(§10.2).
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "유효하지 않은 인증 토큰입니다.")
    uid = claims["uid"]
    return Principal(
        uid=uid, tenant_id=str(claims.get("tenant_id") or uid), email=claims.get("email"),
        email_verified=bool(claims.get("email_verified")),
    )


def require_verified(p: Principal = Depends(get_principal), settings: Settings = Depends(get_settings)) -> Principal:
    """미공개 아이디어를 업로드·검증하기 전에 이메일 인증을 요구한다(QA M6)."""
    if settings.require_verified_email and not p.email_verified:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "이메일 인증 후 이용할 수 있습니다. 받은편지함의 인증 메일을 확인해 주세요.")
    return p
