// Typologies (19 Nov): every apartment type (2 BHK, 3 BHK, ...) with its fixed rooms, and for every room a fixed set of
// frames: the camera views a design is rendered from. Each frame holds a base render (the plain, unfurnished view).
//   Design_Model/Typologies/typologies.json                      the list (names, rooms, frames)
//   Design_Model/Typologies/<typology>/<room>/<frame>.<ext>      the base render of that frame
// 20 Nov: base renders per style. The rooms and frames are the same for every style of a typology; each style (a
// primary style, or a combination from the Space vocabulary) has its own base renders:
//   Design_Model/Typologies/<typology>/_styles/<style>/<room>/<frame>.<ext>
// The ones without a style (the folders above) stay as "Without a style" and fill any frame a style has no render for.
// A project made for a buyer takes its rooms and frames from here: each frame's base render is copied into the room's
// blank/ folder (the view Codex renders from), so every frame gets its own render.
import fs from 'node:fs'
import path from 'node:path'

const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp']
// the residences of the Accord experience
const SEED = [
  { id: '2bhk', name: '2 BHK', bhk: 2, saleable: 1580, baths: 2, plan: 'plans/typical.jpg', note: 'Typical floor plate, eight residences to a floor. Sea-facing and hill-facing stacks.' },
  { id: '3bhk', name: '3 BHK', bhk: 3, saleable: 2205, baths: 3, plan: 'plans/typical.jpg', note: 'Corner residence. Living and master both hold the sea elevation.' },
  { id: '4bhk', name: '4 BHK Sky Residence', bhk: 4, saleable: 4764, baths: 4, plan: 'plans/sky.jpg', note: 'Three residences to a floor. Double aspect, 250 ft balcony band.' },
  { id: '5bhk', name: '5 BHK Full Floor', bhk: 5, saleable: 11544, baths: 6, plan: 'plans/fullfloor.jpg', note: 'One residence to a floor. Private lift lobby, 300 ft balcony.' }]
const TWO_VIEWS = { living: ['Towards the windows', 'Towards the entrance'], 'master-bedroom': ['Towards the bed', 'From the bed'] }

export function createTypology({ app, ROOT, readJson, writeJson, ensure, slug, now, h, upload, fetchImage, fileUrl, roomsFor, styles }) {
  const DIR = path.join(ROOT, 'Typologies'), FILE = path.join(DIR, 'typologies.json')
  const fresh = () => ({ version: 1, typologies: SEED.map((t) => ({ ...t, rooms: roomsFor(String(t.bhk)).map((r) => ({ ...r, frames: (TWO_VIEWS[r.id] || ['Main view']).map((n, i) => ({ id: 'f' + (i + 1), name: n })) })) })), updatedAt: now() })
  const load = () => { let s = readJson(FILE); if (!s?.typologies) { s = fresh(); ensure(DIR); writeJson(FILE, s) } return s }
  const tDir = (tid) => { const d = path.join(DIR, slug(tid)); if (!d.startsWith(DIR + path.sep)) throw new Error('Bad typology'); return d }
  const STYLE_ID = /^[a-z0-9-]{1,90}$/
  const styleDir = (tid, sid) => { if (!sid) return tDir(tid); if (!STYLE_ID.test(sid)) throw new Error('Bad style'); return path.join(tDir(tid), '_styles', sid) }
  // the base render of a frame (any image named <frame>.<ext> in the room's folder), for a style or without one
  const frameFile = (tid, rid, fid, sid = '') => { const d = path.join(styleDir(tid, sid), slug(rid)); if (!fs.existsSync(d)) return null
    const f = fs.readdirSync(d).find((x) => path.parse(x).name === fid && IMG_EXT.includes(path.extname(x).toLowerCase())); return f ? path.join(d, f) : null }
  const urlOf = (file) => fileUrl(file) + '?v=' + Math.round(fs.statSync(file).mtimeMs)
  // 26 Nov: a combination (primary--secondary) without a base render of its own uses its primary style's, then the general one
  const primaryOf = (sid) => (String(sid).includes('--') ? String(sid).split('--')[0] : '')
  const styleFile = (tid, rid, fid, sid) => (sid && (frameFile(tid, rid, fid, sid) || (primaryOf(sid) && frameFile(tid, rid, fid, primaryOf(sid))))) || null
  // with a style: its own render, else its primary's, else the one without a style (fallback: true)
  const view = (t, sid = '') => { let frames = 0, ready = 0, own = 0
    const rooms = t.rooms.map((r) => ({ ...r, frames: r.frames.map((f) => { const mine = sid ? frameFile(t.id, r.id, f.id, sid) : null, gen = (sid && primaryOf(sid) && frameFile(t.id, r.id, f.id, primaryOf(sid))) || frameFile(t.id, r.id, f.id); frames++
      const file = mine || gen; if (file) ready++; if (mine) own++
      const fromPrimary = sid && !mine && primaryOf(sid) && gen && gen === frameFile(t.id, r.id, f.id, primaryOf(sid))
      return { ...f, image: file ? urlOf(file) : null, ...(sid && !mine && gen ? { fallback: true, fallbackFrom: fromPrimary ? 'primary' : 'template' } : {}) } }) }))
    return { ...t, rooms, frameCount: frames, readyCount: ready, ownCount: sid ? own : ready, style: sid || '', planUrl: t.plan ? `/crm/experience/library/${t.plan}` : null } }
  // the style sections of a typology: every primary style of the Space vocabulary, with its combinations
  const sections = (t) => { const fl = styles().filter((x) => !x.hidden), cover = (sid) => { for (const r of t.rooms) for (const f of r.frames) { const x = frameFile(t.id, r.id, f.id, sid); if (x) return urlOf(x) } return null }
    const card = (x) => { const v = view(t, x.id); return { id: x.id, name: x.name, blend: !!x.blend, secondary: x.secondary ? fl.find((y) => y.id === x.secondary)?.name || x.secondary : '', ownCount: v.ownCount, frameCount: v.frameCount, cover: cover(x.id) } }
    // 26 Nov (Sanath): a section is a primary style; its cards are its combinations with every OTHER style as secondary.
    // The style on its own is shown only if it already has base renders of its own (so nothing uploaded is hidden).
    return fl.filter((x) => !x.blend && x.role !== 'secondary' && !x.parent).map((p) => { const own = card(p)
      return { id: p.id, name: p.name, cards: [...(own.ownCount ? [own] : []), ...fl.filter((b) => b.blend && b.primary === p.id && b.secondary !== p.id).map(card)] } }) }
  // how many styles of a typology have base renders of their own
  const styleCount = (tid) => { const d = path.join(tDir(tid), '_styles'); if (!fs.existsSync(d)) return 0
    return fs.readdirSync(d).filter((sid) => { const sd = path.join(d, sid); try { return fs.statSync(sd).isDirectory() && fs.readdirSync(sd).some((r) => { try { return fs.readdirSync(path.join(sd, r)).some((f) => IMG_EXT.includes(path.extname(f).toLowerCase())) } catch { return false } }) } catch { return false } }).length }
  const all = () => load().typologies.map((t) => ({ ...view(t), styleCount: styleCount(t.id) }))
  const one = (id) => { const t = load().typologies.find((x) => x.id === id); if (!t) throw new Error('Typology not found'); return t }

  // which typology a survey session or booking belongs to: the residence the buyer chose (or the booked unit's type)
  const match = (...texts) => { const ts = load().typologies
    for (const raw of texts) { const t = String(raw || '').trim(); if (!t) continue
      const hit = ts.find((x) => x.id === t.toLowerCase() || x.name.toLowerCase() === t.toLowerCase()); if (hit) return hit
      const n = (t.match(/(\d)\s*-?\s*bhk/i) || [])[1]; if (n) { const b = ts.find((x) => Number(x.bhk) === Number(n)); if (b) return b } }
    return null }

  const cleanFrame = (f, i) => ({ id: /^[a-z0-9-]{1,30}$/.test(f.id || '') ? f.id : 'f' + (i + 1) + Math.random().toString(36).slice(2, 5), name: String(f.name || '').trim().slice(0, 60) || `View ${i + 1}` })
  const cleanRoom = (r) => { const id = slug(r.id || r.name); if (!id) throw new Error('Every room needs a name')
    const frames = (r.frames || []).slice(0, 12).map(cleanFrame); if (!frames.length) throw new Error(`${r.name}: a room needs at least one frame`)
    if (new Set(frames.map((f) => f.id)).size !== frames.length) throw new Error(`${r.name}: two frames have the same id`)
    return { id, name: String(r.name || id).trim().slice(0, 60), group: ['Primary', 'Secondary', 'Transitional'].includes(r.group) ? r.group : 'Primary', frames } }
  const cleanTyp = (t, id) => { const rooms = (t.rooms || []).slice(0, 40).map(cleanRoom); if (!rooms.length) throw new Error('A typology needs at least one room')
    if (new Set(rooms.map((r) => r.id)).size !== rooms.length) throw new Error('Two rooms have the same name')
    return { id, name: String(t.name || '').trim().slice(0, 60) || id, bhk: Math.max(0, Math.min(12, Math.round(Number(t.bhk) || 0))), saleable: Number(t.saleable) || '', baths: Number(t.baths) || '',
      plan: String(t.plan || '').slice(0, 120), note: String(t.note || '').slice(0, 600), rooms } }
  const save = (list) => { const s = load(); writeJson(FILE, { ...s, typologies: list, version: (s.version || 1) + 1, updatedAt: now() }) }

  app.get('/api/typologies', h(() => all()))
  app.get('/api/typologies/:id', h((req) => { const t = one(req.params.id), sid = String(req.query.style || '')
    if (sid && !styles().some((x) => x.id === sid)) throw new Error('That style is not in the Space vocabulary')
    return { ...view(t, sid), ...(sid ? { styleName: styles().find((x) => x.id === sid).name } : { sections: sections(t), generalCount: view(t).readyCount }) } }))
  app.post('/api/typologies', h((req) => { const s = load(), name = String(req.body?.name || '').trim(); if (!name) throw new Error('Give the typology a name')
    let id = slug(name) || 'typology'; while (s.typologies.some((x) => x.id === id)) id += '-2'
    const bhk = Number((name.match(/(\d)\s*bhk/i) || [])[1]) || 2
    const t = cleanTyp({ name, bhk, rooms: roomsFor(String(bhk)).map((r) => ({ ...r, frames: [{ id: 'f1', name: 'Main view' }] })) }, id)
    save([...s.typologies, t]); return view(t) }))
  app.put('/api/typologies/:id', h((req) => { const s = load(), i = s.typologies.findIndex((x) => x.id === req.params.id); if (i < 0) throw new Error('Typology not found')
    const t = cleanTyp(req.body || {}, s.typologies[i].id); const list = s.typologies.slice(); list[i] = t; save(list); return view(t, String(req.query.style || '')) }))
  // nothing is deleted: the typology leaves the list and its folder keeps its base renders
  app.delete('/api/typologies/:id', h((req) => { const s = load(); if (!s.typologies.some((x) => x.id === req.params.id)) throw new Error('Typology not found')
    save(s.typologies.filter((x) => x.id !== req.params.id)); return { ok: true } }))
  // the base render of one frame: an uploaded image or an image link; the one it replaces moves to _removed
  app.post('/api/typologies/:id/frames/:room/:frame', upload.array('files', 1), h(async (req) => {
    const t = one(req.params.id), r = t.rooms.find((x) => x.id === req.params.room), f = r?.frames.find((x) => x.id === req.params.frame); if (!f) throw new Error('Frame not found')
    const sid = String(req.query.style || ''); if (sid && !styles().some((x) => x.id === sid)) throw new Error('That style is not in the Space vocabulary')
    let buf, ext; const file = (req.files || []).find((x) => /^image\//.test(x.mimetype))
    if (file) { buf = file.buffer; ext = (path.extname(file.originalname).toLowerCase() || '.jpg').replace('.jpeg', '.jpg') }
    else { const url = [].concat(req.body?.urls || [])[0]; if (!url) throw new Error('No image received'); const got = await fetchImage(url); buf = got.buf; ext = '.' + got.ext }
    if (!IMG_EXT.includes(ext)) ext = '.jpg'
    const d = path.join(styleDir(t.id, sid), r.id); ensure(d); const old = frameFile(t.id, r.id, f.id, sid)
    if (old) { const bin = path.join(tDir(t.id), '_removed'); ensure(bin); fs.renameSync(old, path.join(bin, `${Date.now()}-${sid ? sid + '-' : ''}${r.id}-${path.basename(old)}`)) }
    fs.writeFileSync(path.join(d, f.id + ext), buf); return view(one(t.id), sid) }))
  app.delete('/api/typologies/:id/frames/:room/:frame', h((req) => { const t = one(req.params.id), sid = String(req.query.style || ''), old = frameFile(t.id, req.params.room, req.params.frame, sid); if (!old) throw new Error('No base render of this style to remove')
    const bin = path.join(tDir(t.id), '_removed'); ensure(bin); fs.renameSync(old, path.join(bin, `${Date.now()}-${sid ? sid + '-' : ''}${slug(req.params.room)}-${path.basename(old)}`)); return view(t, sid) }))

  // a project's rooms from a typology, and its frames copied into each room's blank/ folder (only frames it lacks)
  function roomsOf(tid) { return one(tid).rooms.map((r) => ({ id: r.id, name: r.name, group: r.group, style: '', notes: '', frames: r.frames.map((f) => ({ id: f.id, name: f.name })) })) }
  function copyFrames(tid, project, roomDir) { const t = one(tid); let copied = 0
    for (const r of t.rooms) { const pr = (project.rooms || []).find((x) => x.id === r.id); if (!pr) continue
      pr.frames = r.frames.map((f) => ({ id: f.id, name: f.name }))
      const d = path.join(roomDir(project.id, r.id), 'blank'); ensure(d); const have = fs.readdirSync(d)
      const sid = pr.style || project.style || '', safeSid = sid && STYLE_ID.test(sid) ? sid : ''
      for (const f of r.frames) { const src = (safeSid && styleFile(t.id, r.id, f.id, safeSid)) || frameFile(t.id, r.id, f.id); if (!src) continue; const name = `frame-${f.id}${path.extname(src).toLowerCase()}`
        const dst = path.join(d, name), same = have.includes(name) && fs.statSync(dst).size === fs.statSync(src).size
        if (!same) { if (have.includes(name)) { const bin = path.join(roomDir(project.id, r.id), '_removed'); ensure(bin); fs.renameSync(dst, path.join(bin, `${Date.now()}-blank-${name}`)) }
          fs.copyFileSync(src, dst); copied++ } } }
    return copied }
  return { all, one, match, roomsOf, copyFrames, DIR, frameFile, styleFile }
}
