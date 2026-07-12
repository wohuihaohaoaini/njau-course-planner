from typing import Literal

from fastapi import APIRouter

from app.domain.contracts import StrictModel


router = APIRouter(prefix="/health", tags=["health"])


class HealthResponse(StrictModel):
    status: Literal["ok"]


@router.get("", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok")
