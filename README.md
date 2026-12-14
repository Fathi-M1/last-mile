# LAST MILE

Ride from Ayala Triangle through Kalayaan to Bonifacio High Street before 1 PM. The final flag is a game marker, not a confirmed event address. Press Enter or Start, steer with the arrows or the pad, hold Z or A to accelerate, and hold X or B to brake. Follow the bright dots. A parol adds ten seconds. Traffic costs fifteen. Tap Sound for the melody. Music starts only after that tap.

Serve the release and open it over HTTP:

```
python -m http.server 8000 --directory deploy
```

Then open http://localhost:8000/. A phone needs localhost or HTTPS because the page hashes itself with Web Crypto. The page fetches only its own bytes, so a file:// open cannot boot it. There are no cookies, analytics, external tile servers, or other network calls.

## One file, four readers

`deploy/index.html`, `last-mile.gb`, `last-mile.png`, and `last-mile.zip` are the same 262144 bytes.

- A browser reads the HTML loader at byte 41. It loads the stored ZIP entry `index.html`, which is the page and the Game Boy emulator.
- A PNG reader checks the signature, the image header, the private `caRt` chunk, the image data, and the end chunk. Bytes after the image are the ZIP directory.
- A Game Boy starts at byte 256. The cartridge is DMG, MBC1, 256 KB, with the title `LASTMILE`.
- A ZIP reader starts at the end record, which ends on the last byte, and extracts the page plus `src/`.

Check a copy yourself:

```
python -c "from pathlib import Path; import hashlib,zipfile; from PIL import Image; p=Path('deploy/index.html'); b=p.read_bytes(); print(len(b), hashlib.sha256(b).hexdigest()); Image.open(p).load(); print(zipfile.ZipFile(p).testzip())"
```

All four names must have that same length and digest. `testzip()` prints `None` when the archive is intact. Pillow must load a 160-pixel-wide label. In a Game Boy emulator, confirm the Nintendo logo, title `LASTMILE`, cartridge type `0x01`, and ROM size code `0x03`.

## Build

From the project, with Python 3.12, the packages in `requirements.txt`, Node, and RGBDS 1.0.4:

```
python tools/build.py
```

That command rebuilds the maps, ROM, label, and page, checks both Game Boy emulators, then copies the release into `deploy/` only after the checks pass. `python tools/build.py --repack` writes `build/stage` and does not publish it. The source inside the cartridge can run the same `--repack` command offline. Map data is (c) OpenStreetMap contributors, ODbL. The code is MIT.

## Memory the page reads

The emulator exposes WRAM. The page reads it every frame:

| Address | Meaning |
| --- | --- |
| `$C000` | Level, 1 to 3 |
| `$C001-$C002` | Player metatile X, little endian |
| `$C003-$C004` | Player metatile Y, little endian |
| `$C005` | Bit 0 level 1 done, bit 1 level 2 done, bit 2 delivered |
| `$C006-$C007` | Seconds since noon, little endian. 2400 is 12:40 PM |
| `$C008` | 0 title, 1 intro, 2 playing, 3 late, 4 delivered, 5 credits |
| `$C009` | Parols collected |

`DEBUG_WARP` is a test-only assembly flag. The release ignores Select. A debug cartridge warps to the end of the current level.
