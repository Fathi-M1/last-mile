"""An original night ride, sharing the lettering and pixel sprites of the ROM."""
from PIL import Image, ImageDraw
import tiles


def label():
    image = Image.new("L", (160,144), 17)
    d = ImageDraw.Draw(image)
    r = d.rectangle
    d.rounded_rectangle((3,3,156,140), 6, outline=178)
    d.rounded_rectangle((6,6,153,137), 4, outline=75)
    # Open sky above the stepped silhouette of the business district.
    for x in range(10,150):
        for y in range(49,98):
            if (x*3+y*5)%11 < (y-48)//6:
                d.point((x,y),60)
    d.ellipse((112,8,148,40),229)
    d.ellipse((108,6,142,36),17)
    for x,y in ((100,46),(24,46),(146,50),(78,46)):
        d.line((x-2,y,x+2,y),171)
        d.line((x,y-2,x,y+2),245)
    for i,h in enumerate((29,23,35,33,18,20,38,44,25,33,22,36,24,31)):
        x = 10+i*10
        r((x,99-h,x+9,101),90)
        r((x+6,99-h,x+9,101),54)
        for y in range(101-h,98,4):
            if (i+y)%3:
                d.line((x+1,y,x+3,y),176)
    for i,h in enumerate((16,34,45,20,25,12,15,28,39,23)):
        x = 10+i*14
        r((x,105-h,x+13,108),19)
        r((x+2,102-h,x+11,105-h),19)
        for y in range(108-h,101,5):
            for dx in (2,6,10):
                if (y+i+dx)%4:
                    r((x+dx,y,x+dx+1,y+1),132)
    # A parol above the road, with a double outline and two trailing ribbons.
    for scale,ink in ((.72,18),(.58,244),(.4,47),(.22,188)):
        d.polygon([(126+round((x-8)*scale),52+round((y-8)*scale))
                   for x,y in tiles.star],ink)
    r((10,105,149,106),210)
    for x in range(12,148,23):
        r((x,115,x+11,116),130)
    for x,y in ((27,88),(39,95),(17,99),(48,103)):
        d.line((x,y,70,y),231)
    rider = tiles.side.resize((48,48), Image.Resampling.NEAREST)
    mask = rider.point(lambda v: 255 if v else 0)
    for offset in ((1,0),(-1,0),(0,1),(0,-1)):
        image.paste(244,(56+offset[0],68+offset[1],104+offset[0],116+offset[1]),mask)
    image.paste(rider.point(lambda i:(0,241,128,16)[min(i,3)]),(56,68),mask)
    # Lettering is last so the moon, star and rider cannot cover it.
    tiles.text(d, 12, 10, "L A S T", 210)
    tiles.text(d, 12, 20, "MILE", 245, 3)
    r((10,121,149,133),225)
    tiles.text(d,15,124,"MAKATI + BGC / SHIPMAS",17)
    return image
