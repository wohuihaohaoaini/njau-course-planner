import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api.routes.health import HealthResponse
from app.main import app


def test_health_returns_ok() -> None:
    response = TestClient(app).get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("field", ["grade", "score", "gpa", "rank"])
def test_health_response_forbids_extra_fields(field: str) -> None:
    with pytest.raises(ValidationError, match="Extra inputs are not permitted"):
        HealthResponse.model_validate({"status": "ok", field: "unexpected"})
