// Space vocabulary: the design brain shared by every project. One folder per style in Design_Model/Vocabulary/styles.
// 20 Nov: only the seven survey styles are listed. A style can be combined: primarily one style with the essence of a
// second one (a blend, folder styles/<primary>--<secondary>), with its own brief, style.md and references.
import React, { useEffect, useState } from 'react'
import { Page, Card, Button, Badge, Field, Textarea, useLoad, useNotify } from '../components/ui.jsx'
import { api, small } from '../api.js'
import ImageDrop from '../components/ImageDrop.jsx'

export default function Vocabulary() {
  const V = useLoad('/api/vocabulary'); const notify = useNotify()
  const J = useLoad('/api/jobs', 5000)
  const vjobs = (J.data || []).filter((j) => j.type === 'style-references')
  const bjobs = (J.data || []).filter((j) => j.type === 'style-brief' && ['queued', 'running'].includes(j.status))
  const busyFor = (id) => vjobs.find((j) => j.styleId === id && ['queued', 'running'].includes(j.status))
  const doneKey = (J.data || []).filter((j) => j.type.startsWith('style-') && j.status === 'done').map((j) => j.id).join()
  useEffect(() => { if (doneKey) V.reload() }, [doneKey]) // eslint-disable-line
  const find = async (body) => { try { const r = await api.post('/api/vocabulary-find', body); J.reload(); notify(`Codex is searching Pinterest for ${r.queued} style(s)`) } catch (e) { notify(e.message, 'bad') } }
  const [sel, setSel] = useState(null)
  // the style folders: open or closed (remembered in this browser)
  const [open, setOpenRaw] = useState(() => { try { return JSON.parse(localStorage.getItem('de.vocab.open') || '{}') } catch { return {} } })
  const setOpen = (fn) => setOpenRaw((o) => { const n = typeof fn === 'function' ? fn(o) : fn; try { localStorage.setItem('de.vocab.open', JSON.stringify(n)) } catch { /* */ } return n })
  const every = V.data || [], list = every.filter((x) => !x.hidden)
  const s = list.find((x) => x.id === sel) || list.find((x) => !x.blend && x.role !== 'secondary') || list.find((x) => !x.blend)
  const isSec = (x) => x?.role === 'secondary' // Farm House, Biophilic: an essence only, never a primary
  const primaries = list.filter((x) => !x.blend && !isSec(x)), secondaries = list.filter((x) => !x.blend && isSec(x))
  const primary = s && (s.blend ? list.find((x) => x.id === s.primary) : isSec(s) ? null : s)
  const setRole = async (role) => { try { await api.put(`/api/vocabulary-style/${s.id}/role`, { role }); await V.reload(); notify(role === 'secondary' ? `${s.name} is now a secondary style only` : `${s.name} is now a primary style`) } catch (e) { notify(e.message, 'bad') } }
  const blendsOf = (id) => list.filter((x) => x.blend && x.primary === id)
  const makeBlend = async (pid, sid) => { const P = list.find((x) => x.id === pid); if (!sid) return setSel(pid); const id = `${pid}--${sid}`; setOpen((o) => ({ ...o, [pid]: true }))
    if (list.some((x) => x.id === id)) return setSel(id)
    try { await api.post('/api/vocabulary-blend', { primary: pid, secondary: sid }); await V.reload(); setSel(id); notify(`${P?.name} with an essence of ${list.find((x) => x.id === sid)?.name}: made, with its own brief and references`) } catch (e) { notify(e.message, 'bad') } }
  const pickSecondary = (sid) => makeBlend(primary.id, sid)
  const hiddenStyles = every.filter((x) => x.hidden && !x.blend && !(x.parent && every.find((y) => y.id === x.parent)?.hidden)) // sub-styles come back with their parent
  const delStyle = async () => { if (!confirm(`Delete ${s.name} from the style list? Its combinations go too. Its brief and references stay in Design_Model/Vocabulary/styles/${s.id}.`)) return
    try { await api.del('/api/vocabulary-style/' + s.id); setSel(null); await V.reload(); notify(s.name + ' deleted from the list') } catch (e) { notify(e.message, 'bad') } }
  const restore = async (x) => { try { await api.post(`/api/vocabulary-style/${x.id}/restore`, {}); await V.reload(); setSel(x.id); notify(x.name + ' is back in the list') } catch (e) { notify(e.message, 'bad') } }
  const dropBlend = async () => { if (!confirm(`Take ${s.name} off the list? Its brief and references stay in its folder.`)) return
    try { await api.del('/api/vocabulary-blend/' + s.id); setSel(primary.id); V.reload() } catch (e) { notify(e.message, 'bad') } }
  const [v, setV] = useState({ brief: '', styleMd: '' })
  useEffect(() => { if (s) setV({ brief: s.brief, styleMd: s.styleMd }) }, [s?.id, s?.brief, s?.styleMd])
  const save = async () => { try { await api.put('/api/vocabulary/' + s.id, v); V.reload(); notify(s.name + ' saved') } catch (e) { notify(e.message, 'bad') } }
  const running = vjobs.filter((j) => ['queued', 'running'].includes(j.status)).length
  return <Page actions={<><Button disabled={bjobs.length > 0} onClick={() => find({ all: true, kind: 'brief' })}>{bjobs.length ? `Writing ${bjobs.length} brief(s)…` : 'Write every brief with Codex'}</Button><Button variant="primary" disabled={running > 0} onClick={() => find({ all: true })}>{running ? `Codex: ${running} style(s) in progress` : 'Fill every style from Pinterest'}</Button></>} title={<>Space <em>vocabulary</em></>} subtitle="What each style means to OuTSDe, the render values Codex follows (light, colour temperature, frame, focus), and the reference images for render style and mood-board layout. Shared by every project.">
    <div className="split-r split">
      <Card title="Styles" actions={<><Button size="sm" variant="ghost" onClick={() => setOpen(Object.fromEntries(primaries.map((x) => [x.id, true])))}>Show all</Button><Button size="sm" variant="ghost" onClick={() => setOpen({})}>Hide all</Button></>}>
        {primaries.map((b) => { const kids = blendsOf(b.id), isOpen = !!open[b.id], Row = (x, sub) => <button key={x.id} className={'room-btn' + (x.id === s?.id ? ' on' : '') + (sub ? ' vf-sub' : '')} onClick={() => setSel(x.id)}>
          {x.renderRef[0] ? <img src={small(x.renderRef[0].url)} loading="lazy" decoding="async" alt="" /> : <span className="room-ph">{(sub ? list.find((y) => y.id === x.secondary)?.name : x.name)?.[0]}</span>}
          <span><b>{sub ? `+ ${list.find((y) => y.id === x.secondary)?.name || x.secondary}` : x.name}</b><small>{busyFor(x.id) ? (busyFor(x.id).status === 'running' ? 'Codex searching Pinterest… · ' : 'queued · ') : ''}{x.renderRef.length} render refs · {x.moodboardRef.length} board refs{/placeholder/i.test(x.brief) ? ' · brief to write' : ''}</small></span></button>
          return <div key={b.id} className={'vf' + (isOpen ? ' open' : '')}>
            <div className="vf-head"><button className="vf-caret" title={isOpen ? 'Show less' : 'Show more'} onClick={() => setOpen((o) => ({ ...o, [b.id]: !o[b.id] }))}>{isOpen ? '▾' : '▸'}</button>{Row(b, false)}{kids.length > 0 && !isOpen && <span className="vf-count" onClick={() => setOpen((o) => ({ ...o, [b.id]: true }))}>{kids.length}</span>}</div>
            {isOpen && <div className="vf-body">{kids.map((k) => Row(k, true))}
              <label className="vf-add"><span>+ Add a combination</span><select className="input" value="" onChange={(e) => e.target.value && makeBlend(b.id, e.target.value)}>
                <option value="">{b.name} with an essence of…</option>{list.filter((x) => !x.blend && x.id !== b.id).map((x) => <option key={x.id} value={x.id}>{x.name}{kids.some((k) => k.secondary === x.id) ? ' ✓' : ''}</option>)}</select></label></div>}
          </div> })}
        {/* 20 Nov: only the primary folders are listed. Farm House and Biophilic appear only in "+ Add a combination"; deleted styles are not shown (their folders are kept). */}</Card>
      {s && <div>
        <Card title="Primary and secondary style">
          <div className="row" style={{ gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div><div className="field-label">Primary</div><div className="sv-pts-row">{primaries.map((x) => <button key={x.id} className={'sv-chip' + (x.id === primary?.id ? ' w3' : '')} onClick={() => setSel(x.id)}>{x.name}</button>)}</div></div>
            {primary && <div><div className="field-label">Secondary essence (optional)</div><div className="sv-pts-row"><button className={'sv-chip' + (!s.blend ? ' w2' : '')} onClick={() => pickSecondary('')}>None</button>
              {list.filter((x) => !x.blend && x.id !== primary?.id).map((x) => <button key={x.id} className={'sv-chip' + (s.blend && s.secondary === x.id ? ' w2' : '')} onClick={() => pickSecondary(x.id)} title={blendsOf(primary?.id).some((b) => b.secondary === x.id) ? 'Open' : 'Make this combination'}>{x.name}{blendsOf(primary?.id).some((b) => b.secondary === x.id) ? ' ✓' : ''}</button>)}</div></div>}
          </div>
          <p className="small muted" style={{ marginBottom: 0 }}>{isSec(s) ? <><b>{s.name}</b> is a secondary style only: it is never a folder of its own, it is added as an essence to a primary style (open Modern, Contemporary, … and pick it as the secondary). Its brief and references below are what Codex uses for that essence.</> : s.blend ? <>Primarily <b>{primary?.name}</b> (about 70%), with an essence of <b>{list.find((x) => x.id === s.secondary)?.name}</b> (about 30%). This combination has its own brief, render values and references below; a project or room can use it as its style. A buyer whose 1st and 2nd survey styles match it gets it when their project starts.</> : 'Pick a secondary style to open (or make) that combination: it gets its own brief, style.md, render references and mood board. ✓ = already made.'}</p>
        </Card>
        <Card title={s.blend ? `${primary?.name}, with an essence of ${list.find((x) => x.id === s.secondary)?.name}` : s.name} actions={<>{s.blend ? <Button size="sm" variant="ghost" onClick={dropBlend}>Remove combination</Button> : <><Button size="sm" variant="ghost" onClick={() => setRole(isSec(s) ? 'primary' : 'secondary')}>{isSec(s) ? 'Make it a primary style' : 'Make it secondary only'}</Button><Button size="sm" variant="ghost" onClick={delStyle}>Delete style</Button></>}<Badge>{'Category ' + s.category}</Badge><Button size="sm" disabled={bjobs.some((j) => j.styleId === s.id)} onClick={() => find({ styleId: s.id, kind: 'brief' })}>{bjobs.some((j) => j.styleId === s.id) ? 'Writing…' : 'Write brief'}</Button><Button size="sm" disabled={!!busyFor(s.id)} onClick={() => find({ styleId: s.id })}>{busyFor(s.id) ? (busyFor(s.id).status === 'running' ? 'Codex searching…' : 'Queued') : 'Find on Pinterest'}</Button><Button variant="primary" size="sm" onClick={save}>Save</Button></>}>
          <div className="grid g2" style={{ marginBottom: 0 }}>
            <Field label="brief.md · what this style means" hint="Your words. Goes to Codex with every job in this style."><Textarea rows={16} className="input textarea mono-ta" value={v.brief} onChange={(e) => setV({ ...v, brief: e.target.value })} /></Field>
            <Field label="style.md · render values" hint="Light quality, colour temperature, mood, camera, framing, focus, what to avoid."><Textarea rows={16} className="input textarea mono-ta" value={v.styleMd} onChange={(e) => setV({ ...v, styleMd: e.target.value })} /></Field>
          </div>
        </Card>
        <div className="grid g2" style={{ marginBottom: 0 }}>
          <Card title={`Render reference · ${s.renderRef.length}`} actions={<span className="small muted">Light and frame to follow</span>}>
            <ImageDrop url={`/api/vocabulary/${s.id}/render-ref`} onDone={V.reload} hint="1 to 3 renders whose light and framing this style must follow." />
            <div className="thumbs">{s.renderRef.map((f) => <div key={f.name} className="thumb"><img src={small(f.url)} loading="lazy" decoding="async" alt="" /></div>)}</div></Card>
          <Card title={`Mood-board reference · ${s.moodboardRef.length}`} actions={<span className="small muted">How a board should look</span>}>
            <ImageDrop url={`/api/vocabulary/${s.id}/moodboard-ref`} onDone={V.reload} hint="Examples of an OuTSDe mood board for this style." />
            <div className="thumbs">{s.moodboardRef.map((f) => <div key={f.name} className="thumb"><img src={small(f.url)} loading="lazy" decoding="async" alt="" /></div>)}</div></Card>
        </div>
      </div>}
    </div>
  </Page>
}
