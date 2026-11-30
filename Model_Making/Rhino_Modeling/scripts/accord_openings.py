# -*- coding: utf-8 -*-
"""
Doors, windows and sliding windows/doors for the Accord typology models (Rhino 8 CPython).

1. dwg_doors(doc, bb)       - run in the Rhino that has the DWG: one record per door swing arc
                              (hinge, closed-leaf end, open-leaf tip) in DWG coordinates.
2. doors_for_unit(recs, u)  - transforms the records into the unit's model coordinates.
3. build_openings(doc, unit, lay, z0) - adds the joinery to the model:
     Doors - frames / Doors - leaves (open, as drawn in the CAD) / Doors - leaves (closed, hidden)
     Windows - frames (outer frames, sashes, vents) + glass on the existing Glass layer
     Sliding - frames (sliding windows and sliding doors: outer frame, tracks, sashes) + glass
Opening sizes come from the plan analysis already used for the walls (lintel pieces = door
openings, A-WIN strips = windows, sliding-door blocks = sliding doors), so nothing in the
walls, sills or lintels changes.
"""
import math
import Rhino
import Rhino.Geometry as G
from shapely.geometry import Point, LineString, Polygon
from shapely import affinity

LINTEL = 2100.0
SILL = 900.0

JOIN_LAYERS = [  # name, colour, material (r,g,b,transparency), visible
    ("Doors - frames", (120, 92, 66), (0.47, 0.36, 0.26, 0.0), True),
    ("Doors - leaves", (196, 168, 132), (0.77, 0.66, 0.52, 0.0), True),
    ("Doors - leaves (closed)", (196, 168, 132), (0.77, 0.66, 0.52, 0.0), False),
    ("Windows - frames", (70, 70, 72), (0.27, 0.27, 0.28, 0.0), True),
    ("Sliding - frames", (70, 70, 72), (0.27, 0.27, 0.28, 0.0), True),
    ("Glass (plain, before joinery)", (120, 180, 220), (0.75, 0.85, 0.92, 0.85), False),
]


# ------------------------------------------------------------------ DWG side
def _arc_records(curves):
    arcs = [c for c in curves if c.IsArc() and not c.IsLinear()]
    lines_ = [c for c in curves if not (c.IsArc() and not c.IsLinear())]
    out = []
    for a in arcs:
        ok, arc = a.TryGetArc()
        if not ok or arc.Radius < 350 or arc.Radius > 1400:
            continue
        cen = arc.Center
        p0, p1 = a.PointAtStart, a.PointAtEnd
        tips = []
        for l in lines_:
            for e0, e1 in ((l.PointAtStart, l.PointAtEnd), (l.PointAtEnd, l.PointAtStart)):
                if e0.DistanceTo(cen) < 150 and e1.DistanceTo(cen) > 300:
                    tips.append(e1)
        if tips:
            d0 = min(t.DistanceTo(p0) for t in tips); d1 = min(t.DistanceTo(p1) for t in tips)
            closed, tip = (p1, p0) if d0 < d1 else (p0, p1)
        else:
            closed, tip = p0, p1
        out.append({"h": (cen.X, cen.Y), "c": (closed.X, closed.Y), "t": (tip.X, tip.Y), "r": arc.Radius})
    return out


def dwg_doors(doc, bb):
    x0, y0, x1, y1 = bb
    s = Rhino.DocObjects.ObjectEnumeratorSettings(); s.HiddenObjects = True; s.LockedObjects = True
    recs = []
    for o in doc.Objects.GetObjectList(s):
        if doc.Layers[o.Attributes.LayerIndex].FullPath != "A-DOOR":
            continue
        g = o.Geometry
        c = g.GetBoundingBox(True).Center
        if not (x0 < c.X < x1 and y0 < c.Y < y1):
            continue
        curves = []
        if isinstance(g, G.InstanceReferenceGeometry):
            idf = doc.InstanceDefinitions.FindId(g.ParentIdefId)
            for io in (idf.GetObjects() if idf else []):
                ig = io.Geometry
                if isinstance(ig, G.Curve):
                    for sg in (ig.DuplicateSegments() if isinstance(ig, G.PolyCurve) else [ig]):
                        sg = sg.DuplicateCurve(); sg.Transform(g.Xform); curves.append(sg)
        elif isinstance(g, G.Curve):
            curves = list(g.DuplicateSegments()) if isinstance(g, G.PolyCurve) else [g]
        recs += _arc_records(curves)
    # de-duplicate (blocks drawn twice)
    out = []
    for r in recs:
        if not any(math.hypot(r["h"][0] - q["h"][0], r["h"][1] - q["h"][1]) < 30 and
                   math.hypot(r["c"][0] - q["c"][0], r["c"][1] - q["c"][1]) < 30 for q in out):
            out.append(r)
    return out


def _tfp(p, rot, c):
    q = affinity.rotate(affinity.translate(Point(p), -c[0], -c[1]), rot, origin=(0, 0))
    return (q.x, q.y)


def doors_for_unit(recs, unit):
    rot, c = unit["rot"], unit["centre"]
    return [{"h": _tfp(r["h"], rot, c), "c": _tfp(r["c"], rot, c), "t": _tfp(r["t"], rot, c), "r": r["r"]} for r in recs]


# ------------------------------------------------------------------ model side
def _polys(g):
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    return [x for x in getattr(g, "geoms", []) if isinstance(x, Polygon)]


def _frame_of(p):
    """centre, unit long axis u, unit short axis v, long length L, short length t (min rotated rect)."""
    xs = list(p.minimum_rotated_rectangle.exterior.coords)[:4]
    e1 = (xs[1][0] - xs[0][0], xs[1][1] - xs[0][1]); e2 = (xs[2][0] - xs[1][0], xs[2][1] - xs[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    (a, la), (b, lb) = ((e1, l1), (e2, l2)) if l1 >= l2 else ((e2, l2), (e1, l1))
    cx = sum(x[0] for x in xs) / 4.0; cy = sum(x[1] for x in xs) / 4.0
    u = (a[0] / la, a[1] / la); v = (-u[1], u[0])
    return (cx, cy), u, v, la, lb


def _box(o, u, v, ur, vr, zr):
    """Brep box in the local frame (origin o 2D, axes u,v) with ranges ur, vr and absolute zr."""
    if ur[1] - ur[0] < 1 or vr[1] - vr[0] < 1 or zr[1] - zr[0] < 1:
        return None
    if u[0] * v[1] - u[1] * v[0] < 0:          # keep the local frame right-handed (z up)
        v = (-v[0], -v[1]); vr = (-vr[1], -vr[0])
    pl = G.Plane(G.Point3d(o[0], o[1], 0), G.Vector3d(u[0], u[1], 0), G.Vector3d(v[0], v[1], 0))
    return G.Box(pl, G.Interval(*ur), G.Interval(*vr), G.Interval(*zr)).ToBrep()


def _ring(o, u, v, ur, vr, zr, w):
    """Rectangular frame ring in the u-z plane: 2 stiles + 2 rails of face width w, depth vr."""
    (u0, u1), (z0, z1) = ur, zr
    return [_box(o, u, v, (u0, u0 + w), vr, zr), _box(o, u, v, (u1 - w, u1), vr, zr),
            _box(o, u, v, (u0 + w, u1 - w), vr, (z0, z0 + w)), _box(o, u, v, (u0 + w, u1 - w), vr, (z1 - w, z1))]


def _sash(o, u, v, ur, vc, zr, w, d, glass_t=6.0):
    frame = _ring(o, u, v, ur, (vc - d / 2, vc + d / 2), zr, w)
    gl = _box(o, u, v, (ur[0] + w - 5, ur[1] - w + 5), (vc - glass_t / 2, vc + glass_t / 2), (zr[0] + w - 5, zr[1] - w + 5))
    return frame, [gl]


def _sliding(o, u, v, L, z0, z1, n, outer_w, outer_d, sash_w, sash_d, overlap=50.0, bottom=None):
    """Sliding unit: outer frame + n sashes alternating on two tracks. Returns (frames, glass)."""
    frames = _ring(o, u, v, (-L / 2, L / 2), (-outer_d / 2, outer_d / 2), (z0, z1), outer_w)
    glass = []
    iu0, iu1 = -L / 2 + outer_w, L / 2 - outer_w
    iz0, iz1 = z0 + outer_w, z1 - outer_w
    W = (iu1 - iu0 + (n - 1) * overlap) / n
    off = outer_d / 2 - sash_d / 2 - 2
    for k in range(n):
        a = iu0 + k * (W - overlap)
        vc = off if k % 2 == 0 else -off
        zr = (iz0, iz1)
        f, g = _sash(o, u, v, (a, a + W), vc, zr, sash_w, sash_d)
        if bottom:  # heavier bottom rail on doors
            f.append(_box(o, u, v, (a, a + W), (vc - sash_d / 2, vc + sash_d / 2), (iz0, iz0 + bottom)))
        frames += f; glass += g
    return frames, glass


def _add(doc, breps, li, name=None):
    a = Rhino.DocObjects.ObjectAttributes(); a.LayerIndex = li
    if name:
        a.Name = name
    n = 0
    for b in breps:
        if b is not None:
            doc.Objects.AddBrep(b, a); n += 1
    return n


def _ensure_layers(doc, lay):
    """Add the joinery layers under the typology parent (same parent as the existing 'Walls')."""
    parent = doc.Layers[lay["Walls"]].ParentLayerId
    for name, rgb, mat, vis in JOIN_LAYERS:
        if name in lay:
            continue
        full = doc.Layers.FindId(parent).FullPath + "::" + name
        idx = doc.Layers.FindByFullPath(full, -1)
        if idx < 0:
            l = Rhino.DocObjects.Layer(); l.Name = name; l.ParentLayerId = parent
            import System
            l.Color = System.Drawing.Color.FromArgb(*rgb)
            idx = doc.Layers.Add(l)
            m = Rhino.DocObjects.Material(); m.Name = "Accord " + name
            m.DiffuseColor = System.Drawing.Color.FromArgb(int(mat[0] * 255), int(mat[1] * 255), int(mat[2] * 255))
            m.Transparency = mat[3]
            mi = doc.Materials.Add(m)
            L_ = doc.Layers[idx]; L_.RenderMaterialIndex = mi; L_.IsVisible = vis; L_.CommitChanges()
        lay[name] = idx
    return lay


def System_Guid_Empty():
    import System
    return System.Guid.Empty


def match_doors(unit, doors):
    """Assign CAD door swings to the unit's door openings (lintel pieces of door width)."""
    pieces = []
    for p in _polys(unit["lintel"]):
        o, u, v, L, t = _frame_of(p)
        if 600 <= L <= 1900 and t <= 340:
            pieces.append({"poly": p, "o": o, "u": u, "v": v, "L": L, "t": t, "doors": []})
    used = set()
    for i, d in enumerate(doors):
        mid = Point((d["h"][0] + d["c"][0]) / 2, (d["h"][1] + d["c"][1]) / 2)
        best, bd = None, 260.0
        for pc in pieces:
            dist = pc["poly"].distance(mid)
            if dist < bd:
                best, bd = pc, dist
        if best is not None:
            best["doors"].append(d); used.add(i)
    return pieces, len(used)


def build_openings(doc, unit, lay, z0=0.0, frame_w=40.0, leaf_t=40.0):
    lay = _ensure_layers(doc, lay)
    stats = {"doors": 0, "door_leaves": 0, "windows": 0, "vents": 0, "fixed": 0, "sliding_windows": 0, "sliding_doors": 0}
    doors = unit.get("doors", [])
    pieces, _ = match_doors(unit, doors)
    # ---- hinged doors
    for pc in pieces:
        if not pc["doors"]:
            continue
        o, u, v, L, t = pc["o"], pc["u"], pc["v"], pc["L"], pc["t"]
        fd = min(t, 130.0)
        top = z0 + LINTEL
        fr = [_box(o, u, v, (-L / 2, -L / 2 + frame_w), (-fd / 2, fd / 2), (z0, top)),
              _box(o, u, v, (L / 2 - frame_w, L / 2), (-fd / 2, fd / 2), (z0, top)),
              _box(o, u, v, (-L / 2 + frame_w, L / 2 - frame_w), (-fd / 2, fd / 2), (top - frame_w, top))]
        _add(doc, fr, lay["Doors - frames"], "Door frame")
        nl = min(2, len(pc["doors"]))
        W = (L - 2 * frame_w) / nl - (3 if nl == 2 else 4)
        H0, H1 = z0 + 8, top - frame_w - 3
        sides_done = set()
        for d in pc["doors"][:2]:
            hx, hy = d["h"][0] - o[0], d["h"][1] - o[1]
            sh = 1 if hx * u[0] + hy * u[1] > 0 else -1          # hinge end of the opening
            if nl == 2 and sh in sides_done:
                sh = -sh
            sides_done.add(sh)
            tx, ty = d["t"][0] - d["h"][0], d["t"][1] - d["h"][1]
            sv = 1 if tx * v[0] + ty * v[1] > 0 else -1          # swing side
            piv = (o[0] + u[0] * sh * (L / 2 - frame_w) + v[0] * sv * fd / 2,
                   o[1] + u[1] * sh * (L / 2 - frame_w) + v[1] * sv * fd / 2)
            inward = (-u[0] * sh, -u[1] * sh)
            sw = (v[0] * sv, v[1] * sv)
            # open leaf, as drawn in the CAD (90 deg, against the swing side)
            hz = (z0 + 1000, z0 + 1020)
            def leaf(x, y):
                return [_box(piv, x, y, (0, W), (0, leaf_t), (H0, H1)),
                        _box(piv, x, y, (W - 190, W - 60), (-45, -25), hz),              # lever, face 1
                        _box(piv, x, y, (W - 190, W - 60), (leaf_t + 25, leaf_t + 45), hz)]  # lever, face 2
            open_leaf = leaf(sw, inward)
            closed_leaf = leaf(inward, (-sw[0], -sw[1]))
            _add(doc, open_leaf, lay["Doors - leaves"], "Door leaf %d mm" % round(W))
            _add(doc, closed_leaf, lay["Doors - leaves (closed)"], "Door leaf %d mm (closed)" % round(W))
            stats["door_leaves"] += 1
        stats["doors"] += 1
    # ---- windows (A-WIN strips)
    for p in _polys(unit["win"]):
        o, u, v, L, t = _frame_of(p)
        if L < 250:
            continue
        zz = (z0 + SILL, z0 + LINTEL)
        if t < 60:                                  # thin glazing line -> fixed glass
            fr = _ring(o, u, v, (-L / 2, L / 2), (-20, 20), zz, 40)
            gl = [_box(o, u, v, (-L / 2 + 35, L / 2 - 35), (-3, 3), (zz[0] + 35, zz[1] - 35))]
            _add(doc, fr, lay["Windows - frames"], "Fixed glazing frame"); _add(doc, gl, lay["Glass"], "Fixed glazing")
            stats["fixed"] += 1
        elif L <= 700:                              # toilet / utility ventilator, top-hung
            fr = _ring(o, u, v, (-L / 2, L / 2), (-35, 35), zz, 45)
            f, g = _sash(o, u, v, (-L / 2 + 45, L / 2 - 45), 0, (zz[0] + 45, zz[1] - 45), 40, 35)
            mid = (zz[0] + zz[1]) / 2
            fr.append(_box(o, u, v, (-L / 2 + 45, L / 2 - 45), (-30, 30), (mid - 20, mid + 20)))   # transom
            _add(doc, fr + f, lay["Windows - frames"], "Ventilator %d mm" % round(L)); _add(doc, g, lay["Glass"], "Ventilator glass")
            stats["vents"] += 1
        else:                                       # aluminium sliding window, 2 tracks
            n = max(2, int(round(L / 900.0)))
            f, g = _sliding(o, u, v, L, zz[0], zz[1], n, outer_w=50, outer_d=min(t - 10, 92), sash_w=45, sash_d=32)
            _add(doc, f, lay["Sliding - frames"], "Sliding window %d mm (%d panels)" % (round(L), n))
            _add(doc, g, lay["Glass"], "Sliding window glass")
            stats["sliding_windows"] += 1
    # ---- sliding doors (balcony / deck)
    for p in _polys(unit["sdoor"]):
        o, u, v, L, t = _frame_of(p)
        if L < 600:
            continue
        n = max(2, int(round(L / 1400.0)))
        f, g = _sliding(o, u, v, L, z0, z0 + LINTEL, n, outer_w=60, outer_d=max(t, 90), sash_w=60, sash_d=40, bottom=110)
        _add(doc, f, lay["Sliding - frames"], "Sliding door %d mm (%d panels)" % (round(L), n))
        _add(doc, g, lay["Glass"], "Sliding door glass")
        stats["sliding_doors"] += 1
    return stats


def retire_plain_glass(doc, lay):
    """Move the earlier single glass panes (one per opening) to a hidden layer: the new joinery has its own glass."""
    lay = _ensure_layers(doc, lay)
    n = 0
    for o in list(doc.Objects.FindByLayer(doc.Layers[lay["Glass"]])):
        if (o.Attributes.Name or "") == "":
            a = o.Attributes.Duplicate(); a.LayerIndex = lay["Glass (plain, before joinery)"]
            doc.Objects.ModifyAttributes(o, a, True); n += 1
    return n
