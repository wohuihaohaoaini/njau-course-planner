from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ProgramVersionRow
from app.db.session import get_session


router = APIRouter(prefix="/programs", tags=["programs"])
SessionDependency = Annotated[Session, Depends(get_session)]


class ProgramSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    college: str
    major: str
    entry_year: int
    revision: str


@router.get("", response_model=list[ProgramSummary])
def list_programs(session: SessionDependency) -> list[ProgramSummary]:
    rows = session.scalars(
        select(ProgramVersionRow)
        .where(
            ProgramVersionRow.status == "PUBLISHED",
            ProgramVersionRow.id != "njau-common-2024",
        )
        .order_by(
            ProgramVersionRow.entry_year.desc(),
            ProgramVersionRow.major,
        )
    )
    return [ProgramSummary.model_validate(row) for row in rows]
