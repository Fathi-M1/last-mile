"""Compile the two DMG tilesets. Run from the project root."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

out = Path("build")
out.mkdir(exist_ok=True)

# Each column is a seven-bit vertical stripe, least significant dot at top.
glyphs = dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:.-!/+()cpenStribuosDaL", """
7e0909097e 7f49494936 3e41414122 7f4141221c 7f49494941 7f09090901
3e41495172 7f0808087f 41417f4141 204040403f 7f08142241 7f40404040
7f020c027f 7f0408107f 3e4141413e 7f09090906 3e4151215e 7f09192946
2649494932 01017f0101 3f4040403f 1f2040201f 3f4038403f 6314081463
0304780403 6151494543 3e5149453e 00427f4000 6251494946 2241494936
1814127f10 2745454539 3e49494932 0161090503 3649494936 264949493e
0000360000 0000600000 0808080808 00005f0000 6010080403 08083e0808
001c224100 0041221c00 3844444428 7e1212120c 3844545418 7c08040478
2649494932 043f444420 7c08040408 00447d4000 7f48444438 3c4040207c
3844444438 4854545424 7f4141221c 2054545478 7f40404040
""".split()))
glyphs[","] = "0040300000"


def text(draw, x, y, string, ink=3, scale=1):
    for ch in string:
        for i, col in enumerate(bytes.fromhex(glyphs.get(ch, ""))):
            for j in range(7):
                if col >> j & 1:
                    u, v = x + i*scale, y + j*scale
                    draw.rectangle((u, v, u+scale-1, v+scale-1), ink)
        x += 6*scale


def encode(image):
    raw = bytearray()
    for y in range(8):
        for bit in (0, 1):
            raw.append(sum(((image.getpixel((x,y)) >> bit) & 1) << (7-x) for x in range(8)))
    return bytes(raw)


tiles = []
for code in range(128):
    im = Image.new("L", (8,8))
    text(ImageDraw.Draw(im), 1, 0, chr(code))
    tiles.append(encode(im))


def block(im):
    for y in (0,8):
        for x in (0,8):
            tiles.append(encode(im.crop((x,y,x+8,y+8))))


def sprite(rows):
    im = Image.new("L", (16,16))
    for y, row in enumerate(rows.split()):
        for x, ch in enumerate(row):
            im.putpixel((x,y),int(ch))
    return im


star = [(8,0),(10,5),(15,5),(11,9),(13,15),(8,12),(3,15),(5,9),(0,5),(6,5)]
for kind in range(11):
    im = Image.new("L", (16,16), (0,2,2,3,1,2,0,1,0,0,0)[kind])
    d = ImageDraw.Draw(im)
    r = d.rectangle
    if kind == 0:
        d.line((0,15,15,15),1)
        d.line((15,0,15,15),1)
        d.point([(4,4),(5,4),(10,11)],1)
    elif kind == 1:
        d.line((4,7,10,7),1)
    elif kind == 2:
        r((3,7,11,8),0)
    elif kind == 3:
        r((0,0,14,11),1,3)
        r((2,2,12,9),2,0)
        r((4,3,8,6),3,1)
        for x in (2,6,10):
            r((x,12,x+1,13),1)
    elif kind == 4:
        for x,y in [(5,4),(11,10)]:
            r((x-1,y,x+1,y+5),3)
            d.ellipse((x-4,y-4,x+4,y+3),2,3)
            d.arc((x-3,y-3,x+2,y+2),180,270,0)
    elif kind == 5:
        for y in (4,12):
            d.line((0,y,4,y-2,8,y,12,y-2,16,y),1)
    elif kind == 6:
        d.polygon([(0,14),(8,1),(15,14)],2,3)
        text(d,6,6,"A",0)
    elif kind == 7:
        d.polygon(star,0,3)
        r((7,6,9,8),2)
    elif kind == 8:
        r((1,1,2,15),3)
        for x in range(4):
            for y in range(3):
                if (x+y)%2 == 0:
                    r((3+x*3,1+y*3,5+x*3,3+y*3),3)
    else:
        r((1,12,14,14),2,3)
        r((1,1,14,11),1,3)
        text(d,3,3,"KA" if kind == 9 else "HS")
    block(im)

side = sprite("""
0000003333300000
0000031111130000
0000311111113000
0000312333333300
0000321313130000
3333332131130000
3111333333300330
3212322211333100
3222323333332130
3333331113031130
0322223313322330
3222222311223223
3333333333333333
0312300000031230
0333300000033330
0033000000003300
""")
front = sprite("""
0000033333300000
0000311111130000
0003111111113000
0003233333323000
0003313113133000
0000311111130000
0033332222333300
0311233333321130
0033311111133300
0000321111230000
0000322222230000
0000313333130000
0000332222330000
0000003233000000
0000003233000000
0000003333000000
""")
rear = front.copy()
d = ImageDraw.Draw(rear)
d.rectangle((4,3,11,5),2)
d.rectangle((4,6,11,11),1,3)
d.line((7,7,7,10),2)
car = sprite("""
0000000000000000
0000000000000000
0003330000333000
0333333333333330
3211122222111123
3111321112311113
3211321112311123
3211321112311133
3211321112311133
3211321112311123
3111321112311113
3211122222111123
0333333333333330
0003330000333000
0000000000000000
0000000000000000
""")
for im in (side,ImageOps.mirror(side),rear,front,car,ImageOps.mirror(car)):
    block(im)
for angle in (0,180,90,270,45,315,135,225):
    im = Image.new("L",(8,8))
    ImageDraw.Draw(im).polygon([(0,3),(3,3),(3,0),(7,4),(3,7),(3,5),(0,5)],3)
    tiles.append(encode(im.rotate(angle)))
im = Image.new("L",(8,8))
ImageDraw.Draw(im).polygon([(3,0),(5,2),(7,2),(5,5),(6,7),(3,6),(1,7),(2,4),(0,2),(2,2)],3)
tiles.append(encode(im))
tiles.extend([bytes(16)] * (208-len(tiles)))
crumb = Image.new("L", (16,16), 2)
dot = ImageDraw.Draw(crumb)
dot.rounded_rectangle((4,4,11,11), radius=3, fill=3)
dot.rounded_rectangle((5,5,10,10), radius=2, fill=0)
dot.rectangle((7,7,8,8),1)
block(crumb)
(out/"street.2bpp").write_bytes(b"".join(tiles))

# Manila skyline, cartridge and courier in the last moments before noon.
im = Image.new("L",(160,144),0)
d = ImageDraw.Draw(im)
r = d.rectangle
for x,y in [(31,50),(131,44),(109,51)]:
    d.line((x-2,y,x+2,y),2)
    d.line((x,y-2,x,y+2),2)
for x,y,ink in [(11,11,1),(10,9,3)]:
    text(d,x,y,"LAST MILE",ink,  # condensed below
         2)
# Wider, bolder wordmark with a cut shadow.
logo = im.crop((10,9,117,25)).resize((142,24),Image.Resampling.NEAREST)
r((0,8,159,28),0)
im.paste(logo,(9,7))
text(d,30,34,"MAKATI  TO  BGC",2)
for x,h in enumerate((6,4,7,5,3,4,6,5,4,3,4,5,4,6,8,5,4,6,4,7)):
    y = 112-h*8
    r((8*x,y,8*x+7,112),1)
    for v in range(y+2,110,5):
        r((x*8+2,v,x*8+4,v+1),0)
for x,h in enumerate((3,5,4,2,3,4,2,3,4,5)):
    y = 112-8*h
    r((16*x,y,16*x+14,112),2)
    for v in range(y+3,110,6):
        for u in (3,7,11):
            r((16*x+u,v,16*x+u+1,v+2),1)
r((0,110,159,119),3)
for x in range(0,160,24):
    r((x,115,x+11,116),1)
d.polygon([(48,48),(107,48),(114,55),(114,111),(48,111)],3)
d.polygon([(50,50),(105,50),(111,56),(111,108),(50,108)],1)
for y in range(54,65,3):
    d.line((51,y,110,y),2)
d.rounded_rectangle((57,52,104,64),5,0,3)
text(d,61,55,"SHIPMAS")
r((55,67,106,101),0,3)
for x,y in [(58,81),(61,85),(57,90)]:
    d.line((x,y,x+10,y),2)
large = side.resize((32,32),Image.Resampling.NEAREST)
im.paste(large,(69,68),large.point(lambda v: 255 if v else 0))
d.polygon([(77,103),(84,103),(80,107)],3)
r((22,124,137,140),3)
text(d,36,129,"+ PRESS START +",0)
patterns, screen = [], bytearray()
for y in range(0,144,8):
    for x in range(0,160,8):
        tile = encode(im.crop((x,y,x+8,y+8)))
        if tile not in patterns:
            patterns.append(tile)
        screen.append(patterns.index(tile))
    screen.extend(bytes(12))
(out/"title.2bpp").write_bytes(b"".join(patterns))
(out/"title.bin").write_bytes(screen)
