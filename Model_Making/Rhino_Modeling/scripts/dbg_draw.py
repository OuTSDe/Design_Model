# helper: draw shapely analysis into Rhino debug layers
import Rhino, System
import Rhino.Geometry as G
from accord_model import _polys

COL = {"wall": (40, 40, 40), "lintel": (220, 40, 40), "win": (40, 120, 220), "rail": (40, 180, 60),
       "low": (180, 120, 40), "room": (160, 0, 160), "sdoor": (0, 200, 200)}


def layer(doc, name, rgb):
    i = doc.Layers.FindByFullPath(name, -1)
    if i >= 0:
        return i
    l = Rhino.DocObjects.Layer()
    l.Name = name
    l.Color = System.Drawing.Color.FromArgb(*rgb)
    return doc.Layers.Add(l)


def poly_curves(p, z=0):
    out = []
    for ring in [p.exterior] + list(p.interiors):
        pts = [G.Point3d(x, y, z) for x, y in ring.coords]
        out.append(G.PolylineCurve(pts))
    return out


def draw(doc, an, labels=None, prefix="_dbg"):
    for k in ("wall", "lintel", "win", "rail", "low", "sdoor"):
        li = layer(doc, prefix + "_" + k, COL[k])
        a = Rhino.DocObjects.ObjectAttributes(); a.LayerIndex = li
        for p in _polys(an[k]):
            cs = poly_curves(p)
            hs = G.Hatch.Create(cs, 0, 0, 1, 0.01)
            if hs:
                for h in hs:
                    doc.Objects.AddHatch(h, a)
    li = layer(doc, prefix + "_room", COL["room"])
    a = Rhino.DocObjects.ObjectAttributes(); a.LayerIndex = li
    for i, p in enumerate(an["rooms"]):
        for c in poly_curves(p):
            doc.Objects.AddCurve(c, a)
        c = p.representative_point()
        t = str(i)
        if labels and labels[i]:
            t += " " + "/".join(x[0][:10] for x in labels[i] if x[3] == "A-TEXT")[:30]
        doc.Objects.AddText(t, G.Plane(G.Point3d(c.x, c.y, 0), G.Vector3d.ZAxis), 250, "Arial", False, False, a)


def clear(doc, prefix="_dbg"):
    for l in list(doc.Layers):
        if l.FullPath.startswith(prefix) and not l.IsDeleted:
            for o in doc.Objects.FindByLayer(l) or []:
                doc.Objects.Delete(o, True)


def cap_top(doc, path, bb, w=1400, h=900):
    """Capture a top view of bb=(x0,y0,x1,y1) to a png file."""
    v = doc.Views.Find("Top", False) or doc.Views.ActiveView
    doc.Views.ActiveView = v
    vp = v.ActiveViewport
    box = G.BoundingBox(G.Point3d(bb[0], bb[1], 0), G.Point3d(bb[2], bb[3], 0))
    vp.ZoomBoundingBox(box)
    vc = Rhino.Display.ViewCapture()
    vc.Width = w; vc.Height = h
    vc.ScaleScreenItems = False; vc.DrawAxes = False; vc.DrawGrid = False
    bmp = vc.CaptureToBitmap(v)
    bmp.Save(path, System.Drawing.Imaging.ImageFormat.Png)
    return path


def cap_grid(doc, path, bb, step=2000, w=1400, h=900, show=None):
    """Capture with a labelled coordinate grid (labels in metres, relative to bb min)."""
    li = layer(doc, "_grid", (255, 255, 255))
    a = Rhino.DocObjects.ObjectAttributes(); a.LayerIndex = li
    ids = []
    x = bb[0]
    while x <= bb[2]:
        ids.append(doc.Objects.AddLine(G.Point3d(x, bb[1], 0), G.Point3d(x, bb[3], 0), a))
        y = bb[1]
        while y <= bb[3]:
            ids.append(doc.Objects.AddText("%d,%d" % (round(x), round(y)), G.Plane(G.Point3d(x + 50, y + 50, 0), G.Vector3d.ZAxis),
                                           step * 0.045, "Arial", False, False, a))
            y += step
        x += step
    y = bb[1]
    while y <= bb[3]:
        ids.append(doc.Objects.AddLine(G.Point3d(bb[0], y, 0), G.Point3d(bb[2], y, 0), a))
        y += step
    if show is not None:
        only_layers(doc, list(show) + ["_grid"])
    cap_top(doc, path, bb, w, h)
    for i in ids:
        doc.Objects.Delete(i, True)


def sheet(folder, out, W=480, H=270, cols=4):
    """contact sheet of all pngs under folder (System.Drawing)."""
    import os
    fs = []
    for r, _, files in os.walk(folder):
        fs += [os.path.join(r, f) for f in files if f.lower().endswith(".png")]
    fs.sort()
    rows = (len(fs) + cols - 1) // cols
    bmp = System.Drawing.Bitmap(cols * W, rows * (H + 18))
    g = System.Drawing.Graphics.FromImage(bmp)
    g.Clear(System.Drawing.Color.White)
    font = System.Drawing.Font("Arial", 9)
    for i, f in enumerate(fs):
        im = System.Drawing.Image.FromFile(f)
        x = (i % cols) * W; y = (i // cols) * (H + 18)
        g.DrawImage(im, x, y + 18, W, H)
        g.DrawString(os.path.basename(f)[:75], font, System.Drawing.Brushes.Black, float(x + 3), float(y + 2))
        im.Dispose()
    bmp.Save(out, System.Drawing.Imaging.ImageFormat.Jpeg)
    g.Dispose(); bmp.Dispose()
    return len(fs)


def only_layers(doc, names):
    for l in doc.Layers:
        if l.IsDeleted:
            continue
        v = l.FullPath in names
        if l.IsVisible != v:
            l.IsVisible = v; l.CommitChanges()
    doc.Views.Redraw()


def only_show(doc, prefix):
    for l in doc.Layers:
        if l.IsDeleted:
            continue
        v = l.FullPath.startswith(prefix)
        if l.IsVisible != v:
            l.IsVisible = v; l.CommitChanges()
    doc.Views.Redraw()
