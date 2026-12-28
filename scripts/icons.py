"""The icon family. One 32-unit grid, one line weight, mitred corners, and one light: a solid four-point star
(or the comet's own head) in the window's accent colour. Run from the site root to redraw the symbols in index.html:
    python3 scripts/icons.py
"""
import math, re

def n(v): return f"{v:.2f}".rstrip("0").rstrip(".")
def star(x, y, r, pinch=.13):
    k = r * pinch
    return (f"M{n(x)} {n(y-r)}Q{n(x+k)} {n(y-k)} {n(x+r)} {n(y)}Q{n(x+k)} {n(y+k)} {n(x)} {n(y+r)}"
            f"Q{n(x-k)} {n(y+k)} {n(x-r)} {n(y)}Q{n(x-k)} {n(y-k)} {n(x)} {n(y-r)}Z")
def gear(cx=16, cy=16, teeth=8, r0=9.2, r1=12.6):
    p = []
    for i in range(teeth):
        for off, r in ((-.32, r0), (-.2, r1), (.2, r1), (.32, r0)):
            a = (i + off) / teeth * 2 * math.pi - math.pi / 2
            p.append(f"{n(cx + r * math.cos(a))} {n(cy + r * math.sin(a))}")
    return "M" + "L".join(p) + "Z"
SPEAKER = "M4 12H9L16 6V26L9 20H4Z"

# name: (closed shapes, open lines, light)
ICONS = {
    "star":   ("", "", star(16, 16, 15)),
    "person": ("M16 5.5a5.6 5.6 0 1 0 0 11.200a5.6 5.6 0 1 0 0-11.200ZM4.500 28C4.500 22.500 9.500 20 16 20S27.500 22.500 27.500 28Z", "", star(26.2, 8, 5.4)),
    "comet":  ("M2.500 3.500C11 8 18.500 13.200 26.200 19.200A5.200 5.200 0 1 1 19.300 26.300C13.200 18.600 8 11 2.500 3.500Z", "M14 3.500L22.500 11M3.500 14L11 22.500", "M22.800 19.900a2.900 2.900 0 1 0 0 5.800a2.900 2.900 0 1 0 0-5.800Z"),
    "planet": ("M16 9a7 7 0 1 0 0 14a7 7 0 1 0 0-14Z", "M9.600 18.700C5.200 21.200 2.600 23.500 3.300 24.600C4.400 26.300 12 23.400 19 18.600S30 9 28.800 7.300C28.100 6.300 25 6.900 20.800 10.800", star(6.500, 7, 4.600)),
    "folder": ("M3 7H12L15 10.500H29V26H3Z", "", star(16, 18.300, 5.400)),
    "mail":   ("M3 7H29V25H3Z", "M3 7L16 17.500L29 7", star(16, 17.500, 5)),
    "link":   ("", "M14.500 19.500L11.300 22.700A4.900 4.900 0 0 1 4.300 15.700L9.300 10.700A4.900 4.900 0 0 1 16.300 10.700M17.500 12.500L20.700 9.300A4.900 4.900 0 0 1 27.700 16.300L22.700 21.300A4.900 4.900 0 0 1 15.700 21.300", star(25.500, 25.800, 4.200)),
    "home":   ("M7 13V27.500H25V13", "M3 15.500L16 4L29 15.500", star(16, 19.500, 5.400)),
    "gear":   (gear(), "", star(16, 16, 5)),
    "wish":   ("", "M11.500 11.500L3.500 3.500M9 19.500L3 13.500M19.500 9L13.500 3", star(20, 20, 10.800)),
    "music":  ("M12.200 7.500L26.800 4.500V9L12.200 12Z", "M12.200 7.500V25M26.800 4.500V22", "M12.900 24.900A4.300 3.300-18 1 1 4.700 26.500A4.300 3.300-18 1 1 12.900 24.900ZM27.500 21.900A4.300 3.300-18 1 1 19.300 23.500A4.300 3.300-18 1 1 27.500 21.900Z"),
    "stats":  ("M4 19H9.500V28H4ZM13.250 13H18.750V28H13.250ZM22.500 16H28V28H22.500Z", "", star(16, 6, 4.800)),
    "sound":  (SPEAKER, "M20 12A6 6 0 0 1 20 20M23.500 8.500A11 11 0 0 1 23.500 23.500", ""),
    "mute":   (SPEAKER, "M20 12.300L27.400 19.700M27.400 12.300L20 19.700", ""),
    "crown":  ("M5.200 23L3 9.500L10.800 15.500L16 5L21.200 15.500L29 9.500L26.800 23Z", "M5.200 27H26.800", star(16, 17.600, 4.400)),
    "note":   ("M7.500 4H27V28H7.500Z", "M4 9H10.500M4 16H10.500M4 23H10.500M14 20H23M14 24H19", star(18.500, 12, 5)),
    "lariat": ("M9.300 7C12.500 7 14.300 10.500 14.300 16S12.500 25 9.300 25S4.300 21.500 4.300 16S6.100 7 9.300 7Z", "M18.300 10.200C19 8 20.700 7 22.900 7C25.700 7 27.500 8.700 27.500 11.200C27.500 13.900 25.400 15.500 21.900 15.500C25.900 15.500 28.300 17.300 28.300 20.300C28.300 23.300 26 25 22.900 25C20.200 25 18.300 23.700 17.700 21.300", star(9.300, 16, 3.800)),
    "blocks": ("M3 18H11.700V26.700H3ZM11.700 18H20.400V26.700H11.700ZM20.400 18H29.100V26.700H20.400Z", "", "M11.700 9.300H20.400V18H11.700Z" + star(26, 6.800, 4.200)),
    # small symbols, for the right-click menu and the writing desk's toolbar
    "tidy":   ("M4 4H13V13H4ZM19 4H28V13H19ZM4 19H13V28H4Z", "", star(23.500, 23.500, 6)),
    "all":    ("", "M4 10V4H10M22 4H28V10M28 22V28H22M10 28H4V22", star(16, 16, 6.500)),
    "open":   ("", "M13 7H5V27H25V19M12 20L27 5M17.500 5H27V14.500", ""),
    "reset":  ("", "M6.500 10.500A11 11 0 1 1 5 16M6 3.500V11H13.500", star(16, 16, 4.600)),
    "pen":    ("M5 27L7.500 19L22.500 4L28 9.500L13 24.500Z", "M7.500 19L13 24.500M19 7.500L24.500 13", ""),
    "bullets": ("", "M13 8H28M13 16H28M13 24H28", star(5.500, 8, 3.600) + star(5.500, 16, 3.600) + star(5.500, 24, 3.600)),
    "quote":  ("", "M13 9C8 10 5 13.500 5 18.500V23H13V15.500H8.500M27 9C22 10 19 13.500 19 18.500V23H27V15.500H22.500", ""),
    "chain":  ("", "M14 20L11 23A5 5 0 0 1 4 16L9 11A5 5 0 0 1 16 11M18 12L21 9A5 5 0 0 1 28 16L23 21A5 5 0 0 1 16 21", ""),
    "video":  ("M3 6H29V26H3Z", "", "M13 11L21 16L13 21Z"),
    "table":  ("M3 6H29V26H3Z", "M3 13H29M12 13V26M21 13V26", ""),
    "image":  ("M3 6H29V26H3Z", "M3 22L11 14L18 21L22 17L29 23", star(22, 11.500, 3.800)),
    "chart":  ("M12 8.600a2.200 2.200 0 1 0 0 4.400a2.200 2.200 0 1 0 0-4.400ZM19.500 17a2.200 2.200 0 1 0 0 4.400a2.200 2.200 0 1 0 0-4.400Z", "M7.300 22.500L10.900 12.700M13.700 12.300L17.900 17.600M20.600 17.300L24.300 10.700", star(6, 25.800, 4) + star(26, 7, 5.600)),
}
WEIGHT = 1.5

def symbol(name, style="mix"):
    closed, lines, light = ICONS[name]
    out = ""
    if closed:
        solid = style == "solid"
        out += f'<path d="{closed}" fill="{"currentColor" if solid else "none"}" stroke="currentColor" stroke-width="{WEIGHT}"/>'
    if lines:
        out += f'<path d="{lines}" fill="none" stroke="currentColor" stroke-width="{WEIGHT if style != "solid" else 2.6}"/>'
    if light:
        fill = {"mix": 'fill="var(--light, currentColor)"', "line": f'fill="none" stroke="currentColor" stroke-width="{WEIGHT * .8:g}"',
                "solid": 'fill="var(--hole, currentColor)"' if closed and name not in ("wish", "music", "blocks", "chart", "comet", "stats", "person", "planet") else 'fill="currentColor"'}[style]
        out += f'<path d="{light}" {fill}/>'
    return f'<symbol id="i-{name}{"" if style == "mix" else "-" + style}" viewBox="0 0 32 32">{out}</symbol>'

BREAD = ('<symbol id="dd-bread" viewBox="0 0 120 40"><g transform="rotate(-8 60 20)"><path d="M6 21C8 12 24 9 60 9S112 12 114 21C112 30 96 32 60 32S8 30 6 21Z" fill="#d9a05b"/>'
         '<path d="M6 21C8 12 24 9 60 9S112 12 114 21C96 17 24 17 6 21Z" fill="#f0c98a"/><path d="M22 27L34 12M40 29L52 10.500M58 30L70 10M76 29.500L88 11M94 27.500L103 14" stroke="#6b2f12" stroke-width="1.500" fill="none"/></g></symbol>')

if __name__ == "__main__":
    html = open("index.html").read()
    block = "<!-- icons: drawn by scripts/icons.py -->\n    " + "\n    ".join([*map(symbol, ICONS), BREAD]) + "\n    <!-- /icons -->"
    if "<!-- /icons -->" in html:
        html = re.sub(r"<!-- icons: .*?<!-- /icons -->", lambda _: block, html, flags=re.S)
    else:
        html = re.sub(r'<symbol id="i-star".*</symbol>', lambda _: block, html, count=1, flags=re.S)
    open("index.html", "w").write(html)
    print(len(ICONS) + 1, "symbols")
