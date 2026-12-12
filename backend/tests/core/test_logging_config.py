"""A console that is not UTF-8 must never make a print raise.

On a Windows console in cp1252 (or cp720 on an Arabic system) a ``print`` of a
check mark raised ``UnicodeEncodeError`` inside the NORA seeders' ``try``, so a
seeder whose data was already committed was logged as FAILED.
"""

from __future__ import annotations

import io
import logging

import pytest

from app.core import logging_config
from app.core.logging_config import configure_logging, make_console_streams_safe


def _console(encoding: str) -> tuple[io.TextIOWrapper, io.BytesIO]:
    raw = io.BytesIO()
    return io.TextIOWrapper(raw, encoding=encoding, errors="strict"), raw


@pytest.mark.parametrize("encoding", ["cp1252", "cp720"])
def test_non_utf8_stream_escapes_what_it_cannot_encode(encoding):
    stream, raw = _console(encoding)
    with pytest.raises(UnicodeEncodeError):
        stream.write("[seed] ✓ Seeded")

    make_console_streams_safe([stream])
    print("[seed] ✓ Seeded — الرياض", file=stream)
    stream.flush()

    out = raw.getvalue().decode(encoding)
    assert "\\u2713 Seeded" in out
    assert stream.encoding == encoding
    assert stream.errors == "backslashreplace"


@pytest.mark.parametrize("encoding", ["utf-8", "UTF8", "utf-8-sig"])
def test_utf8_stream_is_left_strict(encoding):
    stream, raw = _console(encoding)
    make_console_streams_safe([stream])
    assert stream.errors == "strict"
    stream.write("✓")
    stream.flush()
    assert raw.getvalue().decode("utf-8-sig") == "✓"


def test_streams_without_reconfigure_or_closed_are_skipped():
    class Plain:
        encoding = "cp1252"

    closed, _ = _console("cp1252")
    closed.close()
    make_console_streams_safe([Plain(), closed, object()])


def test_configure_logging_makes_stdout_and_stderr_safe(monkeypatch):
    out, out_raw = _console("cp1252")
    err, _ = _console("cp1252")
    monkeypatch.setattr(logging_config.sys, "stdout", out)
    monkeypatch.setattr(logging_config.sys, "stderr", err)
    root = logging.getLogger()
    saved_handlers, saved_level = root.handlers[:], root.level
    try:
        configure_logging(environment="development")
        assert out.errors == "backslashreplace"
        assert err.errors == "backslashreplace"
        logging.getLogger("seed").warning("✓ done")
        out.flush()
        assert "\\u2713 done" in out_raw.getvalue().decode("cp1252")
    finally:
        for handler in root.handlers[:]:
            root.removeHandler(handler)
        for handler in saved_handlers:
            root.addHandler(handler)
        root.setLevel(saved_level)
