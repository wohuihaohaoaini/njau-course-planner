from __future__ import annotations

from io import BytesIO
import re
from urllib.parse import quote, unquote, urlsplit
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile, ZipInfo


_CONTENT_TYPES_NAMESPACE = (
    "http://schemas.openxmlformats.org/package/2006/content-types"
)
_RELATIONSHIPS_NAMESPACE = (
    "http://schemas.openxmlformats.org/package/2006/relationships"
)
_OFFICE_DOCUMENT_TYPES = frozenset(
    {
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",
        "http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument",
    }
)
_INVALID_PERCENT_ESCAPE = re.compile(r"%(?![0-9A-Fa-f]{2})")
_WINDOWS_DRIVE = re.compile(r"^[A-Za-z]:")
_URI_SEGMENT_SAFE = "!$&'()*+,-.:;=@_~"


class OOXMLPackageError(Exception):
    pass


def validate_ooxml_package(
    content: bytes,
    required_members: frozenset[str],
    main_part: str,
) -> None:
    try:
        with ZipFile(BytesIO(content)) as archive:
            members = _canonical_member_map(archive.infolist())
            if not required_members.issubset(members) or main_part not in members:
                raise OOXMLPackageError
            _validate_content_types(archive, members)
            for relationship_name in sorted(
                name for name in members if name.endswith(".rels")
            ):
                _validate_relationships(
                    archive,
                    members,
                    relationship_name,
                    main_part,
                )
    except BadZipFile as error:
        raise OOXMLPackageError from error


def _canonical_member_map(member_infos: list[ZipInfo]) -> dict[str, ZipInfo]:
    members: dict[str, ZipInfo] = {}
    for member_info in member_infos:
        raw_name = member_info.orig_filename
        logical_name = _canonical_member_name(raw_name)
        if logical_name in members:
            raise OOXMLPackageError
        members[logical_name] = member_info
    return members


def _canonical_member_name(raw_name: str) -> str:
    if raw_name == "[Content_Types].xml":
        return raw_name
    if (
        not raw_name
        or raw_name.startswith("/")
        or "\\" in raw_name
        or _has_control_character(raw_name)
    ):
        raise OOXMLPackageError
    raw_parts = raw_name.split("/")
    if any(part in {"", ".", ".."} for part in raw_parts):
        raise OOXMLPackageError
    logical_parts = tuple(_decode_canonical_segment(part) for part in raw_parts)
    if _WINDOWS_DRIVE.match(logical_parts[0]):
        raise OOXMLPackageError
    return "/".join(logical_parts)


def _validate_content_types(archive: ZipFile, members: dict[str, ZipInfo]) -> None:
    root = _parse_xml(archive.read(members["[Content_Types].xml"]))
    if root.tag != f"{{{_CONTENT_TYPES_NAMESPACE}}}Types":
        raise OOXMLPackageError
    override_tag = f"{{{_CONTENT_TYPES_NAMESPACE}}}Override"
    default_tag = f"{{{_CONTENT_TYPES_NAMESPACE}}}Default"
    defaults: dict[str, str] = {}
    overrides: dict[str, str] = {}
    for child in root:
        if child.tag == default_tag:
            extension = _required_attribute(child, "Extension")
            content_type = _required_attribute(child, "ContentType")
            _record_declaration(defaults, extension, content_type)
            continue
        if child.tag != override_tag:
            raise OOXMLPackageError
        part_name = _required_attribute(child, "PartName")
        content_type = _required_attribute(child, "ContentType")
        member = _resolve_part_uri(part_name, (), require_package_root=True)
        if member not in members:
            raise OOXMLPackageError
        _record_declaration(overrides, member, content_type)


def _record_declaration(declarations: dict[str, str], key: str, value: str) -> None:
    existing = declarations.get(key)
    if existing is not None and existing != value:
        raise OOXMLPackageError
    declarations[key] = value


def _validate_relationships(
    archive: ZipFile,
    members: dict[str, ZipInfo],
    relationship_name: str,
    main_part: str,
) -> None:
    source_member = _relationship_source(relationship_name, members)
    root = _parse_xml(archive.read(members[relationship_name]))
    if root.tag != f"{{{_RELATIONSHIPS_NAMESPACE}}}Relationships":
        raise OOXMLPackageError
    relationship_tag = f"{{{_RELATIONSHIPS_NAMESPACE}}}Relationship"
    base_parts = () if source_member is None else tuple(source_member.split("/")[:-1])
    identifiers: set[str] = set()
    office_document_targets: list[str | None] = []
    for child in root:
        if child.tag != relationship_tag:
            raise OOXMLPackageError
        identifier = _required_attribute(child, "Id")
        relationship_type = _required_attribute(child, "Type")
        target = _required_attribute(child, "Target")
        if identifier in identifiers:
            raise OOXMLPackageError
        identifiers.add(identifier)

        target_mode = child.attrib.get("TargetMode")
        if target_mode not in {None, "Internal", "External"}:
            raise OOXMLPackageError
        target_member: str | None = None
        if target_mode != "External":
            target_member = _resolve_part_uri(target, base_parts)
            if target_member not in members:
                raise OOXMLPackageError
        if source_member is None and relationship_type in _OFFICE_DOCUMENT_TYPES:
            office_document_targets.append(target_member)

    if source_member is None and office_document_targets != [main_part]:
        raise OOXMLPackageError


def _relationship_source(
    relationship_name: str, members: dict[str, ZipInfo]
) -> str | None:
    if relationship_name == "_rels/.rels":
        return None
    parts = relationship_name.split("/")
    if len(parts) < 3 or parts[-2] != "_rels" or not parts[-1].endswith(".rels"):
        raise OOXMLPackageError
    source_name = parts[-1][: -len(".rels")]
    if not source_name:
        raise OOXMLPackageError
    source_member = "/".join((*parts[:-2], source_name))
    if source_member not in members:
        raise OOXMLPackageError
    return source_member


def _resolve_part_uri(
    raw_value: str,
    base_parts: tuple[str, ...],
    *,
    require_package_root: bool = False,
) -> str:
    if (
        "\\" in raw_value
        or "?" in raw_value
        or "#" in raw_value
        or _has_control_character(raw_value)
    ):
        raise OOXMLPackageError
    try:
        parsed = urlsplit(raw_value)
    except ValueError:
        raise OOXMLPackageError from None
    if parsed.scheme or parsed.netloc or parsed.query or parsed.fragment:
        raise OOXMLPackageError
    raw_path = parsed.path
    package_root = raw_path.startswith("/")
    if require_package_root and not package_root:
        raise OOXMLPackageError
    if package_root:
        if raw_path.startswith("//"):
            raise OOXMLPackageError
        resolved_parts: list[str] = []
        raw_path = raw_path[1:]
    else:
        resolved_parts = list(base_parts)
    if not raw_path:
        raise OOXMLPackageError

    for raw_part in raw_path.split("/"):
        if raw_part in {"", "."}:
            raise OOXMLPackageError
        if raw_part == "..":
            if not resolved_parts:
                raise OOXMLPackageError
            resolved_parts.pop()
            continue
        decoded_part = _decode_canonical_segment(raw_part)
        if decoded_part in {".", ".."} or "/" in decoded_part or "\\" in decoded_part:
            raise OOXMLPackageError
        if not resolved_parts and _WINDOWS_DRIVE.match(decoded_part):
            raise OOXMLPackageError
        resolved_parts.append(decoded_part)
    if not resolved_parts:
        raise OOXMLPackageError
    return "/".join(resolved_parts)


def _decode_canonical_segment(raw_segment: str) -> str:
    if _INVALID_PERCENT_ESCAPE.search(raw_segment):
        raise OOXMLPackageError
    try:
        decoded = unquote(raw_segment, encoding="utf-8", errors="strict")
    except UnicodeDecodeError:
        raise OOXMLPackageError from None
    if (
        not decoded
        or _has_control_character(decoded)
        or "/" in decoded
        or "\\" in decoded
        or quote(decoded, safe=_URI_SEGMENT_SAFE) != raw_segment
    ):
        raise OOXMLPackageError
    return decoded


def _required_attribute(element: ElementTree.Element, name: str) -> str:
    value = element.attrib.get(name)
    if value is None or not value or value != value.strip():
        raise OOXMLPackageError
    return value


def _has_control_character(value: str) -> bool:
    return any(ord(character) < 32 or ord(character) == 127 for character in value)


def _parse_xml(content: bytes) -> ElementTree.Element:
    try:
        return ElementTree.fromstring(content)
    except ElementTree.ParseError as error:
        raise OOXMLPackageError from error
