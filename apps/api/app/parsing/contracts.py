from decimal import Decimal
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)


class DocumentKind(StrEnum):
    CURRICULUM = "CURRICULUM"
    PUBLIC_OFFERINGS = "PUBLIC_OFFERINGS"
    FRESHMAN_HANDBOOK = "FRESHMAN_HANDBOOK"
    UNKNOWN = "UNKNOWN"


class DocumentFormat(StrEnum):
    DOCX = "DOCX"
    XLSX = "XLSX"
    XLS = "XLS"
    PDF = "PDF"
    UNKNOWN = "UNKNOWN"


class CandidateConfidence(StrEnum):
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"


class CreditValue(StrictModel):
    value: Decimal = Field(ge=0)
    counted: bool
    original: str = Field(min_length=1)


class SourceEvidence(StrictModel):
    file_name: str = Field(min_length=1)
    table_index: int | None = Field(default=None, ge=0)
    row_number: int | None = Field(default=None, ge=0)
    page_number: int | None = Field(default=None, ge=0)
    sheet_name: str | None = Field(default=None, min_length=1)
    section_path: list[str] = Field(default_factory=list)
    original_text_sha256: str = Field(min_length=1)


class ParsedCourseCandidate(StrictModel):
    course_code: str | None = Field(default=None, min_length=1)
    course_name: str = Field(min_length=1)
    credit: CreditValue
    confidence: CandidateConfidence
    evidence: SourceEvidence


class ParsedOfferingCandidate(StrictModel):
    course_code: str | None = Field(default=None, min_length=1)
    course_name: str = Field(min_length=1)
    credit: CreditValue
    confidence: CandidateConfidence
    evidence: SourceEvidence


class ParsedRequirementCandidate(StrictModel):
    requirement_name: str = Field(min_length=1)
    required_credit: CreditValue
    confidence: CandidateConfidence
    evidence: SourceEvidence


class ParseWarning(StrictModel):
    code: str = Field(min_length=1)
    message: str = Field(min_length=1)
    evidence: SourceEvidence | None = None


class DocumentParseResult(StrictModel):
    detected_kind: DocumentKind
    detected_format: DocumentFormat
    source_sha256: str = Field(min_length=1)
    course_candidates: list[ParsedCourseCandidate] = Field(default_factory=list)
    offering_candidates: list[ParsedOfferingCandidate] = Field(default_factory=list)
    requirement_candidates: list[ParsedRequirementCandidate] = Field(
        default_factory=list
    )
    warnings: list[ParseWarning] = Field(default_factory=list)
