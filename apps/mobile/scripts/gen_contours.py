"""Rasterise la texture 'courbes de niveau' du site (SVG) en PNG RGBA transparent."""
import math
import struct
import zlib

# Les 5 paths du SVG bg-contours (viewBox 420x420) : M x y, puis c, puis 2 s.
PATHS = [
    (-30, 330, [("c", 70, -40, 90, -120, 170, -130), ("s", 130, 40, 200, 10), ("s", 90, -90, 110, -90)]),
    (-30, 365, [("c", 80, -45, 105, -135, 185, -145), ("s", 140, 45, 205, 15), ("s", 90, -95, 90, -95)]),
    (-30, 295, [("c", 60, -35, 80, -105, 155, -115), ("s", 125, 35, 195, 5), ("s", 100, -85, 130, -85)]),
    (-30, 260, [("c", 55, -30, 75, -95, 145, -105), ("s", 115, 30, 185, 0), ("s", 105, -80, 150, -80)]),
    (-30, 225, [("c", 50, -28, 70, -85, 135, -95), ("s", 110, 28, 175, -5), ("s", 110, -75, 170, -75)]),
]

STROKE = (138, 154, 144)  # #8a9a90
STROKE_OPACITY = 0.16
WIDTH_SVG = 1.1


def bezier_points(p0, p1, p2, p3, n):
    pts = []
    for i in range(n + 1):
        t = i / n
        mt = 1 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def path_polyline(start_x, start_y, segments, samples):
    cur = (start_x, start_y)
    prev_c2 = None
    pts = [cur]
    for seg in segments:
        if seg[0] == "c":
            _, dx1, dy1, dx2, dy2, dx, dy = seg
            p1 = (cur[0] + dx1, cur[1] + dy1)
        else:  # s : premier contrôle = réflexion du précédent
            _, dx2, dy2, dx, dy = seg
            p1 = (2 * cur[0] - prev_c2[0], 2 * cur[1] - prev_c2[1])
        p2 = (cur[0] + dx2, cur[1] + dy2)
        p3 = (cur[0] + dx, cur[1] + dy)
        pts.extend(bezier_points(cur, p1, p2, p3, samples)[1:])
        prev_c2 = p2
        cur = p3
    return pts


def render(scale):
    size = 420 * scale
    cov = [0.0] * (size * size)  # couverture 0..1 (max-blend)
    radius = (WIDTH_SVG * scale) / 2
    for sx, sy, segs in PATHS:
        poly = path_polyline(sx, sy, segs, 400 * scale)
        # Stamping de disques AA le long de la polyline, pas ~0.4 px.
        step = 0.4
        acc = 0.0
        last = poly[0]
        stamped = [poly[0]]
        for pt in poly[1:]:
            d = math.hypot(pt[0] - last[0], pt[1] - last[1])
            acc += d
            if acc >= step / scale:
                stamped.append(pt)
                acc = 0.0
            last = pt
        for (px, py) in stamped:
            cx, cy = px * scale, py * scale
            r_out = radius + 0.6
            x0, x1 = int(cx - r_out - 1), int(cx + r_out + 1)
            y0, y1 = int(cy - r_out - 1), int(cy + r_out + 1)
            for yy in range(max(0, y0), min(size, y1 + 1)):
                for xx in range(max(0, x0), min(size, x1 + 1)):
                    dist = math.hypot(xx + 0.5 - cx, yy + 0.5 - cy)
                    a = min(1.0, max(0.0, (radius + 0.5 - dist)))
                    idx = yy * size + xx
                    if a > cov[idx]:
                        cov[idx] = a
    raw = bytearray()
    r, g, b = STROKE
    for yy in range(size):
        raw.append(0)  # filtre PNG "None"
        base = yy * size
        for xx in range(size):
            a = int(cov[base + xx] * STROKE_OPACITY * 255 + 0.5)
            raw += bytes((r, g, b, a))
    return size, bytes(raw)


def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def write_png(path, size, raw):
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n")
        f.write(chunk(b"IHDR", ihdr))
        f.write(chunk(b"IDAT", zlib.compress(raw, 9)))
        f.write(chunk(b"IEND", b""))


if __name__ == "__main__":
    import sys

    dest = sys.argv[1]
    for scale, suffix in [(1, ""), (2, "@2x"), (3, "@3x")]:
        size, raw = render(scale)
        write_png(f"{dest}/contours{suffix}.png", size, raw)
        print(f"contours{suffix}.png : {size}x{size}")
