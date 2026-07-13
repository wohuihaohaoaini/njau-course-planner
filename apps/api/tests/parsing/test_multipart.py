from __future__ import annotations

import asyncio
from collections.abc import Iterable
from io import BytesIO

from docx import Document
from fastapi.testclient import TestClient

from app.main import app


MAXIMUM_BYTES = 15 * 1024 * 1024
DOCX_CONTENT_TYPE = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)
PDF_CONTENT_TYPE = "application/pdf"
client = TestClient(app)


def multipart_body(
    parts: Iterable[tuple[str, bytes, str | None, str | None]],
    boundary: str = "privacy-boundary",
) -> bytes:
    body = bytearray()
    for name, content, filename, content_type in parts:
        body.extend(f"--{boundary}\r\n".encode())
        disposition = f'Content-Disposition: form-data; name="{name}"'
        if filename is not None:
            disposition += f'; filename="{filename}"'
        body.extend(f"{disposition}\r\n".encode())
        if content_type is not None:
            body.extend(f"Content-Type: {content_type}\r\n".encode())
        body.extend(b"\r\n")
        body.extend(content)
        body.extend(b"\r\n")
    body.extend(f"--{boundary}--\r\n".encode())
    return bytes(body)


def post_raw(body: bytes, boundary: str = "privacy-boundary"):
    return client.post(
        "/api/v1/parsing/documents",
        content=body,
        headers={"content-type": f"multipart/form-data; boundary={boundary}"},
    )


def asgi_post_without_content_length(body: bytes, chunk_size: int = 64 * 1024):
    messages = [
        {
            "type": "http.request",
            "body": body[offset : offset + chunk_size],
            "more_body": offset + chunk_size < len(body),
        }
        for offset in range(0, len(body), chunk_size)
    ]
    sent: list[dict[str, object]] = []

    async def receive():
        return messages.pop(0)

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/api/v1/parsing/documents",
        "raw_path": b"/api/v1/parsing/documents",
        "query_string": b"",
        "root_path": "",
        "headers": [(b"content-type", b"multipart/form-data; boundary=privacy-boundary")],
        "client": ("testclient", 50000),
        "server": ("testserver", 80),
    }
    asyncio.run(app(scope, receive, send))
    status = next(message["status"] for message in sent if message["type"] == "http.response.start")
    response_body = b"".join(
        message.get("body", b"") for message in sent if message["type"] == "http.response.body"
    )
    return status, response_body


def make_docx() -> bytes:
    document = Document()
    document.add_paragraph("curriculum")
    stream = BytesIO()
    document.save(stream)
    return stream.getvalue()


def test_rejects_file_over_limit_without_content_length_while_streaming() -> None:
    content = b"%PDF" + b"0" * (MAXIMUM_BYTES - 3)
    body = multipart_body(
        [
            ("kind", b"FRESHMAN_HANDBOOK", None, None),
            ("file", content, "handbook.pdf", PDF_CONTENT_TYPE),
        ]
    )

    status, response_body = asgi_post_without_content_length(body)

    assert status == 400
    assert b'"code":"FILE_TOO_LARGE"' in response_body


def test_accepts_file_exactly_at_limit() -> None:
    # PDF readers permit trailing bytes after EOF; this keeps the document valid at the boundary.
    from pypdf import PdfWriter

    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    stream = BytesIO()
    writer.write(stream)
    content = stream.getvalue().ljust(MAXIMUM_BYTES, b"0")
    body = multipart_body(
        [
            ("kind", b"FRESHMAN_HANDBOOK", None, None),
            ("file", content, "handbook.pdf", PDF_CONTENT_TYPE),
        ]
    )

    response = post_raw(body)

    assert response.status_code == 200, response.text
    assert response.json()["detected_format"] == "PDF"


def test_rejects_total_request_overhead_beyond_its_separate_limit() -> None:
    content = b"%PDF" + b"0" * (MAXIMUM_BYTES - 4)
    body = multipart_body(
        [
            ("kind", b"FRESHMAN_HANDBOOK", None, None),
            ("file", content, "handbook.pdf", PDF_CONTENT_TYPE),
        ]
    ) + b"x" * (64 * 1024)

    response = post_raw(body)

    assert response.status_code == 400
    assert response.json() == {"detail": {"code": "REQUEST_TOO_LARGE"}}


def test_requires_kind_and_file_exactly_once() -> None:
    valid_file = ("file", make_docx(), "curriculum.docx", DOCX_CONTENT_TYPE)
    cases = [
        [valid_file],
        [("kind", b"CURRICULUM", None, None)],
        [("kind", b"CURRICULUM", None, None), ("kind", b"CURRICULUM", None, None), valid_file],
        [("kind", b"CURRICULUM", None, None), valid_file, valid_file],
        [("kind", b"CURRICULUM", None, None), valid_file, ("extra", b"no", None, None)],
    ]

    for parts in cases:
        response = post_raw(multipart_body(parts))
        assert response.status_code == 422, response.text
        assert response.json() == {"detail": {"code": "INVALID_MULTIPART_FIELDS"}}


def test_rejects_malformed_multipart_with_stable_code() -> None:
    response = post_raw(b"--privacy-boundary\r\ninvalid headers\r\n")

    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "MALFORMED_MULTIPART"}}


def test_rejects_oversized_non_file_field_and_part_headers() -> None:
    valid_file = ("file", make_docx(), "curriculum.docx", DOCX_CONTENT_TYPE)
    oversized_kind = post_raw(
        multipart_body([("kind", b"C" * 1024, None, None), valid_file])
    )
    long_name = "x" * 5000
    oversized_header = post_raw(
        multipart_body([("kind", b"CURRICULUM", None, None), (long_name, b"x", None, None)])
    )

    assert oversized_kind.status_code == 422
    assert oversized_kind.json() == {"detail": {"code": "MULTIPART_FIELD_TOO_LARGE"}}
    assert oversized_header.status_code == 422
    assert oversized_header.json() == {"detail": {"code": "MALFORMED_MULTIPART"}}
