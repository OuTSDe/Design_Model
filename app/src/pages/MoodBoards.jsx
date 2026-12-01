// Mood boards (23 Nov): every typology × style (primary or combination) × room has one board, made by the engine the
// first time it is opened (reference photo, products whose style tags fit, palette) and then edited here by hand:
// move and resize anything, add products, photos, colours and notes. "Render" sends the board to Codex (image
// generation); each round can be marked up with numbered boxes and notes and rendered again, until a round is approved.
// What the team says is kept per style (Moodboards/_learning) and goes into every later render of that style.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Page, Card, Button, Seg, Input, Textarea, Select, Badge, useLoad, useNotify, cx, dt } from '../components/ui.jsx'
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

export function MoodBoard() {
  const { t, s, r } = useParams(), base = `/api/moodboards/${t}/${s}/${r}`, notify = useNotify()
  const B = useLoad(base), [items, setItems] = useState(null), [dirty, setDirty] = useState(false), [sel, setSel] = useState(null), [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('products'), [q, setQ] = useState(''), [all, setAll] = useState(false), [frame, setFrame] = useState('')
  const Pr = useLoad(`${base}/products?q=${encodeURIComponent(q)}${all ? '&all=1' : ''}`), Ph = useLoad(`${base}/photos`)
  const live = (B.data?.busy || []).length > 0
  useEffect(() => { if (B.data && (items === null || !dirty)) setItems(B.data.board.items) }, [B.data]) // eslint-disable-line
  useEffect(() => { if (!live) return; const x = setInterval(() => B.reload(), 8000); return () => clearInterval(x) }, [live]) // eslint-disable-line
  // save a moment after the last change
  useEffect(() => { if (!dirty || !items) return; const x = setTimeout(async () => { try { await api.put(base, { items }); setDirty(false) } catch (e) { notify(e.message, 'bad') } }, 900); return () => clearTimeout(x) }, [items, dirty]) // eslint-disable-line
  const change = (fn) => { setItems((xs) => fn(xs)); setDirty(true) }
  const add = (it) => { const z = Math.max(0, ...(items || []).map((x) => x.z || 0)) + 1, x = { id: nid(), x: 640, y: 260, w: 240, h: 280, z, ...it }; change((xs) => [...xs, x]); setSel(x.id) }
  const run = async (fn, ok) => { setBusy(true); try { const r = await fn(); if (ok) notify(ok(r)); B.reload() } catch (e) { notify(e.message, 'bad') } setBusy(false) }
  const fileIn = useRef()
  if (B.error) return <Page title="Mood board" back={`/typology/${t}/${s}`}><Card><p className="bad">{B.error}</p></Card></Page>
  if (!B.data || !items) return <Page title="Mood board" back={`/typology/${t}/${s}`}><Card><p className="muted">Opening the board (the first time, the engine makes it)…</p></Card></Page>
  const D = B.data, cur = items.find((x) => x.id === sel)
  const total = items.filter((x) => x.type === 'product').reduce((n, x) => n + (Number(x.price_inr) || 0) + (Number(x.transport_inr) || 0), 0)
  return <Page title={`${D.room.name}${D.frame ? ` · Frame ${D.frame.index}` : ''} · ${D.style.name}`} subtitle={`${D.typology.name}${D.frame ? ` · ${D.frame.name}` : ''}. Drag to move, drag the corner to resize, click to select. Saved as you go.`} back={`/typology/${t}/${s}`}
    actions={<><span className="small muted">{dirty ? 'Saving…' : 'Saved'}</span>
      <Button size="sm" disabled={busy} onClick={() => { if (confirm('Start again from the engine\'s suggestion? The current board is kept as a copy in its folder.')) run(async () => { const b = await api.post(`${base}/suggest`); setItems(b.items); setDirty(false) }, () => 'New suggestion made') }}>Suggest again</Button></>}>
    <div className="mb-wrap">
      <div className="mb-left">
        <Card pad={false}><Canvas items={items} sel={sel} setSel={setSel} change={change} /></Card>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <Button size="sm" onClick={() => add({ type: 'text', text: 'Note', w: 360, h: 60, size: 22 })}>+ Text</Button>
          <Button size="sm" onClick={() => add({ type: 'colour', hex: '#B08A62', w: 110, h: 110 })}>+ Colour</Button>
          <Button size="sm" onClick={() => fileIn.current?.click()}>+ Upload image</Button>
          <input ref={fileIn} type="file" accept="image/*" multiple hidden onChange={(e) => run(async () => { const up = await api.upload(`${base}/upload`, e.target.files); up.forEach((u, i) => add({ type: 'image', src: u.src, file: u.file, x: 680 + i * 30, y: 300 + i * 30, w: 300, h: 300 })); e.target.value = '' }, () => 'Image added')} />
          {total > 0 && <span className="small muted" style={{ marginLeft: 'auto' }}>Products on the board: {money(total)} incl. transport where known</span>}
        </div>
      </div>
      <div className="mb-right">
        {cur ? <Card title="Selected" actions={<Button size="sm" variant="ghost" onClick={() => setSel(null)}>Done</Button>}>
          {cur.type === 'text' && <Textarea rows={3} value={cur.text || ''} onChange={(e) => change((xs) => xs.map((x) => (x.id === cur.id ? { ...x, text: e.target.value } : x)))} />}
          {cur.type === 'colour' && <div className="row" style={{ gap: 8 }}><input type="color" value={cur.hex} onChange={(e) => change((xs) => xs.map((x) => (x.id === cur.id ? { ...x, hex: e.target.value.toUpperCase() } : x)))} /><Input value={cur.hex} onChange={(e) => change((xs) => xs.map((x) => (x.id === cur.id ? { ...x, hex: e.target.value } : x)))} /></div>}
          {(cur.type === 'product' || cur.type === 'image') && <><p className="small" style={{ margin: '0 0 6px' }}><b>{cur.label || (cur.role === 'reference' ? 'Reference photo' : 'Image')}</b>{cur.vendor ? ` · ${cur.vendor}` : ''}</p>
            {cur.type === 'product' && <p className="small muted" style={{ margin: 0 }}>{money(cur.price_inr)}{cur.transport_inr != null ? ` + transport ${money(cur.transport_inr)}` : ''}</p>}
            <label className="small" style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={cur.role === 'reference'} onChange={(e) => change((xs) => xs.map((x) => (x.id === cur.id ? { ...x, role: e.target.checked ? 'reference' : '' } : x)))} /> This is how the final render should feel (reference)</label></>}
          <div className="row" style={{ gap: 6, marginTop: 10 }}>
            <Button size="sm" onClick={() => change((xs) => xs.map((x) => (x.id === cur.id ? { ...x, z: Math.max(0, ...xs.map((y) => y.z || 0)) + 1 } : x)))}>Bring to front</Button>
            <Button size="sm" variant="ghost" onClick={() => { change((xs) => xs.filter((x) => x.id !== cur.id)); setSel(null) }}>Remove</Button></div>
        </Card> : null}
        <Card title="Add to the board" actions={<Seg options={[{ value: 'products', label: 'Products' }, { value: 'photos', label: 'Photos' }]} value={tab} onChange={setTab} />}>
          {tab === 'products' && <>
            <div className="row" style={{ gap: 6, marginBottom: 8 }}><Input placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <label className="small"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show all products (not only the ones tagged for {D.style.name})</label>
            <div className="mb-pick">{(Pr.data || []).map((a) => <button key={a.id} className="mb-prod" title={`${a.name} · ${a.vendor}`} onClick={() => add({ type: 'product', assetId: a.id, src: a.thumb, label: a.name, vendor: a.vendor, price_inr: a.price_inr, transport_inr: a.transport_inr, w: 210, h: 280 })}>
              {a.thumb ? <img src={a.thumb} alt="" loading="lazy" /> : <span className="small muted">No photo</span>}<span className="small">{a.name}</span><span className="small muted">{a.vendor} · {money(a.price_inr)}{all ? ` · fit ${a.fit}` : ''}</span></button>)}
              {Pr.data && !Pr.data.length && <p className="small muted">{all ? 'No products in the library yet.' : `No product is tagged for ${D.style.name} in this room yet. The vendor products are tagged by Codex after they are collected (Vendors page).`}</p>}</div></>}
          {tab === 'photos' && <div className="mb-pick">{(Ph.data || []).map((p) => <button key={p.img} className="mb-prod" onClick={() => add({ type: 'image', src: p.url, file: p.file, role: 'reference', w: 420, h: 480 })}><img src={small(p.url)} alt="" loading="lazy" decoding="async" /><span className="small muted">{p.img} · {p.space}</span></button>)}
            {Ph.data && !Ph.data.length && <p className="small muted">No team photo has this style first yet.</p>}</div>}
        </Card>
      </div>
    </div>
    <RenderBrief D={D} base={base} reload={B.reload} />
    <Rounds D={D} base={base} busy={busy || live} run={run} frame={frame} setFrame={setFrame} />
  </Page>
}

// the board: a 1600×1000 area scaled to the width of the column; items in board pixels
function Canvas({ items, sel, setSel, change }) {
  const box = useRef(), [k, setK] = useState(0.5)
  useEffect(() => { const f = () => box.current && setK(box.current.clientWidth / W); f(); const ro = new ResizeObserver(f); if (box.current) ro.observe(box.current); return () => ro.disconnect() }, [])
  const drag = (e, it, mode) => { e.preventDefault(); e.stopPropagation(); setSel(it.id); const sx = e.clientX, sy = e.clientY, o = { ...it }
    const mv = (ev) => { const dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k; change((xs) => xs.map((x) => (x.id !== it.id ? x : mode === 'move' ? { ...x, x: Math.round(o.x + dx), y: Math.round(o.y + dy) } : { ...x, w: Math.max(30, Math.round(o.w + dx)), h: Math.max(30, Math.round(o.h + dy)) }))) }
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up) }
  return <div ref={box} className="mb-canvas" style={{ height: H * k }} onPointerDown={() => setSel(null)}>
    <div style={{ width: W, height: H, transform: `scale(${k})`, transformOrigin: '0 0', position: 'relative' }}>
      {[...items].sort((a, b) => (a.z || 0) - (b.z || 0)).map((it) => <div key={it.id} className={cx('mb-item', 'mb-' + it.type, sel === it.id && 'on')} style={{ left: it.x, top: it.y, width: it.w, height: it.h }} onPointerDown={(e) => drag(e, it, 'move')}>
        {it.type === 'colour' && <div style={{ background: it.hex, width: '100%', height: '100%' }}><span className="mb-hex">{it.hex}</span></div>}
        {it.type === 'text' && <div style={{ fontSize: it.size || 22 }}>{it.text}</div>}
        {(it.type === 'image' || it.type === 'product') && <>{it.src ? <img src={it.src} alt="" draggable={false} /> : <div className="small muted">Image missing</div>}
          {it.type === 'product' && <div className="mb-cap"><b>{it.label}</b><span>{it.vendor}{it.price_inr ? ' · ' + money(it.price_inr) : ''}</span></div>}
          {it.role === 'reference' && <span className="mb-tag">Reference</span>}</>}
        {sel === it.id && <span className="mb-resize" onPointerDown={(e) => drag(e, it, 'size')} />}
      </div>)}
    </div></div>
}

// the render rounds: newest first; draw numbered boxes on a round, write what to change, render again, or approve it
function Rounds({ D, base, busy, run, frame, setFrame }) {
  const rounds = [...(D.rounds || [])].reverse(), [learnOpen, setLearnOpen] = useState(false)
  return <Card title={`Renders${D.frame ? ` of frame ${D.frame.index}` : ''} · ${(D.rounds || []).length} round${(D.rounds || []).length === 1 ? '' : 's'}`} actions={<>
    {!D.frame && <Select value={frame} onChange={(e) => setFrame(e.target.value)} options={D.room.frames.map((f) => ({ value: f.id, label: `${f.name}${f.base ? '' : ' (no base render yet)'}` }))} />}
    <Button variant="primary" size="sm" disabled={busy} onClick={() => run(() => api.post(`${base}/render`, { frame: D.frame?.id || frame }), () => 'Codex is rendering this frame from the board. The render appears here when it is done.')}>{busy ? 'Rendering…' : (D.rounds || []).length ? 'Render again' : 'Render'}</Button></>}>
    {D.frame && <div className="row" style={{ gap: 12, alignItems: 'flex-start', marginBottom: 10 }}>{D.frame.base ? <img src={small(D.frame.base)} loading="lazy" decoding="async" alt="" style={{ width: 220, borderRadius: 6 }} /> : null}
      <p className="small muted" style={{ margin: 0 }}>{D.frame.base ? `The base render of frame ${D.frame.index} (${D.frame.name}): the render keeps its walls, openings and camera.` : `Frame ${D.frame.index} (${D.frame.name}) has no base render yet: add one in the typology's Template, or Codex composes the view itself.`}</p></div>}
    {busy && <p className="small muted" style={{ marginTop: 0 }}>Codex is rendering (a few minutes). This page refreshes itself.</p>}
    {!rounds.length && !busy && <p className="small muted" style={{ margin: 0 }}>No render yet. Make the board as you want the room, then Render. Codex keeps the architecture of the typology's base render for the chosen view, uses the products on the board and follows the reference photo.</p>}
    {rounds.map((x) => <Round key={x.n} x={x} base={base} run={run} busy={busy} />)}
    <a className="small" style={{ cursor: 'pointer' }} onClick={() => setLearnOpen(!learnOpen)}>{learnOpen ? 'Hide' : 'Show'} what the renders of this style have learned from the team</a>
    {learnOpen && <pre className="rf-notes">{D.learning}</pre>}
  </Card>
}
function Round({ x, base, run, busy }) {
  const [boxes, setBoxes] = useState(x.boxes || []), [note, setNote] = useState(x.note || ''), [draw, setDraw] = useState(null), img = useRef(), wrap = useRef()
  const pos = (e) => { const r = wrap.current.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) } }
  const down = (e) => { if (x.final) return; e.preventDefault(); const p = pos(e); setDraw({ x0: p.x, y0: p.y, x: p.x, y: p.y, w: 0, h: 0 }) }
  const move = (e) => { if (!draw) return; const p = pos(e); setDraw({ ...draw, x: Math.min(draw.x0, p.x), y: Math.min(draw.y0, p.y), w: Math.abs(p.x - draw.x0), h: Math.abs(p.y - draw.y0) }) }
  const up = () => { if (draw && draw.w > 0.02 && draw.h > 0.02) setBoxes([...boxes, { x: draw.x, y: draw.y, w: draw.w, h: draw.h, note: '' }]); setDraw(null) }
  // the round with the boxes drawn on it, for Codex (skipped when the browser cannot read the image)
  const marked = () => { try { const im = img.current, c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0)
    g.lineWidth = Math.max(4, c.width / 300); g.strokeStyle = '#ff2d55'; g.fillStyle = '#ff2d55'; g.font = `bold ${Math.round(c.width / 40)}px sans-serif`
    boxes.forEach((b, i) => { g.strokeRect(b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height); g.fillText(String(i + 1), b.x * c.width + 8, b.y * c.height + c.width / 40 + 4) }); return c.toDataURL('image/png') } catch { return '' } }
  const send = (again) => run(async () => { await api.post(`${base}/rounds/${x.n}/feedback`, { boxes, note, marked: boxes.length ? marked() : '' }); if (again) await api.post(`${base}/render`, { frame: x.frame || '' }) },
    () => (again ? 'Notes saved; Codex is rendering the next round' : 'Notes saved'))
  return <div className={cx('mb-round', x.final && 'final')}>
    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}><b>Round {x.n}{x.final ? ' · approved' : ''}</b><span className="small muted">{dt(x.at)}</span></div>
    {x.image ? <div ref={wrap} className="mb-shot" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}>
      <img ref={img} src={x.image} alt="" draggable={false} />
      {boxes.map((b, i) => <div key={i} className="mb-box" style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}><span>{i + 1}</span></div>)}
      {draw && <div className="mb-box drawing" style={{ left: `${draw.x * 100}%`, top: `${draw.y * 100}%`, width: `${draw.w * 100}%`, height: `${draw.h * 100}%` }} />}
    </div> : <p className="small muted">The image of this round is missing.</p>}
    {!x.final && <>
      <p className="small muted" style={{ margin: '6px 0' }}>Drag on the render to draw a box around something to change, then say what to do with it.</p>
      {boxes.map((b, i) => <div key={i} className="row" style={{ gap: 6, marginBottom: 4 }}><span className="mb-num">{i + 1}</span>
        <Input placeholder="e.g. make this sofa tobacco leather / replace this lamp with the brass pendant / remove" value={b.note} onChange={(e) => setBoxes(boxes.map((y, j) => (j === i ? { ...y, note: e.target.value } : y)))} />
        <Button size="sm" variant="ghost" onClick={() => setBoxes(boxes.filter((_, j) => j !== i))}>×</Button></div>)}
      <Textarea rows={2} placeholder="Overall: what to change in the whole image (light, mood, colours)…" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="row" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
        <Button size="sm" variant="primary" disabled={busy || (!note.trim() && !boxes.some((b) => b.note.trim()))} onClick={() => send(true)}>Send notes and render again</Button>
        <Button size="sm" disabled={busy || (!note.trim() && !boxes.some((b) => b.note.trim()))} onClick={() => send(false)}>Save notes only</Button>
        <Button size="sm" disabled={busy} onClick={() => { const why = prompt('Approve this render as final. What makes it right? (it is remembered for this style)', ''); if (why !== null) run(() => api.post(`${base}/rounds/${x.n}/final`, { why }), () => 'Approved as the final render') }}>Approve as final</Button></div></>}
    {x.final && x.markedImage == null && null}
  </div>
}

/* 1 Dec: the render brief, below the board: the ceiling, the light, the sea view and notes, saved on the board; and the render
   language (learned from all the team's reference photos) that every render is taught, with "Train again". */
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
