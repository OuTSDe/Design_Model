# -*- coding: utf-8 -*-
"""
Recompose the typology frames from the photographer's composition records in
Model_Making/View_Composition/<Space>/sd-NNN.json (225 reference photos, Style_Data).

Per list-room the rules are the medians of the matching photo spaces (room views):
camera height, lens, pitch (with vertical correction = Rhino two-point perspective),
portrait aspect, and the share of one-point (square-on) vs two-point (diagonal) views.
Original frames are NOT changed: composed frames are named views "<frame>_VC" and images in
Typology_View/<typ>/<NN_Room>/Composed/.
"""
import os, json, math, glob, statistics, collections
from shapely.geometry import Point, LineString
from shapely.ops import nearest_points, unary_union

VC_DIR = r"H:\My Drive\Accord_CRM_Application\Design_Model\Model_Making\View_Composition"

# list-room key -> photo spaces pooled for its rules
SOURCES = {
    "living": ["Living"], "foyer": ["Foyer", "Passage"], "dining": ["Dining"], "kitchen": ["Kitchen"],
    "pooja": ["Dining", "Living"], "utility": ["Kitchen"], "bedroom": ["Master bedroom", "Bedroom 2"],
    "bath": ["Powder room", "Master bathroom"], "passage": ["Passage"], "balcony": ["Balcony"],
    "study": ["Study", "Living"], "theatre": ["Living"], "stair": ["Passage", "Foyer"],
}
# wall coverage kept in frame (mm) - safety rail for small rooms
WALL = {"living": 3600, "foyer": 2600, "dining": 3000, "kitchen": 3200, "pooja": 1800, "utility": 2000,
        "bedroom": 3200, "bath": 1900, "passage": 2200, "balcony": 2600, "study": 2800, "theatre": 3600, "stair": 3000}
LMIN, LMAX = 16.0, 40.0
FIXED_VIEWS = ("from the bed", "from the desk", "from the entrance", "from the upper landing", "from the screen", "from below")
ASPECT_PX = {"2:3": (1600, 2400), "4:5": (1600, 2000), "3:4": (1500, 2000), "9:16": (1350, 2400), "1:1": (2000, 2000)}
VIEWPORT = {"2:3": (800, 1200), "4:5": (800, 1000), "3:4": (750, 1000), "9:16": (675, 1200), "1:1": (1000, 1000)}


def space_key(room):
    r = room.lower()
    for k, ks in (("bath", ("bathroom", "powder")), ("bedroom", ("bedroom",)), ("living", ("living", "lounge")),
                  ("foyer", ("foyer",)), ("dining", ("dining",)), ("kitchen", ("kitchen",)), ("pooja", ("pooja",)),
                  ("utility", ("utility",)), ("passage", ("passage",)), ("balcony", ("balcony", "terrace")),
                  ("study", ("study",)), ("theatre", ("theatre",)), ("stair", ("stair",))):
        if any(x in r for x in ks):
            return k
    return "living"


def load_records():
    recs = []
    for f in glob.glob(os.path.join(VC_DIR, "*", "*.json")):
        try:
            recs.append(json.load(open(f, encoding="utf-8")))
        except Exception:
            pass
    return recs


def rules_from_records(recs):
    by = collections.defaultdict(list)
    for r in recs:
        if r.get("view_type") == "detail":
            continue
        by[r.get("space", "")].append(r)
    rules = {}
    for key, spaces in SOURCES.items():
        pool = [r for s in spaces for r in by.get(s, [])]
        room = [r for r in pool if r.get("view_type") == "room"]
        use = room if len(room) >= 3 else pool
        cam = [r["camera"] for r in use]
        persp = [r["perspective"]["type"] for r in use]
        asp = collections.Counter(r["image"]["aspect"] for r in use if r["image"]["aspect"] in ASPECT_PX)
        rules[key] = {
            "h": statistics.median([c["height_mm"] for c in cam]) if cam else 1250,
            "lens": statistics.median([c["lens_mm_35eq"] for c in cam]) if cam else 24,
            "pitch": statistics.median([c.get("pitch_deg") or 0 for c in cam]) if cam else 0,
            "D": statistics.median([c.get("distance_to_subject_mm") or 4500 for c in cam]) if cam else 4500,
            "one_point": (sum(p == "one-point" for p in persp) / len(persp)) if persp else 0.5,
            "aspect": asp.most_common(1)[0][0] if asp else "2:3",
            "W": WALL[key],
            "source": "%d record(s) from %s (%s)" % (len(use), " + ".join(spaces), "room views" if use is room else "room + vignette"),
        }
    return rules


# ------------------------------------------------------------ geometry
def _hitgeom(ctx):
    if not hasattr(ctx, "_hit"):
        u = ctx.u
        ctx._hit = unary_union([ctx.wallsB, ctx.glz.buffer(0), u["lintel"].buffer(0), u["rail"].buffer(0), u["low"].buffer(0)])
    return ctx._hit


def _wall_hit(ctx, c, ang, cap=15000.0):
    end = (c[0] + cap * math.cos(ang), c[1] + cap * math.sin(ang))
    hg = _hitgeom(ctx)
    hit = LineString([c, end]).intersection(hg)
    if hit.is_empty:
        return None, None
    p = nearest_points(Point(c), hit)[1]
    best, bd = None, 1e18
    for poly in getattr(hg, "geoms", [hg]):
        for ring in [poly.exterior] + list(poly.interiors):
            cs = list(ring.coords)
            for a, b in zip(cs[:-1], cs[1:]):
                dd = LineString([a, b]).distance(p)
                if dd < bd and math.hypot(b[0] - a[0], b[1] - a[1]) > 150:
                    best, bd = (a, b), dd
    if not best:
        return (p.x, p.y), None
    (a, b) = best
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
    nx, ny = -uy, ux
    if (c[0] - p.x) * nx + (c[1] - p.y) * ny < 0:
        nx, ny = -nx, -ny
    return (p.x, p.y), (nx, ny)


def _inner(poly, d=300):
    q = poly.buffer(-d)
    return q if not q.is_empty else poly


def _inside(poly, p):
    return _inner(poly).contains(Point(p))


def _clear(ctx, c, look, lens, k=7):
    """nearest obstruction across the horizontal field of view (mm)."""
    hfov = 2 * math.atan(12.0 / lens) * 0.9
    return min(ctx.ray_free(c, look + hfov * (i / (k - 1.0) - 0.5), cap=8000.0) for i in range(k))


def _fit_lens(R, D, notes):
    lens = R["lens"]
    fmax = 24.0 * D / R["W"]          # portrait: frame width maps to 24 mm
    if lens > fmax:
        lens = fmax
        notes.append("lens widened to keep ~%.1f m of wall in frame at %.1f m" % (R["W"] / 1000, D / 1000))
    return max(LMIN, min(LMAX, lens))


def _one_point(ctx, room_poly, R, P, n, notes):
    avail = ctx.ray_free((P[0] + n[0] * 20, P[1] + n[1] * 20), math.atan2(n[1], n[0]))
    D = max(1200.0, min(R["D"], avail - 350))
    cam = (P[0] + n[0] * D, P[1] + n[1] * D)
    look = math.atan2(-n[1], -n[0])
    lens = _fit_lens(R, D, notes)
    hfov = 2 * math.atan(12.0 / lens)
    ux, uy = -n[1], n[0]
    s = 0.12 * 2 * D * math.tan(hfov / 2)
    for sign in (1, -1):
        cand = (cam[0] + ux * s * sign, cam[1] + uy * s * sign)
        if _inside(room_poly, cand) and ctx.los(cand, P) and _clear(ctx, cand, look, lens) > 0.6 * D:
            cam = cand; notes.append("one-point, subject on the %s third" % ("left" if sign > 0 else "right")); break
    else:
        notes.append("one-point, subject centred on axis")
    return cam, look, D, lens


def _two_point(ctx, room_poly, R, P, n, notes):
    """diagonal corner view: camera 22-58 deg off the wall normal, as far back as the room allows."""
    best, bs = None, -1e9
    for c in ctx.cands(room_poly, inset=380):
        vx, vy = c[0] - P[0], c[1] - P[1]
        d = math.hypot(vx, vy)
        if d < 1800:
            continue
        cosang = (vx * n[0] + vy * n[1]) / d
        if cosang <= 0:
            continue
        ang = math.degrees(math.acos(max(-1.0, min(1.0, cosang))))
        if not (22 <= ang <= 58) or not ctx.los(c, P):
            continue
        lk = math.atan2(P[1] - c[1], P[0] - c[0])
        clr = _clear(ctx, c, lk, max(R["lens"], 20.0))
        if clr < max(1200.0, 0.5 * d):
            continue
        sc = min(d, R["D"] * 1.3) - 25 * abs(ang - 38) + 0.8 * min(clr, d)
        if sc > bs:
            best, bs = c, sc
    if best is None:
        notes.append("no room for a diagonal view - square on instead")
        return None
    D = math.hypot(best[0] - P[0], best[1] - P[1])
    look = math.atan2(P[1] - best[1], P[0] - best[0])
    lens = _fit_lens(R, D * 0.8, notes)
    notes.append("two-point diagonal view into the corner")
    return best, look, D, lens


def compose_frame(f, room_poly, ctx, rules, floor_z, frame_index=0):
    v = f["view"].lower()
    key = space_key(f["room"])
    R = rules[key]
    notes = []
    h = R["h"]
    if "from the bed" in v:
        h = min(h, 1000)
    pitch = R["pitch"]
    c0 = (f["cam"][0], f["cam"][1]); t0 = (f["tgt"][0], f["tgt"][1])
    ang0 = math.atan2(t0[1] - c0[1], t0[0] - c0[0])
    P, n = _wall_hit(ctx, c0, ang0)
    op = R["one_point"]
    want_1p = op >= 0.6 or (op > 0.3 and frame_index % 2 == 1)
    mode = "one-point" if want_1p else "two-point"
    if n is None:
        notes.append("no wall found ahead - kept direction")
        cam = c0; look = ang0; D = math.hypot(t0[0] - c0[0], t0[1] - c0[1]); lens = _fit_lens(R, D, notes)
    elif any(x in v for x in FIXED_VIEWS):
        cam = c0
        look = math.atan2(-n[1], -n[0])
        if mode == "two-point":
            look += math.radians(30 if frame_index % 2 == 0 else -30)
        D = min(ctx.ray_free(cam, look), 9000.0)
        if D < 2000:
            look = ang0; D = min(ctx.ray_free(cam, look), 9000.0)
            notes.append("kept the original direction (snapped view hit a wall within 2 m)")
        lens = _fit_lens(R, D, notes)
        notes.append("camera kept on its spot ('from' view); %s" % ("square on" if mode == "one-point" else "turned 30 deg for a diagonal"))
    else:
        res = _two_point(ctx, room_poly, R, P, n, notes) if mode == "two-point" else None
        if res is None:
            mode = "one-point"
            res = _one_point(ctx, room_poly, R, P, n, notes)
        cam, look, D, lens = res
    if not _inside(room_poly, cam):
        q = nearest_points(_inner(room_poly), Point(cam))[0]
        cam = (q.x, q.y); notes.append("camera pulled inside the room")
    eye = h
    if "upper landing" in v:
        eye = (f["cam"][2] - floor_z) - 1500 + 1300
        pitch = -12.0
        notes.append("looking down into the double height")
    cz = floor_z + eye
    tz = cz + math.tan(math.radians(pitch)) * 4000.0
    tgt = (cam[0] + 4000 * math.cos(look), cam[1] + 4000 * math.sin(look))
    asp = R["aspect"]
    out = dict(f)
    out.update({
        "name": f["name"] + "_VC", "base_frame": f["name"],
        "cam": (cam[0], cam[1], cz), "tgt": (tgt[0], tgt[1], tz), "lens": round(lens, 1),
        "two_point_perspective": True, "pitch_deg": pitch, "aspect": asp, "render_px": list(ASPECT_PX[asp]),
        "viewport_px": list(VIEWPORT[asp]), "perspective": mode,
        "distance_to_subject_mm": round(D), "camera_height_mm": round(eye),
        "rule": {k: R[k] for k in ("h", "lens", "pitch", "one_point", "aspect")}, "rule_source": R["source"],
        "compose_notes": "; ".join(notes),
    })
    out.pop("image", None)
    return out
