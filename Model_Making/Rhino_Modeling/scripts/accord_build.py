# -*- coding: utf-8 -*-
"""
Accord typology 3D builder (Rhino 8 CPython). Builds a white-volume interior model of one
flat from accord_model.prepare_unit() output, creates one named view per render frame,
captures each frame into Typology_View/<typ>/<NN_Room>/ and saves the .3dm.
"""
import os, json, math, re
import System
import Rhino
import Rhino.Geometry as G
from shapely.geometry import Polygon, LineString
from shapely.ops import unary_union

FTF = 3000.0
SLAB = 150.0
CEIL = FTF - SLAB
LINTEL = 2100.0
SILL = 900.0
RAIL_H = 1050.0
LOW_H = 1000.0

LAYERS = [  # name, colour, material (r,g,b, transparency)
    ("Walls", (235, 235, 235), (0.92, 0.92, 0.92, 0.0)),
    ("Columns", (220, 220, 220), (0.92, 0.92, 0.92, 0.0)),
    ("Lintels & sills", (225, 225, 225), (0.92, 0.92, 0.92, 0.0)),
    ("Floor slab", (170, 170, 170), (0.80, 0.80, 0.80, 0.0)),
    ("Floor by room", (200, 190, 175), (0.85, 0.83, 0.80, 0.0)),
    ("Ceiling", (245, 245, 245), (0.95, 0.95, 0.95, 0.0)),
    ("Glass", (120, 180, 220), (0.75, 0.85, 0.92, 0.85)),
    ("Railing", (90, 90, 90), (0.35, 0.35, 0.35, 0.0)),
    ("Low walls", (210, 210, 210), (0.90, 0.90, 0.90, 0.0)),
    ("Stair (placeholder)", (200, 200, 200), (0.90, 0.90, 0.90, 0.0)),
    ("Cameras", (255, 90, 0), None),
    ("Room labels", (40, 40, 40), None),
]


def _polys(g):
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    out = []
    for x in getattr(g, "geoms", []):
        out += _polys(x)
    return out


def ensure_layer(doc, path, rgb, parent_id=None):
    i = doc.Layers.FindByFullPath(path, -1)
    if i >= 0:
        return i
    name = path.split("::")[-1]
    l = Rhino.DocObjects.Layer()
    l.Name = name
    l.Color = System.Drawing.Color.FromArgb(*rgb)
    if parent_id is not None:
        l.ParentLayerId = parent_id
    return doc.Layers.Add(l)


def set_material(doc, li, spec, name):
    if not spec:
        return
    r, g, b, t = spec
    m = Rhino.DocObjects.Material()
    m.Name = name
    m.DiffuseColor = System.Drawing.Color.FromArgb(int(r * 255), int(g * 255), int(b * 255))
    m.Transparency = t
    if t > 0:
        m.IndexOfRefraction = 1.52
        m.Reflectivity = 0.1
    mi = doc.Materials.Find(name, True)
    if mi < 0:
        mi = doc.Materials.Add(m)
    lay = doc.Layers[li]
    lay.RenderMaterialIndex = mi
    lay.CommitChanges()


def make_layers(doc, typ):
    pid = ensure_layer(doc, typ, (0, 0, 0))
    pguid = doc.Layers[pid].Id
    ids = {}
    for name, rgb, mat in LAYERS:
        li = ensure_layer(doc, typ + "::" + name, rgb, pguid)
        set_material(doc, li, mat, "%s %s" % (typ, name))
        ids[name] = li
    return ids


def poly_curves(p, z):
    out = []
    p = p.simplify(3, preserve_topology=True)
    for ring in [p.exterior] + list(p.interiors):
        pts = [G.Point3d(x, y, z) for x, y in ring.coords]
        if len(pts) >= 4:
            out.append(G.PolylineCurve(pts))
    return out


def extrude(p, z0, z1):
    if z1 - z0 < 1 or p.area < 100:
        return []
    if not isinstance(p, Polygon):
        return sum((extrude(q, z0, z1) for q in _polys(p)), [])
    cs = poly_curves(p, z0)
    if not cs:
        return []
    tol = 0.5
    breps = G.Brep.CreatePlanarBreps(cs, tol)
    out = []
    if not breps:
        return out
    path = G.LineCurve(G.Point3d(0, 0, z0), G.Point3d(0, 0, z1))
    for b in breps:
        for f in b.Faces:
            e = f.CreateExtrusion(path, True)
            if e:
                out.append(e)
    return out


def planar(p, z):
    out = []
    for q in _polys(p):
        cs = poly_curves(q, z)
        b = G.Brep.CreatePlanarBreps(cs, 0.5) if cs else None
        out += list(b) if b else []
    return out


def stair_flight(poly, z0, rise, n=18):
    """straight placeholder flight along the long axis of poly's min rotated rectangle."""
    mrr = poly.minimum_rotated_rectangle
    xs = list(mrr.exterior.coords)[:4]
    e = sorted([(xs[i], xs[(i + 1) % 4]) for i in range(4)], key=lambda s: -math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]))
    (a, b) = e[0]
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
    other = [p for p in xs if p not in (a, b)]
    w = min(math.hypot(p[0] - a[0], p[1] - a[1]) for p in other)
    # normal pointing into the rectangle
    nx, ny = -uy, ux
    c = mrr.centroid
    if (c.x - a[0]) * nx + (c.y - a[1]) * ny < 0:
        nx, ny = -nx, -ny
    out = []
    t = L / n
    for i in range(n):
        p0 = (a[0] + ux * t * i, a[1] + uy * t * i); p1 = (a[0] + ux * t * (i + 1), a[1] + uy * t * (i + 1))
        q = Polygon([p0, p1, (p1[0] + nx * w, p1[1] + ny * w), (p0[0] + nx * w, p0[1] + ny * w)])
        out += extrude(q, z0, z0 + rise * (i + 1) / n)
    return out


def add(doc, geoms, li, name=None):
    a = Rhino.DocObjects.ObjectAttributes()
    a.LayerIndex = li
    if name:
        a.Name = name
    ids = []
    for g in geoms:
        ids.append(doc.Objects.AddBrep(g, a))
    return ids


def glass_panel(p, z0, z1, t=10.0):
    mrr = p.minimum_rotated_rectangle
    xs = list(mrr.exterior.coords)[:4]
    e = [(xs[i], xs[(i + 1) % 4]) for i in range(4)]
    e.sort(key=lambda s: -math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]))
    a, b = e[0]
    c, d = e[1]
    m1 = ((a[0] + d[0]) / 2, (a[1] + d[1]) / 2)
    m2 = ((b[0] + c[0]) / 2, (b[1] + c[1]) / 2)
    ln = LineString([m1, m2])
    if ln.length < 150:
        return []
    return extrude(ln.buffer(t / 2.0, cap_style=2), z0, z1)


def build_floor(doc, unit, lay, z0, room_names, fi=0):
    walls = unit["wall"]
    out = {}
    out["walls"] = sum((extrude(p, z0, z0 + CEIL) for p in _polys(walls)), [])
    add(doc, out["walls"], lay["Walls"])
    lint = []
    for p in _polys(unit["lintel"]):
        lint += extrude(p, z0 + LINTEL, z0 + CEIL)
    for p in _polys(unit["win"]):
        lint += extrude(p, z0, z0 + SILL)
        lint += extrude(p, z0 + LINTEL, z0 + CEIL)
    for p in _polys(unit["sdoor"]):
        lint += extrude(p, z0 + LINTEL, z0 + CEIL)
    add(doc, lint, lay["Lintels & sills"])
    gl = []
    for p in _polys(unit["win"]):
        gl += glass_panel(p, z0 + SILL, z0 + LINTEL)
    for p in _polys(unit["sdoor"]):
        gl += glass_panel(p, z0, z0 + LINTEL)
    add(doc, gl, lay["Glass"])
    add(doc, sum((extrude(p, z0, z0 + RAIL_H) for p in _polys(unit["rail"])), []), lay["Railing"])
    add(doc, sum((extrude(p, z0, z0 + LOW_H) for p in _polys(unit["low"])), []), lay["Low walls"])
    rooms = [r["poly"] for r in unit["rooms"]]
    foot = unary_union(rooms + _polys(walls) + _polys(unit["lintel"]) + _polys(unit["win"]) +
                       _polys(unit["sdoor"]) + _polys(unit["low"]) + _polys(unit["rail"])).buffer(1).buffer(-1)
    void = unit.get("void")
    slab = foot.difference(void) if void is not None else foot
    for p in _polys(slab):
        add(doc, extrude(p, z0 - SLAB, z0), lay["Floor slab"], "Floor slab")
    ceil = foot
    cv = unit.get("ceiling_void")
    if cv is not None:
        ceil = foot.difference(cv)
    for p in _polys(ceil):
        add(doc, extrude(p, z0 + CEIL, z0 + FTF), lay["Ceiling"], "Ceiling")
    st = unit.get("stair")
    if st is not None and not st.is_empty:
        add(doc, stair_flight(st, z0, unit.get("stair_rise", FTF)), lay["Stair (placeholder)"], "Stair flight (placeholder)")
    # per-room floor finish (2 mm) for material assignment, + label
    la = Rhino.DocObjects.ObjectAttributes(); la.LayerIndex = lay["Room labels"]
    for r in unit["rooms"]:
        nm = room_names.get(fi * 10000 + r["id"]) or r["text"] or "Room %d" % r["id"]
        add(doc, planar(r["poly"].buffer(-2), z0 + 2), lay["Floor by room"], "Floor - " + nm)
        c = r["poly"].representative_point()
        doc.Objects.AddText(nm, G.Plane(G.Point3d(c.x, c.y, z0 + 5), G.Vector3d.ZAxis), 220, "Arial", False, False, la)


def room_name_map(frames):
    m = {}
    for f in frames:
        if f.get("missing") or "proxy" in f.get("notes", "") or f["room"] in ("Foyer", "Passage", "Utility"):
            continue
        m.setdefault(f["room_id"], [])
        if f["room"] not in m[f["room_id"]]:
            m[f["room_id"]].append(f["room"])
    return {k: " + ".join(v) for k, v in m.items()}


def set_cam(doc, view, f):
    vp = view.ActiveViewport
    if not vp.IsPerspectiveProjection:
        vp.ChangeToPerspectiveProjection(True, 50)
    cam = G.Point3d(*f["cam"]); tgt = G.Point3d(*f["tgt"])
    vp.SetCameraLocations(tgt, cam)
    vp.CameraUp = G.Vector3d.ZAxis
    vp.Camera35mmLensLength = f["lens"]
    return vp


def add_views(doc, frames, lay):
    view = doc.Views.Find("Perspective", False) or doc.Views.ActiveView
    doc.Views.ActiveView = view
    a = Rhino.DocObjects.ObjectAttributes(); a.LayerIndex = lay["Cameras"]
    for f in frames:
        if f.get("missing"):
            continue
        vp = set_cam(doc, view, f)
        idx = doc.NamedViews.FindByName(f["name"])
        if idx >= 0:
            doc.NamedViews.Delete(idx)
        doc.NamedViews.Add(f["name"], vp.Id)
        a.Name = f["name"]
        doc.Objects.AddLine(G.Line(G.Point3d(*f["cam"]), G.Point3d(*f["tgt"])), a)
        doc.Objects.AddPoint(G.Point3d(*f["cam"]), a)
    return view


def capture(doc, view, frames, out_root, typ, spec_rooms, mode="Arctic", w=1920, h=1080, hide=("Cameras", "Room labels")):
    for l in doc.Layers:
        if l.IsDeleted:
            continue
        nm = l.Name
        if nm in hide and l.IsVisible:
            l.IsVisible = False; l.CommitChanges()
    dm = Rhino.Display.DisplayModeDescription.FindByName(mode)
    vp = view.ActiveViewport
    if dm:
        vp.DisplayMode = dm
    order = {n: i + 1 for i, n in enumerate(spec_rooms)}
    written = []
    for f in frames:
        if f.get("missing"):
            continue
        set_cam(doc, view, f)
        view.Redraw()
        folder = os.path.join(out_root, typ, "%02d_%s" % (order.get(f["room"], 99), re.sub(r"[^A-Za-z0-9]+", "_", f["room"]).strip("_")))
        os.makedirs(folder, exist_ok=True)
        vc = Rhino.Display.ViewCapture()
        vc.Width = w; vc.Height = h
        vc.ScaleScreenItems = False; vc.DrawAxes = False; vc.DrawGrid = False; vc.DrawGridAxes = False
        vc.TransparentBackground = False
        bmp = vc.CaptureToBitmap(view)
        p = os.path.join(folder, f["name"] + ".png")
        if bmp:
            bmp.Save(p, System.Drawing.Imaging.ImageFormat.Png)
            f["image"] = os.path.relpath(p, out_root)
            written.append(p)
    return written
