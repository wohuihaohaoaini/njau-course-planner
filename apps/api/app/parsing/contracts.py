from decimal import Decimal
from enum import StrEnum
import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


SHA256_PATTERN = re.compile(r"[0-9a-fA-F]{64}")


def require_sha256(value: object) -> str:
    if not isinstance(value, str) or SHA256_PATTERN.fullmatch(value) is None:
        raise ValueError("value must be a 64-character hexadecimal SHA-256 digest")
    return value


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


class OfferingProfile(StrEnum):
    GENERAL_EDUCATION_CORE = "GENERAL_EDUCATION_CORE"
    CULTURAL_QUALITY_ELECTIVE = "CULTURAL_QUALITY_ELECTIVE"
    PROFESSOR_OPEN_RESEARCH = "PROFESSOR_OPEN_RESEARCH"
    OTHER_MAJOR_RECOMMENDED_ELECTIVE = "OTHER_MAJOR_RECOMMENDED_ELECTIVE"


class CreditValue(StrictModel):
    value: Decimal = Field(ge=0)
    counted: bool
    original: str = Field(min_length=1)

    @model_validator(mode="after")
    def parenthesized_credit_cannot_be_counted(self) -> "CreditValue":
        if self.counted and self.original.startswith(("(", "（")) and self.original.endswith(
            (")", "）")
        ):
            raise ValueError("parenthesized credits cannot be counted")
        return self


class SourceEvidence(StrictModel):
    file_name: str = Field(min_length=1)
    table_index: int | None = Field(default=None, ge=0)
    row_number: int | None = Field(default=None, ge=0)
    page_number: int | None = Field(default=None, ge=0)
    sheet_name: str | None = Field(default=None, min_length=1)
    section_path: list[str] = Field(default_factory=list)
    related_row_numbers: list[Annotated[int, Field(ge=1)]] = Field(default_factory=list)
    original_text_sha256: str = Field(pattern=r"^[0-9a-fA-F]{64}$")

    @field_validator("original_text_sha256", mode="before")
    @classmethod
    def validate_original_text_sha256(cls, value: object) -> str:
        return require_sha256(value)

    @model_validator(mode="after")
    def related_rows_are_distinct_from_primary_row(self) -> "SourceEvidence":
        if len(self.related_row_numbers) != len(set(self.related_row_numbers)):
            raise ValueError("related_row_numbers cannot contain duplicates")
        if self.related_row_numbers and self.row_number is None:
            raise ValueError("related_row_numbers require a primary row_number")
        if self.row_number in self.related_row_numbers:
            raise ValueError("related_row_numbers cannot include the primary row_number")
        return self


class ParsedCourseCandidate(StrictModel):
    course_code: str | None = Field(default=None, min_length=1)
    course_name: str = Field(min_length=1)
    english_name: str | None = Field(default=None, min_length=1)
    terms: list[Annotated[int, Field(ge=1, le=8)]] = Field(default_factory=list)
    term_note: str | None = Field(default=None, min_length=1)
    category: str | None = Field(default=None, min_length=1)
    markers: list[Literal["*", "#", "△", "★"]] = Field(default_factory=list)
    credit: CreditValue
    confidence: CandidateConfidence
    evidence: SourceEvidence
    included_in_progress: bool = True

    @model_validator(mode="after")
    def term_note_cannot_duplicate_a_standard_term(self) -> "ParsedCourseCandidate":
        if len(self.terms) != len(set(self.terms)):
            raise ValueError("terms cannot contain duplicate values")
        if self.term_note in {str(term) for term in range(1, 9)}:
            raise ValueError("term_note cannot duplicate a standard term")
        return self


class ParsedOfferingCandidate(StrictModel):
    profile: OfferingProfile
    course_code: str | None = Field(default=None, min_length=1)
    course_name: str = Field(min_length=1)
    section_number: str | None = Field(default=None, min_length=1)
    credit: CreditValue | None = None
    teacher: str | None = Field(default=None, min_length=1)
    campus: str | None = Field(default=None, min_length=1)
    category: str | None = Field(default=None, min_length=1)
    confidence: CandidateConfidence
    evidence: SourceEvidence


class ParsedRequirementCandidate(StrictModel):
    requirement_name: str = Field(min_length=1)
    required_credit: CreditValue
    required_course_count: int = Field(ge=0)
    mandatory_course_names: list[Annotated[str, Field(min_length=1)]] = Field(
        default_factory=list
    )
    confidence: CandidateConfidence
    evidence: SourceEvidence


class ParseWarning(StrictModel):
    code: str = Field(min_length=1)
    message: str = Field(min_length=1)
    evidence: SourceEvidence | None = None


class DocumentParseResult(StrictModel):
    detected_kind: DocumentKind
    detected_format: DocumentFormat
    source_sha256: str = Field(pattern=r"^[0-9a-fA-F]{64}$")
    course_candidates: list[ParsedCourseCandidate] = Field(default_factory=list)
    offering_candidates: list[ParsedOfferingCandidate] = Field(default_factory=list)
    requirement_candidates: list[ParsedRequirementCandidate] = Field(
        default_factory=list
    )
    warnings: list[ParseWarning] = Field(default_factory=list)

    @field_validator("source_sha256", mode="before")
    @classmethod
    def validate_source_sha256(cls, value: object) -> str:
        return require_sha256(value)
