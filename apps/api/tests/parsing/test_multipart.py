from __future__ import annotations

import asyncio
from collections.abc import Iterable
from io import BytesIO

from docx import Document
from fastapi import Request
from fastapi.testclient import TestClient
import pytest
from starlette.requests import ClientDisconnect

from app.main import app
from app.parsing import multipart as multipart_module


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


class TrackingReceiver(multipart_module._MultipartReceiver):
    instances: list["TrackingReceiver"] = []

    def __init__(self) -> None:
        super().__init__()
        self.clear_calls = 0
        self.maximum_file_bytes = 0
        self.instances.append(self)

    def clear(self) -> None:
        self.clear_calls += 1
        super().clear()

    def on_part_data(self, data: bytes, start: int, end: int) -> None:
        super().on_part_data(data, start, end)
        self.maximum_file_bytes = max(self.maximum_file_bytes, len(self.file_data))


def streaming_request(receive) -> Request:
    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/parsing/documents",
            "headers": [
                (
                    b"content-type",
                    b"multipart/form-data; boundary=privacy-boundary",
                )
            ],
        },
        receive,
    )


@pytest.mark.parametrize(
    "error",
    [RuntimeError("stream failure"), ClientDisconnect()],
    ids=["runtime-error", "client-disconnect"],
)
def test_clears_receiver_when_request_stream_raises_unknown_error(
    monkeypatch, error
) -> None:
    body = multipart_body(
        [
            ("kind", b"CURRICULUM", None, None),
            ("file", make_docx(), "curriculum.docx", DOCX_CONTENT_TYPE),
        ]
    )
    calls = 0

    async def receive():
        nonlocal calls
        calls += 1
        if calls == 1:
            return {"type": "http.request", "body": body[:-8], "more_body": True}
        raise error

    TrackingReceiver.instances.clear()
    monkeypatch.setattr(multipart_module, "_MultipartReceiver", TrackingReceiver)

    with pytest.raises(type(error)):
        asyncio.run(multipart_module.parse_multipart_request(streaming_request(receive)))

    assert TrackingReceiver.instances[0].clear_calls == 1
    assert TrackingReceiver.instances[0].maximum_file_bytes > 0
    assert TrackingReceiver.instances[0].file_data == bytearray()


def test_clears_receiver_when_parser_finalize_is_cancelled(monkeypatch) -> None:
    async def receive():
        return {"type": "http.request", "body": b"body", "more_body": False}

    class CancellingParser:
        def __init__(self, *args, **kwargs) -> None:
            pass

        def write(self, chunk: bytes) -> None:
            pass

        def finalize(self) -> None:
            raise asyncio.CancelledError

    TrackingReceiver.instances.clear()
    monkeypatch.setattr(multipart_module, "_MultipartReceiver", TrackingReceiver)
    monkeypatch.setattr(multipart_module, "MultipartParser", CancellingParser)

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(multipart_module.parse_multipart_request(streaming_request(receive)))

    assert TrackingReceiver.instances[0].clear_calls == 1
    assert TrackingReceiver.instances[0].file_data == bytearray()


def test_receiver_callback_value_error_propagates_and_cleans_up(monkeypatch) -> None:
    body = multipart_body(
        [
            ("kind", b"CURRICULUM", None, None),
            ("file", make_docx(), "curriculum.docx", DOCX_CONTENT_TYPE),
        ]
    )

    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    class ValueErrorReceiver(TrackingReceiver):
        def on_part_begin(self) -> None:
            raise ValueError("callback failure")

    TrackingReceiver.instances.clear()
    monkeypatch.setattr(multipart_module, "_MultipartReceiver", ValueErrorReceiver)

    with pytest.raises(ValueError, match="callback failure"):
        asyncio.run(multipart_module.parse_multipart_request(streaming_request(receive)))

    assert TrackingReceiver.instances[0].clear_calls == 1


def test_successful_transfer_clears_receiver_without_clearing_upload(monkeypatch) -> None:
    content = make_docx()
    body = multipart_body(
        [
            ("kind", b"CURRICULUM", None, None),
            ("file", content, "curriculum.docx", DOCX_CONTENT_TYPE),
        ]
    )
    sent = False

    async def receive():
        nonlocal sent
        if sent:
            return {"type": "http.request", "body": b"", "more_body": False}
        sent = True
        return {"type": "http.request", "body": body, "more_body": False}

    async def parse_and_read():
        parsed = await multipart_module.parse_multipart_request(
            streaming_request(receive)
        )
        try:
            return parsed.kind, await parsed.upload.read()
        finally:
            await parsed.upload.close()

    TrackingReceiver.instances.clear()
    monkeypatch.setattr(multipart_module, "_MultipartReceiver", TrackingReceiver)

    kind, uploaded_content = asyncio.run(parse_and_read())

    assert kind == "CURRICULUM"
    assert uploaded_content == content
    assert TrackingReceiver.instances[0].clear_calls == 1
    assert TrackingReceiver.instances[0].seen_names == set()
    assert TrackingReceiver.instances[0].file_name is None
    assert TrackingReceiver.instances[0].file_content_type == ""
    assert TrackingReceiver.instances[0].current_name is None
    assert not TrackingReceiver.instances[0].finished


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
