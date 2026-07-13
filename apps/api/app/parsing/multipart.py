from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO

from fastapi import Request
from python_multipart.exceptions import FormParserError, MultipartParseError
from python_multipart.multipart import MultipartParser, parse_options_header
from starlette.datastructures import Headers, UploadFile

from app.parsing.file_validation import MAXIMUM_UPLOAD_BYTES


MAXIMUM_REQUEST_BYTES = MAXIMUM_UPLOAD_BYTES + 64 * 1024
MAXIMUM_FIELD_BYTES = 128
MAXIMUM_HEADER_BYTES = 4096


class MultipartRequestError(Exception):
    def __init__(self, code: str, status_code: int = 422) -> None:
        self.code = code
        self.status_code = status_code
        super().__init__(code)


@dataclass(slots=True)
class ParsedMultipart:
    kind: str
    upload: UploadFile


class _MultipartReceiver:
    def __init__(self) -> None:
        self.file_data = bytearray()
        self.kind_data = bytearray()
        self.current_name: str | None = None
        self.current_header_field = bytearray()
        self.current_header_value = bytearray()
        self.current_headers: dict[bytes, bytes] = {}
        self.seen_names: set[str] = set()
        self.file_name: str | None = None
        self.file_content_type = ""
        self.finished = False

    @property
    def callbacks(self) -> dict[str, object]:
        return {
            "on_part_begin": self.on_part_begin,
            "on_part_data": self.on_part_data,
            "on_part_end": self.on_part_end,
            "on_header_field": self.on_header_field,
            "on_header_value": self.on_header_value,
            "on_header_end": self.on_header_end,
            "on_headers_finished": self.on_headers_finished,
            "on_end": self.on_end,
        }

    def clear(self) -> None:
        self.file_data.clear()
        self.kind_data.clear()
        self.current_header_field.clear()
        self.current_header_value.clear()
        self.current_headers.clear()
        self.seen_names.clear()
        self.current_name = None
        self.file_name = None
        self.file_content_type = ""
        self.finished = False

    def on_part_begin(self) -> None:
        self.current_name = None
        self.current_headers = {}

    def on_header_field(self, data: bytes, start: int, end: int) -> None:
        self.current_header_field.extend(data[start:end])

    def on_header_value(self, data: bytes, start: int, end: int) -> None:
        self.current_header_value.extend(data[start:end])

    def on_header_end(self) -> None:
        name = bytes(self.current_header_field).strip().lower()
        value = bytes(self.current_header_value).strip()
        if not name or name in self.current_headers:
            raise MultipartRequestError("MALFORMED_MULTIPART")
        self.current_headers[name] = value
        self.current_header_field.clear()
        self.current_header_value.clear()

    def on_headers_finished(self) -> None:
        disposition, options = parse_options_header(
            self.current_headers.get(b"content-disposition")
        )
        raw_name = options.get(b"name")
        if disposition != b"form-data" or raw_name is None:
            raise MultipartRequestError("MALFORMED_MULTIPART")
        try:
            name = raw_name.decode("utf-8")
        except UnicodeDecodeError:
            raise MultipartRequestError("MALFORMED_MULTIPART") from None
        if name not in {"kind", "file"} or name in self.seen_names:
            raise MultipartRequestError("INVALID_MULTIPART_FIELDS")
        self.seen_names.add(name)
        self.current_name = name

        raw_filename = options.get(b"filename")
        if name == "kind":
            if raw_filename is not None:
                raise MultipartRequestError("INVALID_MULTIPART_FIELDS")
            return
        if raw_filename is None:
            raise MultipartRequestError("INVALID_MULTIPART_FIELDS")
        try:
            self.file_name = raw_filename.decode("utf-8")
        except UnicodeDecodeError:
            raise MultipartRequestError("MALFORMED_MULTIPART") from None
        self.file_content_type = self.current_headers.get(b"content-type", b"").decode(
            "latin-1"
        )

    def on_part_data(self, data: bytes, start: int, end: int) -> None:
        length = end - start
        if self.current_name == "file":
            if len(self.file_data) + length > MAXIMUM_UPLOAD_BYTES:
                raise MultipartRequestError("FILE_TOO_LARGE", status_code=400)
            self.file_data.extend(data[start:end])
            return
        if self.current_name == "kind":
            if len(self.kind_data) + length > MAXIMUM_FIELD_BYTES:
                raise MultipartRequestError("MULTIPART_FIELD_TOO_LARGE")
            self.kind_data.extend(data[start:end])
            return
        raise MultipartRequestError("MALFORMED_MULTIPART")

    def on_part_end(self) -> None:
        self.current_name = None

    def on_end(self) -> None:
        self.finished = True

    def result(self) -> ParsedMultipart:
        if not self.finished or self.seen_names != {"kind", "file"}:
            raise MultipartRequestError("INVALID_MULTIPART_FIELDS")
        try:
            kind = self.kind_data.decode("utf-8")
        except UnicodeDecodeError:
            raise MultipartRequestError("MALFORMED_MULTIPART") from None
        stream = BytesIO(bytes(self.file_data))
        upload = UploadFile(
            file=stream,
            size=len(self.file_data),
            filename=self.file_name,
            headers=Headers({"content-type": self.file_content_type}),
        )
        return ParsedMultipart(kind=kind, upload=upload)


async def parse_multipart_request(request: Request) -> ParsedMultipart:
    content_type, options = parse_options_header(request.headers.get("content-type"))
    boundary = options.get(b"boundary")
    if content_type != b"multipart/form-data" or not boundary:
        raise MultipartRequestError("MALFORMED_MULTIPART")

    receiver = _MultipartReceiver()
    try:
        parser = MultipartParser(
            boundary,
            receiver.callbacks,
            max_header_count=4,
            max_header_size=MAXIMUM_HEADER_BYTES,
        )
        request_bytes = 0
        async for chunk in request.stream():
            request_bytes += len(chunk)
            if request_bytes > MAXIMUM_REQUEST_BYTES:
                raise MultipartRequestError("REQUEST_TOO_LARGE", status_code=400)
            parser.write(chunk)
        parser.finalize()
        return receiver.result()
    except (FormParserError, MultipartParseError, ValueError, UnicodeError):
        raise MultipartRequestError("MALFORMED_MULTIPART") from None
    finally:
        receiver.clear()
