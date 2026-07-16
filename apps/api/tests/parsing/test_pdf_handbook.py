from decimal import Decimal
from hashlib import sha256
from types import SimpleNamespace

import pytest

from app.parsing.contracts import DocumentFormat
from app.parsing.file_validation import ValidatedDocument
from app.parsing.pdf_handbook import parse_freshman_handbook
from app.parsing.text import compact_text


RULES_FRAGMENT = (
    "\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b\u5206\u4e3a\u516d\u7c7b\uff1a\u6587\u5b66\u827a\u672f\u3001\u5386\u53f2\u7814\u7a76\u3001\u5916\u56fd\u6587\u5316\u3001\u54f2\u5b66\u65b9\u6cd5\u3001\u793e\u4f1a\u5206\u6790\u3001\u79d1\u5b66\u63a2\u7d22\u3002\n"
    "\u672c\u79d1\u5b66\u751f\u5728\u6821\u5b66\u4e60\u671f\u95f4\u5fc5\u987b\u4fee\u6ee1 10 \u5b66\u5206\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b\uff0c\u4e14\u5728\u6bcf\u4e2a\u7c7b\u522b\u4e2d\u5206\u522b\u9009\u4fee 1-2 \u95e8\u8bfe\u3002\u5404\u7c7b\u522b\u4fee\u8bfb\u8981\u6c42\u5206\u522b\u4e3a\uff1a"
    "\u6587\u5b66\u827a\u672f 2 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3001\u5386\u53f2\u7814\u7a76 1 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3001\u5916\u56fd\u6587\u5316 1 \u95e8\u8bfe\uff081 \u5b66\u5206\uff09\u3001"
    "\u54f2\u5b66\u65b9\u6cd5 2 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3001\u793e\u4f1a\u5206\u6790 1 \u95e8\u8bfe\uff081 \u5b66\u5206\uff09\u3001\u79d1\u5b66\u63a2\u7d22 1 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3002\n"
    "\u5b66\u751f\u4e0d\u5f97\u4fee\u8bfb\u4e0e\u4e3b\u4fee\u4e13\u4e1a\u5185\u5bb9\u3001\u6027\u8d28\u76f8\u540c\u6216\u76f8\u8fd1\u7684\u8bfe\u7a0b\u3002\n"
    "\u4e2d\u6587\u5199\u4f5c\uff08\u6587\u5b66\u827a\u672f\u7c7b\uff09\u4e3a\u5168\u6821\u5b66\u751f\u5fc5\u9009\u8bfe\u7a0b\uff0c"
)
CONFIRMED_RULES_TEXT = RULES_FRAGMENT + "\u751f\u547d\u79d1\u5b66\u6982\u8bba\uff08\u79d1\u5b66\u63a2\u7d22\u7c7b\uff09\u4e3a\u90e8\u5206\u5b66\u751f\u5fc5\u9009\u8bfe\u7a0b\u3002"


def _document() -> ValidatedDocument:
    return ValidatedDocument(
        safe_name="freshman-handbook.pdf",
        format=DocumentFormat.PDF,
        content_type="application/pdf",
        sha256="a" * 64,
        content=b"%PDF mock handbook",
    )


def _patch_reader(monkeypatch, page_texts: list[str]) -> None:
    monkeypatch.setattr(
        "app.parsing.pdf_handbook.PdfReader",
        lambda _content: SimpleNamespace(
            pages=[SimpleNamespace(extract_text=lambda text=text: text) for text in page_texts]
        ),
    )


def test_parse_freshman_handbook_extracts_the_confirmed_six_category_rules(
    monkeypatch,
) -> None:
    _patch_reader(
        monkeypatch,
        [
            "cover page",
            "\n".join(
                (
                    "\u672c\u9875\u5176\u4ed6\u4e8b\u9879\u4e0d\u5c5e\u4e8e\u901a\u8bc6\u6559\u80b2\u8981\u6c42\u3002",
                    CONFIRMED_RULES_TEXT,
                    "\u672c\u9875\u540e\u7eed\u4e8b\u9879\u4e5f\u4e0d\u5c5e\u4e8e\u901a\u8bc6\u6559\u80b2\u8981\u6c42\u3002",
                )
            ),
        ],
    )

    result = parse_freshman_handbook(_document())

    assert [candidate.requirement_name for candidate in result.requirement_candidates] == [
        "\u6587\u5b66\u827a\u672f",
        "\u5386\u53f2\u7814\u7a76",
        "\u5916\u56fd\u6587\u5316",
        "\u54f2\u5b66\u65b9\u6cd5",
        "\u793e\u4f1a\u5206\u6790",
        "\u79d1\u5b66\u63a2\u7d22",
    ]
    assert [candidate.required_credit.value for candidate in result.requirement_candidates] == [
        Decimal("2"),
        Decimal("2"),
        Decimal("1"),
        Decimal("2"),
        Decimal("1"),
        Decimal("2"),
    ]
    assert [candidate.required_course_count for candidate in result.requirement_candidates] == [
        2,
        1,
        1,
        2,
        1,
        1,
    ]
    assert sum(candidate.required_credit.value for candidate in result.requirement_candidates) == Decimal(
        "10"
    )
    assert sum(candidate.required_course_count for candidate in result.requirement_candidates) == 8
    assert result.requirement_candidates[0].mandatory_course_names == ["\u4e2d\u6587\u5199\u4f5c"]
    assert {candidate.evidence.page_number for candidate in result.requirement_candidates} == {2}
    assert {candidate.evidence.original_text_sha256 for candidate in result.requirement_candidates} == {
        sha256(compact_text(RULES_FRAGMENT).encode("utf-8")).hexdigest()
    }
    assert result.warnings == []


def test_parse_freshman_handbook_rejects_partial_rule_text(monkeypatch) -> None:
    _patch_reader(monkeypatch, [CONFIRMED_RULES_TEXT.replace("\u79d1\u5b66\u63a2\u7d22 1 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3002", "")])

    result = parse_freshman_handbook(_document())

    assert result.requirement_candidates == []
    assert [warning.code for warning in result.warnings] == ["HANDBOOK_RULES_NOT_CONFIRMED"]


def test_parse_freshman_handbook_rejects_rules_stitched_across_paragraphs(monkeypatch) -> None:
    before_chinese_writing, chinese_writing = CONFIRMED_RULES_TEXT.split("\u4e2d\u6587\u5199\u4f5c", maxsplit=1)
    _patch_reader(
        monkeypatch,
        [
            "\n".join(
                (
                    before_chinese_writing,
                    "\u672c\u6bb5\u662f\u4e0e\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b\u65e0\u5173\u7684\u5176\u4ed6\u89c4\u5b9a\u3002",
                    f"\u4e2d\u6587\u5199\u4f5c{chinese_writing}",
                )
            )
        ],
    )

    result = parse_freshman_handbook(_document())

    assert result.requirement_candidates == []
    assert [warning.code for warning in result.warnings] == ["HANDBOOK_RULES_NOT_CONFIRMED"]


def test_parse_freshman_handbook_rejects_unrelated_paragraph_inside_rules(monkeypatch) -> None:
    category_header, remaining_rules = CONFIRMED_RULES_TEXT.split("\n", maxsplit=1)
    _patch_reader(
        monkeypatch,
        [
            "\n".join(
                (
                    category_header,
                    "\u672c\u6bb5\u662f\u4e0e\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b\u65e0\u5173\u7684\u5176\u4ed6\u89c4\u5b9a\u3002",
                    remaining_rules,
                )
            )
        ],
    )

    result = parse_freshman_handbook(_document())

    assert result.requirement_candidates == []
    assert [warning.code for warning in result.warnings] == ["HANDBOOK_RULES_NOT_CONFIRMED"]


@pytest.mark.parametrize("malformed_unit", ["\u95e8", "\u95e8\u7a0b"])
def test_parse_freshman_handbook_rejects_malformed_course_units(
    monkeypatch, malformed_unit: str
) -> None:
    _patch_reader(
        monkeypatch,
        [
            CONFIRMED_RULES_TEXT.replace(
                "\u6587\u5b66\u827a\u672f 2 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09",
                f"\u6587\u5b66\u827a\u672f 2 {malformed_unit}\uff082 \u5b66\u5206\uff09",
            )
        ],
    )

    result = parse_freshman_handbook(_document())

    assert result.requirement_candidates == []
    assert [warning.code for warning in result.warnings] == ["HANDBOOK_RULES_NOT_CONFIRMED"]


def test_parse_freshman_handbook_accepts_the_course_unit_menkecheng(monkeypatch) -> None:
    _patch_reader(monkeypatch, [CONFIRMED_RULES_TEXT.replace("\u95e8\u8bfe", "\u95e8\u8bfe\u7a0b")])

    result = parse_freshman_handbook(_document())

    assert len(result.requirement_candidates) == 6


def test_parse_freshman_handbook_allows_a_real_category_line_break(monkeypatch) -> None:
    _patch_reader(
        monkeypatch,
        [CONFIRMED_RULES_TEXT.replace("\u79d1\u5b66\u63a2\u7d22", "\u79d1\u5b66\n\u63a2\u7d22")],
    )

    result = parse_freshman_handbook(_document())

    assert len(result.requirement_candidates) == 6
    assert result.requirement_candidates[-1].requirement_name == "\u79d1\u5b66\u63a2\u7d22"


def test_parse_freshman_handbook_allows_a_category_list_line_break(monkeypatch) -> None:
    _patch_reader(
        monkeypatch,
        [CONFIRMED_RULES_TEXT.replace("\u793e\u4f1a\u5206\u6790\u3001\u79d1\u5b66\u63a2\u7d22", "\u793e\u4f1a\u5206\u6790\u3001\n\u79d1\u5b66\u63a2\u7d22")],
    )

    result = parse_freshman_handbook(_document())

    assert len(result.requirement_candidates) == 6
