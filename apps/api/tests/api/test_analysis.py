from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.db.base import Base
from app.db.session import SessionFactory
from app.main import app


client = TestClient(app)


def public_row_counts() -> dict[str, int]:
    with SessionFactory() as session:
        return {
            table.name: session.scalar(select(func.count()).select_from(table))
            for table in Base.metadata.sorted_tables
        }


def payload() -> dict[str, object]:
    return {
        "program_version_id": "ecology-2024",
        "goal": "NORMAL",
        "current_academic_year": "2025-2026",
        "current_term": 2,
        "courses": [
            {
                "record_id": "1",
                "course_name": "中文写作",
                "credits": "1.0",
                "academic_year": "2024-2025",
                "term": 1,
                "source_attribute": "选修",
                "source_system": "文学艺术",
                "status": "COMPLETED",
            }
        ],
    }


def test_analysis_returns_versioned_evidence_without_database_writes() -> None:
    before = public_row_counts()
    response = client.post("/api/v1/analysis/course-plan", json=payload())
    after = public_row_counts()

    assert response.status_code == 200
    assert response.json()["program_version_id"] == "ecology-2024"
    assert all(item["evidence"] for item in response.json()["progress"])
    assert all(item["kind"] for item in response.json()["progress"])
    assert before == after


def test_manual_checklist_kind_is_exposed_without_auto_completion() -> None:
    request = payload()
    request["program_version_id"] = "honors-environmental-biology-2024"
    request["courses"] = []

    response = client.post("/api/v1/analysis/course-plan", json=request)

    assert response.status_code == 200
    manual = [
        item
        for item in response.json()["progress"]
        if item["kind"] == "MANUAL_CHECKLIST"
    ]
    assert {item["requirement_id"].rsplit(".", 1)[-1] for item in manual} == {
        "honors-lectures",
        "summer-interterm",
    }
    assert all(item["completed_credits"] == "0" for item in manual)
    manual_ids = {item["requirement_id"] for item in manual}
    assert not any(
        recommendation["target_requirement_id"] in manual_ids
        for recommendation in response.json()["recommendations"]
    )


def test_professor_open_research_course_counts_by_confirmed_system() -> None:
    request = payload()
    request["courses"] = [
        {
            "record_id": "open-research-1",
            "course_name": "杀菌剂作用机理与抗药性",
            "credits": "1.0",
            "academic_year": "2025-2026",
            "term": 1,
            "source_attribute": "选修",
            "source_system": "教授开放研究课",
            "status": "COMPLETED",
        }
    ]

    response = client.post("/api/v1/analysis/course-plan", json=request)

    assert response.status_code == 200
    body = response.json()
    progress = next(
        item
        for item in body["progress"]
        if item["requirement_id"] == "ecology.professor-open-research"
    )
    assert Decimal(progress["completed_credits"]) == Decimal("1.0")
    assert progress["completed_courses"] == 1
    assert progress["confidence"] == "MEDIUM"
    assert body["unresolved_courses"] == []


def test_ecology_python_programming_alias_counts_as_public_required() -> None:
    request = payload()
    request["courses"] = [
        {
            "record_id": "python-programming",
            "course_name": "Python程序设计",
            "credits": "3.0",
            "academic_year": "2024-2025",
            "term": 2,
            "source_attribute": "必修",
            "source_system": "计算机类",
            "status": "COMPLETED",
        }
    ]

    response = client.post("/api/v1/analysis/course-plan", json=request)

    assert response.status_code == 200
    body = response.json()
    public_required = next(
        item
        for item in body["progress"]
        if item["requirement_id"] == "ecology.public-required"
    )
    assert Decimal(public_required["completed_credits"]) == Decimal("3.0")
    assert public_required["completed_courses"] == 1
    assert body["unresolved_courses"] == []


def test_analysis_rejects_grade_field() -> None:
    invalid = payload()
    invalid["courses"][0]["grade"] = 90

    response = client.post("/api/v1/analysis/course-plan", json=invalid)

    assert response.status_code == 422
    assert "grade" in response.text


def test_analysis_rejects_inflated_confirmed_catalog_credits() -> None:
    invalid = payload()
    invalid["courses"][0]["credits"] = "30.0"
    invalid["courses"][0]["confirmed_course_id"] = "njau.chinese-writing"

    response = client.post("/api/v1/analysis/course-plan", json=invalid)

    assert response.status_code == 200
    body = response.json()
    literature = next(
        item
        for item in body["progress"]
        if item["requirement_id"] == "general.literature"
    )
    assert Decimal(literature["completed_credits"]) == Decimal("0")
    assert body["unresolved_courses"] == [
        {
            "record_id": "1",
            "course_name": "中文写作",
            "reason": "提交的学分与已确认的培养方案课程不一致，请重新确认。",
        }
    ]


def test_unknown_program_returns_404() -> None:
    invalid = payload()
    invalid["program_version_id"] = "missing-program"

    response = client.post("/api/v1/analysis/course-plan", json=invalid)

    assert response.status_code == 404


def test_internal_common_program_returns_the_public_program_404() -> None:
    invalid = payload()
    invalid["program_version_id"] = "njau-common-2024"

    response = client.post("/api/v1/analysis/course-plan", json=invalid)

    assert response.status_code == 404
    assert response.json()["detail"] == "\u57f9\u517b\u65b9\u6848\u7248\u672c\u4e0d\u5b58\u5728\u6216\u5c1a\u672a\u53d1\u5e03"


def test_programs_lists_only_supported_public_programs() -> None:
    response = client.get("/api/v1/programs")

    assert response.status_code == 200
    assert {program["id"] for program in response.json()} == {
        "agricultural-resources-environment-2024",
        "ecology-2024",
        "environmental-engineering-2024",
        "environmental-science-2024",
        "honors-environmental-biology-2024",
    }


def test_local_validation_page_origin_is_allowed() -> None:
    response = client.options(
        "/api/v1/analysis/course-plan",
        headers={
            "origin": "http://127.0.0.1:3200",
            "access-control-request-method": "POST",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == (
        "http://127.0.0.1:3200"
    )
