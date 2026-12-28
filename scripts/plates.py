"""Draws the plates: one engraving per project, and the crown flower for inspiration. Hairlines plus one light, like the icons.
Run from the site root: python3 scripts/plates.py   (it fills every <svg data-plate="name"> in index.html)"""
import math, re
from icons import n, star

def lines(d, o=1): return f'<path d="{d}"' + (f' opacity="{o}"' if o != 1 else "") + "/>"
def light(x, y, r): return f'<path class="lit" d="{star(x, y, r)}"/>'
def box(cx, cy, w, h, deg=0):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return "M" + "L".join(f"{n(cx+x*c-y*s)} {n(cy+x*s+y*c)}" for x, y in ((-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2))) + "Z"

def cards():  # flashcards fanned out, mid-flip
    out = "".join(lines(box(214 + 1.5*d, 112 - abs(d)*.12, 74, 104, d), .35 + .13*i) for i, d in enumerate((-34, -20, -6, 8)))
    return out + lines(box(258, 104, 74, 104, 24)) + lines("M150 40C186 8 250 4 290 30M290 30L279 29M290 30L286 19") + light(258, 104, 17)
def calendar():  # two bookings that touch: the clash it catches
    g = "".join(f"M{150+i*22} 34V166" for i in range(8)) + "".join(f"M150 {34+i*26.4:.1f}H304" for i in range(6))
    return lines(g, .45) + lines("M172 60.400H238V86.800H172ZM216 86.800H282V113.200H216Z") + light(227, 86.8, 15)
def desk():  # windows on a desk, and what crosses them
    return lines("M140 62H232V136H140ZM140 76H232M206 38H304V108H206M206 38V62M206 52H304M250 108V152H296V108M250 120H296", .6) + lines("M118 158C168 142 208 116 254 74M128 166C176 146 216 116 254 74") + light(256, 72, 19)
def parking():  # a car park from above
    s = "".join(f"M{146+i*24} 30L{134+i*24} 72M{134+i*24} 116L{146+i*24} 158" for i in range(8))
    return lines(s) + lines("M126 94H312", .5) + lines(box(217, 50, 12, 28, 16) + box(265, 138, 12, 28, -16)) + light(196, 94, 12)
def rounds():  # the 4 × 4 block, its rows sliding round
    g = "".join(box(182 + c*28, 48 + r*28, 28, 28) for r in range(4) for c in range(4))
    s = "".join(f"M{168-6*r} {48+28*r}A{54+7*r} {13+r*2} 0 0 1 {280+6*r} {48+28*r}" for r in range(1, 4))
    return lines(g, .6) + lines(s) + light(238, 76, 13)
def bars():  # a hundred thousand rows, in order
    h = [18, 26, 31, 42, 49, 60, 68, 79, 91, 103, 118]
    return lines("".join(f"M{146+i*15} 158V{158-v}H{156+i*15}V158" for i, v in enumerate(h))) + lines("M140 134C200 126 262 88 306 26", .5) + light(301, 32, 14)
def mountain():  # the older sibling: a blurry blue mountain
    s = "".join(f"M{120+i*7} 160C{160+i*5} {146-i*3} {190+i*2} {72+i*13} {214} {52+i*15}C{236-i*2} {76+i*12} {262-i*5} {142-i*2} {310-i*7} 160" for i in range(6))
    return lines(s, .8) + light(268, 44, 16)
def tasks():  # one thing done
    return lines("".join(f"M150 {46+i*30}h14v14h-14ZM180 {53+i*30}H{(296, 262, 282, 244)[i]}" for i in range(4)), .8) + light(157, 83, 15)
def flower():  # a crown pressed between petals, for inspiration
    out = ""
    for ring, (count, r, w, o) in enumerate(((12, 150, 46, .35), (10, 116, 42, .55), (8, 82, 34, .8))):
        d = ""
        for i in range(count):
            a = (i + ring*.5) / count * 2*math.pi - math.pi/2; c, s = math.cos(a), math.sin(a)
            p = lambda x, y: f"{n(160 + x*c - y*s)} {n(160 + x*s + y*c)}"
            d += f"M{p(34,0)}C{p(r*.5,w)} {p(r*.86,w*.9)} {p(r,0)}C{p(r*.86,-w*.9)} {p(r*.5,-w)} {p(34,0)}M{p(40,0)}L{p(r*.8,0)}"
        out += lines(d, o)
    return out + '<circle cx="160" cy="160" r="38" class="core"/><use href="#i-crown" x="133" y="131" width="54" height="54"/>'
PLATES = {f.__name__: f for f in (cards, calendar, desk, parking, rounds, bars, mountain, tasks, flower)}
if __name__ == "__main__":
    html = open("index.html").read()
    html, k = re.subn(r'(<svg data-plate="(\w+)"[^>]*>).*?</svg>', lambda m: m[1] + PLATES[m[2]]() + "</svg>", html, flags=re.S)
    open("index.html", "w").write(html); print(k, "plates")
