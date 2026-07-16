from __future__ import annotations

from hashlib import sha256
from io import BytesIO

import openpyxl
import xlwt

from app.parsing.contracts import DocumentFormat, DocumentKind, OfferingProfile
from app.parsing.file_validation import ValidatedDocument
from app.parsing.spreadsheet_offerings import parse_public_offerings


def _document(name: str, document_format: DocumentFormat, content: bytes) -> ValidatedDocument:
    return ValidatedDocument(
        safe_name=name,
        format=document_format,
        content_type="application/vnd.ms-excel",
        sha256=sha256(content).hexdigest(),
        content=content,
    )


def _xlsx_document() -> ValidatedDocument:
    workbook = openpyxl.Workbook()
    core = workbook.active
    core.title = "Core"
    core.append(["General education core offerings"])
    core.append(
        [
            "College ID",
            "\u5f00\u8bfe\u6821\u533a",
            "\u8bfe\u7a0b\u7f16\u53f7",
            "\u5e8f\u53f7",
            "\u8bfe\u7a0b\u540d\u79f0",
            "\u5b66\u5206",
            "\u6559\u5e08",
            "\u7d20\u8d28\u6392\u8bfe\u7c7b\u522b",
        ]
    )
    core.append([10, "West", "BIOL1001C", 1, "Life Sciences", 2, "Teacher A", "Science"])
    core.append([10, "East", "BIOL1001C", 2, "Life Sciences", 2, "Teacher B", "Science"])

    cultural = workbook.create_sheet("Cultural")
    cultural.append(["Cultural quality electives"])
    cultural.append(
        [
            "Serial number",
            "Offering college",
            "\u8bfe\u7a0b\u7f16\u53f7",
            "\u5e8f\u53f7",
            "\u8bfe\u7a0b\u540d\u79f0",
            "\u5b66\u5206",
            "\u6559\u5e08",
            "\u7d20\u8d28\u6392\u8bfe\u7c7b\u522b",
        ]
    )
    cultural.append([1, "College A", "CULT1001", 3, "Arts and Culture", 1.5, "Teacher C", "Arts"])
    cultural.append(["Reminder: listings can change"])

    research = workbook.create_sheet("Research")
    research.append(["Professor open research offerings"])
    research.append(
        [
            "Offering college",
            "\u5f00\u8bfe\u6821\u533a",
            "\u5f00\u8bfe\u6559\u5e08",
            "\u8bfe\u7a0b\u540d\u79f0",
            "\u8bfe\u7a0b\u7f16\u7801",
            "\u5b66\u5206",
            "\u9762\u5411\u4e13\u4e1a\u5e74\u7ea7",
            "\u8bfe\u5bb9\u91cf",
        ]
    )
    research.append(["College B", "North", "Teacher D", "Research Methods", "GRS4208W", 1, "Any", 30])
    research.append([None, None, "Teacher E"])
    research.append([None, None, "Teacher F", None, "NEWCODE", 1])

    orphan = workbook.create_sheet("Orphan research")
    orphan.append(["Professor open research offerings"])
    orphan.append(
        [
            "Offering college",
            "\u5f00\u8bfe\u6821\u533a",
            "\u5f00\u8bfe\u6559\u5e08",
            "\u8bfe\u7a0b\u540d\u79f0",
            "\u8bfe\u7a0b\u7f16\u7801",
            "\u5b66\u5206",
            "\u9762\u5411\u4e13\u4e1a\u5e74\u7ea7",
            "\u8bfe\u5bb9\u91cf",
        ]
    )
    orphan.append([None, None, "Teacher Orphan"])

    blank = workbook.create_sheet("Blank")
    blank.append([None, None])
    unknown = workbook.create_sheet("Unknown")
    unknown.append(["Title"])
    unknown.append(["Identifier", "Description"])
    unknown.append(["X1", "Not an offering layout"])

    stream = BytesIO()
    workbook.save(stream)
    return _document("public-offerings.xlsx", DocumentFormat.XLSX, stream.getvalue())


def _xlsx_formula_document() -> ValidatedDocument:
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "Core formula"
    sheet.append(["General education core offerings"])
    sheet.append(
        [
            "College ID",
            "\u5f00\u8bfe\u6821\u533a",
            "\u8bfe\u7a0b\u7f16\u53f7",
            "\u5e8f\u53f7",
            "\u8bfe\u7a0b\u540d\u79f0",
            "\u5b66\u5206",
            "\u6559\u5e08",
            "\u7d20\u8d28\u6392\u8bfe\u7c7b\u522b",
        ]
    )
    sheet.append([10, "West", "FORM1001", 1, "Formula Credit", "=1+1", "Teacher E", "Science"])

    stream = BytesIO()
    workbook.save(stream)
    return _document("formula.xlsx", DocumentFormat.XLSX, stream.getvalue())


def _xls_document() -> ValidatedDocument:
    workbook = xlwt.Workbook()
    sheet = workbook.add_sheet("Other major")
    sheet.write(0, 0, "Other-major recommended electives")
    header = [
        "\u8bfe\u7a0b\u7f16\u7801",
        "\u8bfe\u5e8f\u53f7",
        "\u6821\u533a",
        "\u5f00\u8bfe\u9662\u7cfb",
        "\u8bfe\u7a0b\u540d\u79f0",
        "\u6388\u8bfe\u6559\u5e08",
        "\u8ba1\u5212\u5b66\u65f6",
    ]
    for column, value in enumerate(header):
        sheet.write(1, column, value)
    sheet.write(2, 0, "AGEN4228")
    sheet.write(2, 1, 1)
    sheet.write(2, 2, "Riverside")
    sheet.write(2, 3, "Engineering")
    sheet.write(2, 4, "Power Electronics")
    sheet.write(2, 5, "Teacher F")
    sheet.write(2, 6, 32)
    sheet.write(3, 0, "AGEN4228")
    sheet.write(3, 1, 2)
    sheet.write(3, 2, "Riverside")
    sheet.write(3, 3, "Engineering")
    sheet.write(3, 4, "Power Electronics")
    sheet.write(3, 5, "Teacher F")
    sheet.write(3, 6, 32)

    stream = BytesIO()
    workbook.save(stream)
    return _document("other-major.xls", DocumentFormat.XLS, stream.getvalue())


def test_parses_xlsx_profiles_with_header_evidence_and_duplicate_sections() -> None:
    result = parse_public_offerings(_xlsx_document())

    assert result.detected_kind is DocumentKind.PUBLIC_OFFERINGS
    assert result.detected_format is DocumentFormat.XLSX
    assert [candidate.profile for candidate in result.offering_candidates] == [
        OfferingProfile.GENERAL_EDUCATION_CORE,
        OfferingProfile.GENERAL_EDUCATION_CORE,
        OfferingProfile.CULTURAL_QUALITY_ELECTIVE,
        OfferingProfile.PROFESSOR_OPEN_RESEARCH,
    ]
    assert [(candidate.course_code, candidate.section_number) for candidate in result.offering_candidates[:2]] == [
        ("BIOL1001C", "1"),
        ("BIOL1001C", "2"),
    ]
    cultural = result.offering_candidates[2]
    assert cultural.credit is not None
    assert cultural.credit.value == 1.5
    assert cultural.teacher == "Teacher C"
    assert cultural.campus is None
    assert cultural.category == "Arts"
    research = result.offering_candidates[3]
    assert research.section_number is None
    assert research.teacher == "Teacher D Teacher E"
    assert research.evidence.sheet_name == "Research"
    assert research.evidence.row_number == 3
    assert research.evidence.related_row_numbers == [4]
    assert all(candidate.evidence.sheet_name for candidate in result.offering_candidates)
    assert all(candidate.evidence.row_number for candidate in result.offering_candidates)
    assert {(warning.code, warning.evidence.row_number if warning.evidence else None) for warning in result.warnings} == {
        ("MISSING_COURSE_NAME", 5),
        ("ORPHAN_CONTINUATION", 3),
        ("UNRECOGNIZED_SHEET", 1),
    }


def test_parses_xls_other_major_profile_without_inventing_credit() -> None:
    result = parse_public_offerings(_xls_document())

    assert result.detected_format is DocumentFormat.XLS
    assert [(candidate.course_code, candidate.section_number) for candidate in result.offering_candidates] == [
        ("AGEN4228", "1"),
        ("AGEN4228", "2"),
    ]
    assert all(
        candidate.profile is OfferingProfile.OTHER_MAJOR_RECOMMENDED_ELECTIVE
        for candidate in result.offering_candidates
    )
    assert all(candidate.credit is None for candidate in result.offering_candidates)
    assert result.offering_candidates[0].teacher == "Teacher F"
    assert result.offering_candidates[0].campus == "Riverside"
    assert result.offering_candidates[0].category is None


def test_reads_xlsx_formula_values_without_evaluating_formulas() -> None:
    result = parse_public_offerings(_xlsx_formula_document())

    assert len(result.offering_candidates) == 1
    assert result.offering_candidates[0].credit is None
    assert "=1+1" not in result.offering_candidates[0].evidence.model_dump_json()


def test_warns_when_nonempty_content_starts_after_header_detection_window() -> None:
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "Late content"
    for _ in range(10):
        sheet.append([None, None])
    sheet.append(["Title"])
    sheet.append(["Course code", "Course name"])
    sheet.append(["LATE1001", "Late Course"])
    stream = BytesIO()
    workbook.save(stream)

    result = parse_public_offerings(
        _document("late-content.xlsx", DocumentFormat.XLSX, stream.getvalue())
    )

    assert result.offering_candidates == []
    assert len(result.warnings) == 1
    assert result.warnings[0].code == "UNRECOGNIZED_SHEET"
    assert result.warnings[0].evidence is not None
    assert result.warnings[0].evidence.row_number == 11


def test_warns_for_ambiguous_profile_headers_without_parsing_candidates() -> None:
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "Ambiguous"
    sheet.append(
        [
            "\u8bfe\u7a0b\u7f16\u53f7",
            "\u5e8f\u53f7",
            "\u5f00\u8bfe\u6821\u533a",
            "\u8bfe\u7a0b\u540d\u79f0",
            "\u5b66\u5206",
            "\u6559\u5e08",
            "\u7d20\u8d28\u6392\u8bfe\u7c7b\u522b",
            "\u8ba1\u5212\u5b66\u65f6",
        ]
    )
    sheet.append(["AMB1001", 1, "West", "Ambiguous Course", 1, "Teacher", "Science", 32])
    stream = BytesIO()
    workbook.save(stream)

    result = parse_public_offerings(
        _document("ambiguous.xlsx", DocumentFormat.XLSX, stream.getvalue())
    )

    assert result.offering_candidates == []
    assert len(result.warnings) == 1
    assert result.warnings[0].code == "AMBIGUOUS_SHEET_PROFILE"
