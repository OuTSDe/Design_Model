# -*- coding: utf-8 -*-
"""
Accord typology frames: reads List_Of_Space/Typology_Rooms_and_Frames.md and plans one
camera per frame inside the extracted flat (output of accord_model.prepare_unit).
Pure shapely - no Rhino dependency.
"""
import re, math
from shapely.geometry import Point, LineString, Polygon
from shapely.ops import unary_union, nearest_points

TYPKEY = {"2 BHK": "2BHK", "3 BHK": "3BHK", "4 BHK": "4BHK", "5 BHK": "5BHK_Duplex"}
EYE = 1400.0
LOOK = 1150.0


def parse_list(md_path):
    spec, cur = {}, None
    for line in open(md_path, encoding="utf-8"):
        m = re.match(r"^##\s+(.*)$", line.strip())
        if m:
            cur = None
            for k, v in TYPKEY.items():
                if m.group(1).startswith(k):
                    cur = v; spec[cur] = []
            continue
        if cur and line.startswith("|") and not line.startswith("|---") and "Room" not in line.split("|")[1]:
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if len(cells) >= 3:
                spec[cur].append((cells[0], int(cells[1]), [v.strip() for v in cells[2].split("/")]))
    return spec


def slug(s):
    return re.sub(r"[^A-Za-z0-9]+", "-", s).strip("-")


# ---------------------------------------------------------------- geometry helpers
class Ctx:
    def __init__(self, unit):
        self.u = unit
        self.walls = unit["wall"].buffer(-25)
        self.wallsB = unit["wall"].buffer(0)
        self.glz = unary_union([unit["win"], unit["sdoor"]])
        self.doors = [p for p in getattr(unit["lintel"], "geoms", [unit["lintel"]]) if not p.is_empty]

    def ray_free(self, c, ang, cap=12000.0):
        end = (c[0] + cap * math.cos(ang), c[1] + cap * math.sin(ang))
        hit = LineString([c, end]).intersection(self.wallsB)
        if hit.is_empty:
            return cap
        return Point(c).distance(hit)

    def view_score(self, c, ang, hfov):
        ds = [self.ray_free(c, ang + hfov * (k / 8.0 - 0.5)) for k in range(9)]
        return sum(ds) / len(ds) + 0.6 * min(ds)

    def best_cam(self, poly, T, lens, R=None, dmin=1500.0):
        hfov = 2 * math.atan(18.0 / lens)
        best, bs = None, -1e9
        for p in self.cands(poly):
            dd = math.hypot(p[0] - T[0], p[1] - T[1])
            if dd < dmin or (R and dd > R):
                continue
            if not self.los(p, T):
                continue
            ang = math.atan2(T[1] - p[1], T[0] - p[0])
            sc = self.view_score(p, ang, hfov) + 0.35 * min(dd, 8000.0)
            if sc > bs:
                best, bs = p, sc
        return best if best else self.far_from(poly, T, R)

    def best_dir(self, c, nominal, lens, spread=50):
        hfov = 2 * math.atan(18.0 / lens)
        a0 = math.atan2(nominal[1] - c[1], nominal[0] - c[0])
        best, bs = a0, -1e9
        for dd in range(-spread, spread + 1, 10):
            a = a0 + math.radians(dd)
            sc = self.view_score(c, a, hfov) - 8.0 * abs(dd)
            if sc > bs:
                best, bs = a, sc
        return (c[0] + 4000 * math.cos(best), c[1] + 4000 * math.sin(best))

    def los(self, a, b):
        return not LineString([a, b]).intersects(self.walls)

    def cands(self, poly, inset=420):
        inner = poly.buffer(-inset, join_style=2)
        if inner.is_empty:
            inner = poly.buffer(-200, join_style=2)
        if inner.is_empty:
            inner = poly
        pts = []
        geoms = getattr(inner, "geoms", [inner])
        for g in geoms:
            ring = g.exterior
            n = max(8, int(ring.length / 250))
            pts += [ring.interpolate(i / float(n), normalized=True).coords[0] for i in range(n)]
            pts += list(ring.coords)
        c = poly.representative_point()
        pts.append((c.x, c.y))
        return pts

    def far_from(self, poly, T, R=None, need_los=True, near=None):
        """candidate in poly farthest from T (optionally within R, with line of sight)."""
        best, bd = None, -1
        for p in self.cands(poly):
            dd = math.hypot(p[0] - T[0], p[1] - T[1])
            if R and dd > R:
                continue
            if need_los and not self.los(p, T):
                continue
            if dd > bd:
                best, bd = p, dd
        if best is None and need_los:
            return self.far_from(poly, T, R, False)
        if best is None:
            best = poly.representative_point().coords[0]
        return best

    def inside_toward(self, poly, A, B, dist):
        """point dist along A->B, pulled inside poly."""
        L = math.hypot(B[0] - A[0], B[1] - A[1]) or 1.0
        p = Point(A[0] + (B[0] - A[0]) * dist / L, A[1] + (B[1] - A[1]) * dist / L)
        inner = poly.buffer(-300)
        if inner.is_empty:
            inner = poly
        if not inner.contains(p):
            p = nearest_points(inner, p)[0]
        return (p.x, p.y)

    def glazing_of(self, poly, near=None):
        cand = []
        for g in getattr(self.glz, "geoms", [self.glz]):
            if g.is_empty:
                continue
            if g.distance(poly) < 120:
                cand.append(g)
        if not cand:
            return None
        if near:
            cand.sort(key=lambda g: g.distance(Point(near)))
            cand = cand[:2]
        g = max(cand, key=lambda g: g.length)
        c = g.centroid
        return (c.x, c.y)

    def door_of(self, poly, near=None):
        ds = [d for d in self.doors if d.distance(poly) < 60]
        if not ds:
            return None
        ref = Point(near) if near else poly.centroid
        d = min(ds, key=lambda d: d.distance(ref))
        c = d.centroid
        return (c.x, c.y)


def _lens(poly):
    a = poly.area / 1e6
    return 14.0 if a < 6 else (18.0 if a < 18 else 22.0)


# ---------------------------------------------------------------- room resolution
def resolve_rooms(unit):
    """map list-room names -> (room record, zone point, note)."""
    R = unit["rooms"]
    by = {}
    for r in R:
        for k, p, t in r["zones"]:
            by.setdefault(k, []).append((r, p, t))
    res = {}
    note = {}

    def first(k):
        v = by.get(k)
        return v[0] if v else None

    # bedrooms
    m = first("master")
    if m:
        res["Master bedroom"] = (m[0], m[1])
    xm = [b for b in by.get("master", [])[1:] if b[0] is not m[0]]
    beds = xm + sorted([b for b in by.get("bedroom", []) if not m or b[0] is not m[0]], key=lambda b: -b[0]["poly"].area)
    seen = set()
    n = 2
    for b in beds:
        if id(b[0]) in seen:
            continue
        seen.add(id(b[0]))
        res["Bedroom %d" % n] = (b[0], b[1]); n += 1
    # toilets
    toil = [x for x in by.get("toilet", []) + by.get("ctoilet", []) + by.get("powder", []) if x[0]["poly"].area < 16e6]
    used = set()

    dress_ids = set(r["id"] for r in R if any(k == "dress" for k, _, _ in r["zones"]))
    rid = {r["id"]: r for r in R}

    def adj_toilet(room):
        near = set(room["adj"])
        for d in list(near):
            if d in dress_ids:
                near |= set(rid[d]["adj"])
        cand = [t for t in toil if t[0]["id"] in near and t[0]["id"] not in used]
        cand.sort(key=lambda t: (t[0]["id"] not in room["adj"], -t[0]["poly"].area))
        return cand[0] if cand else None

    if "Master bedroom" in res:
        t = adj_toilet(res["Master bedroom"][0])
        if t:
            res["Master bathroom"] = (t[0], t[1]); used.add(t[0]["id"])
    for k in range(2, 7):
        b = res.get("Bedroom %d" % k)
        if not b:
            continue
        t = adj_toilet(b[0])
        if t:
            res["Bathroom %d" % k] = (t[0], t[1]); used.add(t[0]["id"])
    pw = [t for t in by.get("powder", []) if t[0]["id"] not in used]
    if pw:
        res["Powder room"] = (pw[0][0], pw[0][1]); used.add(pw[0][0]["id"])
    spare = [t for t in toil if t[0]["id"] not in used]
    spare.sort(key=lambda t: ("SER" in t[2].upper(), 0 if "C." in t[2].upper() else 1))
    res["_spare_toilets"] = spare
    for k in ("living", "dining", "kitchen", "balcony", "lounge", "study", "theatre", "terrace", "pooja", "utility", "stair", "foyer"):
        v = by.get(k)
        if v:
            if k == "balcony":
                v = sorted(v, key=lambda x: -x[0]["poly"].area)
            res["_" + k] = v
    return res


def merge_floors(units):
    """combine per-floor unit dicts (duplex) into one planning unit."""
    m = dict(units[0])
    m["floors"] = units
    rooms = []
    for fi, u in enumerate(units):
        for r in u["rooms"]:
            r = dict(r); r["floor"] = fi; r["z0"] = u.get("z0", 0.0)
            r["id"] = fi * 10000 + r["id"]
            r["adj"] = [fi * 10000 + a for a in r["adj"]]
            rooms.append(r)
    m["rooms"] = rooms
    m["entrance"] = [(p, i) for p, i in units[0]["entrance"]]
    return m


def plan_frames(unit, typ, spec):
    ctxs = [Ctx(f) for f in unit.get("floors", [unit])]
    ctx = ctxs[0]
    res = resolve_rooms(unit)
    R = unit["rooms"]
    z0 = unit.get("z0", 0.0)
    frames = []
    def _ent_rank(e):
        r = next((x for x in R if x["id"] == e[1]), None)
        bad = r is None or re.search(r"STORE|TOI|SER|PANTRY|LAUNDRY", r["text"], re.I)
        return (0 if bad else 1, r["poly"].area if r else 0)
    ents = sorted(unit["entrance"], key=_ent_rank, reverse=True)
    ent = ents[0] if ents else None
    entc = (ent[0].centroid.x, ent[0].centroid.y) if ent else None
    ent_room = next((r for r in R if ent and r["id"] == ent[1]), None)
    living = res.get("_living", [None])[0]
    spare = list(res.get("_spare_toilets", []))

    def take_spare():
        return spare.pop(0) if spare else None

    for name, nfr, views in spec:
        notes = []
        room, zp = None, None
        key = name.lower()
        if name in res:
            room, zp = res[name]
        elif key.startswith("bathroom") or key == "powder room":
            t = take_spare()
            if t:
                room, zp = t[0], t[1]
            else:
                tl = [x for x in R if any(k in ("toilet", "ctoilet") for k, _, _ in x["zones"])]
                if tl:
                    room = tl[-1]; zp = room["poly"].representative_point().coords[0]
                    notes.append("proxy: no separate %s in the CAD, reuses %s" % (name, room["text"]))
        elif key == "foyer":
            room = ent_room; zp = entc
        elif key == "living":
            if living: room, zp = living[0], living[1]
        elif key == "dining":
            v = res.get("_dining") or res.get("_living")
            if v: room, zp = v[0][0], v[0][1]
            if not res.get("_dining"): notes.append("proxy: dining zone of living")
        elif key == "kitchen":
            v = res.get("_kitchen")
            if v: room, zp = v[0][0], v[0][1]
            hob = [h for r in R for h in r["hob"]]
            if hob and room:
                zp = hob[0]
        elif key == "utility":
            wm = [(r, w) for r in R for w in r["wm"]]
            v = res.get("_utility")
            if v: room, zp = v[0][0], v[0][1]
            elif wm:
                room, zp = wm[0]; notes.append("utility = washing-machine (WM) spot")
            elif res.get("_kitchen"):
                room, zp = res["_kitchen"][0][0], res["_kitchen"][0][1]; notes.append("proxy: kitchen")
        elif key == "pooja":
            v = res.get("_pooja")
            if v: room, zp = v[0][0], v[0][1]
            else:
                d = res.get("_dining") or res.get("_living")
                if d:
                    room = d[0][0]
                    zp = nearest_points(room["poly"].exterior, Point(d[0][1]))[0].coords[0]
                    notes.append("proxy: no pooja in the CAD - wall nearest the dining zone")
        elif key == "passage":
            bedrooms = [res[k][0] for k in res if not k.startswith("_") and "bedroom" in k.lower()]
            dpts = [ctx.door_of(b["poly"]) for b in bedrooms]
            dpts = [p for p in dpts if p]
            if dpts:
                cx = sum(p[0] for p in dpts) / len(dpts); cy = sum(p[1] for p in dpts) / len(dpts)
                pc = Point(cx, cy)
                room = min(R, key=lambda r: r["poly"].distance(pc) + (0 if r["poly"].contains(pc) else 1e5) if True else 0)
                cand = [r for r in R if r["poly"].distance(pc) < 1500 and not any(k in ("master", "bedroom", "toilet", "ctoilet") for k, _, _ in r["zones"])]
                if cand:
                    room = min(cand, key=lambda r: r["poly"].distance(pc))
                zp = (cx, cy)
                notes.append("passage = circulation outside the bedroom doors")
        elif key == "balcony":
            v = res.get("_balcony")
            if v: room, zp = v[0][0], v[0][1]
        elif key == "family lounge":
            v = res.get("_lounge")
            if v: room, zp = v[0][0], v[0][1]
        elif key == "upper lounge":
            v = [x for x in res.get("_lounge", []) if x[0].get("z0", 0) > 0] or res.get("_lounge", [])[1:] or res.get("_lounge")
            if v: room, zp = v[0][0], v[0][1]
        elif key == "study":
            v = res.get("_study")
            if not v and res.get("_theatre"):
                v = res.get("_theatre"); notes.append("proxy: no study in the CAD - uses the mini theatre / den")
            if v: room, zp = v[0][0], v[0][1]
        elif key == "home theatre":
            v = res.get("_theatre")
            if v: room, zp = v[0][0], v[0][1]
        elif key == "terrace":
            v = res.get("_terrace")
            if not v and res.get("_balcony"):
                v = res.get("_balcony")[1:] or res.get("_balcony")
                notes.append("proxy: no terrace in the CAD - uses the (double-height) balcony")
            if v: room, zp = v[0][0], v[0][1]
        elif key.startswith("staircase"):
            v = res.get("_stair")
            if v: room, zp = v[0][0], v[0][1]
        if room is None:
            frames.append({"typ": typ, "room": name, "missing": True, "views": views})
            continue
        poly = room["poly"]
        rz = room.get("z0", z0)
        ctx = ctxs[room.get("floor", 0)]
        lens = _lens(poly)
        for i, view in enumerate(views[:nfr]):
            cam, tgt, eye, look = None, None, EYE, LOOK
            v = view.lower()
            if key == "foyer" and entc:
                inward = living[1] if living else poly.centroid.coords[0]
                if v.startswith("from"):
                    cam = ctx.inside_toward(poly, entc, inward, 600)
                    tgt = ctx.best_dir(cam, inward, lens, spread=30)
                else:
                    tgt = entc; cam = ctx.best_cam(poly, entc, lens, R=6000)
            elif "towards the entrance" in v and entc:
                tgt = entc; cam = ctx.best_cam(poly, entc, lens, R=9000)
            elif "towards the window" in v or "towards the view" in v or "towards the desk" in v:
                g = ctx.glazing_of(poly, zp)
                tgt = g or zp; cam = ctx.best_cam(poly, tgt, lens, R=8000)
            elif "from the desk" in v:
                g = ctx.glazing_of(poly, zp) or zp
                cam = ctx.inside_toward(poly, g, poly.centroid.coords[0], 700)
                tgt = ctx.best_dir(cam, ctx.far_from(poly, cam), lens)
            elif "towards the bed" in v:
                bed = room["furn"][0][1] if room["furn"] else zp
                tgt = bed; cam = ctx.best_cam(poly, bed, lens); look = 700
            elif "from the bed" in v:
                bed = room["furn"][0][1] if room["furn"] else zp
                cam = bed; tgt = ctx.best_dir(cam, ctx.far_from(poly, bed, need_los=False), lens, spread=90); eye = 1150
            elif "towards the house" in v:
                d = ctx.door_of(poly) or ctx.glazing_of(poly) or poly.centroid.coords[0]
                tgt = d; cam = ctx.best_cam(poly, d, lens)
            elif "towards the screen" in v or "towards the stair" in v:
                d = ctx.door_of(poly, zp) or zp
                far = ctx.far_from(poly, d, need_los=False)
                cam = ctx.inside_toward(poly, d, far, 600); tgt = ctx.best_dir(cam, far, lens, 20)
            elif "from the screen" in v:
                d = ctx.door_of(poly, zp) or zp
                tgt = d; cam = ctx.best_cam(poly, d, lens)
            elif "from below" in v:
                tgt = zp; cam = ctx.best_cam(poly, zp, lens); look = 3200
            elif "from the upper landing" in v:
                st = unit.get("stair")
                fl = unit.get("floors", [unit])
                if st is not None and len(fl) > 1:
                    upz = fl[1].get("z0", 3000.0)
                    upr = unary_union([r["poly"] for r in fl[1]["rooms"]]).buffer(-350)
                    sc = st.centroid
                    edge = nearest_points(upr, sc)[0]
                    cam = (edge.x, edge.y)
                    dx, dy = sc.x - cam[0], sc.y - cam[1]
                    L = math.hypot(dx, dy) or 1.0
                    tgt = (sc.x + dx / L * 3500, sc.y + dy / L * 3500); eye = upz - rz + 1500; look = 400
                else:
                    cam = zp; tgt = ctx.best_dir(cam, ctx.far_from(poly, zp, need_los=False), lens); eye = 1400 + 3000; look = 600
            elif v in ("view 2",):
                d = ctx.door_of(poly, zp) or zp
                tgt = d; cam = ctx.best_cam(poly, d, lens)
            elif v in ("view 3",):
                g = ctx.glazing_of(poly, zp) or zp
                cam = ctx.inside_toward(poly, g, zp, 900); tgt = ctx.best_dir(cam, zp, lens)
            else:  # main view
                open_plan = len(room["zones"]) > 1 or poly.area > 40e6
                d = None if open_plan else ctx.door_of(poly, zp)
                if d:
                    far = ctx.far_from(poly, d)
                    cam = ctx.inside_toward(poly, d, far, 500)
                    tgt = ctx.best_dir(cam, far, lens, 30)
                else:
                    tgt = zp; cam = ctx.best_cam(poly, zp, lens, R=6500)
            if cam is None or tgt is None:
                continue
            if math.hypot(cam[0] - tgt[0], cam[1] - tgt[1]) < 600:
                tgt = ctx.far_from(poly, cam, need_los=False)
            frames.append({
                "typ": typ, "room": name, "frame": i + 1, "view": view,
                "name": "%s_%s_F%02d_%s" % (typ, slug(name), i + 1, slug(view)),
                "cam": (cam[0], cam[1], rz + eye), "tgt": (tgt[0], tgt[1], rz + look),
                "lens": lens, "cad_room": room["text"], "room_id": room["id"], "floor_z": rz,
                "notes": "; ".join(notes)})
    return frames
