// Mood boards (23 Nov): every typology × style (primary or combination) × room has one board, made by the engine the
// first time it is opened (reference photo, products whose style tags fit, palette) and then edited here by hand:
// move and resize anything, add products, photos, colours and notes. "Render" sends the board to Codex (image
// generation); each round can be marked up with numbered boxes and notes and rendered again, until a round is approved.
// What the team says is kept per style (Moodboards/_learning) and goes into every later render of that style.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Page, Card, Button, Seg, Input, Textarea, Select, Badge, Modal, useLoad, useNotify, cx, dt } from '../components/ui.jsx'
import { api, small } from '../api.js'

const W = 1600, H = 1000
const money = (n) => (n == null || n === '' ? '' : '₹' + Number(n).toLocaleString('en-IN'))
const nid = () => 'i' + Math.random().toString(36).slice(2, 9)

export function MoodBoards() {
  const M = useLoad('/api/moodboards'), nav = useNavigate()
  const [tid, setTid] = useState(() => localStorage.getItem('de.mb.t') || ''), [sid, setSid] = useState(() => localStorage.getItem('de.mb.s') || '')
  const ts = M.data?.typologies || [], ss = M.data?.styles || [], made = M.data?.made || {}
  const t = ts.find((x) => x.id === tid) || ts[0], s = ss.find((x) => x.id === sid) || ss.find((x) => x.blend) || ss[0]
  useEffect(() => { if (t) localStorage.setItem('de.mb.t', t.id); if (s) localStorage.setItem('de.mb.s', s.id) }, [t, s])
  const prim = ss.filter((x) => !x.blend)
  return <Page title="Mood boards" subtitle="One board for every residence, style and room. Open a room: the engine makes its board from the reference photos and the vendor products tagged with that style; then edit it, and render it with Codex.">
    {M.error && <Card><p className="bad">{M.error}</p></Card>}
    {t && s && <>
      <Card title="Residence"><Seg options={ts.map((x) => ({ value: x.id, label: x.name }))} value={t.id} onChange={setTid} /></Card>
      <Card title="Style">
        {prim.map((p) => <div key={p.id} className="mb-style-row"><span className="small muted" style={{ minWidth: 150 }}>{p.name}</span>
          <div className="sv-pts-row">{ss.filter((x) => x.primary === p.id && (x.blend || Object.keys(made).some((k) => k.split('/')[1] === x.id))).map((x) => <button key={x.id} className={cx('sv-chip', x.id === s.id && 'on')} onClick={() => setSid(x.id)}>{x.blend ? x.name : `${x.name} (pure)`}</button>)}</div></div>)}
      </Card>
      <Card title={`${t.name} · ${s.name}: ${t.rooms.length} rooms`}>
        <div className="mb-rooms">{t.rooms.map((r) => { const m = made[`${t.id}/${s.id}/${r.id}`]
          return <button key={r.id} className={cx('mb-room', m && 'made', m?.final && 'final')} onClick={() => nav(`/moodboards/${t.id}/${s.id}/${r.id}`)}>
            <b>{r.name}</b><span className="small muted">{m ? (m.final ? 'Render approved' : m.rounds ? `${m.rounds} render round${m.rounds > 1 ? 's' : ''}` : 'Board made') : 'Not made yet: opens a new board'}</span></button> })}</div>
      </Card></>}
  </Page>
}

// the board (1 Dec): a node editor. A Scene node (the frame and its render brief) with Reference, Asset, Note and Colour
// nodes wired into it; only what is connected goes into the render. Render feeds the Final render node, whose image can be
// marked up below (boxes → note or a product chosen from the library, e.g. any light fixture).
const SCENE_W = 300, NODE_W = { product: 200, image: 220, text: 240, colour: 140 }
const nodeW = (it) => NODE_W[it.type] || 200
const kindOf = (it) => (it.type === 'product' ? 'asset' : it.type === 'image' ? (it.role === 'reference' ? 'reference' : 'image') : it.type === 'text' ? 'note' : 'colour')
const LABEL = { asset: 'Asset', reference: 'Reference', image: 'Image', note: 'Note', colour: 'Colour' }
const kindName = (it) => (it.kind || (it.category || '').split('/').slice(-1)[0] || '').replace(/-/g, ' ')
const asItem = (a) => ({ type: 'product', assetId: a.id || a.assetId, src: a.thumb, label: a.name, vendor: a.vendor, price_inr: a.price_inr ?? null, transport_inr: a.transport_inr ?? null, category: a.category || '', kind: a.kind || (a.categoryNames || []).slice(-1)[0] || '', w: 210, h: 280 })
const listen = (mv, up) => { const u = (ev) => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', u); up && up(ev) }; window.addEventListener('pointermove', mv); window.addEventListener('pointerup', u) }
const curve = (a, b) => { const d = Math.max(60, Math.abs(b.x - a.x) / 2); return `M${a.x},${a.y} C${a.x + d},${a.y} ${b.x - d},${b.y} ${b.x},${b.y}` }
// tidy: references on the left, assets in a grid of three, notes and colours under them, the Scene on the right
function tidy(items) {
  const isRef = (x) => ['reference', 'image'].includes(kindOf(x)), na = items.filter((x) => kindOf(x) === 'asset').length, top = 40 + Math.ceil(na / 3) * 290 + 20
  let r = 0, p = 0, o = 0
  const out = items.map((it) => { if (isRef(it)) return { ...it, x: 40, y: 40 + 300 * r++ }
    if (kindOf(it) === 'asset') { const c = p % 3, row = Math.floor(p++ / 3); return { ...it, x: 300 + c * 230, y: 40 + row * 290 } }
    const c = o % 4, row = Math.floor(o++ / 4); return { ...it, x: 300 + c * 180, y: top + row * 170 } })
  return { items: out, scene: { x: 1060, y: 120 } }
}

export function MoodBoard() {
  const { t, s, r } = useParams(), base = `/api/moodboards/${t}/${s}/${r}`, notify = useNotify()
  const B = useLoad(base), [items, setItems] = useState(null), [links, setLinksRaw] = useState([]), [scene, setSceneRaw] = useState({ x: 1060, y: 120 })
  const [dirty, setDirty] = useState(false), [sel, setSel] = useState(null), [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('products'), [frame, setFrame] = useState(''), [view, setView] = useState({ x: 0, y: 0, k: 0.6 }), [swap, setSwap] = useState(null)
  const Ph = useLoad(`${base}/photos`), hook = useRef({}), fileIn = useRef(), swapIn = useRef()
  const live = (B.data?.busy || []).length > 0
  useEffect(() => { if (!B.data || (items !== null && dirty)) return; const b = B.data.board, xs = b.items || []
    setItems(xs); setLinksRaw(Array.isArray(b.links) ? b.links : xs.map((x) => x.id))
    setSceneRaw(b.scene || { x: Math.max(300, ...xs.map((x) => (x.x || 0) + nodeW(x))) + 100, y: 120 }) }, [B.data]) // eslint-disable-line
  useEffect(() => { if (!live) return; const x = setInterval(() => B.reload(), 8000); return () => clearInterval(x) }, [live]) // eslint-disable-line
  // save a moment after the last change: the nodes, the wires and where the Scene sits
  useEffect(() => { if (!dirty || !items) return; const x = setTimeout(async () => { try { await api.put(base, { items, links, scene }); setDirty(false) } catch (e) { notify(e.message, 'bad') } }, 900); return () => clearTimeout(x) }, [items, links, scene, dirty]) // eslint-disable-line
  const change = (fn) => { setItems((xs) => fn(xs)); setDirty(true) }
  const setLinks = (fn) => { setLinksRaw(fn); setDirty(true) }
  const setScene = (v) => { setSceneRaw(v); setDirty(true) }
  const add = (it, at) => { const c = at || hook.current.center?.() || { x: 640, y: 260 }, n = (items || []).length % 6
    const x = { id: nid(), x: Math.round(c.x - 100 + n * 24), y: Math.round(c.y - 120 + n * 24), w: 240, h: 280, ...it }
    change((xs) => [...xs, x]); setLinks((ls) => [...ls, x.id]); setSel(x.id); return x }
  const remove = (id) => { change((xs) => xs.filter((x) => x.id !== id)); setLinks((ls) => ls.filter((x) => x !== id)); setSel((v) => (v === id ? null : v)) }
  const replace = (id, patch) => change((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch, id: x.id, x: x.x, y: x.y } : x)))
  const run = async (fn, ok) => { setBusy(true); try { const r = await fn(); if (ok) notify(ok(r)); B.reload() } catch (e) { notify(e.message, 'bad') } setBusy(false) }
  // Delete / Backspace removes the selected node (not while typing)
  useEffect(() => { const f = (e) => { if (!sel || !['Delete', 'Backspace'].includes(e.key)) return; const tg = e.target?.tagName; if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tg) || e.target?.isContentEditable) return; e.preventDefault(); remove(sel) }
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [sel]) // eslint-disable-line
  if (B.error) return <Page title="Mood board" back={`/typology/${t}/${s}`}><Card><p className="bad">{B.error}</p></Card></Page>
  if (!B.data || !items) return <Page title="Mood board" back={`/typology/${t}/${s}`}><Card><p className="muted">Opening the board (the first time, the engine makes it)…</p></Card></Page>
  const D = B.data, cur = items.find((x) => x.id === sel), on = new Set(links)
  const total = items.filter((x) => x.type === 'product' && on.has(x.id)).reduce((n, x) => n + (Number(x.price_inr) || 0) + (Number(x.transport_inr) || 0), 0)
  const rounds = D.rounds || [], latest = rounds[rounds.length - 1]
  const render = async () => { if (dirty) { await api.put(base, { items, links, scene }); setDirty(false) } return api.post(`${base}/render`, { frame: D.frame?.id || frame }) }
  const onRender = () => run(render, () => 'Codex is rendering this frame from the connected nodes. The render appears in the Final render node when it is done.')
  const openRender = () => document.getElementById(`mb-round-${latest?.n}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const addProducts = (ps) => ps.filter((p) => !items.some((x) => x.assetId === p.assetId)).forEach((p, i) => { const c = hook.current.center?.() || { x: 640, y: 260 }; add(asItem(p), { x: c.x + i * 40, y: c.y + i * 40 }) })
  return <Page title={`${D.room.name}${D.frame ? ` · Frame ${D.frame.index}` : ''} · ${D.style.name}`} subtitle={`${D.typology.name}${D.frame ? ` · ${D.frame.name}` : ''}. Wire references and assets into the Scene; only connected nodes go into the render. Saved as you go.`} back={`/typology/${t}/${s}`}
    actions={<><span className="small muted">{dirty ? 'Saving…' : 'Saved'}</span>
      <Button size="sm" disabled={busy} onClick={() => { if (confirm('Start again from the engine\'s suggestion? The current board is kept as a copy in its folder.')) run(async () => { const b = await api.post(`${base}/suggest`); setItems(b.items); setLinksRaw(b.links || b.items.map((x) => x.id)); if (b.scene) setSceneRaw(b.scene); setDirty(false) }, () => 'New suggestion made') }}>Suggest again</Button></>}>
    <div className="mb-wrap">
      <div className="mb-left">
        <Card pad={false}><NodeCanvas {...{ items, links, setLinks, scene, setScene, sel, setSel, change, remove, view, setView, hook, D, busy: busy || live, onRender, latest, openRender }}
          tidy={() => { const r = tidy(items); change(() => r.items); setScene(r.scene); setTimeout(() => hook.current.fit?.(), 30) }} /></Card>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <Button size="sm" onClick={() => add({ type: 'text', text: 'Note', w: 360, h: 60, size: 22 })}>+ Note</Button>
          <Button size="sm" onClick={() => add({ type: 'colour', hex: '#B08A62', w: 110, h: 110 })}>+ Colour</Button>
          <Button size="sm" onClick={() => fileIn.current?.click()}>+ Upload reference</Button>
          <input ref={fileIn} type="file" accept="image/*" multiple hidden onChange={(e) => run(async () => { const up = await api.upload(`${base}/upload`, e.target.files); const c = hook.current.center?.() || { x: 640, y: 260 }; up.forEach((u, i) => add({ type: 'image', src: u.src, file: u.file, role: 'reference', w: 300, h: 300 }, { x: c.x + i * 30, y: c.y + i * 30 })); e.target.value = '' }, () => 'Image added and connected')} />
          {total > 0 && <span className="small muted" style={{ marginLeft: 'auto' }}>Connected products: {money(total)} incl. transport where known</span>}
        </div>
      </div>
      <div className="mb-right">
        {cur ? <Card title={`Selected · ${LABEL[kindOf(cur)]}${cur.type === 'product' && kindName(cur) ? ' · ' + kindName(cur) : ''}`} actions={<Button size="sm" variant="ghost" onClick={() => setSel(null)}>Done</Button>}>
          {cur.type === 'text' && <Textarea rows={3} value={cur.text || ''} onChange={(e) => replace(cur.id, { text: e.target.value })} />}
          {cur.type === 'colour' && <div className="row" style={{ gap: 8 }}><input type="color" value={cur.hex} onChange={(e) => replace(cur.id, { hex: e.target.value.toUpperCase() })} /><Input value={cur.hex} onChange={(e) => replace(cur.id, { hex: e.target.value })} /></div>}
          {(cur.type === 'product' || cur.type === 'image') && <><p className="small" style={{ margin: '0 0 6px' }}><b>{cur.label || (cur.role === 'reference' ? 'Reference photo' : 'Image')}</b>{cur.vendor ? ` · ${cur.vendor}` : ''}</p>
            {cur.type === 'product' && <p className="small muted" style={{ margin: 0 }}>{money(cur.price_inr)}{cur.transport_inr != null ? ` + transport ${money(cur.transport_inr)}` : ''}</p>}
            {cur.type === 'image' && <label className="small" style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={cur.role === 'reference'} onChange={(e) => replace(cur.id, { role: e.target.checked ? 'reference' : '' })} /> This is how the final render should feel (reference)</label>}</>}
          <label className="small" style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={on.has(cur.id)} onChange={(e) => setLinks((ls) => (e.target.checked ? [...ls, cur.id] : ls.filter((x) => x !== cur.id)))} /> Connected to the Scene (goes into the render)</label>
          <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            {cur.type === 'product' && <Button size="sm" variant="primary" onClick={() => setSwap({ id: cur.id, kind: 'product' })}>Replace with another product…</Button>}
            {cur.type === 'image' && <Button size="sm" variant="primary" onClick={() => setSwap({ id: cur.id, kind: 'photo' })}>Replace photo…</Button>}
            <Button size="sm" variant="ghost" onClick={() => remove(cur.id)}>Delete</Button></div>
        </Card> : null}
        <Card title="Add a node" actions={<Seg options={[{ value: 'products', label: 'Assets' }, { value: 'photos', label: 'References' }]} value={tab} onChange={setTab} />}>
          {tab === 'products' && <ProductPicker base={base} styleName={D.style.name} onPick={(a) => add(asItem(a))} />}
          {tab === 'photos' && <PhotoGrid photos={Ph.data} onPick={(p) => add({ type: 'image', src: p.url, file: p.file, role: 'reference', w: 420, h: 480 })} />}
        </Card>
      </div>
    </div>
    <Modal open={!!swap} wide onClose={() => setSwap(null)} title={swap?.kind === 'photo' ? 'Replace the photo' : 'Replace with another product'}>
      {swap?.kind === 'product' && <ProductPicker base={base} styleName={D.style.name} like={items.find((x) => x.id === swap.id)?.assetId} onPick={(a) => { replace(swap.id, asItem(a)); setSwap(null); notify('Replaced: ' + a.name) }} />}
      {swap?.kind === 'photo' && <><Button size="sm" onClick={() => swapIn.current?.click()}>Upload a photo instead…</Button>
        <input ref={swapIn} type="file" accept="image/*" hidden onChange={(e) => { const id = swap.id; run(async () => { const up = await api.upload(`${base}/upload`, e.target.files); if (up[0]) replace(id, { src: up[0].src, file: up[0].file }); setSwap(null); e.target.value = '' }, () => 'Photo replaced') }} />
        <PhotoGrid photos={Ph.data} onPick={(p) => { replace(swap.id, { src: p.url, file: p.file }); setSwap(null) }} /></>}
    </Modal>
    <RenderBrief D={D} base={base} reload={B.reload} />
    <Rounds D={D} base={base} busy={busy || live} run={run} frame={frame} setFrame={setFrame} render={render} addProducts={addProducts} />
  </Page>
}

const PhotoGrid = ({ photos, onPick }) => <div className="mb-pick">{(photos || []).map((p) => <button key={p.img} className="mb-prod" onClick={() => onPick(p)}><img src={small(p.url)} alt="" loading="lazy" decoding="async" /><span className="small muted">{p.img} · {p.space}</span></button>)}
  {photos && !photos.length && <p className="small muted">No team photo has this style first yet.</p>}</div>

// the library by its folders (Furniture, Lighting, Fabrics…): pick a group, narrow it, search; "Same kind" for Replace
function ProductPicker({ base, like, styleName, onPick, allFirst = false, start = '' }) {
  const G = useLoad(`${base}/groups`), [g, setG] = useState(start), [q, setQ] = useState(''), [all, setAll] = useState(allFirst), [same, setSame] = useState(!!like)
  const P = useLoad(`${base}/products?q=${encodeURIComponent(q)}${all ? '&all=1' : ''}${same && like ? '&like=' + encodeURIComponent(like) : g ? '&group=' + encodeURIComponent(g) : ''}`)
  const gs = G.data || [], top = gs.filter((x) => x.depth === 0), curTop = g.split('/')[0], subs = gs.filter((x) => x.depth >= 1 && x.id.startsWith(curTop + '/')), n = (x) => (all ? x.all : x.fit)
  return <div className="pp">
    <div className="sv-pts-row" style={{ marginBottom: 6 }}>
      {like && <button className={cx('sv-chip', same && 'on')} onClick={() => setSame(true)}>Same kind</button>}
      <button className={cx('sv-chip', !same && !g && 'on')} onClick={() => { setSame(false); setG('') }}>Everything</button>
      {top.map((x) => <button key={x.id} className={cx('sv-chip', !same && curTop === x.id && 'on')} onClick={() => { setSame(false); setG(x.id) }}>{x.name}<b>{n(x)}</b></button>)}</div>
    {!same && curTop && subs.length > 0 && <Select value={g} onChange={(e) => setG(e.target.value)} options={[{ value: curTop, label: `All of ${top.find((x) => x.id === curTop)?.name || curTop}` }, ...subs.map((x) => ({ value: x.id, label: `${'— '.repeat(x.depth - 1)}${x.name} (${n(x)})` }))]} />}
    <Input placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginTop: 6 }} />
    <label className="small" style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show all, not only the ones tagged for {styleName}</label>
    <div className="mb-pick">{(P.data || []).map((a) => <button key={a.id} className="mb-prod" title={`${a.name} · ${a.vendor}`} onClick={() => onPick(a)}>
      {a.thumb ? <img src={a.thumb} alt="" loading="lazy" /> : <span className="small muted">No photo</span>}<span className="small">{a.name}</span><span className="small muted">{(a.categoryNames || []).slice(-1)[0]} · {a.vendor}{a.price_inr ? ' · ' + money(a.price_inr) : ''}</span></button>)}
      {P.error && <p className="small bad">{P.error}</p>}
      {P.data && !P.data.length && <p className="small muted">{all ? 'Nothing in the library here yet.' : `Nothing here is tagged for ${styleName}: tick "Show all".`}</p>}</div>
  </div>
}

function NodeCanvas({ items, links, setLinks, scene, setScene, sel, setSel, change, remove, view, setView, hook, D, busy, onRender, latest, openRender, tidy }) {
  const box = useRef(), [wire, setWire] = useState(null), [hot, setHot] = useState(false), k = view.k, on = new Set(links)
  const RX = scene.x + SCENE_W + 90
  const fit = () => { const el = box.current; if (!el) return; const xs = [...items.map((x) => [x.x, x.y, x.x + nodeW(x), x.y + 300]), [scene.x, scene.y, RX + 280, scene.y + 380]]
    const x0 = Math.min(...xs.map((a) => a[0])), y0 = Math.min(...xs.map((a) => a[1])), x1 = Math.max(...xs.map((a) => a[2])), y1 = Math.max(...xs.map((a) => a[3]))
    const w = el.clientWidth, h = el.clientHeight, nk = Math.min(1.2, Math.max(0.15, Math.min(w / (x1 - x0 + 80), h / (y1 - y0 + 80))))
    setView({ k: nk, x: (w - (x1 - x0) * nk) / 2 - x0 * nk, y: (h - (y1 - y0) * nk) / 2 - y0 * nk }) }
  const zoom = (f) => { const el = box.current, cx0 = el.clientWidth / 2, cy0 = el.clientHeight / 2; setView((v) => { const nk = Math.min(2.5, Math.max(0.15, v.k * f)); return { k: nk, x: cx0 - (cx0 - v.x) * nk / v.k, y: cy0 - (cy0 - v.y) * nk / v.k } }) }
  hook.current.fit = fit
  hook.current.center = () => { const el = box.current; return el ? { x: (el.clientWidth / 2 - view.x) / k, y: (el.clientHeight / 2 - view.y) / k } : { x: 640, y: 260 } }
  useEffect(() => { fit() }, []) // eslint-disable-line
  // scroll zooms at the pointer
  useEffect(() => { const el = box.current; if (!el) return
    const f = (e) => { e.preventDefault(); const r = el.getBoundingClientRect(), cx0 = e.clientX - r.left, cy0 = e.clientY - r.top
      setView((v) => { const nk = Math.min(2.5, Math.max(0.15, v.k * Math.exp(-e.deltaY * 0.0015))); return { k: nk, x: cx0 - (cx0 - v.x) * nk / v.k, y: cy0 - (cy0 - v.y) * nk / v.k } }) }
    el.addEventListener('wheel', f, { passive: false }); return () => el.removeEventListener('wheel', f) }, [setView])
  const pan = (e) => { if (e.button !== 0) return; setSel(null); const sx = e.clientX, sy = e.clientY, o = { ...view }; listen((ev) => setView({ ...o, x: o.x + ev.clientX - sx, y: o.y + ev.clientY - sy })) }
  const grab = (e, from, set) => { if (e.button !== 0) return; e.stopPropagation(); const sx = e.clientX, sy = e.clientY; let moved = false
    listen((ev) => { const dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k; if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return; moved = true; set(Math.round(from.x + dx), Math.round(from.y + dy)) }) }
  const moveNode = (e, it) => { setSel(it.id); grab(e, it, (x, y) => change((xs) => xs.map((n) => (n.id === it.id ? { ...n, x, y } : n)))) }
  const world = (ev) => { const r = box.current.getBoundingClientRect(); return { x: (ev.clientX - r.left - view.x) / k, y: (ev.clientY - r.top - view.y) / k } }
  const overScene = (ev) => !!document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.nd-scene')
  const startWire = (e, it) => { e.stopPropagation(); e.preventDefault(); const from = { x: it.x + nodeW(it), y: it.y + 17 }
    setWire({ from, to: from }); listen((ev) => { setWire({ from, to: world(ev) }); setHot(overScene(ev)) }, (ev) => { setWire(null); setHot(false); if (overScene(ev)) setLinks((ls) => (ls.includes(it.id) ? ls : [...ls, it.id])) }) }
  const sceneIn = { x: scene.x, y: scene.y + 17 }, stop = (e) => e.stopPropagation()
  const cnt = (f) => items.filter((x) => on.has(x.id) && f(x)).length
  const br = D.brief || {}, o = D.options || {}, ceil = (o.ceilings || []).find((c) => c.id === br.ceiling), lt = (o.lights || []).find((c) => c.id === br.light)
  return <div ref={box} className="nd-canvas" onPointerDown={pan}>
    <div className="nd-world" style={{ transform: `translate(${view.x}px,${view.y}px) scale(${k})` }}>
      <svg className="nd-wires" width="1" height="1">
        {items.filter((x) => on.has(x.id)).map((x) => { const d = curve({ x: x.x + nodeW(x), y: x.y + 17 }, sceneIn)
          return <g key={x.id}><path d={d} className={cx('nd-wire', 'w-' + kindOf(x), sel === x.id && 'sel')} /><path d={d} className="nd-hit" onPointerDown={stop} onClick={() => setLinks((ls) => ls.filter((y) => y !== x.id))}><title>Click to disconnect</title></path></g> })}
        <path d={curve({ x: scene.x + SCENE_W, y: scene.y + 17 }, { x: RX, y: scene.y + 17 })} className="nd-wire w-out" />
        {wire && <path d={curve(wire.from, wire.to)} className="nd-wire drawing" />}
      </svg>
      {items.map((it) => { const kd = kindOf(it), c = on.has(it.id)
        return <div key={it.id} className={cx('nd', 'nd-' + kd, sel === it.id && 'sel', !c && 'off')} style={{ left: it.x, top: it.y, width: nodeW(it) }} onPointerDown={(e) => moveNode(e, it)}>
          <div className="nd-h"><span>{LABEL[kd]}{kd === 'asset' && kindName(it) ? ' · ' + kindName(it) : ''}</span><button className="nd-x" title="Delete this node" onPointerDown={stop} onClick={() => remove(it.id)}>×</button></div>
          <div className="nd-b">
            {it.type === 'colour' && <div className="nd-sw" style={{ background: it.hex }}><span>{it.hex}</span></div>}
            {it.type === 'text' && <div className="nd-t">{it.text}</div>}
            {(it.type === 'image' || it.type === 'product') && (it.src ? <img src={small(it.src)} alt="" draggable={false} loading="lazy" /> : <div className="small muted nd-empty">Image missing</div>)}
            {it.type === 'product' && <div className="nd-cap"><b>{it.label}</b><span>{it.vendor}{it.price_inr ? ' · ' + money(it.price_inr) : ''}</span></div>}
          </div>
          <button className={cx('nd-pill', c && 'on')} onPointerDown={stop} onClick={() => setLinks((ls) => (c ? ls.filter((y) => y !== it.id) : [...ls, it.id]))}>{c ? 'Connected' : 'Not connected'}</button>
          <span className={cx('nd-port', 'out', c && 'on')} title="Drag onto the Scene to connect" onPointerDown={(e) => startWire(e, it)} />
        </div> })}
      <div className={cx('nd', 'nd-scene', hot && 'hot')} style={{ left: scene.x, top: scene.y, width: SCENE_W }} onPointerDown={(e) => { setSel(null); grab(e, scene, (x, y) => setScene({ x, y })) }}>
        <span className="nd-port in on" />
        <div className="nd-h"><span>Scene · {D.room.name}{D.frame ? ` · frame ${D.frame.index}` : ''}</span></div>
        <div className="nd-b">
          {D.frame?.base ? <img src={small(D.frame.base)} alt="" draggable={false} /> : <div className="small muted nd-empty">{D.frame ? 'No base render for this frame yet' : 'Choose the frame under Renders'}</div>}
          <div className="nd-meta">{cnt((x) => ['reference', 'image'].includes(kindOf(x)))} references · {cnt((x) => x.type === 'product')} assets · {cnt((x) => ['note', 'colour'].includes(kindOf(x)))} notes/colours connected</div>
          <div className="nd-meta">{ceil?.name || 'Ceiling: style default'} · {lt?.name || br.light || ''}{br.sea ? ' · towards the sea' : ''}</div>
          <Button size="sm" variant="primary" disabled={busy} onPointerDown={stop} onClick={onRender}>{busy ? 'Rendering…' : latest ? 'Render again' : 'Render'}</Button>
        </div>
        <span className="nd-port out on" />
      </div>
      <div className="nd nd-render" style={{ left: RX, top: scene.y, width: 280 }} onPointerDown={stop}>
        <span className="nd-port in on" />
        <div className="nd-h"><span>Final render{latest ? ` · round ${latest.n}${latest.final ? ' · approved' : ''}` : ''}</span></div>
        <div className="nd-b">{latest?.image ? <img src={small(latest.image)} alt="" draggable={false} style={{ cursor: 'pointer' }} onClick={openRender} /> : <div className="small muted nd-empty">{busy ? 'Codex is rendering…' : 'Press Render on the Scene'}</div>}
          {latest?.image && !latest.final && <Button size="sm" onClick={openRender}>Mark up and change elements</Button>}</div>
      </div>
    </div>
    <div className="nd-tools" onPointerDown={stop}>
      <button onClick={() => zoom(1 / 1.25)} title="Zoom out">−</button><button onClick={() => setView((v) => ({ ...v, k: 1 }))} title="Back to 100%">{Math.round(k * 100)}%</button><button onClick={() => zoom(1.25)} title="Zoom in">+</button>
      <button onClick={fit}>Fit</button><button onClick={tidy} title="Arrange the nodes">Tidy up</button></div>
    <div className="nd-hint">Scroll to zoom · drag the background to pan · drag a node's ● onto the Scene to connect · click a wire to disconnect · Delete removes the selected node</div>
  </div>
}

function Rounds({ D, base, busy, run, frame, setFrame, render, addProducts }) {
  const rounds = [...(D.rounds || [])].reverse(), [learnOpen, setLearnOpen] = useState(false)
  return <Card title={`Renders${D.frame ? ` of frame ${D.frame.index}` : ''} · ${(D.rounds || []).length} round${(D.rounds || []).length === 1 ? '' : 's'}`} actions={<>
    {!D.frame && <Select value={frame} onChange={(e) => setFrame(e.target.value)} options={D.room.frames.map((f) => ({ value: f.id, label: `${f.name}${f.base ? '' : ' (no base render yet)'}` }))} />}
    <Button variant="primary" size="sm" disabled={busy} onClick={() => run(render, () => 'Codex is rendering this frame from the connected nodes. The render appears here when it is done.')}>{busy ? 'Rendering…' : (D.rounds || []).length ? 'Render again' : 'Render'}</Button></>}>
    {D.frame && <div className="row" style={{ gap: 12, alignItems: 'flex-start', marginBottom: 10 }}>{D.frame.base ? <img src={small(D.frame.base)} loading="lazy" decoding="async" alt="" style={{ width: 220, borderRadius: 6 }} /> : null}
      <p className="small muted" style={{ margin: 0 }}>{D.frame.base ? `The base render of frame ${D.frame.index} (${D.frame.name}): the render keeps its walls, openings and camera.` : `Frame ${D.frame.index} (${D.frame.name}) has no base render yet: add one in the typology's Template, or Codex composes the view itself.`}</p></div>}
    {busy && <p className="small muted" style={{ marginTop: 0 }}>Codex is rendering (a few minutes). This page refreshes itself.</p>}
    {!rounds.length && !busy && <p className="small muted" style={{ margin: 0 }}>No render yet. Wire the references and assets you want into the Scene node, then Render. Codex keeps the architecture of the typology's base render for the chosen view and uses only the connected nodes.</p>}
    {rounds.map((x) => <Round key={x.n} x={x} base={base} run={run} busy={busy} D={D} addProducts={addProducts} />)}
    <a className="small" style={{ cursor: 'pointer' }} onClick={() => setLearnOpen(!learnOpen)}>{learnOpen ? 'Hide' : 'Show'} what the renders of this style have learned from the team</a>
    {learnOpen && <pre className="rf-notes">{D.learning}</pre>}
  </Card>
}

// one render round: draw boxes on it; for each box say what to do, or choose the product to put there (any chair, any light fixture…)
function Round({ x, base, run, busy, D, addProducts }) {
  const [boxes, setBoxes] = useState(x.boxes || []), [note, setNote] = useState(x.note || ''), [draw, setDraw] = useState(null), [pick, setPick] = useState(null), [toBoard, setToBoard] = useState(true), img = useRef(), wrap = useRef()
  const pos = (e) => { const r = wrap.current.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) } }
  const down = (e) => { if (x.final) return; e.preventDefault(); const p = pos(e); setDraw({ x0: p.x, y0: p.y, x: p.x, y: p.y, w: 0, h: 0 }) }
  const move = (e) => { if (!draw) return; const p = pos(e); setDraw({ ...draw, x: Math.min(draw.x0, p.x), y: Math.min(draw.y0, p.y), w: Math.abs(p.x - draw.x0), h: Math.abs(p.y - draw.y0) }) }
  const up = () => { if (draw && draw.w > 0.02 && draw.h > 0.02) setBoxes([...boxes, { x: draw.x, y: draw.y, w: draw.w, h: draw.h, note: '', product: null }]); setDraw(null) }
  const setBox = (i, patch) => setBoxes(boxes.map((y, j) => (j === i ? { ...y, ...patch } : y)))
  // the round with the boxes drawn on it, for Codex (skipped when the browser cannot read the image)
  const marked = () => { try { const im = img.current, c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0)
    g.lineWidth = Math.max(4, c.width / 300); g.strokeStyle = '#ff2d55'; g.fillStyle = '#ff2d55'; g.font = `bold ${Math.round(c.width / 40)}px sans-serif`
    boxes.forEach((b, i) => { g.strokeRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height); g.fillText(String(i + 1), b.x * c.width + 8, b.y * c.height + c.width / 40 + 4) }); return c.toDataURL('image/png') } catch { return '' } }
  const ready = note.trim() || boxes.some((b) => (b.note || '').trim() || b.product)
  const chosen = boxes.filter((b) => b.product).map((b) => b.product)
  const send = (again) => run(async () => {
    await api.post(`${base}/rounds/${x.n}/feedback`, { boxes: boxes.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, note: b.note || '', product: b.product ? { assetId: b.product.assetId } : null })), note, marked: boxes.length ? marked() : '' })
    if (toBoard && chosen.length) addProducts(chosen)
    if (again) await api.post(`${base}/render`, { frame: x.frame || '' }) },
  () => (again ? 'Notes saved; Codex is rendering the next round' : 'Notes saved'))
  return <div id={`mb-round-${x.n}`} className={cx('mb-round', x.final && 'final')}>
    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}><b>Round {x.n}{x.final ? ' · approved' : ''}</b><span className="small muted">{dt(x.at)}</span></div>
    {x.image ? <div ref={wrap} className="mb-shot" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}>
      <img ref={img} src={x.image} alt="" draggable={false} />
      {boxes.map((b, i) => <div key={i} className="mb-box" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}><span>{i + 1}</span>{b.product?.thumb && <img className="mb-boxprod" src={b.product.thumb} alt="" />}</div>)}
      {draw && <div className="mb-box drawing" style={{ left: `${draw.x * 100}%`, top: `${draw.y * 100}%`, width: `${draw.w * 100}%`, height: `${draw.h * 100}%` }} />}
    </div> : <p className="small muted">The image of this round is missing.</p>}
    {!x.final && <>
      <p className="small muted" style={{ margin: '6px 0' }}>Drag on the render to draw a box around something (a chair, a light…), then choose the product to put there from the library, or say what to change.</p>
      {boxes.map((b, i) => <div key={i} className="mb-boxrow"><span className="mb-num">{i + 1}</span>
        {b.product ? <span className="mb-chosen">{b.product.thumb && <img src={b.product.thumb} alt="" />}<span><b>{b.product.name}</b><br /><span className="muted">{b.product.kind || ''}{b.product.vendor ? ' · ' + b.product.vendor : ''}</span></span>
          <button title="Choose another" onClick={() => setPick(i)}>Change</button><button title="No product" onClick={() => setBox(i, { product: null })}>×</button></span>
          : <Button size="sm" onClick={() => setPick(i)}>Choose product…</Button>}
        <Input placeholder={b.product ? 'Anything else about it (optional): size, finish, height…' : 'e.g. make this sofa tobacco leather / remove'} value={b.note || ''} onChange={(e) => setBox(i, { note: e.target.value })} />
        <Button size="sm" variant="ghost" onClick={() => setBoxes(boxes.filter((_, j) => j !== i))}>×</Button></div>)}
      <Textarea rows={2} placeholder="Overall: what to change in the whole image (light, mood, colours)…" value={note} onChange={(e) => setNote(e.target.value)} />
      {chosen.length > 0 && <label className="small" style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={toBoard} onChange={(e) => setToBoard(e.target.checked)} /> Also add the chosen product{chosen.length > 1 ? 's' : ''} to the board as connected asset nodes</label>}
      <div className="row" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
        <Button size="sm" variant="primary" disabled={busy || !ready} onClick={() => send(true)}>Send and render again</Button>
        <Button size="sm" disabled={busy || !ready} onClick={() => send(false)}>Save only</Button>
        <Button size="sm" disabled={busy} onClick={() => { const why = prompt('Approve this render as final. What makes it right? (it is remembered for this style)', ''); if (why !== null) run(() => api.post(`${base}/rounds/${x.n}/final`, { why }), () => 'Approved as the final render') }}>Approve as final</Button></div></>}
    <Modal open={pick !== null} wide onClose={() => setPick(null)} title={`Box ${pick === null ? '' : pick + 1}: choose what goes there`}>
      {pick !== null && <ProductPicker base={base} styleName={D.style.name} allFirst onPick={(a) => { setBox(pick, { product: { assetId: a.id, name: a.name, vendor: a.vendor, thumb: a.thumb, category: a.category, kind: (a.categoryNames || []).slice(-1)[0] || '' } }); setPick(null) }} />}
    </Modal>
  </div>
}

function RenderBrief({ D, base, reload }) {
  const notify = useNotify(), o = D.options || { ceilings: [], lights: [] }, [b, setB] = useState(D.brief || {}), [show, setShow] = useState(false), [text, setText] = useState(''), [notes, setNotes] = useState(D.brief?.notes || '')
  useEffect(() => { setB(D.brief || {}); setNotes(D.brief?.notes || '') }, [D.brief?.ceiling, D.brief?.light, D.brief?.sea, D.brief?.notes]) // eslint-disable-line
  const primary = String(D.style?.id || '').split('--')[0]
  const save = async (x) => { const nb = { ...b, ...x }; setB(nb); try { const r = await api.put(`${base}/brief`, x); setB(r); if (show) load() } catch (e) { notify(e.message, 'bad') } }
  const load = async () => { try { setText((await api.get(`${base}/language`)).text) } catch (e) { notify(e.message, 'bad') } }
  const ceils = [...o.ceilings].sort((x, y) => (y.styles?.includes(primary) ? 1 : 0) - (x.styles?.includes(primary) ? 1 : 0))
  const c = o.ceilings.find((x) => x.id === b.ceiling), tr = D.language?.trained, busy = D.language?.training
  const train = async () => { if (!confirm('Train the render language again?\n\nCodex re-reads every reference photo (it takes a while and uses Codex usage) and rewrites the files in Design_Model/Render_Language. The current files are kept in Render_Language/_history first.')) return
    try { await api.post('/api/render-language/train'); notify('Training queued: it shows in Codex jobs'); reload() } catch (e) { notify(e.message, 'bad') } }
  return <Card title="Render brief" actions={<span className="small muted">Read by every render of this board</span>}>
    <div className="mb-brief">
      <label><span className="small muted">Ceiling</span>
        <Select value={b.ceiling || ''} onChange={(e) => save({ ceiling: e.target.value })} options={ceils.map((x) => ({ value: x.id, label: `${x.name}${x.styles?.includes(primary) ? ' · suits this style' : ''}` }))} />
        {c && <span className="small muted">{c.render}</span>}</label>
      <label><span className="small muted">Light and atmosphere</span>
        <Select value={b.light || ''} onChange={(e) => save({ light: e.target.value })} options={o.lights.map((x) => ({ value: x.id, label: x.name }))} />
        <span className="small muted">The time of day and mood of the render, with the sea outside to match.</span></label>
      <label className="mb-sea"><input type="checkbox" checked={b.sea !== false} onChange={(e) => save({ sea: e.target.checked })} /> <span>The view through every window is <b>the sea</b> (Yamuna Sky City looks out over the Arabian Sea), and the room is arranged to look at it</span></label>
      <label><span className="small muted">Anything else for this render</span>
        <Textarea rows={2} value={notes} placeholder="e.g. keep the floor light oak; a reading corner by the window" onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (b.notes || '') && save({ notes })} /></label>
    </div>
    <div className="mb-lang">
      <span className="small">Render language: {tr ? <>trained {dt(tr.trainedAt)} by {tr.by || 'Codex'} from {tr.photos} reference photos</> : 'not trained yet'}{busy ? <> · <Badge tone="warn">training {busy.status}</Badge></> : ''}</span>
      <span className="row" style={{ gap: 6 }}>
        <Button size="sm" variant="ghost" onClick={() => { const v = !show; setShow(v); if (v) load() }}>{show ? 'Hide' : 'Show'} what the render is told</Button>
        <Button size="sm" disabled={!!busy} onClick={train}>Train again</Button></span>
    </div>
    {show && <pre className="mb-langtext">{text || 'Loading…'}</pre>}
    <p className="small muted" style={{ marginBottom: 0 }}>The language lives in <span className="mono">Design_Model/Render_Language</span>: placement for each room, composition, the sea view, light, ceilings, styling objects and one file per style. Edit any file there and the next render uses it.</p>
  </Card>
}
