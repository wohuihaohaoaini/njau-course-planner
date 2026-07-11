from sqlalchemy.orm import Session

from app.domain.contracts import AnalysisRequest, AnalysisResponse
from app.domain.rule_engine import analyze_progress
from app.repositories.public_rules import PublicRuleRepository


def analyze_course_plan(
    request: AnalysisRequest,
    session: Session,
) -> AnalysisResponse:
    rules = PublicRuleRepository(session).get_rule_set(request.program_version_id)
    return analyze_progress(request, rules)
