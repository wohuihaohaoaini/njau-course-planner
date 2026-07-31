from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


def admin_client(key: str | None = "test-admin-key") -> TestClient:
    return TestClient(
        create_app(
            Settings(
                admin_api_key=key,
                database_url="postgresql+psycopg://unused:unused@localhost/unused",
            )
        )
    )


def test_admin_session_requires_configured_bearer_key() -> None:
    client = admin_client()

    missing = client.post("/api/v1/admin/session/verify")
    invalid = client.post(
        "/api/v1/admin/session/verify",
        headers={"authorization": "Bearer wrong"},
    )
    valid = client.post(
        "/api/v1/admin/session/verify",
        headers={"authorization": "Bearer test-admin-key"},
    )

    assert missing.status_code == 401
    assert invalid.status_code == 403
    assert valid.status_code == 200
    assert valid.json() == {"authenticated": True}


def test_admin_session_is_disabled_without_server_configuration() -> None:
    response = admin_client(None).post(
        "/api/v1/admin/session/verify",
        headers={"authorization": "Bearer any-value"},
    )

    assert response.status_code == 503
    assert response.json() == {"detail": "管理员后台尚未配置"}
