"""Offline build. A candidate must pass verification before publication."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
venv = ROOT / ".venv/Scripts/python.exe"
if venv.exists() and Path(sys.executable) != venv:
    sys.exit(subprocess.call([venv, *sys.argv]))
from pack import FILES, pack
import map_build
import verify

BUILD = ROOT / "build"
STAGE = BUILD / "stage"
CONFIG = b'{"headers":[{"source":"/(.*)","headers":[{"key":"X-Content-Type-Options","value":"nosniff"}]}]}\n'


def sources():
    entries = {}
    for pattern in ("tools/*.py", "game/*.asm", "web/*.html", "web/*.js", "web/*.css",
                    "tests/*.py", "tests/*.js", "data/osm/manila.json", "package*.json", "requirements.txt"):
        for path in Path(".").glob(pattern):
            entries["src/"+path.as_posix()] = path.read_bytes().replace(b"\r\n", b"\n")
    for name in ("README.md", "ATTRIBUTION.txt", "LICENSE"):
        path = Path(name)
        if not path.exists():
            path = Path("..") / name
        entries[name] = path.read_bytes().replace(b"\r\n", b"\n")
    return entries


def assemble(debug, app, entries, image):
    stem = "debug" if debug else "release"
    base = str(BUILD / stem)
    subprocess.run(["rgbasm", *(["-DDEBUG_WARP"] if debug else []),
                    "-o", base+".o", "game/main.asm"], check=True)
    subprocess.run(["rgblink", "-m", base+".map", "-o", base+".rom", base+".o"], check=True)
    linkmap = Path(base+".map").read_text()
    rom = Path(base+".rom").read_bytes()
    data, layout = pack(rom, linkmap, app, entries, image)
    digest = verify.verify(data, linkmap)
    if debug:
        (BUILD/"debug.gb").write_bytes(data)
    else:
        STAGE.mkdir(exist_ok=True)
        (STAGE/"vercel.json").write_bytes(CONFIG)
        for name in FILES:
            (STAGE/name).write_bytes(data)
        (BUILD/"layout.json").write_text(json.dumps(layout, indent=2))
        print(digest, "free", layout["tail"]-layout["free"], flush=True)
    return digest


def build():
    os.environ["PATH"] = str(ROOT/".rgbds") + os.pathsep + os.environ["PATH"]
    map_build.build()
    from label_art import label
    entries = sources()
    app = entries["src/web/app.src.html"].rstrip()
    for key, file in (("CSS","style.css"),("EMU","emu.js"),("UI","ui.js"),("MAP","map.js"),("LAYOUT","layout.js")):
        app = app.replace(("{{"+key+"}}").encode(), entries["src/web/"+file])
    app = app.replace(b"{{LEVELS}}", (BUILD/"maps.json").read_bytes())
    image = label()
    digest = assemble(False, app, entries, image)
    assemble(True, app, entries, image)
    return digest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repack", action="store_true", help="structural proof only, build/stage only")
    parser.add_argument("--m1", action="store_true", help="also preserve first verified build")
    args = parser.parse_args()
    digest = build()
    if not args.repack:
        subprocess.run([sys.executable, "tools/verify.py", "build/stage"], check=True)
        for target in [Path("deploy")] + ([Path("snapshots/m1")] if args.m1 else []):
            if target != Path("deploy") and target.exists():
                raise FileExistsError(target)
            shutil.copytree(STAGE, target, dirs_exist_ok=True)
            assert verify.copies(target, (BUILD/"release.map").read_text()) == digest
        print("M1 READY - DEPLOY deploy/ NOW" if args.m1 else "VERIFIED deploy/", digest)
