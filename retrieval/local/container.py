"""One-file binary container for the compact local index: named, checksummed, memory-mapped sections."""

from __future__ import annotations

import json
import mmap
import os
import struct
import tempfile
import zlib
from collections.abc import Mapping
from pathlib import Path

_MAGIC = b"DIVX"
_HEAD = struct.Struct("<4sHHI")
FORMAT_VERSION = 1
_ALIGN = 8


class IndexFormatError(RuntimeError):
    """Raised when the compact index is missing, truncated, corrupt, or written by another format version."""


def pack_sections(sections: Mapping[str, bytes]) -> bytes:
    """Lay the sections out behind a JSON directory of (offset, length, crc32)."""
    directory: dict[str, tuple[int, int, int]] = {}
    body = bytearray()
    for name, data in sections.items():
        directory[name] = (len(body), len(data), zlib.crc32(data))
        body += data
        body += b"\0" * (-len(body) % _ALIGN)
    header = json.dumps(directory, separators=(",", ":")).encode()
    header += b" " * (-(_HEAD.size + len(header)) % _ALIGN)
    return _HEAD.pack(_MAGIC, FORMAT_VERSION, 0, len(header)) + header + bytes(body)


def write_atomically(path: Path, data: bytes) -> None:
    """Write a file so readers see the old version or the new one, never half of it."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.chmod(temp_name, 0o644)
        os.replace(temp_name, path)
    except BaseException:
        Path(temp_name).unlink(missing_ok=True)
        raise


class SectionFile:
    """Read-only access to a packed container, memory-mapped so only the pages that are used get loaded."""

    def __init__(self, buffer: mmap.mmap | bytes, source: str) -> None:
        self._buffer = buffer
        self._view = memoryview(buffer)
        self._source = source
        if len(self._view) < _HEAD.size:
            raise IndexFormatError(f"{source}: too short to be a local index.")
        magic, version, _, header_length = _HEAD.unpack_from(self._view)
        if magic != _MAGIC or version != FORMAT_VERSION:
            raise IndexFormatError(f"{source}: not a version {FORMAT_VERSION} local index.")
        self._base = _HEAD.size + header_length
        try:
            self._directory: dict[str, list[int]] = json.loads(bytes(self._view[_HEAD.size : self._base]))
            end = max((offset + length for offset, length, _ in self._directory.values()), default=0)
        except (ValueError, TypeError) as exc:
            raise IndexFormatError(f"{source}: unreadable section directory.") from exc
        if self._base + end > len(self._view):
            raise IndexFormatError(f"{source}: truncated.")

    @classmethod
    def open(cls, path: Path) -> SectionFile:
        try:
            with path.open("rb") as handle:
                try:
                    return cls(mmap.mmap(handle.fileno(), 0, access=mmap.ACCESS_READ), str(path))
                except (OSError, ValueError):
                    return cls(handle.read(), str(path))
        except OSError as exc:
            raise IndexFormatError(f"{path}: cannot be opened ({exc.__class__.__name__}).") from exc

    def view(self, name: str) -> memoryview:
        """Return a section after checking its checksum."""
        try:
            offset, length, crc = self._directory[name]
        except KeyError as exc:
            raise IndexFormatError(f"{self._source}: section {name!r} is missing.") from exc
        section = self._view[self._base + offset : self._base + offset + length]
        if zlib.crc32(section) != crc:
            raise IndexFormatError(f"{self._source}: section {name!r} is corrupt.")
        return section

    def json(self, name: str) -> object:
        return json.loads(bytes(self.view(name)))
