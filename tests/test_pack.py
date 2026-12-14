import functools
import http.server
import subprocess
import sys
import threading
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"tools"))
from pack import pack, MARKER, FILES
from verify import copies


def test_polyglot():
    folder = Path("build/dummy")
    folder.mkdir(parents=True, exist_ok=True)
    link = 'ROM0 bank #0:\n    SECTION: $0150-$0151 ($0002 bytes) ["Code"]'
    app = MARKER + b'<!doctype html><title>Proof</title><main>OK</main><plaintext hidden>'
    sources = dict.fromkeys(["src/tools/build.py", "README.md", "LICENSE", "ATTRIBUTION.txt"], b"test")
    rom = bytes(336) + b"\x18\xfe"
    data, _ = pack(rom, link, app, sources, Image.new("L", (160,144)))
    for name in FILES:
        (folder/name).write_bytes(data)
    print(copies(folder, link))
    from pyboy import PyBoy
    gb = PyBoy(str(folder/FILES[1]), window="null", sound_emulated=False)
    gb.set_emulation_speed(0)
    gb.tick(300, False)
    assert gb.register_file.PC == 336
    gb.stop(save=False)
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(folder))
    with http.server.ThreadingHTTPServer(("127.0.0.1",0),handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            subprocess.run(["node","-e", """
process.env.PLAYWRIGHT_BROWSERS_PATH=require('path').resolve('.browsers');
(async()=>{const b=await require('playwright').chromium.launch({args:['--disable-gpu']});
try {const p=await b.newPage();await p.goto('http://127.0.0.1:'+process.argv[1]);
await p.waitForSelector('main',{timeout:5000});
if((await p.innerText('body')).trim()!=='OK')throw Error('garbage')}
finally{await b.close()}})()""",str(server.server_port)], check=True)
        finally:
            server.shutdown()
