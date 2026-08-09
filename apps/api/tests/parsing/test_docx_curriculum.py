from __future__ import annotations

from decimal import Decimal
from hashlib import sha256
from io import BytesIO

from docx import Document

from app.parsing.contracts import DocumentFormat, DocumentKind
from app.parsing.docx_curriculum import parse_curriculum_docx
from app.parsing.file_validation import ValidatedDocument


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
    public_course[0].text = " G0001 "
    public_course[1].text = "大学英语*\nCollege English"
    public_course[2].text = " 4 "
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
    missing_category_course = professional_courses.add_row().cells
    missing_category_course[0].text = ""
    missing_category_course[1].text = "E0102"
    missing_category_course[2].text = "环境化学\nEnvironmental Chemistry"
    missing_category_course[3].text = "2"
    missing_category_course[4].text = "4"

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
    elective[1].text = "科研训练Δ\nResearch Training"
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

    document.add_paragraph("（四）专业拓展课程")
    category_practice = document.add_table(rows=1, cols=5)
    category_practice.rows[0].cells[0].text = "课程类别"
    category_practice.rows[0].cells[1].text = "课程编码"
    category_practice.rows[0].cells[2].text = "课程名称"
    category_practice.rows[0].cells[3].text = "学分"
    category_practice.rows[0].cells[4].text = "学期"
    category_practice_course = category_practice.add_row().cells
    category_practice_course[0].text = "实践教学"
    category_practice_course[1].text = "E0301"
    category_practice_course[2].text = "专题训练\nSpecial Topics"
    category_practice_course[3].text = "1"
    category_practice_course[4].text = "6"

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

    near_matrix = document.add_table(rows=1, cols=6)
    near_matrix.rows[0].cells[0].text = "课程类别"
    near_matrix.rows[0].cells[1].text = "课程编码"
    near_matrix.rows[0].cells[2].text = "课程名称"
    near_matrix.rows[0].cells[3].text = "学分"
    near_matrix.rows[0].cells[4].text = "学期"
    near_matrix.rows[0].cells[5].text = "毕业要求权重"
    near_matrix_row = near_matrix.add_row().cells
    near_matrix_row[0].text = "专业核心"
    near_matrix_row[1].text = "MATRIX01"
    near_matrix_row[2].text = "矩阵伪课程\nMatrix Pseudo Course"
    near_matrix_row[3].text = "1"
    near_matrix_row[4].text = "1"
    near_matrix_row[5].text = "0.4"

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


def test_parses_course_tables_with_section_evidence() -> None:
    result = parse_curriculum_docx(curriculum_document())

    assert result.detected_kind is DocumentKind.CURRICULUM
    assert result.detected_format is DocumentFormat.DOCX
    assert len(result.course_candidates) == 7

    public_course = result.course_candidates[0]
    assert public_course.course_code == "G0001"
    assert public_course.course_name == "大学英语"
    assert public_course.english_name == "College English"
    assert public_course.terms == [1]
    assert public_course.term_note is None
    assert public_course.category is None
    assert public_course.markers == ["*"]
    assert public_course.credit.value == Decimal("4")
    assert public_course.credit.counted is True
    assert public_course.evidence.section_path == ["通识教育课程", "公共必修课程"]
    assert (
        public_course.evidence.original_text_sha256
        == sha256(" G0001 \n大学英语*\nCollege English\n 4 \n1".encode()).hexdigest()
    )

    professional_course = result.course_candidates[2]
    assert professional_course.course_code == "E0101"
    assert professional_course.course_name == "生态学"
    assert professional_course.english_name == "Ecology"
    assert professional_course.terms == [3]
    assert professional_course.term_note is None
    assert professional_course.category == "专业核心"
    assert professional_course.markers == ["#"]
    assert professional_course.credit.value == Decimal("3.5")
    assert professional_course.evidence.section_path == [
        "通识教育课程",
        "专业必修课程",
    ]

    missing_category_course = result.course_candidates[3]
    assert missing_category_course.course_code == "E0102"
    assert missing_category_course.category is None
    assert missing_category_course.evidence.section_path == [
        "通识教育课程",
        "专业必修课程",
    ]

    elective = result.course_candidates[4]
    assert elective.course_name == "科研训练"
    assert elective.english_name == "Research Training"
    assert elective.terms == [7]
    assert elective.term_note is None
    assert elective.category is None
    assert elective.markers == ["△"]
    assert elective.credit.value == Decimal("2")
    assert elective.credit.counted is False
    assert elective.evidence.section_path == ["专业选修课程", "学术研究类选修"]

    practice_course = result.course_candidates[5]
    assert practice_course.course_code == "P0101"
    assert practice_course.course_name == "野外实习"
    assert practice_course.english_name == "Field Practice"
    assert practice_course.terms == [8]
    assert practice_course.term_note == "第8学期"
    assert practice_course.category is None
    assert practice_course.markers == ["★"]
    assert practice_course.included_in_progress is False
    assert practice_course.evidence.section_path == ["集中实践环节"]

    category_practice_course = result.course_candidates[6]
    assert category_practice_course.course_name == "专题训练"
    assert category_practice_course.category == "实践教学"
    assert category_practice_course.evidence.section_path == ["专业拓展课程"]
    assert category_practice_course.included_in_progress is False

    assert all(
        "毕业要求" not in course.course_name for course in result.course_candidates
    )
    assert all(course.course_code != "MATRIX01" for course in result.course_candidates)
    assert {warning.code for warning in result.warnings} == {
        "MISSING_CATEGORY",
        "MISSING_TERM",
        "NONSTANDARD_TERM",
    }
    missing_category_warnings = [
        warning for warning in result.warnings if warning.code == "MISSING_CATEGORY"
    ]
    assert len(missing_category_warnings) == 1
    assert missing_category_warnings[0].evidence is not None
    assert missing_category_warnings[0].evidence.table_index == 1
    assert all(
        warning.code != "MISSING_CATEGORY"
        or warning.evidence is None
        or warning.evidence.table_index != 0
        for warning in result.warnings
    )
    assert all(len(warning.message) > 0 for warning in result.warnings)

    assert len(result.requirement_candidates) == 1
    research_requirement = result.requirement_candidates[0]
    assert research_requirement.requirement_name == "学术研究类选修"
    assert research_requirement.required_credit.value == Decimal("6")
    assert research_requirement.required_course_count == 0
    assert research_requirement.evidence.section_path == [
        "专业选修课程",
        "学术研究类选修",
    ]

    serialized = result.model_dump(mode="json")
    assert serialized["course_candidates"][0]["english_name"] == "College English"
    assert serialized["course_candidates"][2]["terms"] == [3]
    assert serialized["course_candidates"][5]["term_note"] == "第8学期"
    assert serialized["course_candidates"][2]["category"] == "专业核心"
    assert [candidate["markers"] for candidate in serialized["course_candidates"]] == [
        ["*"],
        [],
        ["#"],
        [],
        ["△"],
        ["★"],
        [],
    ]
