"""Create redistributable Windows and source archives from an explicit allowlist."""

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "release"
VERSION = json.loads((ROOT / "package.json").read_bytes())["version"]
NAME = f"Currency-Pilot-{VERSION}"
EXE = OUT / "Currency Pilot.exe"
NOTICES = OUT / "NOTICES.txt"


def licenses():
    env = os.environ.copy()
    home = Path(env.get("CARGO_HOME", Path.home() / ".cargo"))
    cmd = [
        "cargo",
        "tree",
        "--manifest-path",
        str(ROOT / "desktop/Cargo.toml"),
        "--locked",
        "--offline",
        "--target",
        "x86_64-pc-windows-msvc",
        "--prefix",
        "none",
        "-e",
        "normal",
        "--format",
        "{p}|{l}",
    ]
    report = subprocess.check_output(cmd, env=env, encoding="utf8")
    rows = {}
    for line in report.splitlines():
        if line.startswith("currency-pilot "):
            continue
        m = re.fullmatch(
            r"(\S+) v([^ |]+)(?: \(proc-macro\))?\|(.+?)(?: \(\*\))?", line
        )
        if not m:
            raise RuntimeError("Unknown Cargo report row " + line)
        name, version, license_id = m.groups()
        rows[name, version] = license_id
    if len(rows) < 80:
        raise RuntimeError("Incomplete package tree")
    registry = home / "registry/src"
    titles = []
    snippets = {}
    for (name, version), tag in sorted(rows.items()):
        crate = next(registry.glob(f"*/{name}-{version}"))
        files = [
            p
            for p in sorted(crate.iterdir())
            if p.is_file()
            and p.name.lower().startswith(
                ("license", "copying", "licence", "notice", "copyright")
            )
        ]
        if not files:
            if name.startswith("webview2-com"):
                files = [ROOT / "tools/licenses/webview2-rs.txt"]
            elif name == "alloc-stdlib":
                files = [next(registry.glob("*/alloc-no-stdlib-3.0.0/LICENSE"))]
            elif tag == "MPL-2.0":
                files = [next(registry.glob("*/cssparser-0.38.0/LICENSE"))]
            else:
                raise RuntimeError(f"Find missing notice for {name} {version} ({tag})")
        ids = []
        for file in files:
            text = file.read_text("utf8", errors="replace").strip()
            if text:
                ids.append(str(snippets.setdefault(text, len(snippets) + 1)))
        titles.append(f"{name} {version}    {tag}    {', '.join(ids)}")
    lines = [
        "Currency Pilot " + VERSION + " for Windows x64",
        "This product isn't affiliated with or endorsed by Grinding Gear Games in any way.",
        "Currency names, exchange data and game assets remain the property of their owners.",
        "Hourly public exchange data from Grinding Gear Games, identifiers from PoE2 Scout,",
        "and fee information from PoE2DB. Data sources are linked in README.md.",
        "Microsoft Edge WebView2 Runtime is supplied separately by Microsoft.",
        "The interface illustrations were created with OpenAI's built-in GPT Image tool.",
        "Cinzel is included under the following license.",
        "",
        (ROOT / "ui/type/OFL.txt").read_text("utf8").strip(),
        "",
        "This application uses unmodified Rust libraries. Their source is available",
        "at https://crates.io/crates/<package>/<version> using the entries below.",
        "The source archive includes Cargo.lock with exact versions and checksums.",
        "",
        "Rust dependency, license expression and included notice numbers",
        *titles,
    ]
    for text, number in snippets.items():
        lines.extend(["", "=" * 64, f"Notice {number}", "=" * 64, text])
    NOTICES.write_text("\n".join(lines) + "\n", "utf8")
    shutil.copyfile(NOTICES, ROOT / "NOTICES.txt")
    print(len(rows), "dependencies and", len(snippets), "distinct notices")


def bundle(name, files):
    final = OUT / (NAME + "-" + name + ".zip")
    with ZipFile(final, "w", compression=ZIP_DEFLATED, compresslevel=9) as z:
        for path, relative in sorted(files, key=lambda item: str(item[1])):
            if not path.is_file() or not path.resolve().is_relative_to(ROOT):
                raise RuntimeError(f"Missing or unbounded input {path}")
            z.write(path, relative)
    with ZipFile(final) as z:
        if z.testzip() or len(z.namelist()) != len(set(z.namelist())):
            raise RuntimeError("Zip verification failed")
    print(final.name, final.stat().st_size, "bytes", len(files), "files")
    return final


def publish():
    built = ROOT / "desktop/target/release/currency-pilot.exe"
    if not built.read_bytes().startswith(b"MZ"):
        raise RuntimeError("Build the Windows release first.")
    shutil.copyfile(built, EXE)
    common = [(NOTICES, "NOTICES.txt")]
    win = bundle(
        "win64", [(EXE, EXE.name), (ROOT / "docs/Guide.md", "README.md"), *common]
    )
    allow = [
        "README.md",
        "CHANGELOG.md",
        ".gitignore",
        ".prettierrc.json",
        "package.json",
        "package-lock.json",
        "wrangler.jsonc",
        "web/*.js",
        "web/*.css",
        "web/*.json",
        "web/art/*.png",
        "desktop/Cargo.toml",
        "desktop/Cargo.lock",
        "desktop/tauri.conf.json",
        "desktop/build.rs",
        "desktop/icons/icon.ico",
        "desktop/src/*.rs",
        "ui/*.html",
        "ui/*.css",
        "ui/*.js",
        "ui/*.json",
        "ui/art/*.png",
        "ui/type/*.ttf",
        "ui/type/OFL.txt",
        "tools/*.py",
        "tools/*.mjs",
        "tools/*.ps1",
        "tools/licenses/*.txt",
        "tests/*.js",
        "tests/*.mjs",
        "docs/*.md",
        "docs/*.png",
        "docs/brand/*.svg",
        "docs/brand/*.jpg",
        "docs/brand/*.png",
    ]
    paths = sorted({p for spec in allow for p in ROOT.glob(spec)})
    src = bundle(
        "source", [(p, p.relative_to(ROOT).as_posix()) for p in paths] + common
    )
    hashes = [
        hashlib.sha256(p.read_bytes()).hexdigest() + "  " + p.name
        for p in [EXE, win, src]
    ]
    (OUT / "SHA256SUMS.txt").write_text("\n".join(hashes) + "\n", "utf8")
    print(*hashes, sep="\n")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    licenses()
    if "--notices-only" not in sys.argv:
        publish()
