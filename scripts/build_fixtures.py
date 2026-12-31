#!/usr/bin/env python3
"""Builds the fixture plugins used by Vitrine's acceptance tests.

Outputs to ``examples/dist/``:

* ``fixture.wasm``        – the good ``fixture-site`` plugin (examples/fixture-plugin, default features)
* ``bad-api.wasm``        – manifest declares api-version 2
* ``bad-id.wasm``         – manifest declares an invalid id (``Bad_ID``)
* ``trap.wasm``           – ``list-posts`` traps (unreachable)
* ``spin.wasm``           – ``list-posts`` spins forever (epoch interruption)
* ``bad-no-export.wasm``  – an empty component without the site-api export
* ``bad-import.wasm``     – a component importing an interface other than the host import
* ``bad-not-wasm.wasm``   – a plain text file masquerading as a plugin

Requirements: Rust with the ``wasm32-unknown-unknown`` target and ``wasm-tools`` on PATH
(or set ``WASM_TOOLS`` to its full path).
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGIN_DIR = ROOT / "examples" / "fixture-plugin"
WIT_DIR = ROOT / "wit"
DIST = ROOT / "examples" / "dist"
TARGET_WASM = PLUGIN_DIR / "target" / "wasm32-unknown-unknown" / "release" / "fixture_plugin.wasm"

VARIANTS = [
    ("fixture", None),
    ("bad-api", "bad-api"),
    ("bad-id", "bad-id"),
    ("trap", "trap"),
    ("spin", "spin"),
]


def which_wasm_tools() -> str:
    env = os.environ.get("WASM_TOOLS")
    if env and Path(env).exists():
        return env
    found = shutil.which("wasm-tools")
    if found:
        return found
    cargo_bin = Path.home() / ".cargo" / "bin" / ("wasm-tools.exe" if os.name == "nt" else "wasm-tools")
    if cargo_bin.exists():
        return str(cargo_bin)
    sys.exit("wasm-tools not found: install it (cargo install wasm-tools) or set WASM_TOOLS")


def run(cmd: list[str], **kw) -> None:
    print("+", " ".join(cmd))
    subprocess.run(cmd, check=True, **kw)


def main() -> None:
    wasm_tools = which_wasm_tools()
    DIST.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, CARGO_TERM_COLOR="never")

    for out_name, feature in VARIANTS:
        cmd = ["cargo", "build", "--release", "--target", "wasm32-unknown-unknown"]
        if feature:
            cmd += ["--no-default-features", "--features", feature]
        run(cmd, cwd=PLUGIN_DIR, env=env)
        embedded = DIST / f".{out_name}.embed.wasm"
        run([wasm_tools, "component", "embed", str(WIT_DIR), "--world", "site-plugin", str(TARGET_WASM), "-o", str(embedded)])
        run([wasm_tools, "component", "new", str(embedded), "-o", str(DIST / f"{out_name}.wasm")])
        embedded.unlink()

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        # Empty component: valid component, no exports.
        empty_wat = tmp_dir / "empty.wat"
        empty_wat.write_text("(component)\n", encoding="utf-8")
        run([wasm_tools, "parse", str(empty_wat), "-o", str(DIST / "bad-no-export.wasm")])

        # Component importing an unknown interface instance.
        import_wat = tmp_dir / "import.wat"
        import_wat.write_text(
            '(component\n  (import "wasi:filesystem/types@0.2.0" (instance))\n)\n',
            encoding="utf-8",
        )
        run([wasm_tools, "parse", str(import_wat), "-o", str(DIST / "bad-import.wasm")])

    (DIST / "bad-not-wasm.wasm").write_text("this is definitely not a wasm component\n", encoding="utf-8")

    print("\nbuilt:")
    for f in sorted(DIST.glob("*.wasm")):
        print(f"  {f.name:24} {f.stat().st_size:>9} bytes")


if __name__ == "__main__":
    main()
