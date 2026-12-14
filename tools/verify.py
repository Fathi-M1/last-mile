"""Independent release invariants. Run without -O."""
import hashlib
import io
import json
import os
import re
import socket
import struct
import subprocess
import sys
import tempfile
import time
import zipfile
import zlib
from pathlib import Path

from PIL import Image
from pack import FILES, SIZE, LOADER, LOGO, SIGNATURE, MARKER, sections

if not __debug__:
    raise RuntimeError("Verification requires assertions")


def verify(data, linkmap):
    assert len(data) == SIZE and data.startswith(SIGNATURE)
    assert b"<" not in data[:41] and data[41:256] == LOADER
    p = 8
    chunks = []
    while True:
        n, kind = struct.unpack_from(">I4s", data, p)
        end = p + n + 8
        assert zlib.crc32(data[p+4:end]) == struct.unpack_from(">I", data, end)[0], kind
        chunks.append(kind)
        if kind == b"caRt":
            tail = end
        p = end + 4
        if kind == b"IEND":
            break
    assert chunks == [b"IHDR", b"caRt", b"IDAT", b"IEND"] and tail >= 0x3c000
    with Image.open(io.BytesIO(data)) as im:
        im.load()
        assert im.width == 160 and abs(im.height-144) <= 1
    assert data[256:308] == b"\0\xc3\x50\x01" + LOGO
    assert data[308:324] == b"LASTMILE".ljust(16, b"\0")
    assert data[327:330] == b"\x01\x03\0"
    assert (sum(data[308:334])+25) % 256 == 0
    assert (sum(data[:334])+sum(data[336:])) % 65536 == int.from_bytes(data[334:336], "big")
    assert data[-22:-18] == b"PK\x05\x06" and data[-2:] == b"\0\0"
    length, offset = struct.unpack_from("<II", data, SIZE-10)
    assert offset == p+4 and length+offset == SIZE-22
    used = list(sections(linkmap))
    assert used and min(a for a, _, _ in used) >= 256
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        assert archive.testzip() is None
        assert {"index.html", "src/tools/build.py", "README.md", "LICENSE", "ATTRIBUTION.txt"} <= set(archive.namelist())
        for entry in archive.infolist():
            assert entry.header_offset >= max(b for _, b, _ in used)
            assert entry.header_offset+30+len(entry.filename)+entry.compress_size <= tail
            assert entry.compress_type == (0 if entry.filename == "index.html" else 8)
            if entry.filename.endswith((".asm", ".inc")):
                source = re.sub(rb";[^\r\n]*", b"", archive.read(entry))
                assert not re.search(rb"(?im)^\s*(?:\w+::?\s*)?(?:ei|reti|rst)\b", source)
        app = archive.read("index.html")
        assert app.isascii() and app.startswith(MARKER+b"<!doctype html>")
        assert app.endswith(b"<plaintext hidden>") and data.count(MARKER) == 1
        assert b"</body" not in app.lower() and b"</html" not in app.lower()
    # Disassemble instruction boundaries; immediate operands are not opcodes.
    code = [(a,b) for a,b,name in used if name.startswith("Code")]
    assert any(a == 336 for a,_ in code)
    for pc, stop in code:
        while pc < stop:
            op = data[pc]
            assert op not in (0xfb,0xd9) and op & 0xc7 != 0xc7, hex(pc)
            if op in (1,8,17,33,49,0xc2,0xc3,0xc4,0xca,0xcc,0xcd,0xd2,0xd4,0xda,0xdc,0xea,0xfa):
                pc += 3
            elif op in (6,14,16,22,24,30,32,38,40,46,48,54,56,62,0xc6,0xcb,0xce,0xd6,0xde,0xe0,0xe6,0xe8,0xee,0xf0,0xf6,0xf8,0xfe):
                pc += 2
            else:
                pc += 1
        assert pc == stop
    return hashlib.sha256(data).hexdigest()


def copies(folder, linkmap):
    data = (folder / FILES[0]).read_bytes()
    assert all((folder/name).read_bytes() == data for name in FILES)
    return verify(data, linkmap)


def rebuild(data):
    # Only run source from a locally built release that matches this checkout.
    from build import sources
    with tempfile.TemporaryDirectory(dir="build") as scratch:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            entries = sources()
            assert set(z.namelist()) == set(entries) | {"index.html"}
            for name, payload in entries.items():
                assert z.read(name) == payload, name
                z.extract(name, scratch)
        root = Path(scratch) / "src"
        env = dict(os.environ, PATH=str(Path(".rgbds").resolve())+os.pathsep+os.environ["PATH"])
        subprocess.run([sys.executable,"tools/build.py","--repack"],cwd=root,env=env,
                       check=True,stdout=subprocess.DEVNULL)
        assert (root/"build/stage/index.html").read_bytes() == data
        assert (root/"build/layout.json").read_bytes() == Path("build/layout.json").read_bytes()
        print("Clean extracted source rebuild: byte-identical",flush=True)


def browser(folder, digest):
    with socket.socket() as s:
        s.bind(("127.0.0.1",0))
        addr = s.getsockname()
    host,port = addr
    with subprocess.Popen([sys.executable,"-m","http.server",str(port),"--bind",host,"--directory",folder],
                          stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL) as server:
        try:
            for _ in range(200):
                if server.poll() is not None:
                    raise RuntimeError("http.server failed")
                try:
                    socket.create_connection(addr,timeout=.1).close()
                    break
                except OSError:
                    time.sleep(.05)
            else:
                raise TimeoutError("http.server")
            subprocess.run(["node","tests/browser.js",f"http://{host}:{port}/",digest,
                            "chromium","firefox","webkit"],check=True)
        finally:
            server.terminate()


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    os.chdir(root)
    venv = root/".venv/Scripts/python.exe"
    if venv.exists() and Path(sys.executable) != venv:
        sys.exit(subprocess.call([venv, *sys.argv]))
    folder = Path(sys.argv[1] if len(sys.argv)>1 else "deploy").resolve()
    tmp = root/"build/tmp"
    tmp.mkdir(exist_ok=True)
    os.environ.update(RELEASE=str(folder),TEMP=str(tmp),TMP=str(tmp),TMPDIR=str(tmp))
    linkmap = (root/"build/release.map").read_text()
    digest = copies(folder,linkmap)
    with Image.open(folder/"last-mile.png") as im:
        im.resize((im.width*3,im.height*3),Image.Resampling.NEAREST).save(root/"build/label-preview.png")
    verify((root/"build/debug.gb").read_bytes(),(root/"build/debug.map").read_text())
    assert json.loads((folder/"vercel.json").read_bytes())["headers"][0]["headers"][0]["value"]=="nosniff"
    if "--browser" not in sys.argv:
        rebuild((folder/"index.html").read_bytes())
        subprocess.run(["node","tests/cpu.js"],check=True)
        subprocess.run([sys.executable,"-m","pytest","-qs","tests","--tb=short"],check=True)
    browser(folder,digest)
    print("Verified",folder,digest)
