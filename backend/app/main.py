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
    referrals,
    support,
    tasks,
    users,
)

app = FastAPI(
    title="SECOND CHANCE API",
    description="Student Support and Recovery Management System",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(departments.router)
app.include_router(users.router)
app.include_router(appointments.router)
app.include_router(cases.router)
app.include_router(tasks.router)
app.include_router(referrals.router)
app.include_router(support.router)
app.include_router(dashboard.router)


@app.get("/")
def root() -> dict[str, str]:
    return {
        "message": "Welcome to SECOND CHANCE API",
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/db-health")
def db_health(db: Session = Depends(get_db)) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database health check failed.",
        ) from exc
    return {"status": "connected"}
