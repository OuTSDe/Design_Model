# -*- coding: utf-8 -*-
"""Build one typology .3dm + frame images from C:\\Temp\\accord\\unit_<typ>.pkl (run in a clean Rhino)."""
import os, sys, json, pickle, importlib
import Rhino
ROOT = r"H:\My Drive\Accord_CRM_Application\Design_Model\Model_Making"
sys.path.insert(0, os.path.join(ROOT, "Rhino_Modeling", "scripts"))
import accord_frames as af
import accord_build as ab
importlib.reload(af); importlib.reload(ab)

SPEC = os.path.join(ROOT, "List_Of_Space", "Typology_Rooms_and_Frames.md")
VIEWS = os.path.join(ROOT, "Typology_View")
MODELS = os.path.join(ROOT, "Rhino_Modeling")


def reset(doc):
    es = Rhino.DocObjects.ObjectEnumeratorSettings()
    es.HiddenObjects = True; es.LockedObjects = True; es.DeletedObjects = False
    for o in list(doc.Objects.GetObjectList(es)):
        doc.Objects.Unlock(o.Id, True); doc.Objects.Show(o.Id, True)
        doc.Objects.Delete(o.Id, True)
    for l in doc.Layers:
        if not l.IsDeleted and (not l.IsVisible or l.IsLocked):
            l.IsVisible = True; l.IsLocked = False; l.CommitChanges()
    # remove typology layers (children first)
    for _ in range(3):
        for l in list(doc.Layers):
            if l.IsDeleted or l.Index == doc.Layers.CurrentLayerIndex:
                continue
            doc.Layers.Delete(l.Index, True)
    for m in list(doc.Materials):
        pass
    while doc.NamedViews.Count:
        doc.NamedViews.Delete(0)
    doc.ModelUnitSystem = Rhino.UnitSystem.Millimeters


def overview(doc, typ, w=1920, h=1080):
    import System
    import Rhino.Geometry as G
    hide = ("Ceiling", "Cameras")
    st = {}
    for l in doc.Layers:
        if not l.IsDeleted and l.Name in hide:
            st[l.Index] = l.IsVisible; l.IsVisible = False; l.CommitChanges()
    lab = [l for l in doc.Layers if not l.IsDeleted and l.Name == "Room labels"]
    for l in lab:
        l.IsVisible = True; l.CommitChanges()
    v = doc.Views.Find("Perspective", False) or doc.Views.ActiveView
    vp = v.ActiveViewport
    bb = G.BoundingBox.Empty
    for o in doc.Objects:
        if doc.Layers[o.Attributes.LayerIndex].Name == "Walls":
            bb.Union(o.Geometry.GetBoundingBox(True))
    c = bb.Center
    d = bb.Diagonal.Length
    vp.ChangeToPerspectiveProjection(True, 50)
    vp.SetCameraLocations(G.Point3d(c.X, c.Y, 0), G.Point3d(c.X + 0.45 * d, c.Y - 0.75 * d, 0.9 * d))
    vp.Camera35mmLensLength = 35
    vp.ZoomBoundingBox(bb)
    vp.DisplayMode = Rhino.Display.DisplayModeDescription.FindByName("Arctic")
    folder = os.path.join(VIEWS, typ, "00_Overview")
    os.makedirs(folder, exist_ok=True)
    vc = Rhino.Display.ViewCapture(); vc.Width = w; vc.Height = h; vc.DrawGrid = False; vc.DrawAxes = False
    vc.CaptureToBitmap(v).Save(os.path.join(folder, typ + "_Overview_Axo.png"), System.Drawing.Imaging.ImageFormat.Png)
    vp.SetCameraLocations(G.Point3d(c.X, c.Y, 0), G.Point3d(c.X, c.Y, 30000))
    vp.ChangeToParallelProjection(True)
    vp.SetCameraLocations(G.Point3d(c.X, c.Y, 0), G.Point3d(c.X, c.Y, 30000)); vp.CameraUp = G.Vector3d.YAxis
    vp.ZoomBoundingBox(bb)
    vc.CaptureToBitmap(v).Save(os.path.join(folder, typ + "_Overview_Plan.png"), System.Drawing.Imaging.ImageFormat.Png)
    vp.ChangeToPerspectiveProjection(True, 50)
    for i, vis in st.items():
        doc.Layers[i].IsVisible = vis; doc.Layers[i].CommitChanges()
    for l in lab:
        l.IsVisible = False; l.CommitChanges()
    # default saved view = axo
    vp.SetCameraLocations(G.Point3d(c.X, c.Y, 0), G.Point3d(c.X + 0.45 * d, c.Y - 0.75 * d, 0.9 * d))
    vp.ZoomBoundingBox(bb)


def run(typ, units, capture=True, mode="Arctic", w=1920, h=1080, meta=None):
    """units: list of unit dicts (one per floor, z0 set)."""
    doc = Rhino.RhinoDoc.ActiveDoc
    reset(doc)
    spec = af.parse_list(SPEC)[typ]
    lay = ab.make_layers(doc, typ)
    for l in doc.Layers:
        if not l.IsDeleted and not l.IsVisible:
            l.IsVisible = True; l.CommitChanges()
    frames = []
    merged = units[0] if len(units) == 1 else af.merge_floors(units)
    frames = af.plan_frames(merged, typ, spec)
    names = ab.room_name_map(frames)
    for fi, u in enumerate(units):
        ab.build_floor(doc, u, lay, u.get("z0", 0.0), names, fi)
    # doors, windows, sliding windows / doors (CAD door swings from C:\Temp\accord\doors_<typ>.pkl)
    import accord_openings as ao
    importlib.reload(ao)
    dp = os.path.join(r"C:\Temp\accord", "doors_%s.pkl" % typ)
    dws = pickle.load(open(dp, "rb")) if os.path.exists(dp) else [[] for _ in units]
    ao.retire_plain_glass(doc, lay)
    joinery = []
    for fi, u in enumerate(units):
        uu = dict(u); uu["doors"] = dws[fi] if fi < len(dws) else []
        joinery.append(ao.build_openings(doc, uu, lay, u.get("z0", 0.0)))
    view = ab.add_views(doc, frames, lay)
    imgs = []
    if capture:
        imgs = ab.capture(doc, view, frames, VIEWS, typ, [r for r, _, _ in spec], mode, w, h)
    if capture:
        overview(doc, typ)
    os.makedirs(os.path.join(VIEWS, typ), exist_ok=True)
    info = {"typology": typ, "source": meta or {}, "units": "mm", "floor_to_floor": ab.FTF,
            "clear_height": ab.CEIL, "frames": frames}
    json.dump(info, open(os.path.join(VIEWS, typ, typ + "_frames.json"), "w"), indent=1, default=str)
    path = os.path.join(MODELS, "Accord_%s.3dm" % typ)
    # leave a nice default view
    for l in doc.Layers:
        if not l.IsDeleted and l.Name in ("Cameras", "Room labels") and l.IsVisible:
            l.IsVisible = False; l.CommitChanges()
    doc.Views.Redraw()
    opts = Rhino.FileIO.FileWriteOptions()
    doc.WriteFile(path, opts)
    return {"joinery": joinery, "frames": len([f for f in frames if not f.get("missing")]),
            "missing": [f["room"] for f in frames if f.get("missing")], "images": len(imgs), "file": path}


def compose(typ, units, w=1600, h=2000, mode="Arctic"):
    """Add View_Composition-based frames (<frame>_VC) to the current typology doc + images + json."""
    import System
    import Rhino.Geometry as G
    import re as _re
    import accord_compose as ac
    importlib.reload(ac)
    doc = Rhino.RhinoDoc.ActiveDoc
    spec = af.parse_list(SPEC)[typ]
    merged = units[0] if len(units) == 1 else af.merge_floors(units)
    frames = af.plan_frames(merged, typ, spec)
    ctxs = [af.Ctx(u) for u in merged.get("floors", [merged])]
    rid = {r["id"]: r for r in merged["rooms"]}
    rules = ac.rules_from_records(ac.load_records())
    comp = []
    for f in frames:
        if f.get("missing"):
            continue
        r = rid.get(f["room_id"])
        if r is None:
            continue
        comp.append(ac.compose_frame(f, r["poly"], ctxs[r.get("floor", 0)], rules, f["floor_z"], f["frame"] - 1))
    # named views + markers
    lay_cam = doc.Layers.FindByFullPath(typ + "::Cameras", -1)
    a = Rhino.DocObjects.ObjectAttributes(); a.LayerIndex = lay_cam
    view = doc.Views.Find("Perspective", False) or doc.Views.ActiveView
    doc.Views.ActiveView = view
    vp = view.ActiveViewport
    old_size = view.Size
    import shutil, glob as _g
    for d in _g.glob(os.path.join(VIEWS, typ, "*", "Composed")):
        shutil.rmtree(d, ignore_errors=True)
    for i in range(doc.NamedViews.Count - 1, -1, -1):
        if doc.NamedViews[i].Name.endswith("_VC"):
            doc.NamedViews.Delete(i)
    es = Rhino.DocObjects.ObjectEnumeratorSettings(); es.HiddenObjects = True
    for o in list(doc.Objects.GetObjectList(es)):
        if (o.Attributes.Name or "").endswith("_VC"):
            doc.Objects.Delete(o.Id, True)
    for l in doc.Layers:
        if not l.IsDeleted and l.Name in ("Cameras", "Room labels") and l.IsVisible:
            l.IsVisible = False; l.CommitChanges()
    dm = Rhino.Display.DisplayModeDescription.FindByName(mode)
    order = {n: i + 1 for i, (n, _, _) in enumerate(spec)}
    for f in comp:
        try:
            view.Size = System.Drawing.Size(*f["viewport_px"])   # viewport at the frame aspect: lens maps to frame width
        except Exception:
            pass
        w, h = f["render_px"]
        cam = G.Point3d(*f["cam"]); tgt = G.Point3d(*f["tgt"])
        try:
            vp.ChangeToTwoPointPerspectiveProjection(cam.DistanceTo(tgt), G.Vector3d.ZAxis, f["lens"])
        except Exception:
            vp.ChangeToPerspectiveProjection(True, f["lens"])
        vp.SetCameraLocations(tgt, cam)
        vp.CameraUp = G.Vector3d.ZAxis
        vp.Camera35mmLensLength = f["lens"]
        if dm:
            vp.DisplayMode = dm
        i = doc.NamedViews.FindByName(f["name"])
        if i >= 0:
            doc.NamedViews.Delete(i)
        doc.NamedViews.Add(f["name"], vp.Id)
        a.Name = f["name"]
        doc.Objects.AddLine(G.Line(cam, tgt), a)
        view.Redraw()
        folder = os.path.join(VIEWS, typ, "%02d_%s" % (order.get(f["room"], 99), _re.sub(r"[^A-Za-z0-9]+", "_", f["room"]).strip("_")), "Composed")
        os.makedirs(folder, exist_ok=True)
        vc = Rhino.Display.ViewCapture(); vc.Width = w; vc.Height = h
        vc.ScaleScreenItems = False; vc.DrawAxes = False; vc.DrawGrid = False; vc.DrawGridAxes = False
        bmp = vc.CaptureToBitmap(view)
        p = os.path.join(folder, f["name"] + ".png")
        if bmp:
            bmp.Save(p, System.Drawing.Imaging.ImageFormat.Png)
            f["image"] = os.path.relpath(p, VIEWS)
    vp.ChangeToPerspectiveProjection(True, 35)
    try:
        view.Size = old_size
    except Exception:
        pass
    json.dump({"typology": typ, "method": "View_Composition/INSTRUCTIONS.md (photographer's composition)",
               "rules_used": rules, "frames": comp},
              open(os.path.join(VIEWS, typ, typ + "_frames_composed.json"), "w"), indent=1, default=str)
    doc.WriteFile(os.path.join(MODELS, "Accord_%s.3dm" % typ), Rhino.FileIO.FileWriteOptions())
    return len(comp)
