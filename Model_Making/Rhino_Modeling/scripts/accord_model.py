# -*- coding: utf-8 -*-
"""
Accord / Yamuna Sky City - typology model builder for Rhino 8 (CPython).
Reads the imported project DWG linework, rebuilds one flat as a 3D white-volume
model (walls, lintels, sills, glazing, railings, floor, ceiling) and sets up the
render frames (named views) listed in List_Of_Space/Typology_Rooms_and_Frames.md.

Run inside Rhino 8 ScriptEditor (needs: # r: shapely).
"""
import math, re, json
import Rhino
import Rhino.Geometry as G
from shapely.geometry import LineString, Polygon, Point, MultiPolygon, GeometryCollection
from shapely.ops import unary_union, polygonize
from shapely import affinity

GROUPS = {
    "wall": ["a-wall", "A-Strl. wall", "A-225 THK BLOCK WORK", "A-FASADE WALL",
             "A- NEW COLUMNS", "A-Strl. wall hatch", "A-150 THK PRTN WALL HATCH",
             "SKEW COLUMN", "A-CORE"],
    "low":  ["A-LOW WALL", "A-LEDGE WALL"],
    "win":  ["A-WIN", "A-STR GLAZING"],
    "rail": ["A-RAIL"],
    "sdoor": [],
}
LAYER2GROUP = {l: g for g, ls in GROUPS.items() for l in ls}

# heights (mm) - typical floor 3000 floor-to-floor
FTF = 3000.0
SLAB = 150.0
CEIL = FTF - SLAB      # 2850 clear
LINTEL = 2100.0
SILL = 900.0
RAIL_H = 1050.0
LOW_H = 1000.0
EYE = 1500.0


# ------------------------------------------------------------------ geometry io
def _segs(crv):
    if isinstance(crv, G.LineCurve):
        return [[(crv.PointAtStart.X, crv.PointAtStart.Y), (crv.PointAtEnd.X, crv.PointAtEnd.Y)]]
    ok, pl = crv.TryGetPolyline()
    if ok:
        return [[(p.X, p.Y) for p in pl]]
    pc = crv.ToPolyline(0, 0, math.radians(5), 0, 0, 30, 1, 0, True)
    if pc:
        ok, pl = pc.TryGetPolyline()
        if ok:
            return [[(p.X, p.Y) for p in pl]]
    return []


def door_segment(segs):
    """segs: list of transformed curve segments of one door. Returns ((hx,hy),(cx,cy)) closed-leaf line or None."""
    arcs = [c for c in segs if c.IsArc() and not c.IsLinear()]
    if not arcs:
        return None
    lines_ = [c for c in segs if not (c.IsArc() and not c.IsLinear())]
    best = None
    for a in arcs:
        ok, arc = a.TryGetArc()
        if not ok:
            continue
        cen = arc.Center
        if arc.Radius < 500 or arc.Radius > 1400:
            continue
        tips = []
        for l in lines_:
            for e0, e1 in ((l.PointAtStart, l.PointAtEnd), (l.PointAtEnd, l.PointAtStart)):
                if e0.DistanceTo(cen) < 150 and e1.DistanceTo(cen) > 300:
                    tips.append(e1)
        p0, p1 = a.PointAtStart, a.PointAtEnd
        if tips:
            d0 = min(t.DistanceTo(p0) for t in tips); d1 = min(t.DistanceTo(p1) for t in tips)
            closed = p1 if d0 < d1 else p0
        else:
            closed = p0
        best = ((cen.X, cen.Y), (closed.X, closed.Y))
    return best


def _iter_all(doc):
    s = Rhino.DocObjects.ObjectEnumeratorSettings()
    s.HiddenObjects = True
    s.LockedObjects = True
    s.IncludeLights = False
    return doc.Objects.GetObjectList(s)


def collect(doc, bb):
    """Collect wall/window/rail linework, text labels, door & furniture blocks in bb."""
    x0, y0, x1, y1 = bb
    lines = {g: [] for g in GROUPS}
    lines["sdoor_line"] = []
    lines["hatch_polys"] = []
    texts, doors, furn = [], [], []
    door_segs = []
    for o in _iter_all(doc):
        g = o.Geometry
        b = g.GetBoundingBox(True)
        c = b.Center
        if not (x0 < c.X < x1 and y0 < c.Y < y1):
            continue
        ln = doc.Layers[o.Attributes.LayerIndex].FullPath
        if isinstance(g, G.TextEntity):
            texts.append((g.PlainText.replace("\r", " ").replace("\n", " ").strip(), c.X, c.Y, ln))
            continue
        if ln == "A-DOOR" and isinstance(g, G.InstanceReferenceGeometry):
            idf = doc.InstanceDefinitions.FindId(g.ParentIdefId)
            segs, allc, has_arc = [], [], False
            for io in (idf.GetObjects() if idf else []):
                ig = io.Geometry
                if not isinstance(ig, G.Curve):
                    continue
                parts = ig.DuplicateSegments() if isinstance(ig, G.PolyCurve) else [ig]
                for sg in parts:
                    sg = sg.DuplicateCurve(); sg.Transform(g.Xform)
                    allc.append(sg)
                    if sg.IsArc() and not sg.IsLinear():
                        has_arc = True
                    elif sg.GetLength() > 50:
                        segs.append([(sg.PointAtStart.X, sg.PointAtStart.Y), (sg.PointAtEnd.X, sg.PointAtEnd.Y)])
            if has_arc:
                doors.append((b.Min.X, b.Min.Y, b.Max.X, b.Max.Y))
                ds = door_segment(allc)
                if ds:
                    door_segs.append(ds)
            else:
                lines["sdoor_line"] += segs
            continue
        if ln == "A-DOOR" and isinstance(g, G.Curve):
            parts = g.DuplicateSegments() if isinstance(g, G.PolyCurve) else [g]
            ds = door_segment(parts)
            if ds:
                door_segs.append(ds)
            elif g.IsLinear(1.0) and g.GetLength() > 300:
                lines["sdoor_line"].append([(g.PointAtStart.X, g.PointAtStart.Y), (g.PointAtEnd.X, g.PointAtEnd.Y)])
            continue
        if ln == "A-FURN" and isinstance(g, G.InstanceReferenceGeometry):
            nm = doc.InstanceDefinitions.FindId(g.ParentIdefId)
            furn.append((nm.Name if nm else "", b.Min.X, b.Min.Y, b.Max.X, b.Max.Y))
            continue
        grp = LAYER2GROUP.get(ln)
        if not grp:
            continue
        if isinstance(g, G.Curve):
            lines[grp] += _segs(g)
        elif isinstance(g, G.Hatch):
            for cv in g.Get3dCurves(True):
                lines[grp] += _segs(cv)
                if grp == "wall":
                    for sg in _segs(cv):
                        if len(sg) >= 4:
                            lines["hatch_polys"].append(sg)
    lines["door_segs"] = door_segs
    return lines, texts, doors, furn


# ------------------------------------------------------------------ analysis
def thick(p):
    return 2.0 * p.area / max(p.length, 1e-9)


def _polys(geom):
    if geom is None or geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    if hasattr(geom, "geoms"):
        out = []
        for g in geom.geoms:
            out += _polys(g)
        return out
    return []


def pair_strips(seglists, tmin=60.0, tmax=330.0, ang_tol=2.0, min_ov=80.0):
    """Wall bodies from pairs of parallel lines tmin..tmax apart (overlap portion)."""
    from shapely.strtree import STRtree
    segs = []
    for s in seglists:
        for a, b in zip(s[:-1], s[1:]):
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            if L > 40:
                segs.append((a, b, L))
    geoms = [LineString([a, b]) for a, b, _ in segs]
    tree = STRtree(geoms)
    out = []
    ct = math.cos(math.radians(ang_tol))
    for i, (a, b, L) in enumerate(segs):
        ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        nx, ny = -uy, ux
        for j in tree.query(geoms[i].buffer(tmax)):
            j = int(j)
            if j <= i:
                continue
            c, e, L2 = segs[j]
            vx, vy = (e[0] - c[0]) / L2, (e[1] - c[1]) / L2
            if abs(ux * vx + uy * vy) < ct:
                continue
            d1 = (c[0] - a[0]) * nx + (c[1] - a[1]) * ny
            d2 = (e[0] - a[0]) * nx + (e[1] - a[1]) * ny
            if abs(d1 - d2) > 15 or not (tmin <= abs(d1) <= tmax):
                continue
            t1 = (c[0] - a[0]) * ux + (c[1] - a[1]) * uy
            t2 = (e[0] - a[0]) * ux + (e[1] - a[1]) * uy
            lo, hi = max(0.0, min(t1, t2)), min(L, max(t1, t2))
            if hi - lo < min_ov:
                continue
            dd = (d1 + d2) / 2.0
            p0 = (a[0] + ux * lo, a[1] + uy * lo); p1 = (a[0] + ux * hi, a[1] + uy * hi)
            out.append(Polygon([p0, p1, (p1[0] + nx * dd, p1[1] + ny * dd), (p0[0] + nx * dd, p0[1] + ny * dd)]))
    return out


def analyse(lines, closing_r=650.0, wall_t=450.0, plate_r=3500.0):
    """Return dict of shapely geometries: wall, low, win, rail, lintel, plate, rooms[]"""
    ls = {g: [LineString(s) for s in v if len(s) > 1 and LineString(s).length > 1] for g, v in lines.items() if g in GROUPS}
    allines = unary_union([l for v in ls.values() for l in v])
    cells = list(polygonize(allines))
    gu = {g: unary_union(v).buffer(3) if v else None for g, v in ls.items()}
    solid = {"wall": [], "low": [], "win": [], "rail": [], "sdoor": []}
    open_cells = []
    for p in cells:
        if p.area < 2000:          # < 0.002 m2 slivers -> wall
            solid["wall"].append(p); continue
        if thick(p) >= wall_t:
            open_cells.append(p); continue
        ext = p.exterior
        best, bv = "wall", -1
        for g, u in gu.items():
            if u is None:
                continue
            v = ext.intersection(u).length / ext.length
            if v > bv:
                best, bv = g, v
        solid[best].append(p)
    for ring in lines.get("hatch_polys", []):
        try:
            hp = Polygon(ring).buffer(0)
            if hp.area > 1000:
                solid["wall"].append(hp)
        except Exception:
            pass
    strips = pair_strips(lines["wall"])
    solid["wall"] += [s.buffer(1, join_style=2) for s in strips if s.is_valid and s.area > 0]
    solid["sdoor"] += [LineString(sg).buffer(45, cap_style=2) for sg in lines.get("sdoor_line", [])]
    for g, a, b in (("low", 60, 260), ("win", 30, 330), ("rail", 20, 250), ("sdoor", 20, 250)):
        st = pair_strips(lines[g], tmin=a, tmax=b)
        solid[g] += [s.buffer(1, join_style=2) for s in st if s.is_valid and s.area > 0]
    sol = {g: unary_union(v) for g, v in solid.items()}
    acc = sol["wall"]
    for g in ("win", "sdoor", "low", "rail"):
        sol[g] = sol[g].difference(acc).buffer(-2).buffer(2)
        acc = unary_union([acc, sol[g]])
    walls = sol["wall"]
    dstrips = []
    for (h, c) in lines.get("door_segs", []):
        ln_ = LineString([h, c])
        if ln_.length < 400:
            continue
        # extend slightly past both ends so it meets the jambs
        ext = affinity.scale(ln_, xfact=(ln_.length + 160) / ln_.length, yfact=(ln_.length + 160) / ln_.length, origin="center")
        dstrips.append(ext.buffer(115, cap_style=2))
    doorz = unary_union(dstrips).difference(unary_union([walls, sol["win"], sol["sdoor"]])) if dstrips else GeometryCollection()
    # door / opening closure -> lintel pieces
    clo = walls.buffer(closing_r, join_style=2, mitre_limit=10).buffer(-closing_r, join_style=2, mitre_limit=10)
    gaps = clo.difference(unary_union([walls, sol["win"], sol["low"], sol["rail"], sol["sdoor"]]))
    lint = []
    for p in _polys(gaps):
        if p.area < 20000:          # < 0.02 m2 -> ignore
            continue
        mrr = p.minimum_rotated_rectangle
        xs = list(mrr.exterior.coords)
        e1 = Point(xs[0]).distance(Point(xs[1])); e2 = Point(xs[1]).distance(Point(xs[2]))
        short = min(e1, e2)
        if short <= 420 and thick(p) <= 420:
            lint.append(p)
    lintel = unary_union(lint + _polys(doorz))
    solids = unary_union([walls, lintel, sol["win"], sol["low"], sol["rail"], sol["sdoor"]])
    plate = unary_union([unary_union(cells),
                         solids.buffer(plate_r, join_style=2, mitre_limit=10).buffer(-plate_r, join_style=2, mitre_limit=10)])
    rooms = [r for r in _polys(plate.difference(solids).buffer(-1).buffer(1)) if r.area > 250000]
    return dict(wall=walls, low=sol["low"], win=sol["win"], rail=sol["rail"], sdoor=sol["sdoor"],
                lintel=lintel, plate=plate, rooms=rooms)


def label_rooms(rooms, texts):
    lab = [[] for _ in rooms]
    for t, x, y, ln in texts:
        if ln not in ("A-TEXT", "A-FIX"):
            continue
        pt = Point(x, y)
        for i, r in enumerate(rooms):
            if r.contains(pt):
                lab[i].append((t, x, y, ln)); break
    return lab


BLOCK_WORDS = re.compile(r"CORRIDOR|LOBBY|LIFT|STAIR|ELV|PHE|JANITOR|REFUGE|FIRE|DUCT|SHAFT|SERVICE|ELECT|GARBAGE|FFR|OTS|TIE BEAM", re.I)


def unit_rooms(an, labels, seed_pt, extra_block=()):
    """Flood-fill rooms connected through lintel (door) pieces, starting from seed."""
    rooms = an["rooms"]
    lint = _polys(an["lintel"]) + _polys(an["sdoor"])
    n = len(rooms)
    blocked = set()
    for i, lab in enumerate(labels):
        txt = " ".join(t for t, _, _, ln in lab if ln == "A-TEXT")
        if BLOCK_WORDS.search(txt):
            blocked.add(i)
    for i in extra_block:
        blocked.add(i)
    adj = {i: set() for i in range(n)}
    rb = [r.buffer(30) for r in rooms]
    for lp in lint:
        hit = [i for i in range(n) if rb[i].intersects(lp)]
        for a in hit:
            for b in hit:
                if a != b:
                    adj[a].add(b)
    seed = None
    sp = Point(seed_pt)
    for i, r in enumerate(rooms):
        if r.contains(sp):
            seed = i
    if seed is None:
        raise ValueError("seed point not inside a room")
    seen, stack = {seed}, [seed]
    while stack:
        a = stack.pop()
        for b in adj[a]:
            if b in seen or b in blocked:
                continue
            seen.add(b); stack.append(b)
    return sorted(seen), blocked, adj


# ================================================================== unit extraction
KIND_RULES = [
    ("balcony", r"BALCON"), ("terrace", r"TERRACE|SIT ?OUT|DECK"), ("master", r"M\.? ?BED|MASTER"),
    ("theatre", r"THEAT|MEDIA"), ("study", r"STUDY|OFFICE|LIBRARY"),
    ("lounge", r"FAMILY|LOUNGE|UPPER LIV"), ("bedroom", r"BED"), ("ctoilet", r"C\.? ?TOI|COMMON"),
    ("powder", r"POWDER|P\.? ?TOI"), ("toilet", r"TOI|TOILET|BATH|W\.?C"), ("kitchen", r"KITCHEN"),
    ("living", r"LIV"), ("dining", r"DIN"), ("pooja", r"POOJA|PUJA|PRAYER"), ("utility", r"UTILITY|WASH|LAUNDRY"),
    ("foyer", r"FOYER|ENTRANCE|LOBBY"), ("stair", r"STAIR|VOID|CUT ?OUT|OPEN TO|^\s*UP\s*$|^\s*DN\s*$"),
    ("dress", r"DRESS|WARDROBE|W\.?I\.?[CW]|\bHIS\b|\bHER\b"),
]


def kinds_of(text):
    out = []
    for k, rx in KIND_RULES:
        if re.search(rx, text, re.I):
            out.append(k)
            if k in ("master", "ctoilet", "powder", "theatre", "study", "lounge"):
                break
    return out


def _unit_xf(U):
    """rotation (deg) + centre so the unit's long axis lies on X, centred at origin."""
    mrr = U.minimum_rotated_rectangle
    xs = list(mrr.exterior.coords)
    best, ang = 0, 0.0
    for a, b in zip(xs[:-1], xs[1:]):
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        if L > best:
            best = L; ang = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
    while ang > 90: ang -= 180
    while ang < -90: ang += 180
    c = U.centroid
    return -ang, (c.x, c.y)


def tf(g, rot, c):
    g = affinity.translate(g, -c[0], -c[1])
    return affinity.rotate(g, rot, origin=(0, 0))


def tfp(p, rot, c):
    q = tf(Point(p), rot, c)
    return (q.x, q.y)


def prepare_unit(an, labs, texts, furn, seed, extra_rooms=(), block=(), z0=0.0, keep=None,
                 balcony_clip=3000.0, xf=None):
    """Extract one flat. Returns dict of transformed shapely geometry + room records.
    Balconies that were blocked (shared ring / shaft label) are clipped to the flat."""
    ids, blocked, adj = unit_rooms(an, labs, seed, extra_block=block)
    ids = sorted(set(ids) | set(extra_rooms))
    rooms = list(an["rooms"])
    U0 = unary_union([rooms[i] for i in ids])
    for j in sorted(blocked):
        txt = " ".join(t for t, _, _, ln in labs[j] if ln == "A-TEXT")
        if not re.search(r"BALCON|TERRACE", txt, re.I):
            continue
        bw = set(w.upper() for w in BLOCK_WORDS.findall(txt))
        if bw - {"PHE", "DUCT", "SHAFT", "OTS"}:
            continue
        if not any(k in ids for k in adj[j]) and rooms[j].distance(U0) > 400:
            continue
        clip = rooms[j].intersection(U0.buffer(balcony_clip, join_style=2))
        clip = max(_polys(clip), key=lambda q: q.area) if _polys(clip) else None
        if clip is not None and clip.area > 2e6:
            rooms[j] = clip
            ids.append(j)
            labs[j] = [t for t in labs[j] if clip.buffer(50).contains(Point(t[1], t[2]))] or \
                      [("BALCONY", clip.representative_point().x, clip.representative_point().y, "A-TEXT")]
            if not any(re.search(r"BALCON|TERRACE", t[0], re.I) for t in labs[j]):
                labs[j].append(("BALCONY", clip.representative_point().x, clip.representative_point().y, "A-TEXT"))
            adj[j] = set(k for k in adj[j]) | set(k for k in ids if rooms[k].distance(clip) < 400)
    ids = sorted(set(ids))
    U = unary_union([rooms[i] for i in ids])
    reg = U.buffer(320, join_style=2)
    rot, c = xf if xf else _unit_xf(U)
    out = {"rot": rot, "centre": c, "z0": z0}
    for k in ("wall", "lintel", "win", "sdoor", "rail", "low"):
        out[k] = tf(an[k].intersection(reg), rot, c)
    # entrance door(s): lintel/door pieces touching a unit room and a blocked/outside room
    ent = []
    rb = {i: rooms[i].buffer(30) for i in range(len(rooms))}
    for lp in _polys(an["lintel"]):
        if not reg.intersects(lp):
            continue
        hit = [i for i in range(len(rooms)) if rb[i].intersects(lp)]
        ins = [i for i in hit if i in ids]
        outs = [i for i in hit if i not in ids]
        if ins and outs and lp.area > 50000:
            ent.append((lp, ins[0]))
    recs = []
    for i in ids:
        lab = [t for t in labs[i] if t[3] == "A-TEXT"]
        zones = []
        for t, x, y, ln in lab:
            for k in kinds_of(t):
                zones.append((k, tfp((x, y), rot, c), t))
        wm = [tfp((x, y), rot, c) for t, x, y, ln in labs[i] if ln == "A-FIX" and t.strip().upper() in ("WM", "W.M", "W/M")]
        hob = [tfp((x, y), rot, c) for t, x, y, ln in labs[i] if ln == "A-FIX" and t.strip().upper() == "HOB"]
        beds = []
        for nm, x0, y0, x1, y1 in furn:
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            if rooms[i].contains(Point(cx, cy)):
                beds.append((max(x1 - x0, y1 - y0) * min(x1 - x0, y1 - y0), nm, tfp((cx, cy), rot, c)))
        beds.sort(reverse=True)
        recs.append({"id": i, "poly": tf(rooms[i], rot, c), "zones": zones, "wm": wm, "hob": hob,
                     "furn": [(n, p) for a, n, p in beds], "adj": sorted(j for j in adj[i] if j in ids),
                     "text": " / ".join(t for t, _, _, _ in lab)})
    out["rooms"] = recs
    out["entrance"] = [(tf(lp, rot, c), i) for lp, i in ent]
    out["ids"] = ids
    return out
