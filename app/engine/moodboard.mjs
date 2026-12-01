// Mood boards (23 Nov): one editable board for every typology × style (a primary style or a combination from the
// Space vocabulary) × space, made on demand the first time it is opened, then edited by hand on a canvas.
//   Design_Model/Moodboards/<typology>/<style>/<room>/board.json      the items on the canvas (positions in px of a 1600×1000 board)
//                                                    …/uploads/*      images the team added
//                                                    …/renders/round-NN.png        each render round (Codex image generation)
//                                                    …/renders/round-NN-marked.png the round with the team's boxes drawn on it
//                                                    …/rounds.json    rounds: note, boxes ({x,y,w,h} in 0–1 of the image, note), final
//   Design_Model/Moodboards/_learning/<primary style>.md               what the team said to change (don't) and approved (do);
//                                                                      the last lines go into every render prompt of that style
// A board only offers products whose style scores (Library asset ai.styles, 0–1) fit the board's style: for a
// combination the primary must fit (≥ 0.55) and the secondary at least a little (≥ 0.3), and the room must match.
import fs from 'node:fs'
import path from 'node:path'
import { createRenderLanguage } from './renderlang.mjs'

export const BOARD_W = 1600, BOARD_H = 1000
const IMGX = /\.(jpe?g|png|webp)$/i
// fallback palettes, from what the team's photos have in common (style notes, 21 Nov); replaced by real product colours when there are any
const PALETTE = {
  modern: ['#3B2A20', '#6B4A33', '#B08A62', '#E8DCC8', '#8C8273'], contemporary: ['#4A3A2E', '#9C7B5B', '#D9CBB5', '#F2ECE2', '#6E6A64'],
  'mid-century-modern': ['#5A3A22', '#A0612F', '#C9A15B', '#2F4A3F', '#EADBC2'], traditional: ['#3A2418', '#7A4A2A', '#B5893F', '#6E1F1F', '#E9DCC4'],
  'farm-house': ['#6B5A45', '#A88B67', '#D8CBB4', '#EFE8DC', '#59614F'], biophilic: ['#3E4A36', '#6E7F55', '#A89070', '#E3DAC8', '#8C6B4A'] }
// the rooms of a typology → the room words used by product tags and reference photo spaces
const ROOM_KIND = (rid) => /^bath|master-bath|powder/.test(rid) ? ['bathroom', 'powder'] : /bedroom/.test(rid) ? ['bedroom'] : rid === 'living' || /lounge|family|theatre/.test(rid) ? ['living'] : rid === 'dining' ? ['dining']
  : rid === 'kitchen' || rid === 'utility' ? ['kitchen'] : rid === 'balcony' || rid === 'terrace' ? ['balcony', 'outdoor'] : rid === 'pooja' ? ['pooja'] : rid === 'study' ? ['study'] : ['passage']
const PHOTO_SPACE = (rid) => /^bath-|master-bath/.test(rid) ? ['master-bath', 'bath-2', 'powder'] : rid === 'powder' ? ['powder', 'master-bath'] : /^bedroom-/.test(rid) ? [rid, 'bedroom-2', 'master-bedroom'] : rid === 'master-bedroom' ? ['master-bedroom', 'bedroom-2']
  : /lounge|family|theatre/.test(rid) ? ['living'] : rid === 'foyer' || rid === 'staircase' ? ['passage', 'living'] : rid === 'terrace' ? ['balcony'] : [rid]
// what a board of each kind of room should show, as library groups (taxonomy ids start with these)
const WANT = { living: ['furniture', 'lighting', 'fabrics', 'decor'], bedroom: ['furniture', 'lighting', 'fabrics', 'decor'], dining: ['furniture', 'lighting', 'decor'],
  kitchen: ['surfaces', 'hardware', 'lighting', 'appliances'], bathroom: ['sanitary', 'surfaces', 'lighting', 'hardware'], powder: ['sanitary', 'surfaces', 'lighting'],
  balcony: ['furniture', 'lighting', 'decor'], passage: ['lighting', 'decor', 'surfaces'], study: ['furniture', 'lighting'], pooja: ['decor', 'lighting', 'surfaces'], outdoor: ['furniture', 'lighting'] }

export function createMoodboards({ app, ROOT, h, upload, readJson, writeJson, ensure, now, fileUrl, A, typo, survey, styles, queue, jobs }) {
  const DIR = path.join(ROOT, 'Moodboards'), LEARN = path.join(DIR, '_learning')
  const ID = /^[a-z0-9-]{1,90}$/
  const style = (sid) => { const s = styles().find((x) => x.id === sid && !x.hidden); if (!s) throw new Error('Unknown style'); return s }
  // 1 Dec: the render language (Render_Language/), and each board's render brief (ceiling, light, sea view, notes)
  const lang = createRenderLanguage({ ROOT, readJson, writeJson, ensure, now })
  const parts = (sid) => { const s = style(sid); return s.blend ? { primary: s.primary, secondary: s.secondary, s } : { primary: s.id, secondary: '', s } }
  // 26 Nov (Sanath): a board is made for one FRAME of a room: the room key is "<room>~<frame>" (e.g. foyer~f1), its folder
  // Moodboards/<typology>/<style>/<room>/<frame>/. A key without a frame is the room's earlier board (kept, and copied
  // into a frame's board the first time that frame is opened).
  const split = (rk) => { const [rid, fid = ''] = String(rk).split('~'); return { rid, fid } }
  const room = (tid, rk) => { const { rid, fid } = split(rk), t = typo.one(tid), r = t.rooms.find((x) => x.id === rid); if (!r) throw new Error('Room not found')
    const f = fid ? r.frames.find((x) => x.id === fid) : null; if (fid && !f) throw new Error('Frame not found'); return { t, r, f } }
  const bDir = (tid, sid, rk) => { const { rid, fid } = split(rk); if (![tid, sid, rid].every((x) => ID.test(x)) || (fid && !ID.test(fid))) throw new Error('Bad board'); return path.join(DIR, tid, sid, rid, ...(fid ? [fid] : [])) }
  const key = (tid, sid, rid) => `${tid}/${sid}/${rid}`
  const url = (f) => fileUrl(f) + '?v=' + Math.round(fs.statSync(f).mtimeMs)

  /* ── what fits a board: products by style tag and room, reference photos by style rank and space ── */
  function fits(a, p) { const sc = a.ai?.styles || {}; return (sc[p.primary] || 0) >= 0.55 && (!p.secondary || (sc[p.secondary] || 0) >= 0.3) }
  const fitScore = (a, p) => { const sc = a.ai?.styles || {}; return (sc[p.primary] || 0) + (p.secondary ? 0.5 * (sc[p.secondary] || 0) : 0) }
  function products(tid, sid, rid, { q = '', group = '', all = false } = {}) {
    rid = split(rid).rid; const p = parts(sid), kinds = ROOM_KIND(rid), vm = Object.fromEntries(A.listVendors().map((v) => [v.id, v]))
    return A.scan().filter((a) => !a.aside).filter((a) => all || fits(a, p)).filter((a) => !group || a.category.startsWith(group))
      .filter((a) => all || !(a.ai?.rooms || []).length || (a.ai.rooms || []).some((x) => kinds.includes(x) || (x === 'bedroom' && kinds.includes('bedroom'))))
      .filter((a) => !q || JSON.stringify([a.fields?.name, a.category, a.ai?.keywords, a.ai?.materials]).toLowerCase().includes(q.toLowerCase()))
      .sort((x, y) => fitScore(y, p) - fitScore(x, p)).slice(0, 200)
      .map((a) => { const s = A.summary(a, vm); return { ...s, fit: Math.round(fitScore(a, p) * 100) / 100, transport_inr: a.fields?.transport_charge_inr ?? null } })
  }
  function photos(sid, rid, n = 6) {
    rid = split(rid).rid; const p = parts(sid), pool = (survey.load().styleData?.pool || survey.load().pool || []).filter((x) => !x.off), want = PHOTO_SPACE(rid)
    return pool.map((x) => ({ x, sc: (x.styles?.[p.primary] || 0) * 2 + (p.secondary ? (x.styles?.[p.secondary] || 0) : 0) + (want.includes(x.space) ? (want.indexOf(x.space) === 0 ? 4 : 2) : 0) }))
      .filter((y) => (y.x.styles?.[p.primary] || 0) >= 2 || (p.secondary && (y.x.styles?.[p.primary] || 0) >= 1 && (y.x.styles?.[p.secondary] || 0) >= 2))
      .sort((a, b) => b.sc - a.sc).slice(0, n).map((y) => { const f = survey.imgFile(y.x.img); return f ? { img: y.x.img, file: f, url: url(f), space: y.x.space } : null }).filter(Boolean)
  }
  const palette = (sid, prods) => { const p = parts(sid), seen = new Set(), out = []
    for (const c of prods.flatMap((x) => x.colours || [])) { const k = String(c).toUpperCase(); if (/^#[0-9A-F]{6}$/.test(k) && !seen.has(k) && out.length < 5) { seen.add(k); out.push(k) } }
    return out.length >= 3 ? out : [...(PALETTE[p.primary] || PALETTE.modern).slice(0, 4), ...(p.secondary ? (PALETTE[p.secondary] || []).slice(0, 1) : [(PALETTE[p.primary] || PALETTE.modern)[4]])] }

  /* ── a new board: the best reference photo large on the left, matching products on the right, the palette below ── */
  function compose(tid, sid, rk) {
    const { rid } = split(rk), { t, r, f: fr0 } = room(tid, rk), p = parts(sid), refs = photos(sid, rid, 3), want = WANT[ROOM_KIND(rid)[0]] || WANT.living
    const prods = products(tid, sid, rid), pick = []
    for (const g of want) for (const a of prods.filter((x) => x.category.startsWith(g) && x.thumb)) { if (pick.length >= 8) break; if (!pick.some((y) => y.category === a.category)) { pick.push(a); break } }
    for (const a of prods.filter((x) => x.thumb)) { if (pick.length >= 8) break; if (!pick.includes(a)) pick.push(a) }
    const items = [], id = () => 'i' + Math.random().toString(36).slice(2, 9)
    items.push({ id: id(), type: 'text', x: 40, y: 28, w: 900, h: 60, text: `${t.name} · ${p.s.name} · ${r.name}${fr0 ? ' · ' + fr0.name : ''}`, size: 34 })
    if (refs[0]) items.push({ id: id(), type: 'image', x: 40, y: 100, w: 620, h: 700, src: refs[0].url, file: path.relative(ROOT, refs[0].file).split(path.sep).join('/'), role: 'reference', label: 'Reference: how the final render should feel' })
    refs.slice(1, 3).forEach((x, i) => items.push({ id: id(), type: 'image', x: 40 + i * 315, y: 815, w: 305, h: 170, src: x.url, file: path.relative(ROOT, x.file).split(path.sep).join('/'), role: 'reference' }))
    pick.forEach((a, i) => items.push({ id: id(), type: 'product', assetId: a.id, x: 700 + (i % 4) * 222, y: 110 + Math.floor(i / 4) * 300, w: 210, h: 280, src: a.thumb, label: a.name, vendor: a.vendor, price_inr: a.price_inr, transport_inr: a.transport_inr }))
    palette(sid, prods.slice(0, 12)).forEach((hex, i) => items.push({ id: id(), type: 'colour', x: 700 + i * 120, y: 720, w: 110, h: 110, hex }))
    if (!pick.length) items.push({ id: id(), type: 'text', x: 700, y: 120, w: 840, h: 80, size: 18, text: 'No products in the vendor database fit this style and room yet. Add products to the Library (with style tags), then "Suggest again", or add images by hand.' })
    return { version: 1, typology: tid, style: sid, room: rid, frame: fr0?.id || '', w: BOARD_W, h: BOARD_H, items, createdAt: now(), updatedAt: now(), madeBy: 'engine' }
  }
  const read = (tid, sid, rid) => readJson(path.join(bDir(tid, sid, rid), 'board.json'))
  function get(tid, sid, rk, make = true) { let b = read(tid, sid, rk)
    if (!b && make) { const { rid, fid } = split(rk), roomB = fid ? read(tid, sid, rid) : null
      b = roomB ? { ...roomB, frame: fid, createdAt: now(), updatedAt: now(), madeBy: 'room board' } : compose(tid, sid, rk); ensure(bDir(tid, sid, rk)); writeJson(path.join(bDir(tid, sid, rk), 'board.json'), b) }
    return b }
  const cleanItem = (x) => { const n = (v, d = 0) => Math.max(-2000, Math.min(4000, Number(v) || d)), o = { id: String(x.id || '').slice(0, 20) || 'i' + Math.random().toString(36).slice(2, 9), type: ['image', 'product', 'colour', 'text'].includes(x.type) ? x.type : 'text', x: n(x.x), y: n(x.y), w: Math.max(20, n(x.w, 200)), h: Math.max(20, n(x.h, 200)) }
    ;['file', 'assetId', 'label', 'vendor', 'role', 'text'].forEach((k) => { if (x[k] != null) o[k] = String(x[k]).slice(0, 600) })
    if (x.src && !x.file && !x.assetId && /^https?:\/\//.test(x.src) && !/[?&]k=/.test(x.src)) o.src = String(x.src).slice(0, 600)
    if (x.type === 'colour') o.hex = /^#[0-9a-f]{6}$/i.test(x.hex || '') ? x.hex.toUpperCase() : '#CCCCCC'
    ;['price_inr', 'transport_inr', 'size', 'z'].forEach((k) => { if (x[k] != null && x[k] !== '') o[k] = Number(x[k]) })
    return o }

  /* ── render rounds ── */
  const RDIR = (tid, sid, rid) => path.join(bDir(tid, sid, rid), 'renders')
  const rounds = (tid, sid, rid) => readJson(path.join(bDir(tid, sid, rid), 'rounds.json'), { rounds: [] })
  const roundsView = (tid, sid, rid) => { const d = RDIR(tid, sid, rid), rs = rounds(tid, sid, rid).rounds
    return rs.map((x) => { const f = path.join(d, x.file), m = x.marked && path.join(d, x.marked); return { ...x, image: fs.existsSync(f) ? url(f) : null, markedImage: m && fs.existsSync(m) ? url(m) : null } }) }
  const learnFile = (pid) => path.join(LEARN, pid + '.md')
  const learning = (sid) => { const p = parts(sid); return [p.primary, p.secondary].filter(Boolean).map((x) => { const f = learnFile(x); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter((l) => l.startsWith('- ')).slice(-25).join('\n') : '' }).filter(Boolean).join('\n') || '(nothing learned yet)' }
  const learn = (sid, lines) => { const p = parts(sid); ensure(LEARN); [p.primary].forEach((x) => { const f = learnFile(x); if (!fs.existsSync(f)) fs.writeFileSync(f, `# What the team taught the renders: ${style(x).name}\nEach line: what to do or not to do. The last lines go into every render prompt of this style.\n\n`)
    fs.appendFileSync(f, lines.map((l) => `- ${l}`).join('\n') + '\n') }) }

  // what the render job needs (called by buildJob in server.mjs)
  function renderJob({ tid, sid, rid, frame }) {
    const { t, r, f: kf } = room(tid, rid), p = parts(sid), b = get(tid, sid, rid), d = bDir(tid, sid, rid); ensure(RDIR(tid, sid, rid)); const plain = split(rid).rid
    const fr = kf || r.frames.find((f) => f.id === frame) || r.frames[0], base = typo.styleFile(tid, plain, fr.id, sid) || typo.frameFile(tid, plain, fr.id)
    const R = rounds(tid, sid, rid).rounds, last = R[R.length - 1], n = R.length + 1, imgs = []
    const abs = (it) => it.file ? path.join(ROOT, it.file) : it.assetId ? (() => { const a = A.byId(it.assetId); if (!a) return null; for (const k of ['std', 'images']) { const dd = path.join(a._dir, k); if (fs.existsSync(dd)) { const f = fs.readdirSync(dd).find((x) => IMGX.test(x)); if (f) return path.join(dd, f) } } return null })() : null
    if (base) imgs.push(['base render of this frame (keep this architecture and camera exactly)', base])
    if (last && (last.boxes?.length || last.note) && !last.final) { const lf = path.join(RDIR(tid, sid, rid), last.file), mf = last.marked && path.join(RDIR(tid, sid, rid), last.marked)
      if (fs.existsSync(lf)) imgs.push([`previous render (round ${last.n})`, lf]); if (mf && fs.existsSync(mf)) imgs.push([`previous render with the team's numbered boxes`, mf]) }
    const its = b.items.filter((x) => x.type === 'image' || x.type === 'product'), refs = its.filter((x) => x.role === 'reference'), prods = its.filter((x) => x.type === 'product')
    refs.slice(0, 2).forEach((x) => { const f = abs(x); if (f && fs.existsSync(f)) imgs.push(['reference: how the final render should feel', f]) })
    prods.slice(0, 10).forEach((x) => { const f = abs(x); if (f && fs.existsSync(f)) imgs.push([`product to use: ${x.label || x.assetId}${x.vendor ? ' (' + x.vendor + ')' : ''}`, f]) })
    its.filter((x) => x.role !== 'reference' && x.type === 'image').slice(0, 3).forEach((x) => { const f = abs(x); if (f && fs.existsSync(f)) imgs.push([`mood board image${x.label ? ': ' + x.label : ''}`, f]) })
    const fb = last && !last.final && (last.boxes?.length || last.note) ? [`The team's notes on round ${last.n} (fix these, keep everything else as it was):`, last.note && `- Overall: ${last.note}`, ...(last.boxes || []).map((bx, i) => `- Box ${i + 1} (${Math.round(bx.x * 100)}% from left, ${Math.round(bx.y * 100)}% from top, ${Math.round(bx.w * 100)}% × ${Math.round(bx.h * 100)}%): ${bx.note}`)].filter(Boolean).join('\n') : 'This is the first render of this board.'
    const out = `renders/round-${String(n).padStart(2, '0')}.png`
    return { cwd: d, out, images: imgs, vars: { typology: t.name, room: r.name, frame: fr.name, style: p.s.name, blendNote: p.secondary ? `A BLEND: primarily ${style(p.primary).name} (about 70%), with an essence of ${style(p.secondary).name} (about 30%).` : '',
      palette: b.items.filter((x) => x.type === 'colour').map((x) => x.hex).join(', ') || '(none)', products: prods.map((x) => `- ${x.label || x.assetId}${x.vendor ? ', ' + x.vendor : ''}`).join('\n') || '(none)',
      notes: b.items.filter((x) => x.type === 'text').map((x) => x.text).join('\n'), feedback: fb, learning: learning(sid), output: out,
      language: lang.compile({ primary: p.primary, secondary: p.secondary, roomId: plain, frameName: fr.name, brief: lang.brief(b, p.primary) }),
      baseNote: base ? '' : 'There is NO base render for this frame yet: compose a believable view of this room yourself (camera level at about 1.2 m, a 28–35 mm lens, verticals straight, the room proportions of an Indian premium apartment, with the sea glazing on one side).' }, n }
  }
  // after the render job: record the round
  function afterRender(job) { const [tid, sid, rid] = String(job.ext || '').split('/'); const d = bDir(tid, sid, rid), f = path.join(d, job.output)
    if (!fs.existsSync(f)) throw new Error('The render was not saved')
    const R = rounds(tid, sid, rid); R.rounds.push({ n: R.rounds.length + 1, file: path.basename(f), frame: job.frame || '', jobId: job.id, at: now(), boxes: [], note: '' }); writeJson(path.join(d, 'rounds.json'), R) }

  /* ── routes ── */
  const P = (req) => [req.params.t, req.params.s, req.params.r]
  app.get('/api/moodboards', h(() => {
    const ts = typo.all(), st = styles().filter((x) => !x.hidden && x.role !== 'secondary' && !x.parent).map((x) => ({ id: x.id, name: x.name, blend: !!x.blend, primary: x.primary || x.id, secondary: x.secondary || '' }))
    const made = {}; if (fs.existsSync(DIR)) for (const t of fs.readdirSync(DIR)) { if (t.startsWith('_')) continue; const td = path.join(DIR, t); if (!fs.statSync(td).isDirectory()) continue
      for (const s of fs.readdirSync(td)) { const sd = path.join(td, s); if (!fs.statSync(sd).isDirectory()) continue
        for (const r of fs.readdirSync(sd)) { const rd = path.join(sd, r); if (!fs.statSync(rd).isDirectory()) continue
          const one = (dir, k) => { const bf = path.join(dir, 'board.json'); if (!fs.existsSync(bf)) return; const R = readJson(path.join(dir, 'rounds.json'), { rounds: [] }).rounds; made[k] = { updatedAt: readJson(bf)?.updatedAt, rounds: R.length, final: R.some((x) => x.final) } }
          one(rd, key(t, s, r)); for (const f of fs.readdirSync(rd)) { if (/^(renders|uploads)$/.test(f)) continue; const fd = path.join(rd, f); if (fs.statSync(fd).isDirectory()) one(fd, key(t, s, `${r}~${f}`)) } } } }
    return { typologies: ts.map((t) => ({ id: t.id, name: t.name, rooms: t.rooms.map((r) => ({ id: r.id, name: r.name, frames: r.frames })) })), styles: st, made } }))
  // image links are made fresh on every read (never stored with an access key in them)
  const srcOf = (x) => { if (x.file) { const f = path.join(ROOT, x.file); return fs.existsSync(f) ? url(f) : null } if (x.assetId) { const a = A.byId(x.assetId); return a ? A.summary(a).thumb : null } return x.src || null }
  app.get('/api/moodboards/:t/:s/:r', h((req) => { const [t, s, r] = P(req), b0 = get(t, s, r), b = { ...b0, items: b0.items.map((x) => (x.type === 'image' || x.type === 'product' ? { ...x, src: srcOf(x) } : x)) }, { t: T, r: R } = room(t, r)
    const busy = jobs().filter((j) => j.type === 'render-board' && j.ext === key(t, s, r) && ['queued', 'running'].includes(j.status)).map((j) => ({ id: j.id, status: j.status }))
    const { f: FR } = room(t, r), plain = split(r).rid, fb = FR && (typo.styleFile(t, plain, FR.id, s) || typo.frameFile(t, plain, FR.id))
    return { board: b, frame: FR ? { id: FR.id, name: FR.name, index: R.frames.findIndex((x) => x.id === FR.id) + 1, base: fb ? url(fb) : null } : null, typology: { id: T.id, name: T.name }, room: { id: R.id, name: R.name, frames: R.frames.map((f) => ({ ...f, base: (() => { const x = typo.styleFile(t, plain, f.id, s) || typo.frameFile(t, plain, f.id); return x ? url(x) : null })() })) },
      style: { id: s, name: style(s).name }, rounds: roundsView(t, s, r), busy, learning: learning(s),
      brief: lang.brief(b0, parts(s).primary), options: lang.options(), language: { ...lang.meta(), training: trainingJob() } } }))
  // the render brief of a board: ceiling, light, sea view, notes (saved apart from the canvas items)
  app.put('/api/moodboards/:t/:s/:r/brief', h((req) => { const [t, s, r] = P(req); room(t, r); style(s); const old = get(t, s, r)
    const b = { ...old, brief: { ...(old.brief || {}), ...lang.cleanBrief(req.body || {}) }, updatedAt: now() }; writeJson(path.join(bDir(t, s, r), 'board.json'), b)
    return lang.brief(b, parts(s).primary) }))
  // exactly what the next render of this board will be told (the language parts for its style, room, ceiling, light and view)
  app.get('/api/moodboards/:t/:s/:r/language', h((req) => { const [t, s, r] = P(req), { f: FR } = room(t, r), p = parts(s), b = get(t, s, r)
    return { text: lang.compile({ primary: p.primary, secondary: p.secondary, roomId: split(r).rid, frameName: FR?.name || '', brief: lang.brief(b, p.primary) }) } }))
  app.put('/api/moodboards/:t/:s/:r', h((req) => { const [t, s, r] = P(req); room(t, r); style(s); const old = get(t, s, r)
    const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 120).map(cleanItem)
    const b = { ...old, items, updatedAt: now(), madeBy: 'team' }; writeJson(path.join(bDir(t, s, r), 'board.json'), b); return b }))
  // start again from the engine's suggestion (the old board is kept as board-<time>.json)
  app.post('/api/moodboards/:t/:s/:r/suggest', h((req) => { const [t, s, r] = P(req), d = bDir(t, s, r), f = path.join(d, 'board.json'); ensure(d)
    if (fs.existsSync(f)) fs.copyFileSync(f, path.join(d, `board-${Date.now()}.json`)); const b = compose(t, s, r); writeJson(f, b); return b }))
  app.get('/api/moodboards/:t/:s/:r/products', h((req) => { const [t, s, r] = P(req); return products(t, s, r, { q: req.query.q || '', group: req.query.group || '', all: req.query.all === '1' }) }))
  app.get('/api/moodboards/:t/:s/:r/photos', h((req) => { const [t, s, r] = P(req); return photos(s, r, 24).map((x) => ({ ...x, file: path.relative(ROOT, x.file).split(path.sep).join('/') })) }))
  app.post('/api/moodboards/:t/:s/:r/upload', upload.array('files', 10), h((req) => { const [t, s, r] = P(req); room(t, r); style(s); const d = path.join(bDir(t, s, r), 'uploads'); ensure(d)
    return (req.files || []).filter((f) => IMGX.test(f.originalname) || /^image\//.test(f.mimetype)).map((f) => { const ext = (path.extname(f.originalname).toLowerCase().match(IMGX) || ['.jpg'])[0], name = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext}`
      fs.writeFileSync(path.join(d, name), f.buffer); const fp = path.join(d, name); return { src: url(fp), file: path.relative(ROOT, fp).split(path.sep).join('/') } }) }))
  app.post('/api/moodboards/:t/:s/:r/render', h((req) => { const [t, s, r] = P(req); room(t, r); style(s)
    if (jobs().some((j) => j.type === 'render-board' && j.ext === key(t, s, r) && ['queued', 'running'].includes(j.status))) throw new Error('A render of this board is already on its way')
    return queue('render-board', { ext: key(t, s, r), frame: String(req.body?.frame || '') }) }))
  // the team's notes on a round: boxes (0–1 of the image) with a note each, an overall note, and the marked image (PNG data URL drawn in the browser)
  app.post('/api/moodboards/:t/:s/:r/rounds/:n/feedback', h((req) => { const [t, s, r] = P(req), d = bDir(t, s, r), R = rounds(t, s, r), x = R.rounds.find((y) => y.n === Number(req.params.n)); if (!x) throw new Error('Round not found')
    x.boxes = (req.body?.boxes || []).slice(0, 20).map((b) => ({ x: +b.x || 0, y: +b.y || 0, w: +b.w || 0, h: +b.h || 0, note: String(b.note || '').slice(0, 400) })).filter((b) => b.note.trim())
    x.note = String(req.body?.note || '').slice(0, 1000); x.feedbackAt = now()
    const m = String(req.body?.marked || '').match(/^data:image\/png;base64,(.+)$/); if (m) { x.marked = x.file.replace('.png', '-marked.png'); fs.writeFileSync(path.join(RDIR(t, s, r), x.marked), Buffer.from(m[1], 'base64')) }
    writeJson(path.join(d, 'rounds.json'), R)
    const { r: RR } = room(t, r); learn(s, [x.note && `Don't (${RR.name}, round ${x.n}): ${x.note}`, ...x.boxes.map((b) => `Don't (${RR.name}): ${b.note}`)].filter(Boolean))
    return { ok: true, round: x } }))
  app.post('/api/moodboards/:t/:s/:r/rounds/:n/final', h((req) => { const [t, s, r] = P(req), d = bDir(t, s, r), R = rounds(t, s, r), x = R.rounds.find((y) => y.n === Number(req.params.n)); if (!x) throw new Error('Round not found')
    R.rounds.forEach((y) => { y.final = y.n === x.n }); writeJson(path.join(d, 'rounds.json'), R)
    const b = get(t, s, r), { r: RR } = room(t, r), why = String(req.body?.why || '').trim()
    learn(s, [`Do (${RR.name}, approved round ${x.n}): ${why || 'the team approved this render'}; palette ${b.items.filter((i) => i.type === 'colour').map((i) => i.hex).join(' ')}; pieces: ${b.items.filter((i) => i.type === 'product').map((i) => i.label).slice(0, 6).join(', ')}`])
    return { ok: true } }))
  app.get('/api/moodboards-learning/:style', h((req) => { const f = learnFile(parts(req.params.style).primary); return { text: fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '' } }))
  // "Train again": Codex re-reads every reference photo and rewrites the render language (the old files go to _history/)
  function trainingJob() { const j = jobs().find((x) => x.type === 'render-language' && ['queued', 'running'].includes(x.status)); return j ? { id: j.id, status: j.status } : null }
  app.get('/api/render-language', h(() => ({ ...lang.meta(), options: lang.options(), training: trainingJob() })))
  app.post('/api/render-language/train', h(() => { const busy = trainingJob(); if (busy) return { ...busy, already: true }
    const kept = lang.archive(); const j = queue('render-language', {}); return { id: j.id, status: j.status, kept } }))
  return { renderJob, afterRender, get, compose, products, photos, DIR, lang }
}
