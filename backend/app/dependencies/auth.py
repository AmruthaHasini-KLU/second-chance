import os
from collections.abc import Callable
from typing import Any

import httpx
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db

bearer_scheme = HTTPBearer(auto_error=False)


def _supabase_config() -> tuple[str, str]:
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    anon_key = os.getenv("SUPABASE_ANON_KEY", "")
    if not url or not anon_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.",
        )
    return url, anon_key


def supabase_auth_request(
    path: str,
    *,
    payload: dict[str, Any] | None = None,
    access_token: str | None = None,
) -> dict[str, Any]:
    url, anon_key = _supabase_config()
    headers = {"apikey": anon_key}
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"

    try:
        with httpx.Client(timeout=httpx.Timeout(8.0, connect=3.0)) as client:
            response = client.request(
                "POST" if payload is not None else "GET",
                f"{url}/auth/v1/{path.lstrip('/')}",
                headers=headers,
                json=payload,
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth is temporarily unavailable.",
        ) from exc

    if response.is_error:
        if response.status_code in (400, 401, 403):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication failed.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Auth request failed.",
        )
    if response.status_code == status.HTTP_204_NO_CONTENT:
        return {}
    try:
        return response.json()
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase Auth returned an invalid response.",
        ) from exc


def _local_user_by_email(db: Session, email: str) -> dict[str, Any]:
    result = db.execute(
        text(
            """
            SELECT u.id, u.name, u.initials, u.email, u.student_or_staff_id,
                   u.role, u.department_id, d.name AS department, u.title,
                   u.phone, u.preferred_contact, u.active
            FROM users u
            LEFT JOIN departments d ON d.id = u.department_id
            WHERE lower(u.email) = lower(:email)
            """
        ),
        {"email": email},
    ).mappings().first()
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The authenticated identity is not provisioned in SECOND CHANCE.",
        )
    user = dict(result)
    if not user["active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This SECOND CHANCE account is inactive.",
        )
    return user


def authenticate_email_password(
    db: Session,
    email: str,
    password: str,
) -> tuple[dict[str, Any], dict[str, Any]]:
    auth_result = supabase_auth_request(
        "token?grant_type=password",
        payload={"email": email, "password": password},
    )
    auth_user = auth_result.get("user") or {}
    auth_email = auth_user.get("email")
    if not isinstance(auth_email, str):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase Auth returned no verified email identity.",
        )
    local_user = _local_user_by_email(db, auth_email)
    return auth_result, local_user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    auth_user = supabase_auth_request("user", access_token=credentials.credentials)
    email = auth_user.get("email")
    if not isinstance(email, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Supabase Auth returned no user email.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = _local_user_by_email(db, email)
    user["access_token"] = credentials.credentials
    return user


def require_roles(*roles: str) -> Callable[..., dict[str, Any]]:
    def role_dependency(
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        if current_user["role"] not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your role is not permitted to perform this operation.",
            )
        return current_user

    return role_dependency
