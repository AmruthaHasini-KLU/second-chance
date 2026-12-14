import os
import secrets

from fastapi import Depends, FastAPI, Header, HTTPException, status
from dotenv import load_dotenv

from app.engine import analyze_case
from app.schemas import AnalysisRequest, AnalysisResponse

load_dotenv()

app = FastAPI(title="SECOND CHANCE Handoff Intelligence", version="1.0.0")


def require_service_token(authorization: str | None = Header(default=None)) -> None:
    expected = os.getenv("HANDOFF_AI_SERVICE_TOKEN", "")
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service authentication is not configured.",
        )
    scheme, _, supplied = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not secrets.compare_digest(supplied, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Service authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post(
    "/ai/analyze-case",
    response_model=AnalysisResponse,
    dependencies=[Depends(require_service_token)],
)
def analyze_case_route(request: AnalysisRequest) -> AnalysisResponse:
    return analyze_case(request)
