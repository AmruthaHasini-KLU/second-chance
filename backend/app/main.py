import os

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from app.routers import (
    appointments,
    auth,
    cases,
    dashboard,
    departments,
    intelligence,
    referrals,
    support,
    tasks,
    users,
)

LOCAL_CORS_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
)


def _configured_cors_origins() -> list[str]:
    configured_origins = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "").split(",")
        if origin.strip()
    ]
    if any("*" in origin for origin in configured_origins):
        raise ValueError(
            "CORS_ORIGINS must contain explicit origins, not wildcard values."
        )
    return list(dict.fromkeys((*LOCAL_CORS_ORIGINS, *configured_origins)))


fastapi_app = FastAPI(
    title="SECOND CHANCE API",
    description="Student Support and Recovery Management System",
    version="1.1.0",
)

app = CORSMiddleware(
    app=fastapi_app,
    allow_origins=_configured_cors_origins(),
    allow_credentials=True,
    allow_methods=["OPTIONS", "GET", "POST", "PATCH", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)

app.dependency_overrides = fastapi_app.dependency_overrides

fastapi_app.include_router(auth.router)
fastapi_app.include_router(departments.router)
fastapi_app.include_router(users.router)
fastapi_app.include_router(appointments.router)
fastapi_app.include_router(cases.router)
fastapi_app.include_router(tasks.router)
fastapi_app.include_router(referrals.router)
fastapi_app.include_router(intelligence.router)
fastapi_app.include_router(support.router)
fastapi_app.include_router(dashboard.router)


@fastapi_app.get("/")
def root() -> dict[str, str]:
    return {
        "message": "Welcome to SECOND CHANCE API",
        "docs": "/docs",
        "health": "/health",
    }


@fastapi_app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@fastapi_app.get("/db-health")
def db_health(db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database health check failed.",
        ) from exc
    return {"status": "connected"}
