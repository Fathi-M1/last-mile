"""Build a ROM container without moving any linked address."""
import io
import re
import struct
import zipfile
import zlib

SIZE = 0x40000
FILES = ("index.html", "last-mile.gb", "last-mile.png", "last-mile.zip")
SIGNATURE = b"\x89PNG\r\n\x1a\n"
LOGO = bytes.fromhex("ceed6666cc0d000b03730083000c000d0008111f8889000e"
                     "dccc6ee6ddddd999bbbb67636e0eecccdddc999fbbb9333e")
# l1 is the HTML Latin-1 (windows-1252) label. The initial plaintext
# contains arbitrary bytes, not UTF-8. The second document is ASCII.
LOADER = (b"<meta charset=l1><style>*{color:#0000;background:#111}</style><script>fetch('').then(r=>r.text())."
          b"then(t=>{d=document;d.open();d.write(t.slice(t.indexOf('<!--LAST'+'MILE-->')));"
          b"d.close()})</script><plaintext hidden>").ljust(215)
MARKER = b"<!--LASTMILE-->"


def be(n):
    return struct.pack(">I", n)


def chunk(name, data):
    return be(len(data)) + name + data + be(zlib.crc32(name + data))


def sections(text):
    bank = None
    for line in text.splitlines():
        if line and not line[0].isspace():
            m = re.match(r"ROM[0X] bank #(\d+)", line)
            bank = int(m[1]) if m else None
        if bank is not None and "SECTION:" in line:
            m = re.search(r'\$([\da-f]+)-\$([\da-f]+).*?\["(.+)"\]', line, re.I)
            if not m:
                raise ValueError(line)
            offset = max(0, bank - 1) * 0x4000
            yield offset + int(m[1], 16), offset + int(m[2], 16) + 1, m[3]


def pack(rom, linkmap, app, sources, label):
    used = list(sections(linkmap))
    assert used and min(a for a, _, _ in used) >= 256
    assert len(rom) <= SIZE and len(LOADER) == 215
    start = max(0x4000, max(b for _, b, _ in used))
    assert start >= len(rom) or len(set(rom[start:])) <= 1
    data = bytearray(rom[:start]).ljust(start, b"\0")
    data[0x100:0x150] = (b"\0\xc3\x50\x01" + LOGO + b"LASTMILE".ljust(16, b"\0")
                        + bytes.fromhex("000000010300010000000000"))
    data[0x14d] = (-25 - sum(data[0x134:0x14d])) & 255
    data[41:256] = LOADER
    buf = io.BytesIO(data)
    buf.seek(start)
    with zipfile.ZipFile(buf, "w") as archive:
        for name, payload in [("index.html", app), *sorted(sources.items())]:
            item = zipfile.ZipInfo(name)
            item.create_system = 3
            archive.writestr(item, payload, 0 if name == "index.html" else 8, compresslevel=9)
            if name == "index.html":
                src = buf.tell()
        free = buf.tell()
    raw = buf.getvalue()
    directory = SIZE - len(raw) + free
    data = bytearray(raw[:free])
    assert label.size == (160, 144) and label.mode == "L"
    for h in (144, 143, 145):
        ihdr = SIGNATURE + chunk(b"IHDR", struct.pack(">IIBBBBB", 160, h, 8, 0, 0, 0, 0))
        if b"<" in ihdr:
            continue
        pixels = label.crop((0, 0, 160, h)).tobytes()
        scan = b"".join(b"\0" + pixels[i:i+160] for i in range(0, len(pixels), 160))
        for level in range(9, 0, -1):
            image = chunk(b"IDAT", zlib.compress(scan, level)) + chunk(b"IEND", b"")
            tail = directory - len(image) - 8
            if b"<" not in be(tail - 41):
                break
        else:
            continue
        break
    else:
        raise ValueError("Cannot make a safe PNG prefix")
    if tail < max(0x3c000, free):
        raise ValueError(f"tail {tail:#x}, source ends {free:#x}: short by {max(0x3c000, free)-tail} bytes")
    data[:41] = ihdr + be(tail - 41) + b"caRt"
    data.extend(bytes(tail - free + 4) + image + bytes(4) + raw[free:])
    struct.pack_into("<I", data, SIZE - 6, directory)
    base = sum(data)
    # Global sum excludes its own bytes, so a target 1020 above base
    # covers every possible CRC. Its complement fits exactly four bytes.
    data[334:336] = struct.pack(">H", (base + 1020) & 65535)
    crc = be(zlib.crc32(data[37:tail]))
    data[tail:tail+4] = crc
    data[directory-4:directory] = bytes(255-n for n in crc)
    layout = dict(png=0, loader=41, header=256, code=336, maps=16384,
                  app=start, source=src, free=free, tail=tail, idat=tail+4,
                  iend=directory-16, fixup=directory-4, directory=directory,
                  eocd=SIZE-22, end=SIZE)
    return bytes(data), layout
