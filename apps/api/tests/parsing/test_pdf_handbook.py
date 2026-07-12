from decimal import Decimal
from hashlib import sha256
from types import SimpleNamespace

from app.parsing.contracts import DocumentFormat
from app.parsing.file_validation import ValidatedDocument
from app.parsing.pdf_handbook import parse_freshman_handbook
from app.parsing.text import compact_text


CONFIRMED_RULES_TEXT = (
    "\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b\u5206\u4e3a\u516d\u7c7b\uff1a\u6587\u5b66\u827a\u672f\u3001\u5386\u53f2\u7814\u7a76\u3001\u5916\u56fd\u6587\u5316\u3001\u54f2\u5b66\u65b9\u6cd5\u3001\u793e\u4f1a\u5206\u6790\u3001\u79d1\u5b66\u63a2\u7d22\u3002\n"
    "\u672c\u79d1\u5b66\u751f\u5728\u6821\u5b66\u4e60\u671f\u95f4\u5fc5\u987b\u4fee\u6ee1 10 \u5b66\u5206\u901a\u8bc6\u6559\u80b2\u6838\u5fc3\u8bfe\u7a0b\uff0c\u4e14\u5728\u6bcf\u4e2a\u7c7b\u522b\u4e2d\u5206\u522b\u9009\u4fee 1-2 \u95e8\u8bfe\u3002\u5404\u7c7b\u522b\u4fee\u8bfb\u8981\u6c42\u5206\u522b\u4e3a\uff1a"
    "\u6587\u5b66\u827a\u672f 2 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3001\u5386\u53f2\u7814\u7a76 1 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3001\u5916\u56fd\u6587\u5316 1 \u95e8\u8bfe\uff081 \u5b66\u5206\uff09\u3001"
    "\u54f2\u5b66\u65b9\u6cd5 2 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3001\u793e\u4f1a\u5206\u6790 1 \u95e8\u8bfe\uff081 \u5b66\u5206\uff09\u3001\u79d1\u5b66\u63a2\u7d22 1 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3002\n"
    "\u4e2d\u6587\u5199\u4f5c\uff08\u6587\u5b66\u827a\u672f\u7c7b\uff09\u4e3a\u5168\u6821\u5b66\u751f\u5fc5\u9009\u8bfe\u7a0b\u3002"
)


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
    _patch_reader(monkeypatch, ["cover page", f"unrelated intro {CONFIRMED_RULES_TEXT} unrelated footer"])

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
        sha256(compact_text(CONFIRMED_RULES_TEXT).rstrip("\u3002").encode("utf-8")).hexdigest()
    }
    assert result.warnings == []


def test_parse_freshman_handbook_rejects_partial_rule_text(monkeypatch) -> None:
    _patch_reader(monkeypatch, [CONFIRMED_RULES_TEXT.replace("\u79d1\u5b66\u63a2\u7d22 1 \u95e8\u8bfe\uff082 \u5b66\u5206\uff09\u3002", "")])

    result = parse_freshman_handbook(_document())

    assert result.requirement_candidates == []
    assert [warning.code for warning in result.warnings] == ["HANDBOOK_RULES_NOT_CONFIRMED"]


def test_parse_freshman_handbook_allows_whitespace_inside_a_category_name(monkeypatch) -> None:
    _patch_reader(
        monkeypatch,
        [CONFIRMED_RULES_TEXT.replace("\u79d1\u5b66\u63a2\u7d22", "\u79d1\u5b66\n\u63a2\u7d22")],
    )

    result = parse_freshman_handbook(_document())

    assert len(result.requirement_candidates) == 6
    assert result.requirement_candidates[-1].requirement_name == "\u79d1\u5b66\u63a2\u7d22"
