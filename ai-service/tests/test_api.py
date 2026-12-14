from fastapi.testclient import TestClient

from app.main import app


def test_service_authentication_is_required(monkeypatch):
    monkeypatch.setenv("HANDOFF_AI_SERVICE_TOKEN", "test-token")
    client = TestClient(app)

    response = client.post("/ai/analyze-case", json={})

    assert response.status_code == 401


def test_analysis_endpoint_returns_validated_findings(monkeypatch, base_request):
    monkeypatch.setenv("HANDOFF_AI_SERVICE_TOKEN", "test-token")
    client = TestClient(app)

    response = client.post(
        "/ai/analyze-case",
        headers={"Authorization": "Bearer test-token"},
        json=base_request.model_dump(mode="json", by_alias=True),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["caseId"] == "CASE-DEMO-1"
    assert body["analysisId"] == str(base_request.analysis_id)
    assert body["engineVersion"] == "handoff-rules-1.0.0"
    assert {finding["code"] for finding in body["findings"]} >= {
        "UNACKNOWLEDGED_HANDOFF",
        "BLOCKED_DEPENDENCY",
        "DOWNSTREAM_IMPACT",
    }


def test_invalid_request_is_rejected(monkeypatch):
    monkeypatch.setenv("HANDOFF_AI_SERVICE_TOKEN", "test-token")
    client = TestClient(app)

    response = client.post(
        "/ai/analyze-case",
        headers={"Authorization": "Bearer test-token"},
        json={"case": {"id": "CASE-1"}},
    )

    assert response.status_code == 422
