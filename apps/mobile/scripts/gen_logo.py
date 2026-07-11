"""Rasterise le logo montagne+nuages en PNG RGBA réellement transparent.

qlmanage ajoute un voile blanc aux SVG sans fond : les variantes
transparentes (splash, android foreground/monochrome) sont rendues ici,
avec antialiasing par supersampling 3x3.
"""
import struct
import sys
import zlib

INK = (30, 58, 43)        # #1e3a2b — face gauche
INK_LIGHT = (46, 91, 69)  # #2e5b45 — face droite
PINE = (63, 97, 80)       # #3f6150 — pic secondaire
PAPER = (255, 253, 246)   # #fffdf6 — neige, nuages, balise
BLAZE = (192, 51, 27)     # #c0331b — bande de la balise
WHITE = (255, 255, 255)

# Le dessin maître (coordonnées du SVG epa-mark, viewBox 1024).
def shapes(kind):
    cloud_small = [("circle", 320, 560, 34), ("circle", 370, 538, 44),
                   ("circle", 420, 565, 30), ("rrect", 295, 560, 160, 38, 19)]
    cloud_big = [("circle", 615, 505, 44), ("circle", 688, 478, 58),
                 ("circle", 758, 508, 40), ("rrect", 575, 512, 230, 44, 22)]
    if kind == "mark":
        return (
            [("poly", [(170, 780), (380, 360), (590, 780)], PINE)]
            + [(s[0], *s[1:], PAPER) for s in cloud_small]
            + [("poly", [(330, 780), (620, 240), (700, 780)], INK),
               ("poly", [(620, 240), (920, 780), (700, 780)], INK_LIGHT),
               ("poly", [(620, 240), (676, 345), (648, 330), (620, 362),
                         (592, 332), (564, 345)], PAPER),
               ("balise", 460, 648, 84, 56, 8, 28)]
            + [(s[0], *s[1:], PAPER) for s in cloud_big]
        )
    # Monochrome : silhouette (pics + nuage détaché), une seule couleur.
    return [
        ("poly", [(170, 780), (380, 360), (590, 780)], WHITE),
        ("poly", [(330, 780), (620, 240), (920, 780)], WHITE),
        ("circle", 830, 300, 34, WHITE),
        ("circle", 880, 275, 44, WHITE),
        ("circle", 930, 305, 30, WHITE),
        ("rrect", 805, 305, 155, 34, 17, WHITE),
    ]


def point_in_poly(x, y, pts):
    inside = False
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xt = x1 + (y - y1) / (y2 - y1) * (x2 - x1)
            if x < xt:
                inside = not inside
    return inside


def in_rrect(x, y, rx, ry, w, h, r):
    if not (rx <= x <= rx + w and ry <= y <= ry + h):
        return False
    cx = min(max(x, rx + r), rx + w - r)
    cy = min(max(y, ry + r), ry + h - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r or (rx + r <= x <= rx + w - r) or (ry + r <= y <= ry + h - r)


class Canvas:
    def __init__(self, size):
        self.size = size
        self.buf = bytearray(size * size * 4)

    def blend(self, px, py, color, coverage):
        if coverage <= 0:
            return
        i = (py * self.size + px) * 4
        sa = coverage
        dr, dg, db, da = self.buf[i], self.buf[i + 1], self.buf[i + 2], self.buf[i + 3] / 255
        out_a = sa + da * (1 - sa)
        if out_a == 0:
            return
        self.buf[i] = int((color[0] * sa + dr * da * (1 - sa)) / out_a + 0.5)
        self.buf[i + 1] = int((color[1] * sa + dg * da * (1 - sa)) / out_a + 0.5)
        self.buf[i + 2] = int((color[2] * sa + db * da * (1 - sa)) / out_a + 0.5)
        self.buf[i + 3] = int(out_a * 255 + 0.5)

    def fill(self, bbox, inside, color):
        x0, y0, x1, y1 = bbox
        x0 = max(0, int(x0)); y0 = max(0, int(y0))
        x1 = min(self.size - 1, int(x1) + 1); y1 = min(self.size - 1, int(y1) + 1)
        offs = (1 / 6, 3 / 6, 5 / 6)
        for py in range(y0, y1 + 1):
            for px in range(x0, x1 + 1):
                hits = 0
                for oy in offs:
                    for ox in offs:
                        if inside(px + ox, py + oy):
                            hits += 1
                if hits:
                    self.blend(px, py, color, hits / 9)


def render(size, kind, translate=(0, 0), scale=1.0):
    canvas = Canvas(size)
    k = size / 1024 * scale
    tx, ty = translate[0] * size / 1024, translate[1] * size / 1024

    def T(x, y):
        return x * k + tx, y * k + ty

    for shape in shapes(kind):
        color = shape[-1]
        if shape[0] == "poly":
            pts = [T(x, y) for x, y in shape[1]]
            xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
            canvas.fill((min(xs), min(ys), max(xs), max(ys)),
                        lambda x, y, pts=pts: point_in_poly(x, y, pts), color)
        elif shape[0] == "circle":
            cx, cy = T(shape[1], shape[2]); r = shape[3] * k
            canvas.fill((cx - r, cy - r, cx + r, cy + r),
                        lambda x, y, cx=cx, cy=cy, r=r: (x - cx) ** 2 + (y - cy) ** 2 <= r * r,
                        color)
        elif shape[0] == "rrect":
            rx, ry = T(shape[1], shape[2]); w, h, r = shape[3] * k, shape[4] * k, shape[5] * k
            canvas.fill((rx, ry, rx + w, ry + h),
                        lambda x, y, rx=rx, ry=ry, w=w, h=h, r=r: in_rrect(x, y, rx, ry, w, h, r),
                        color)
        elif shape[0] == "balise":
            rx, ry = T(shape[1], shape[2]); w, h, r = shape[3] * k, shape[4] * k, shape[5] * k
            split = ry + shape[6] * k  # frontière blanc / rouge
            canvas.fill((rx, ry, rx + w, ry + h),
                        lambda x, y, rx=rx, ry=ry, w=w, h=h, r=r, s=split:
                        in_rrect(x, y, rx, ry, w, h, r) and y < s, PAPER)
            canvas.fill((rx, split - 1, rx + w, ry + h),
                        lambda x, y, rx=rx, ry=ry, w=w, h=h, r=r, s=split:
                        in_rrect(x, y, rx, ry, w, h, r) and y >= s, BLAZE)
    return canvas


def write_png(path, canvas):
    size = canvas.size
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        raw += canvas.buf[y * size * 4:(y + 1) * size * 4]
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)))
        f.write(chunk(b"IDAT", zlib.compress(bytes(raw), 9)))
        f.write(chunk(b"IEND", b""))


if __name__ == "__main__":
    dest = sys.argv[1]
    write_png(f"{dest}/splash-icon.png", render(512, "mark"))
    write_png(f"{dest}/logo.png", render(512, "mark"))
    write_png(f"{dest}/android-icon-foreground.png", render(1024, "mark", translate=(174, 196), scale=0.62))
    write_png(f"{dest}/android-icon-monochrome.png", render(1024, "mono", translate=(174, 196), scale=0.62))
    print("ok")
