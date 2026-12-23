"""Look for organization names, people and secrets in the files, the history and GitHub.

    python scripts/sanitize/scan.py tree      # tracked files: content, names, metadata
    python scripts/sanitize/scan.py history   # every ref: blobs, paths, messages, authors, refs
    python scripts/sanitize/scan.py github    # read-only, through the gh command

Exit code 1 when a finding is left. Values are masked: the output says where, never what.

The names to look for are not in this file, because that would publish them. They are
in ``terms.local.txt`` beside it (git-ignored) or the file named by ``SANITIZE_TERMS``:
one ``category<TAB>regular expression`` a line, matched without regard to case. A scan
without that file stops, unless ``--generic-only`` asks for the generic rules alone.

``allow.txt`` lists accepted findings as ``rule<TAB>path glob<TAB>reason``. Content that
the upstream project published is checked for the names, not with the generic rules.
Pixels are not read: look at every picture by eye before a release.
"""

from __future__ import annotations

import argparse
import base64
import collections
import concurrent.futures
import fnmatch
import io
import json
import os
import re
import struct
import subprocess
import sys
import zipfile
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
UPSTREAM = "refs/remotes/upstream/"
MAX_BYTES = 60_000_000

# Regulators and public portals the platform refers to on purpose.
PUBLIC_HOSTS = rb"(?:dga|sdaia|nca|cst|my|data|ndmo|dgp\.sdaia|oss\.dga|design\.dga|raqmi\.dga)"

GENERIC = {
    "secret": [
        rb"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----\s+[A-Za-z0-9+/]{40}",
        rb"\bAKIA[0-9A-Z]{16}\b",
        rb"\bgh[pousr]_[A-Za-z0-9]{36,}\b",
        rb"\bgithub_pat_[A-Za-z0-9_]{40,}\b",
        rb"\bxox[abprs]-[A-Za-z0-9-]{20,}",
        rb"\bAIza[0-9A-Za-z_-]{35}\b",
        rb"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}\b",
        rb"\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}",
    ],
    "personal-email": [
        rb"\b[A-Za-z0-9._%+-]{4,}@(?:gmail|hotmail|outlook|live|yahoo|icloud)\.com\b",
        rb"\b[A-Za-z0-9._%+-]+@[a-z0-9.-]+\.gov\.sa\b",
    ],
    "government-host": [
        rb"https?://(?!(?:www\.)?" + PUBLIC_HOSTS + rb"\.gov\.sa)[a-z0-9.-]+\.gov\.sa\b",
    ],
    "private-address": [
        rb"\bhttps?://(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}\b",
    ],
    "classification-label": [
        rb"<User[N]ame>[^<]+",
        rb'name="[C]lassification"',
        rb"<Label[S]tring>",
    ],
    "user-path": [rb"[A-Z]:\\{1,2}Users\\{1,2}(?!me\b|user\b|you\b|username\b|<)[A-Za-z0-9._-]+"],
}
METADATA_KEYS = re.compile(
    rb"<(?:dc:creator|cp:lastModifiedBy|Company|Manager)>([^<]+)<|/(?:Author|Company)\s*\(([^)]+)\)"
)
METADATA_OK = re.compile(rb"^(?:govorg|turbo ea|openpyxl|xlsxwriter|microsoft|python|\s)*$", re.I)


def git(*args: str) -> bytes:
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, check=True).stdout


def load_terms(generic_only: bool) -> list[tuple[str, re.Pattern[bytes]]]:
    rules = [(k, re.compile(b"|".join(v), 0)) for k, v in GENERIC.items()]
    if generic_only:
        return rules
    path = Path(os.environ.get("SANITIZE_TERMS") or HERE / "terms.local.txt")
    if not path.exists():
        sys.exit(f"No terms file at {path}. See the top of scan.py, or use --generic-only.")
    found: dict[str, list[str]] = collections.defaultdict(list)
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.startswith("#"):
            category, _, pattern = line.partition("\t")
            found[category.strip()].append(pattern.strip())
    names = []
    for category, patterns in found.items():
        # Bytes patterns fold ASCII case only, which is what Latin names need;
        # Arabic has no case.
        source = "|".join(patterns).encode("utf-8")
        names.append((f"name:{category}", re.compile(source, re.I)))
    return names + rules


def allowed() -> list[tuple[str, str]]:
    path = HERE / "allow.txt"
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines() if path.exists() else []:
        if line.strip() and not line.startswith("#"):
            rule, glob, reason = line.split("\t")
            assert reason.strip(), line
            rows.append((rule, glob))
    return rows


def decoded(data: bytes) -> bytes:
    """Text an office file hides from a plain search: UTF-16, and labels in base64."""
    out = data.replace(b"\0", b"") if b"\0" in data else data
    for run in re.findall(rb"[A-Za-z0-9+/]{80,}={0,2}", data):
        try:
            out += b"\n" + base64.b64decode(run + b"=" * (-len(run) % 4))
        except ValueError:
            pass
    return out


def parts(name: str, data: bytes, depth: int = 0) -> list[tuple[str, bytes]]:
    """What can be read in a file: members of an archive, metadata of an image."""
    low = name.lower()
    if depth and re.search(r"!(?:customXml/|docProps/|.*printerSettings)", name):
        return [(name, decoded(data))]
    if data[:4] == b"PK\x03\x04" and depth < 3:
        out = []
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                for info in z.infolist():
                    out.append((f"{name}!{info.filename}", info.filename.encode()))
                    if info.file_size < MAX_BYTES:
                        out += parts(f"{name}!{info.filename}", z.read(info), depth + 1)
        except (zipfile.BadZipFile, RuntimeError, zlib.error, NotImplementedError):
            return [(name, b"")]
        return out
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        out, at = b"", 8
        while at + 8 <= len(data):
            size, kind = struct.unpack(">I4s", data[at : at + 8])
            body = data[at + 8 : at + 8 + size]
            if kind in (b"tEXt", b"iTXt", b"eXIf"):
                out += body + b"\n"
            elif kind == b"zTXt":
                try:
                    out += zlib.decompress(body.split(b"\0", 1)[1][1:]) + b"\n"
                except (zlib.error, IndexError):
                    pass
            at += size + 12
        return [(name, out)]
    if data[:2] == b"\xff\xd8":
        out, at = b"", 2
        while at + 4 <= len(data) and data[at] == 0xFF and data[at + 1] != 0xDA:
            size = struct.unpack(">H", data[at + 2 : at + 4])[0]
            if data[at + 1] >= 0xE0:
                out += data[at + 4 : at + 2 + size] + b"\n"
            at += 2 + size
        return [(name, out)]
    if data[:4] == b"%PDF":
        out = data
        for m in re.finditer(rb"stream\r?\n(.*?)endstream", data, re.S):
            try:
                out += zlib.decompress(m.group(1))
            except zlib.error:
                pass
        return [(name, out)]
    if b"\0" in data[:4096] or low.endswith((".woff", ".woff2", ".ico", ".gif", ".webp")):
        return [(name, b"")]
    return [(name, data)]


Finding = tuple[str, str, int]  # rule, where, count
_RULES: list[tuple[str, re.Pattern[bytes]]] = []


def _init(generic_only: bool, root: Path | None = None) -> None:
    global _RULES, ROOT
    ROOT = root or ROOT
    _RULES = load_terms(generic_only)


def check(name: str, data: bytes, ours: bool = True) -> list[Finding]:
    found: collections.Counter[tuple[str, str]] = collections.Counter()
    for where, text in parts(name, data):
        for rule, pattern in _RULES:
            if not ours and not rule.startswith("name:"):
                continue
            n = sum(1 for _ in pattern.finditer(text))
            if n:
                found[(rule, where)] += n
        if ours and ("docProps/" in where or data[:4] == b"%PDF"):
            for m in METADATA_KEYS.finditer(text):
                if not METADATA_OK.match(m.group(1) or m.group(2)):
                    found[("document-author", where)] += 1
    for rule, pattern in _RULES:
        if rule.startswith("name:") and pattern.search(name.encode()):
            found[(rule + ":path", name)] += 1
    return [(r, w, n) for (r, w), n in found.items()]


def upstream_blobs() -> set[str]:
    refs = git("for-each-ref", "--format=%(refname)", UPSTREAM).decode().split()
    if not refs:
        return set()
    return {
        row[:40]
        for row in git("rev-list", "--objects", *refs).decode("utf8", "replace").splitlines()
    }


def _tree_file(row: tuple[str, bool]) -> list[Finding]:
    name, ours = row
    path = ROOT / name
    return check(name, path.read_bytes(), ours) if path.is_file() else []


def scan_tree(jobs: int, generic_only: bool) -> list[Finding]:
    theirs = upstream_blobs()
    rows = []
    for line in git("ls-files", "-s", "-z").split(b"\0"):
        if line:
            meta, _, name = line.partition(b"\t")
            rows.append((name.decode("utf8", "replace"), meta.split()[1].decode() not in theirs))
    untracked = git("ls-files", "-o", "--exclude-standard", "-z").split(b"\0")
    rows += [(n.decode("utf8", "replace"), True) for n in untracked if n]
    with concurrent.futures.ProcessPoolExecutor(
        jobs, initializer=_init, initargs=(generic_only, ROOT)
    ) as pool:
        return [f for found in pool.map(_tree_file, rows, chunksize=40) for f in found]


def _blobs(rows: list[tuple[str, str]]) -> list[Finding]:
    out: list[Finding] = []
    with subprocess.Popen(
        ["git", "cat-file", "--batch"], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE
    ) as proc:
        assert proc.stdin and proc.stdout
        for sha, name in rows:
            proc.stdin.write(sha.encode() + b"\n")
            proc.stdin.flush()
            size = int(proc.stdout.readline().split()[2])
            data = proc.stdout.read(size + 1)[:-1]
            if size < MAX_BYTES:
                out += [(r, f"{sha[:10]}:{w}", n) for r, w, n in check(name, data)]
        proc.stdin.close()
    return out


def scan_history(jobs: int, generic_only: bool) -> list[Finding]:
    """Everything reachable from a ref, a stash or a reflog that upstream does not have."""
    _init(generic_only)
    bound = ["--all", "--reflog", "--not", f"--glob={UPSTREAM}*"]
    names: dict[str, str] = {}
    for row in git("rev-list", "--objects", *bound).decode("utf8", "replace").splitlines():
        sha, _, name = row.partition(" ")
        if name:
            names[sha] = name
    feed = "\n".join(names).encode()
    kinds = subprocess.run(
        ["git", "cat-file", "--batch-check=%(objectname) %(objecttype)"],
        cwd=ROOT, input=feed, capture_output=True, check=True,
    ).stdout.decode()  # fmt: skip
    blobs = [r.split()[0] for r in kinds.splitlines() if r.endswith(" blob")]
    # Neighbours are often versions of one large file: deal them out, so no worker gets them all.
    chunks = [[(s, names[s]) for s in blobs[i :: jobs * 6]] for i in range(jobs * 6)]
    out: list[Finding] = []
    with concurrent.futures.ProcessPoolExecutor(
        jobs, initializer=_init, initargs=(generic_only, ROOT)
    ) as pool:
        for found in pool.map(_blobs, chunks):
            out += found
    log = git("log", "--format=%H%x00%an <%ae> %cn <%ce>%x00%B%x01", *bound)
    for entry in log.split(b"\x01"):
        if entry.count(b"\0") == 2:
            sha, who, message = entry.strip().split(b"\0")
            short = sha[:10].decode()
            out += [(f"{r}:author", short, n) for r, _, n in check("commit", who)]
            out += [(f"{r}:message", short, n) for r, _, n in check("commit", message)]
    for ref in git("for-each-ref", "--format=%(refname) %(contents)").splitlines():
        out += [
            (f"{r}:ref", "ref " + ref.split(b" ")[0].decode()[:24] + "…", n)
            for r, _, n in check("ref", ref)
        ]
    print(
        f"history: {len(blobs)} files and {log.count(bytes([1]))} commits that upstream does not have"
    )
    return out


def scan_github(generic_only: bool) -> list[Finding]:
    """What GitHub keeps outside the refs. Reads only."""
    _init(generic_only)

    def api(path: str) -> bytes:
        done = subprocess.run(
            ["gh", "api", "--paginate", path], cwd=ROOT, capture_output=True, timeout=300
        )
        if done.returncode:
            print(f"github: {path.split('?')[0]} not readable: {done.stderr.decode()[:90].strip()}")
        return done.stdout if not done.returncode else b""

    url = git("remote", "get-url", "origin").decode().strip().removesuffix(".git")
    repo = "/".join(url.split("/")[-2:])
    base = f"repos/{repo}"
    out: list[Finding] = []
    for what, path in {
        "repository": base,
        "branches": f"{base}/branches?per_page=100",
        "tags": f"{base}/tags?per_page=100",
        "pull requests": f"{base}/pulls?state=all&per_page=100",
        "pull request comments": f"{base}/pulls/comments?per_page=100",
        "issue comments": f"{base}/issues/comments?per_page=100",
        "releases": f"{base}/releases?per_page=100",
        "workflow runs": f"{base}/actions/runs?per_page=100",
        "artifacts": f"{base}/actions/artifacts?per_page=100",
        "caches": f"{base}/actions/caches?per_page=100",
    }.items():
        data = api(path)
        out += [(r, f"github {what}", n) for r, _, n in check(what, data) if n]
    return out


def main() -> int:
    global ROOT
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("mode", choices=("tree", "history", "github"))
    ap.add_argument("--generic-only", action="store_true")
    ap.add_argument("--repo", type=Path, default=ROOT, help="another local repository to scan")
    ap.add_argument("--jobs", type=int, default=max(2, (os.cpu_count() or 4) // 2))
    ap.add_argument("--json", type=Path, help="write every finding here (masked as well)")
    ap.add_argument("--limit", type=int, default=40, help="places shown per rule")
    args = ap.parse_args()
    ROOT = args.repo.resolve()
    if args.mode == "tree":
        found = scan_tree(args.jobs, args.generic_only)
    elif args.mode == "history":
        found = scan_history(args.jobs, args.generic_only)
    else:
        found = scan_github(args.generic_only)
    rules = allowed()

    def accepted(f: Finding) -> bool:
        where = re.sub(r"^[0-9a-f]{10}:", "", f[1])
        return any(fnmatch.fnmatch(f[0], r) and fnmatch.fnmatch(where, g) for r, g in rules)

    left = [f for f in found if not accepted(f)]
    if args.json:
        args.json.write_text(
            json.dumps(sorted(left), ensure_ascii=False, indent=1), encoding="utf-8"
        )
    by_rule: dict[str, list[Finding]] = collections.defaultdict(list)
    for f in left:
        by_rule[f[0]].append(f)
    for rule, rows in sorted(by_rule.items()):
        print(f"\n{rule}: {sum(r[2] for r in rows)} in {len(rows)} places")
        for _, where, n in sorted(rows, key=lambda r: -r[2])[: args.limit]:
            print(f"  {n:6}  {where}")
    print(
        f"\n{args.mode}: {len(left)} findings left, {len(found) - len(left)} accepted in allow.txt"
    )
    return 1 if left else 0


if __name__ == "__main__":
    sys.exit(main())
