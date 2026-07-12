from __future__ import annotations

from decimal import Decimal
from hashlib import sha256
from io import BytesIO

from docx import Document

from app.parsing.contracts import DocumentFormat, DocumentKind
from app.parsing.docx_curriculum import parse_curriculum_docx
from app.parsing.file_validation import ValidatedDocument
from app.parsing.text import parse_course_terms, parse_course_title


def curriculum_document() -> ValidatedDocument:
    document = Document()
    document.add_paragraph("（一）通识教育课程")
    document.add_paragraph("1．公共必修课程")
    public_courses = document.add_table(rows=1, cols=4)
    public_courses.rows[0].cells[0].text = "课程编码"
    public_courses.rows[0].cells[1].text = "课程名称"
    public_courses.rows[0].cells[2].text = "学分"
    public_courses.rows[0].cells[3].text = "学期"
    public_course = public_courses.add_row().cells
    public_course[0].text = "G0001"
    public_course[1].text = "大学英语*\nCollege English"
    public_course[2].text = "4"
    public_course[3].text = "1"
    missing_term_course = public_courses.add_row().cells
    missing_term_course[0].text = "G0002"
    missing_term_course[1].text = "大学体育"
    missing_term_course[2].text = "1"
    missing_term_course[3].text = ""

    document.add_paragraph("2. 专业必修课程")
    professional_courses = document.add_table(rows=1, cols=5)
    professional_courses.rows[0].cells[0].text = "课程类别"
    professional_courses.rows[0].cells[1].text = "课程编码"
    professional_courses.rows[0].cells[2].text = "课程名称"
    professional_courses.rows[0].cells[3].text = "学分"
    professional_courses.rows[0].cells[4].text = "学期"
    professional_course = professional_courses.add_row().cells
    professional_course[0].text = "专业核心"
    professional_course[1].text = "E0101"
    professional_course[2].text = "生态学#\nEcology"
    professional_course[3].text = "3.5"
    professional_course[4].text = "3"

    document.add_paragraph("（二）专业选修课程")
    document.add_paragraph("（1）学术研究类选修")
    document.add_paragraph("模块最低选修 6 学分")
    electives = document.add_table(rows=1, cols=4)
    electives.rows[0].cells[0].text = "课程编码"
    electives.rows[0].cells[1].text = "课程名称"
    electives.rows[0].cells[2].text = "学分"
    electives.rows[0].cells[3].text = "学期"
    elective = electives.add_row().cells
    elective[0].text = "E0201"
    elective[1].text = "科研训练△\nResearch Training"
    elective[2].text = "（2）"
    elective[3].text = "7"

    document.add_paragraph("（三）集中实践环节")
    practice = document.add_table(rows=1, cols=4)
    practice.rows[0].cells[0].text = "课程编码"
    practice.rows[0].cells[1].text = "课程名称"
    practice.rows[0].cells[2].text = "学分"
    practice.rows[0].cells[3].text = "学期"
    practice_course = practice.add_row().cells
    practice_course[0].text = "P0101"
    practice_course[1].text = "野外实习★\nField Practice"
    practice_course[2].text = "2"
    practice_course[3].text = "第8学期"

    document.add_paragraph("毕业要求达成矩阵")
    matrix = document.add_table(rows=1, cols=4)
    matrix.rows[0].cells[0].text = "毕业要求"
    matrix.rows[0].cells[1].text = "指标点"
    matrix.rows[0].cells[2].text = "课程支撑"
    matrix.rows[0].cells[3].text = "权重"
    matrix_row = matrix.add_row().cells
    matrix_row[0].text = "毕业要求 1"
    matrix_row[1].text = "1.1"
    matrix_row[2].text = "生态学"
    matrix_row[3].text = "0.3"

    stream = BytesIO()
    document.save(stream)
    content = stream.getvalue()
    return ValidatedDocument(
        safe_name="生态学培养方案.docx",
        format=DocumentFormat.DOCX,
        content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        sha256=sha256(content).hexdigest(),
        content=content,
    )


def test_extracts_bilingual_titles_markers_and_terms() -> None:
    title = parse_course_title("生态学#\nEcology")
    standard_terms = parse_course_terms("3")
    noted_terms = parse_course_terms("第8学期")

    assert title.course_name == "生态学"
    assert title.english_name == "Ecology"
    assert title.markers == ("#",)
    assert standard_terms.terms == (3,)
    assert standard_terms.note is None
    assert noted_terms.terms == (8,)
    assert noted_terms.note == "第8学期"


def test_parses_course_tables_with_section_evidence() -> None:
    result = parse_curriculum_docx(curriculum_document())

    assert result.detected_kind is DocumentKind.CURRICULUM
    assert result.detected_format is DocumentFormat.DOCX
    assert len(result.course_candidates) == 5

    public_course = result.course_candidates[0]
    assert public_course.course_code == "G0001"
    assert public_course.course_name == "大学英语"
    assert public_course.credit.value == Decimal("4")
    assert public_course.credit.counted is True
    assert public_course.evidence.section_path == ["通识教育课程", "公共必修课程"]
    assert public_course.evidence.original_text_sha256 == sha256(
        "G0001\n大学英语*\nCollege English\n4\n1".encode()
    ).hexdigest()

    professional_course = result.course_candidates[2]
    assert professional_course.course_code == "E0101"
    assert professional_course.course_name == "生态学"
    assert professional_course.credit.value == Decimal("3.5")
    assert professional_course.evidence.section_path == [
        "通识教育课程",
        "专业必修课程",
        "专业核心",
    ]

    elective = result.course_candidates[3]
    assert elective.course_name == "科研训练"
    assert elective.credit.value == Decimal("2")
    assert elective.credit.counted is False
    assert elective.evidence.section_path == ["专业选修课程", "学术研究类选修"]

    practice_course = result.course_candidates[4]
    assert practice_course.course_code == "P0101"
    assert practice_course.course_name == "野外实习"
    assert practice_course.included_in_progress is False
    assert practice_course.evidence.section_path == ["集中实践环节"]

    assert all("毕业要求" not in course.course_name for course in result.course_candidates)
    assert {warning.code for warning in result.warnings} == {
        "MISSING_TERM",
        "NONSTANDARD_TERM",
    }
    assert all(len(warning.message) > 0 for warning in result.warnings)
