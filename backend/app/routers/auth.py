from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import (
    authenticate_email_password,
    get_current_user,
    supabase_auth_request,
)
from app.schemas.common import AuthTokenResponse, AuthenticatedUser, LoginRequest, RefreshRequest
from app.utils.database import camel_key

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _public_user(user: dict) -> dict:
    return {camel_key(key): value for key, value in user.items() if key != "access_token"}


@router.post("/login", response_model=AuthTokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> dict:
    tokens, user = authenticate_email_password(
        db,
        payload.email.lower(),
        payload.password.get_secret_value(),
    )
    return {
        "accessToken": tokens.get("access_token"),
        "refreshToken": tokens.get("refresh_token"),
        "tokenType": tokens.get("token_type", "bearer"),
        "expiresIn": tokens.get("expires_in"),
        "user": _public_user(user),
    }


@router.post("/refresh", response_model=AuthTokenResponse)
def refresh(payload: RefreshRequest) -> dict:
    tokens = supabase_auth_request(
        "token?grant_type=refresh_token",
        payload={"refresh_token": payload.refresh_token.get_secret_value()},
    )
    return {
        "accessToken": tokens.get("access_token"),
        "refreshToken": tokens.get("refresh_token"),
        "tokenType": tokens.get("token_type", "bearer"),
        "expiresIn": tokens.get("expires_in"),
    }


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(current_user: dict = Depends(get_current_user)) -> None:
    supabase_auth_request("logout", payload={}, access_token=current_user["access_token"])


@router.get("/me", response_model=AuthenticatedUser)
def me(current_user: dict = Depends(get_current_user)) -> dict:
    return _public_user(current_user)
