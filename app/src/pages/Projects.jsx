// Projects (19 Nov): everyone who took the style survey, by the typology they chose, with their styles and that
// typology's frames (from Typology); "Start project" makes their project with those rooms and frames. Below: every
// project folder in Design_Model/Projects.
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Page, Card, Button, Badge, Select, Input, useLoad, useNotify, d } from '../components/ui.jsx'
import { api, small } from '../api.js'

const STYLE_TONE = ['good', '', '']
export default function Projects() {
  const { data, loading, reload } = useLoad('/api/projects'), T = useLoad('/api/survey-takers'), nav = useNavigate(), notify = useNotify()
  const [q, setQ] = useState(''), [pick, setPick] = useState({}), [busy, setBusy] = useState('')
  const typs = T.data?.typologies || [], all = T.data?.takers || []
  const takers = all.filter((s) => !q || [s.buyer, s.unitRef, s.unit, s.residence, s.style1, s.style2, s.style3, s.typology?.name].join(' ').toLowerCase().includes(q.toLowerCase()))
  const groups = [...typs.map((t) => ({ t, list: takers.filter((s) => s.typology?.id === t.id) })), { t: null, list: takers.filter((s) => !s.typology) }].filter((g) => g.list.length)
  const start = async (s) => { const typologyId = pick[s.id] || s.typology?.id; if (!typologyId) return notify('Choose the typology for this buyer first', 'bad'); setBusy(s.id)
    try { const p = await api.post('/api/projects/from-session', { sessionId: s.id, typologyId }); notify(`Project started: ${p.name}${p.framesCopied != null ? ` (${p.framesCopied} base renders taken from the typology)` : ''}`); T.reload(); reload(); nav('/projects/' + encodeURIComponent(p.id)) } catch (e) { notify(e.message, 'bad') } setBusy('') }
  return <Page title="Projects" subtitle="Everyone who has taken the style survey, under the typology they chose, with their styles. A project takes its rooms and frames from Typology; every frame is rendered in the buyer's styles.">
    <div className="row between" style={{ marginBottom: 12, gap: 12 }}>
      <div className="row" style={{ gap: 8 }}>{typs.map((t) => <Badge key={t.id}>{t.name}: {all.filter((s) => s.typology?.id === t.id).length}</Badge>)}<Badge>{all.length} took the survey</Badge></div>
      <Input placeholder="Search name, unit, style" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 260 }} />
    </div>
    {T.error && <div className="note">{T.error}</div>}
    {!T.loading && !all.length && <Card><div className="empty"><h3>No one has taken the survey yet</h3>When a buyer finishes "Open the experience" in Accord, they show up here with the typology they chose and their styles.</div></Card>}
    {groups.map(({ t, list }) => { const ty = t && typs.find((x) => x.id === t.id)
      return <Card key={t?.id || 'none'} title={t ? `${t.name} · ${list.length} ${list.length === 1 ? 'buyer' : 'buyers'}` : `Typology not known · ${list.length}`}
        actions={t && <span className="small muted">{ty.readyCount}/{ty.frameCount} frames have a base render · <a onClick={() => nav('/typology/' + t.id)} style={{ cursor: 'pointer' }}>Open typology</a></span>}>
        {ty && <div className="ty-strip wide">{ty.frames.map((f, i) => f.image ? <img key={i} src={small(f.image)} loading="lazy" decoding="async" alt="" title={`${f.room} · ${f.name}`} /> : <span key={i} className="ty-miss" title={`${f.room} · ${f.name}: no base render yet`}>{f.room}<br />{f.name}</span>)}</div>}
        <div className="tk-list">{list.map((s) => <div key={s.id} className="tk-row">
          <div className="tk-who"><b>{s.buyer || 'Buyer'}</b>
            <div className="small muted">{[s.unitRef, s.unit && s.unit !== s.unitRef && 'unit ' + s.unit, s.floor && 'floor ' + s.floor, s.residence].filter(Boolean).join(' · ') || 'no unit yet'}</div>
            <div className="small muted">{s.booking ? `Booked: ${s.booking.bookingId}${s.booking.type ? ' · ' + s.booking.type : ''}${s.booking.familyProfile ? ' · ' + s.booking.familyProfile : ''}` : 'Not booked yet'} · survey {d(s.updatedAt)}</div></div>
          <div className="tk-styles">{[s.style1, s.style2, s.style3].map((x, i) => x && <Badge key={i} tone={STYLE_TONE[i]}>{i + 1}{['st', 'nd', 'rd'][i]} {x}</Badge>)}
            {s.intensity && <Badge tone="warn">{s.intensity}{s.intensityPct !== '' ? ` · ${s.intensityPct}%` : ''}</Badge>}
            {!s.style1 && <span className="small muted">Style survey not finished</span>}
            <div className="small muted">{[s.persona && 'persona ' + s.persona, s.palette && 'palette ' + s.palette].filter(Boolean).join(' · ')}</div></div>
          <div className="tk-act">{s.projectId ? <Button size="sm" onClick={() => nav('/projects/' + encodeURIComponent(s.projectId))}>Open project</Button>
            : <>{!s.typology && <Select value={pick[s.id] || ''} placeholder="Typology" options={typs.map((x) => ({ value: x.id, label: x.name }))} onChange={(e) => setPick({ ...pick, [s.id]: e.target.value })} style={{ width: 150 }} />}
              <Button size="sm" variant="primary" disabled={busy === s.id} onClick={() => start(s)}>{busy === s.id ? 'Starting…' : 'Start project'}</Button></>}</div>
        </div>)}</div>
      </Card> })}
    <h3 style={{ margin: '28px 0 10px' }}>Project folders</h3>
    {!loading && !data?.length && <div className="empty">No projects yet. Start one above, or from the Overview: Ready for design.</div>}
    <div className="mod-cards">{(data || []).map((p) => <a key={p.id} className="mod-card" style={{ '--c': 'var(--m-accord)', cursor: 'pointer' }} onClick={() => nav('/projects/' + encodeURIComponent(p.id))}>
      {p.cover && <img src={small(p.cover)} loading="lazy" decoding="async" alt="" className="proj-cover" />}
      <div className="row between"><h3>{p.name}</h3><Badge>{p.status}</Badge></div>
      <p className="small muted">{p.type} · floor {p.floor} · {[p.stylePriorities || p.persona, p.intensity || p.palette].filter(Boolean).join(' · ') || 'no persona yet'}</p>
      <p className="small">{p.roomCount} rooms · {p.frameCount ?? 0} frames · {p.refCount} references · {p.renderCount} renders</p></a>)}</div>
  </Page>
}
