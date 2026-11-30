// Typologies (19 Nov): every apartment type as a card. Inside: its fixed rooms, and for every room its fixed frames (the
// camera views a design is rendered from), each with a base render. A buyer's project takes its rooms and frames from here.
// Files: Design_Model/Typologies/typologies.json and Design_Model/Typologies/<typology>/<room>/<frame>.jpg
// 20 Nov: a typology opens on its style sections (every primary style of the Space vocabulary with its combinations);
// a style card opens the rooms and frames with that style's own base renders (Typologies/<typology>/_styles/<style>/…).
import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Page, Card, Button, Badge, Input, Textarea, Select, Field, useLoad, useNotify, cx } from '../components/ui.jsx'
import { api, engineUrl, small } from '../api.js'

const GROUPS = ['Primary', 'Secondary', 'Transitional']
const sft = (n) => (n ? Number(n).toLocaleString('en-IN') + ' sft' : '')
const Plan = ({ url }) => { const [ok, setOk] = useState(true); return url && ok ? <img className="ty-plan" src={engineUrl(url)} loading="lazy" decoding="async" alt="" onError={() => setOk(false)} /> : <div className="ty-plan ty-plan-none">Plan</div> }

export default function Typologies() {
  const L = useLoad('/api/typologies'), nav = useNavigate(), notify = useNotify(), [name, setName] = useState('')
  const add = async () => { try { const t = await api.post('/api/typologies', { name }); setName(''); nav('/typology/' + t.id) } catch (e) { notify(e.message, 'bad') } }
  return <Page title="Typology" subtitle="Every apartment type with its rooms, and for every room the frames a design is rendered from. Upload a base render (the plain, unfurnished view) for each frame; every buyer's project of that typology takes its rooms and frames from here.">
    <div className="mod-cards">{(L.data || []).map((t) => <a key={t.id} className="mod-card ty-card" style={{ '--c': 'var(--m-accord)', cursor: 'pointer' }} onClick={() => nav('/typology/' + t.id)}>
      <Plan url={t.planUrl} />
      <div className="row between"><h3>{t.name}</h3><Badge tone={t.styleCount ? 'good' : ''}>{t.styleCount} {t.styleCount === 1 ? 'style' : 'styles'} with renders</Badge></div>
      <p className="small muted">{[sft(t.saleable), t.baths && t.baths + ' baths', t.rooms.length + ' rooms', t.frameCount + ' frames'].filter(Boolean).join(' · ')}</p>
      <div className="ty-strip">{t.rooms.flatMap((r) => r.frames.filter((f) => f.image).map((f) => <img key={r.id + f.id} src={small(f.image)} loading="lazy" decoding="async" alt="" title={`${r.name} · ${f.name}`} />)).slice(0, 6)}</div>
    </a>)}</div>
    <Card title="New typology"><div className="row" style={{ gap: 8 }}><Input placeholder="Name, for example 3 BHK Garden Residence" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && add()} style={{ maxWidth: 380 }} />
      <Button onClick={add} disabled={!name.trim()}>Add typology</Button></div><p className="small muted" style={{ marginBottom: 0 }}>It starts with the usual rooms for its number of bedrooms and one frame per room; change them inside.</p></Card>
  </Page>
}

// a typology: one section per primary style, a card for the style itself and for each of its combinations
export function TypologyStyles() {
  const { id } = useParams(), nav = useNavigate(), notify = useNotify(), L = useLoad('/api/typologies/' + id), t = L.data
  const remove = async () => { if (!confirm(`Take ${t.name} off the list? Its base renders stay in Design_Model/Typologies/${t.id}.`)) return; try { await api.del('/api/typologies/' + id); nav('/typology') } catch (e) { notify(e.message, 'bad') } }
  if (L.error) return <Page back="/typology" title="Typology"><div className="note">{L.error}</div></Page>
  if (!t) return <Page title="Loading…" />
  const Card1 = ({ c, to }) => <a className="ty-scard" onClick={() => nav(to)}>
    {c.cover ? <img src={small(c.cover)} loading="lazy" decoding="async" alt="" /> : <div className="ty-scover">{c.blend ? '+ ' + c.secondary : c.name}</div>}
    <div className="ty-sbody"><b>{c.blend ? `+ ${c.secondary}` : `${c.name}`}</b><span className="small muted">{c.template ? 'Base renders of every space' : c.blend ? `${c.name}` : 'On its own'}</span>
      <div className="ty-bar"><span style={{ width: (c.frameCount ? (100 * c.ownCount) / c.frameCount : 0) + '%' }} /></div><span className="small muted">{c.ownCount}/{c.frameCount} base renders</span></div></a>
  return <Page back="/typology" title={t.name} subtitle={`${[sft(t.saleable), t.baths && t.baths + ' baths', t.rooms.length + ' rooms', t.frameCount + ' frames'].filter(Boolean).join(' · ')}. Every style has its own base renders for the same rooms and frames. The styles and combinations come from the Space vocabulary.`}
    actions={<><Button variant="ghost" size="sm" onClick={remove}>Remove typology</Button><Button size="sm" onClick={() => nav(`/typology/${t.id}/general`)}>Template</Button></>}>
    {/* 26 Nov (Sanath): the Template comes first: the empty base render of every space, the layer each style renders on */}
    <Card title="Template" actions={<span className="small muted">The empty base render of every space; every style renders on it</span>}>
      <div className="ty-scards"><Card1 c={{ id: 'general', name: 'Template', template: true, cover: t.rooms.flatMap((r) => r.frames).find((f) => f.image)?.image, ownCount: t.generalCount, frameCount: t.frameCount }} to={`/typology/${t.id}/general`} /></div></Card>
    {t.sections.map((sec) => <Card key={sec.id} title={sec.name} actions={<span className="small muted">{sec.cards.filter((c) => c.blend).length} {sec.cards.filter((c) => c.blend).length === 1 ? 'combination' : 'combinations'} · edit in <a style={{ cursor: 'pointer' }} onClick={() => nav('/vocabulary')}>Space vocabulary</a></span>}>
      <div className="ty-scards">{sec.cards.map((c) => <Card1 key={c.id} c={c} to={`/typology/${t.id}/${c.id}`} />)}</div></Card>)}
  </Page>
}

// one style of a typology: its rooms and frames (shared by every style) and this style's base renders
export function Typology() {
  const { id, style } = useParams(), nav = useNavigate(), notify = useNotify(), sid = style && style !== 'general' ? style : '', q = sid ? '?style=' + encodeURIComponent(sid) : ''
  const L = useLoad('/api/typologies/' + id + q), [t, setT] = useState(null), [dirty, setDirty] = useState(false), [busy, setBusy] = useState('')
  useEffect(() => { if (L.data && !dirty) setT(JSON.parse(JSON.stringify(L.data))) }, [L.data]) // eslint-disable-line
  if (L.error) return <Page back={'/typology/' + id} title="Typology"><div className="note">{L.error}</div></Page>
  if (!t) return <Page title="Loading…" />
  const edit = (fn) => { setT((c) => { const x = JSON.parse(JSON.stringify(c)); fn(x); return x }); setDirty(true) }
  const save = async () => { try { const x = await api.put('/api/typologies/' + id + q, t); setDirty(false); setT(x); L.reload(); notify('Typology saved') } catch (e) { notify(e.message, 'bad') } }
  const up = async (r, f, files, urls = []) => { if (dirty) return notify('Save the typology first, then add the base render', 'bad'); setBusy(r.id + f.id)
    try { const x = await api.upload(`/api/typologies/${id}/frames/${r.id}/${f.id}${q}`, files, urls); setT({ ...x, styleName: t.styleName }); notify(`Base render added: ${r.name} · ${f.name}`) } catch (e) { notify(e.message, 'bad') } setBusy('') }
  const drop = async (r, f) => { if (!confirm(`Remove the base render of ${r.name} · ${f.name}? It moves to the typology's _removed folder.`)) return
    try { const x = await api.del(`/api/typologies/${id}/frames/${r.id}/${f.id}${q}`); setT({ ...x, styleName: t.styleName }) } catch (e) { notify(e.message, 'bad') } }
  const ready = t.rooms.reduce((s, r) => s + r.frames.filter((f) => f.image && !f.fallback).length, 0), total = t.rooms.reduce((s, r) => s + r.frames.length, 0)
  return <Page back={'/typology/' + id} title={`${t.name} · ${sid ? t.styleName : 'Template'}`} subtitle={`${t.rooms.length} rooms · ${total} frames · ${ready} base renders ${sid ? 'of this style' : 'in the template'}. The rooms and frames are the same for every style of ${t.name}; changing them here changes them for all.${sid ? ' A frame marked "from the template" (or "from the primary style") shows that render until you add this style\'s own.' : ''}`}
    actions={<><Button variant="primary" disabled={!dirty} onClick={save}>{dirty ? 'Save typology' : 'Saved'}</Button></>}>
    <Card title="The typology">
      <div className="grid g4">
        <Field label="Name"><Input value={t.name} onChange={(e) => edit((x) => { x.name = e.target.value })} /></Field>
        <Field label="Bedrooms (BHK)"><Input type="number" min={0} max={12} value={t.bhk} onChange={(e) => edit((x) => { x.bhk = e.target.value })} /></Field>
        <Field label="Saleable area (sft)"><Input type="number" value={t.saleable} onChange={(e) => edit((x) => { x.saleable = e.target.value })} /></Field>
        <Field label="Bathrooms"><Input type="number" value={t.baths} onChange={(e) => edit((x) => { x.baths = e.target.value })} /></Field>
      </div>
      <Field label="Note"><Textarea rows={2} value={t.note} onChange={(e) => edit((x) => { x.note = e.target.value })} /></Field>
      <p className="small muted" style={{ margin: 0 }}>Buyers are matched to a typology by the residence they chose in the Accord experience (for example "3 BHK"), or else by their booked unit's type.</p>
    </Card>
    {t.rooms.map((r, ri) => <Card key={r.id + ri} title={<span className="row" style={{ gap: 8 }}><span className="sv-no">{String(ri + 1).padStart(2, '0')}</span>
        <Input value={r.name} onChange={(e) => edit((x) => { x.rooms[ri].name = e.target.value })} style={{ width: 220 }} />
        <Select value={r.group} options={GROUPS.map((g) => ({ value: g, label: g }))} onChange={(e) => edit((x) => { x.rooms[ri].group = e.target.value })} style={{ width: 150 }} /></span>}
      actions={<><Button size="sm" variant="ghost" disabled={!ri} onClick={() => edit((x) => { x.rooms.splice(ri - 1, 0, x.rooms.splice(ri, 1)[0]) })}>↑</Button>
        <Button size="sm" variant="ghost" disabled={ri === t.rooms.length - 1} onClick={() => edit((x) => { x.rooms.splice(ri + 1, 0, x.rooms.splice(ri, 1)[0]) })}>↓</Button>
        <Button size="sm" variant="ghost" onClick={() => confirm(`Remove ${r.name} from ${t.name}?`) && edit((x) => { x.rooms.splice(ri, 1) })}>Remove room</Button></>}>
      <div className="ty-frames">{r.frames.map((f, fi) => <div key={f.id} className={cx('ty-frame', !f.image && 'empty')}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const fl = [...e.dataTransfer.files].filter((x) => x.type.startsWith('image/')); const u = e.dataTransfer.getData('text/uri-list'); up(r, f, fl.slice(0, 1), !fl.length && u ? [u] : []) }}>
        {/* 26 Nov (Sanath): on a style page a frame opens its mood board (this typology, style, room and frame); the
            template page keeps choosing the base render here */}
        {sid ? <div className="ty-shot ty-open" title="Open the mood board of this frame" onClick={() => { if (dirty) { notify('Save the typology first', 'bad'); return } nav(`/moodboards/${t.id}/${sid}/${r.id}~${f.id}`) }}>
            {f.image ? <img src={small(f.image)} loading="lazy" decoding="async" alt="" style={f.fallback ? { opacity: .45 } : null} /> : <span>No base render yet</span>}
            <span className="sv-no">Frame {fi + 1}</span>{f.fallback && <span className="ty-fb">{f.fallbackFrom === 'primary' ? 'From the primary style' : 'From the template'}</span>}
            <span className="ty-mb">Open the mood board →</span></div>
          : <label className="ty-shot">{f.image ? <img src={small(f.image)} loading="lazy" decoding="async" alt="" style={f.fallback ? { opacity: .45 } : null} /> : <span>{busy === r.id + f.id ? 'Adding…' : 'Drop or choose the base render'}</span>}
          <input type="file" accept="image/*" hidden onChange={(e) => { up(r, f, [...e.target.files].slice(0, 1)); e.target.value = '' }} />
          <span className="sv-no">Frame {fi + 1}</span></label>}
        <Input value={f.name} placeholder="What the camera sees" onChange={(e) => edit((x) => { x.rooms[ri].frames[fi].name = e.target.value })} />
        <input className="input" style={{ minHeight: 30, fontSize: 12 }} placeholder="or paste an image link" onKeyDown={(e) => { if (e.key === 'Enter' && e.target.value.trim()) { up(r, f, [], [e.target.value.trim()]); e.target.value = '' } }} />
        <div className="row between">{sid && <label className="small" style={{ cursor: 'pointer', color: 'var(--accent)' }}>{f.fallback || !f.image ? 'Add a base render for this style' : 'Replace the base render'}<input type="file" accept="image/*" hidden onChange={(e) => { up(r, f, [...e.target.files].slice(0, 1)); e.target.value = '' }} /></label>}
          {!sid && !f.image && <span className="small muted">No base render yet</span>}
          {f.image && !f.fallback && <Button size="sm" variant="ghost" onClick={() => drop(r, f)}>Remove render</Button>}
          {r.frames.length > 1 && <Button size="sm" variant="ghost" onClick={() => edit((x) => { x.rooms[ri].frames.splice(fi, 1) })}>✕</Button>}
        </div>
      </div>)}
        <button className="ty-frame ty-add" onClick={() => edit((x) => { const fr = x.rooms[ri].frames; fr.push({ id: 'f' + (fr.length + 1) + Math.random().toString(36).slice(2, 5), name: `View ${fr.length + 1}` }) })}>+ Add a frame</button>
      </div>
    </Card>)}
    <div className="row" style={{ gap: 8 }}><Button onClick={() => edit((x) => { x.rooms.push({ id: 'room-' + Math.random().toString(36).slice(2, 6), name: 'New room', group: 'Primary', frames: [{ id: 'f1', name: 'Main view' }] }) })}>+ Add a room</Button>
      {dirty && <Button variant="primary" onClick={save}>Save typology</Button>}</div>
  </Page>
}
