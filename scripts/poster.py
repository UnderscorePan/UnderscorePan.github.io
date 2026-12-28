# Draws the welcome poster: a star wheel tilted into a galaxy, three orbits, and the comet crossing in front.
# Run from the site root: python3 scripts/poster.py   (it rewrites the art between the poster markers in index.html)
# Everything is computed here, so ticks, labels and star positions stay exact when the layout changes. Colours are tokens.
import math, random, re

random.seed(7)
CX, CY = 200, 215          # wheel centre in a 400x400 box; the art panel crops it with "slice"
R_OUT, R_TICK = 192, 180   # hour ring: ticks between these radii
R_HOURS = 170              # roman numerals
R_MON_OUT, R_MON_IN = 160, 146   # month band
R_BEZEL = 134              # blue bezel between R_MON_IN and this
LINE = "var(--wheel-line)"
FAINT = "var(--wheel-faint)"

def pol(r, deg):
    a = math.radians(deg)
    return CX + r * math.cos(a), CY + r * math.sin(a)

def f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")

def star4(x, y, r, pinch=.13):
    k = r * pinch
    return (f"M{f(x)} {f(y - r)}Q{f(x + k)} {f(y - k)} {f(x + r)} {f(y)}Q{f(x + k)} {f(y + k)} {f(x)} {f(y + r)}"
            f"Q{f(x - k)} {f(y + k)} {f(x - r)} {f(y)}Q{f(x - k)} {f(y - k)} {f(x)} {f(y - r)}Z")

def galaxy():
    """A lit core and two loose arms of dust, lying on the wheel's face so they turn with it."""
    w(f'<ellipse cx="{CX}" cy="{CY}" rx="118" ry="46" fill="url(#sw-galaxy)" opacity=".55" transform="rotate(20 {CX} {CY})"/>')
    w(f'<ellipse cx="{CX}" cy="{CY}" rx="40" ry="22" fill="url(#sw-galaxy)" transform="rotate(20 {CX} {CY})"/>')
    dust = {}
    for arm in range(2):
        for _ in range(330):
            t = random.random() ** .8
            a = arm * math.pi + t * 4.4 + random.gauss(0, .22)
            r = 10 + t * 112 + random.gauss(0, 5)
            if r > 128:
                continue
            tone = random.choice(["paper", "ice", "galaxy-core", "galaxy-cool"]), random.choice([.3, .55, .85])
            x, y, d = CX + r * math.cos(a), CY + r * math.sin(a), random.choice([.7, 1, 1.2, 1.8])
            dust.setdefault((tone, d), []).append(f"M{f(x)} {f(y)}h0")
    # one path per tone and size: 24 shapes instead of 600
    for ((tone, alpha), d), dots in dust.items():
        w(f'<path d="{"".join(dots)}" stroke="var(--{tone})" stroke-width="{d}" stroke-linecap="round" opacity="{alpha}"/>')

out = []
w = out.append

w('<svg class="star-wheel" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">')
w('<defs>')
w(f'<path id="sw-month" d="M{f(CX - 153)} {CY} a153 153 0 1 1 306 0 a153 153 0 1 1 -306 0"/>')
w('<radialGradient id="sw-galaxy"><stop offset="0" stop-color="var(--galaxy-core)" stop-opacity=".95"/><stop offset=".25" stop-color="var(--galaxy-warm)" stop-opacity=".5"/>'
  '<stop offset="1" stop-color="var(--galaxy-cool)" stop-opacity="0"/></radialGradient>')
w('</defs>')

# ---- the outer rings: hours outside, months inside; they drift against the disc ----
w('<g class="sw-rings">')
w(f'<g fill="none" stroke="{LINE}" stroke-width=".8">')
for r in (R_OUT, R_TICK, R_MON_OUT, R_MON_IN):
    w(f'<circle cx="{CX}" cy="{CY}" r="{r}"/>')
w('</g>')
ticks = []
for i in range(144):               # every 2.5 degrees
    deg = i * 2.5
    inner = R_TICK if i % 6 == 0 else (R_OUT - 6 if i % 2 == 0 else R_OUT - 3.5)
    x1, y1 = pol(inner, deg); x2, y2 = pol(R_OUT, deg)
    ticks.append(f"M{f(x1)} {f(y1)}L{f(x2)} {f(y2)}")
w(f'<path d="{"".join(ticks)}" stroke="{LINE}" stroke-width=".7"/>')
NUMERALS = "I II III IV V VI VII VIII IX X XI XII".split()
for i, n in enumerate(NUMERALS):
    deg = -90 + i * 30 + 15
    x, y = pol(R_HOURS, deg)
    w(f'<text x="{f(x)}" y="{f(y)}" transform="rotate({f(deg + 90)} {f(x)} {f(y)})" class="sw-num">{n}</text>')
# month band: names on a circle, a divider between each, a dot for every 5 days
months = "january february march april may june july august september october november december".split()
circ = 2 * math.pi * 153
for i, m in enumerate(months):
    w(f'<text class="sw-mon"><textPath href="#sw-month" startOffset="{f((i + .5) / 12 * circ)}" text-anchor="middle">{m}</textPath></text>')
divs = []
for i in range(72):
    deg = 180 + i * 5
    a, b = (R_MON_IN, R_MON_OUT) if i % 6 == 0 else (R_MON_IN, R_MON_IN + 2.5)
    x1, y1 = pol(a, deg); x2, y2 = pol(b, deg)
    divs.append(f"M{f(x1)} {f(y1)}L{f(x2)} {f(y2)}")
w(f'<path d="{"".join(divs)}" stroke="{LINE}" stroke-width=".7"/>')

w('</g>')

# ---- the turning disc: bezel, then tonight's stars ----
w('<g class="sw-disc">')
w(f'<circle cx="{CX}" cy="{CY}" r="{R_MON_IN}" fill="var(--wheel-face)"/>')
spokes = []
for i in range(180):
    x1, y1 = pol(R_BEZEL, i * 2); x2, y2 = pol(R_MON_IN - 1, i * 2)
    spokes.append(f"M{f(x1)} {f(y1)}L{f(x2)} {f(y2)}")
w(f'<path d="{"".join(spokes)}" stroke="{FAINT}" stroke-width=".6"/>')
w(f'<circle cx="{CX}" cy="{CY}" r="{R_MON_IN - 4}" fill="none" stroke="{LINE}" stroke-width=".8"/>')
w(f'<circle cx="{CX}" cy="{CY}" r="{R_BEZEL}" fill="var(--wheel-face)" stroke="{LINE}" stroke-width="1"/>')
galaxy()

# planisphere projection: the north celestial pole at the centre, declination -30 at the edge
def sky(ra, dec):
    r = (90 - dec) / 120 * (R_BEZEL - 6)
    return pol(r, -ra * 15 + 160)
grid = []
for dec in (60, 30, 0):
    r = (90 - dec) / 120 * (R_BEZEL - 6)
    w(f'<circle cx="{CX}" cy="{CY}" r="{f(r)}" fill="none" stroke="{FAINT}" stroke-width=".7" stroke-dasharray="2 3"/>')
for h in range(0, 24, 2):
    x2, y2 = sky(h, -30)
    grid.append(f"M{CX} {CY}L{f(x2)} {f(y2)}")
w(f'<path d="{"".join(grid)}" stroke="{FAINT}" stroke-width=".6"/>')
for _ in range(90):
    r = R_BEZEL * math.sqrt(random.random()) * .96
    x, y = pol(r, random.uniform(0, 360))
    w(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(random.choice([.45, .55, .7]))}" fill="var(--paper)" opacity="{f(random.uniform(.3, .75))}"/>')

FIGURES = {
    "cygnus": ([[20.69, 45.28, 1.3], [20.37, 40.26, 2.2], [20.77, 33.97, 2.5], [19.75, 45.13, 2.9], [19.512, 27.96, 3.1]], [[0, 1], [1, 4], [2, 1], [1, 3]]),
    "lyra": ([[18.616, 38.78, 0.0], [18.739, 39.67, 4.7], [18.746, 37.61, 4.3], [18.908, 36.9, 4.3], [18.982, 32.69, 3.3], [18.835, 33.36, 3.5]], [[0, 1], [0, 2], [1, 2], [2, 5], [5, 4], [4, 3], [3, 2]]),
    "aquila": ([[19.846, 8.87, 0.8], [19.771, 10.61, 2.7], [19.922, 6.41, 3.7], [19.425, 3.11, 3.4], [19.09, 13.86, 3.0], [19.874, 1.01, 3.9], [20.188, -0.82, 3.2], [19.104, -4.88, 3.4]], [[1, 0], [0, 2], [0, 3], [3, 7], [3, 4], [0, 5], [5, 6]]),
    "cassiopeia": ([[0.153, 59.15, 2.3], [0.675, 56.54, 2.2], [0.945, 60.72, 2.5], [1.43, 60.24, 2.7], [1.907, 63.67, 3.4]], [[0, 1], [1, 2], [2, 3], [3, 4]]),
    "big dipper": ([[11.062, 61.75, 1.8], [11.031, 56.38, 2.4], [11.897, 53.69, 2.4], [12.257, 57.03, 3.3], [12.9, 55.96, 1.8], [13.399, 54.93, 2.2], [13.792, 49.31, 1.9]], [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]]),
}
lines, dots = [], []
for stars, links in FIGURES.values():
    pts = [sky(ra, dec) for ra, dec, _ in stars]
    for i, j in links:
        lines.append(f"M{f(pts[i][0])} {f(pts[i][1])}L{f(pts[j][0])} {f(pts[j][1])}")
    for (x, y), (_, _, mag) in zip(pts, stars):
        dots.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(max(.8, 2.6 - mag * .45))}"/>')
w(f'<path d="{"".join(lines)}" stroke="var(--figure)" stroke-opacity=".7" stroke-width=".7"/>')
w(f'<g fill="var(--paper)">{"".join(dots)}</g>')
tri = [sky(18.616, 38.78), sky(20.69, 45.28), sky(19.846, 8.87)]
w(f'<path d="M{"L".join(f"{f(x)} {f(y)}" for x, y in tri)}Z" fill="none" stroke="var(--asterism)" stroke-opacity=".7" stroke-width=".8" stroke-dasharray="2 3"/>')
w('</g>')

# ---- compass points on the diagonals: slim outlined blades ----
for deg in (-135, -45, 45, 135):
    tip, base = pol(R_MON_OUT + 16, deg), pol(R_BEZEL - 2, deg)
    l, r = pol(R_MON_IN + 2, deg - 3), pol(R_MON_IN + 2, deg + 3)
    w(f'<path d="M{f(tip[0])} {f(tip[1])}L{f(l[0])} {f(l[1])}L{f(base[0])} {f(base[1])}L{f(r[0])} {f(r[1])}ZM{f(tip[0])} {f(tip[1])}L{f(base[0])} {f(base[1])}" fill="var(--wheel-face)" stroke="var(--bronze)" stroke-width=".8"/>')
w('</svg>')
wheel = "".join(out)

# ---- the lines over the wheel, in the poster's own 960x560 box ----
out.clear()
O1 = "M-30 330C190 70 620 -40 1000 150S1330 390 1420 580"
O2 = "M-20 470C260 520 760 420 990 30S1090 -160 1120 -240"      # .planet in style.css rides these two paths
w('<svg class="poster-lines" viewBox="0 0 960 560" preserveAspectRatio="xMidYMid slice"><defs>')
w(f'<path id="po-1" d="{O1}"/>')
w('<linearGradient id="sw-dust" gradientUnits="userSpaceOnUse" x1="372" y1="300" x2="-20" y2="372"><stop offset="0" stop-color="var(--comet-core)" stop-opacity=".95"/><stop offset=".25" stop-color="var(--comet-glow)" stop-opacity=".6"/>'
  '<stop offset=".7" stop-color="var(--comet-tail)" stop-opacity=".2"/><stop offset="1" stop-color="var(--comet-tail)" stop-opacity="0"/></linearGradient>')
w('<linearGradient id="sw-core" gradientUnits="userSpaceOnUse" x1="372" y1="300" x2="200" y2="332"><stop offset="0" stop-color="var(--comet-core)"/><stop offset="1" stop-color="var(--comet-core)" stop-opacity="0"/></linearGradient>')
w('<linearGradient id="sw-mid" gradientUnits="userSpaceOnUse" x1="372" y1="300" x2="140" y2="343"><stop offset="0" stop-color="var(--comet-core)" stop-opacity=".9"/><stop offset="1" stop-color="var(--comet-glow)" stop-opacity="0"/></linearGradient>')
w('<linearGradient id="sw-ion" gradientUnits="userSpaceOnUse" x1="372" y1="300" x2="-20" y2="340"><stop offset="0" stop-color="var(--comet-glow)" stop-opacity=".9"/><stop offset="1" stop-color="var(--comet-glow)" stop-opacity="0"/></linearGradient>')
w('<filter id="sw-blur6" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="6"/></filter>')
w('<filter id="sw-blur2" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="2"/></filter>')
w('</defs>')
w(f'<use href="#po-1" class="ln ice"/><path class="ln" d="{O2}"/><ellipse class="ln" cx="560" cy="250" rx="450" ry="215" transform="rotate(-24 560 250)"/>')
w('<text class="orbit-text"><textPath href="#po-1" startOffset="528">On this starry night, a song echoes across the city</textPath></text>')
w('<circle class="planet" r="5"/><circle class="planet p2" r="4"/><circle class="planet p3" r="3.5"/>')

# ---- the comet: a curved dust tail, straight ion streaks, a small bright head ----
H = (372, 300); T = (-20, 372)
ux, uy = T[0] - H[0], T[1] - H[1]; L = math.hypot(ux, uy); ux, uy = ux / L, uy / L
nx, ny = -uy, ux
def tail(w0, w1, bend, length, steps=28):
    left, right = [], []
    for k in range(steps + 1):
        s = k / steps
        cx = H[0] + ux * L * length * s + nx * bend * s * s
        cy = H[1] + uy * L * length * s + ny * bend * s * s
        half = (w0 + (w1 - w0) * s ** .6) / 2
        left.append((cx + nx * half, cy + ny * half)); right.append((cx - nx * half, cy - ny * half))
    ring = left + right[::-1]
    return "M" + "L".join(f"{f(x)} {f(y)}" for x, y in ring) + "Z"
w('<g class="sw-comet">')
w('<g class="sw-tail">')
w('<g class="sw-ion" stroke="url(#sw-ion)" stroke-linecap="round" fill="none">')
for ang, width, dash in ((-4, 1.1, "60 14"), (1, .8, "44 18"), (5, .6, "52 22")):
    a = math.atan2(uy, ux) + math.radians(ang)
    ex, ey = H[0] + math.cos(a) * 400, H[1] + math.sin(a) * 400
    w(f'<path d="M{H[0]} {H[1]}L{f(ex)} {f(ey)}" stroke-width="{width}" stroke-dasharray="{dash}"/>')
w('</g>')
w(f'<path d="{tail(12, 58, -20, 1)}" fill="url(#sw-dust)" filter="url(#sw-blur2)"/>')
w(f'<path class="sw-shimmer" d="{tail(8, 20, -10, .62)}" fill="url(#sw-mid)"/>')
w(f'<path class="sw-shimmer sw-fast" d="{tail(5, 7, -4, .42)}" fill="url(#sw-core)" opacity=".85"/>')
# dust shed by the head, drifting back along the tail and spreading out
for k in range(14):
    dist = random.uniform(160, 330); spread = random.uniform(-22, 22)
    dx, dy = ux * dist + nx * spread, uy * dist + ny * spread
    w(f'<circle class="sw-mote" cx="{H[0]}" cy="{H[1]}" r="{f(random.uniform(.7, 1.5))}" fill="var(--comet-glow)" '
      f'style="--x:{f(dx)}px;--y:{f(dy)}px;--d:{f(-k * .23)}s;--t:{f(random.uniform(2.4, 3.6))}s"/>')
w('</g>')
w(f'<circle class="sw-coma" cx="{H[0]}" cy="{H[1]}" r="20" fill="var(--comet-glow)" opacity=".5" filter="url(#sw-blur6)"/>')
w(f'<circle cx="{H[0]}" cy="{H[1]}" r="8" fill="var(--comet-glow)" opacity=".9" filter="url(#sw-blur2)"/>')
w(f'<circle cx="{H[0]}" cy="{H[1]}" r="4.6" fill="var(--comet-core)"/>')
w(f'<path d="{star4(*H, 24)}" fill="var(--comet-core)"/>')
w('</g></svg>')

html = open("index.html").read()
art = f'''<!-- poster: drawn by scripts/poster.py -->
        <div class="plate">{wheel}</div>
        {"".join(out)}
        <!-- /poster -->'''
html, n = re.subn(r"<!-- poster: .*?<!-- /poster -->", lambda _: art, html, flags=re.S)
assert n == 1, "poster markers missing from index.html"
open("index.html", "w").write(html)
print(len(art) // 1024, "KB of poster")
