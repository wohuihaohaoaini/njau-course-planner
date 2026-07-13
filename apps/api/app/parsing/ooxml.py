from __future__ import annotations

from io import BytesIO
import re
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile


_CONTENT_TYPES_NAMESPACE = (
    "http://schemas.openxmlformats.org/package/2006/content-types"
)
_RELATIONSHIPS_NAMESPACE = (
    "http://schemas.openxmlformats.org/package/2006/relationships"
)
_INVALID_PERCENT_ESCAPE = re.compile(r"%(?![0-9A-Fa-f]{2})")
_WINDOWS_DRIVE = re.compile(r"^[A-Za-z]:")


class OOXMLPackageError(Exception):
    pass


def validate_ooxml_package(
    content: bytes, required_members: frozenset[str]
) -> None:
    try:
        with ZipFile(BytesIO(content)) as archive:
            members = frozenset(archive.namelist())
            if not required_members.issubset(members):
                raise OOXMLPackageError
            _validate_content_types(archive, members)
            for relationship_name in sorted(
                name for name in members if name.endswith(".rels")
            ):
                _validate_relationships(archive, members, relationship_name)
    except BadZipFile as error:
        raise OOXMLPackageError from error


def _validate_content_types(archive: ZipFile, members: frozenset[str]) -> None:
    root = _parse_xml(archive.read("[Content_Types].xml"))
    if root.tag != f"{{{_CONTENT_TYPES_NAMESPACE}}}Types":
        raise OOXMLPackageError
    override_tag = f"{{{_CONTENT_TYPES_NAMESPACE}}}Override"
    default_tag = f"{{{_CONTENT_TYPES_NAMESPACE}}}Default"
    for child in root:
        if child.tag == default_tag:
            continue
        if child.tag != override_tag:
            raise OOXMLPackageError
        part_name = child.attrib.get("PartName")
        if part_name is None or not part_name.startswith("/"):
            raise OOXMLPackageError
        member = _resolve_member_uri(part_name, (), allow_package_root=True)
        if member not in members:
            raise OOXMLPackageError


def _validate_relationships(
    archive: ZipFile, members: frozenset[str], relationship_name: str
) -> None:
    source_member = _relationship_source(relationship_name, members)
    root = _parse_xml(archive.read(relationship_name))
    if root.tag != f"{{{_RELATIONSHIPS_NAMESPACE}}}Relationships":
        raise OOXMLPackageError
    relationship_tag = f"{{{_RELATIONSHIPS_NAMESPACE}}}Relationship"
    base_parts = () if source_member is None else tuple(source_member.split("/")[:-1])
    for child in root:
        if child.tag != relationship_tag:
            raise OOXMLPackageError
        target = child.attrib.get("Target")
        if not target:
            raise OOXMLPackageError
        target_mode = child.attrib.get("TargetMode")
        if target_mode == "External":
            continue
        if target_mode not in {None, "Internal"}:
            raise OOXMLPackageError
        target_member = _resolve_member_uri(
            target,
            base_parts,
            allow_package_root=True,
            empty_member=source_member,
        )
        if target_member not in members:
            raise OOXMLPackageError


def _relationship_source(
    relationship_name: str, members: frozenset[str]
) -> str | None:
    if relationship_name == "_rels/.rels":
        return None
    parts = relationship_name.split("/")
    if (
        len(parts) < 3
        or parts[-2] != "_rels"
        or not parts[-1].endswith(".rels")
    ):
        raise OOXMLPackageError
    source_name = parts[-1][: -len(".rels")]
    if not source_name:
        raise OOXMLPackageError
    source_member = "/".join((*parts[:-2], source_name))
    if source_member not in members:
        raise OOXMLPackageError
    return source_member


def _resolve_member_uri(
    value: str,
    base_parts: tuple[str, ...],
    *,
    allow_package_root: bool,
    empty_member: str | None = None,
) -> str:
    if _INVALID_PERCENT_ESCAPE.search(value):
        raise OOXMLPackageError
    try:
        decoded = unquote(value, encoding="utf-8", errors="strict")
    except UnicodeDecodeError:
        raise OOXMLPackageError from None
    if any(ord(character) < 32 or ord(character) == 127 for character in decoded):
        raise OOXMLPackageError
    if "\\" in decoded or decoded.startswith("//") or _WINDOWS_DRIVE.match(decoded):
        raise OOXMLPackageError

    try:
        parsed = urlsplit(decoded)
    except ValueError:
        raise OOXMLPackageError from None
    if parsed.scheme or parsed.netloc or parsed.query:
        raise OOXMLPackageError
    path = parsed.path
    if not path:
        if parsed.fragment and empty_member is not None:
            return empty_member
        raise OOXMLPackageError

    resolved_parts = list(base_parts)
    # A single leading slash is an OPC package-root URI, never a host path.
    if path.startswith("/"):
        if not allow_package_root:
            raise OOXMLPackageError
        resolved_parts.clear()
        path = path[1:]
    for part in path.split("/"):
        if part in {"", "."}:
            continue
        if part == "..":
            if not resolved_parts:
                raise OOXMLPackageError
            resolved_parts.pop()
            continue
        if _WINDOWS_DRIVE.match(part):
            raise OOXMLPackageError
        resolved_parts.append(part)
    if not resolved_parts:
        raise OOXMLPackageError
    return "/".join(resolved_parts)


def _parse_xml(content: bytes) -> ElementTree.Element:
    try:
        return ElementTree.fromstring(content)
    except ElementTree.ParseError as error:
        raise OOXMLPackageError from error
