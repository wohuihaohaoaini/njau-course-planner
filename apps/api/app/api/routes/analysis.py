from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_session
from app.domain.contracts import AnalysisRequest, AnalysisResponse
from app.services.analyze_course_plan import analyze_course_plan


router = APIRouter(prefix="/analysis", tags=["analysis"])
SessionDependency = Annotated[Session, Depends(get_session)]


@router.post("/course-plan", response_model=AnalysisResponse)
def course_plan(
    request: AnalysisRequest,
    session: SessionDependency,
) -> AnalysisResponse:
    try:
        return analyze_course_plan(request, session)
    except KeyError as error:
        raise HTTPException(
            status_code=404,
            detail="培养方案版本不存在或尚未发布",
        ) from error
