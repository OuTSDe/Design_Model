// The style survey: the opening questions of the Accord experience. Each answer is a room photograph that gives points
// to one or more interior styles; at the end the buyer sees their 1st, 2nd and 3rd style. Any number of questions,
// two to four answers each. Saved in Design_Model/Vocabulary/style-survey.json; the experience reads it live.
// 18 Nov: Part 1 can instead run from the photo pool in Design_Model/Style_Data (each photo with its 1st, 2nd and 3rd
// style: 3, 2 and 1 points). Each session draws its rounds from the pool; the written questions stay as the other mode.
import React, { useEffect, useMemo, useState } from 'react'
import { Page, Card, Button, Seg, Input, useLoad, useNotify, cx } from '../components/ui.jsx'
import { api, engineUrl, KEY } from '../api.js'

const rid = () => 'sv-' + Math.random().toString(36).slice(2, 8)
const PRI = ['1st', '2nd', '3rd']
const photo = (img, v) => engineUrl(`/crm/experience/library/quiz/${img}.jpg?v=${v || 0}`)
const blankOpt = () => ({ img: rid(), text: '', find: '', styles: {} })
const vpId = () => 'vp-' + Math.random().toString(36).slice(2, 8)
const SIDES = (p) => (p.mid ? ['a', 'mid', 'b'] : ['a', 'b'])
const SIDE_NAME = { a: 'A', mid: 'Middle', b: 'B' }
const blankPair = () => ({ title: '', axis: 'density', text: '', a: { img: vpId(), caption: '', find: '' }, mid: { img: vpId(), caption: '', find: '' }, b: { img: 'vp-' + Math.random().toString(36).slice(2, 8), caption: '', find: '' }, maximal: 'b', weight: 2 })
const RANKS = (st) => Object.entries(st || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k)
const fromRanks = (r) => Object.fromEntries(r.filter(Boolean).slice(0, 3).map((k, i) => [k, 3 - i]))
const lean = (p, k) => (k === 'mid' ? 'Halfway' : p.maximal === k ? 'Maximal' : 'Minimal')

// how often each style comes out 1st over every way of answering (sampled when there are too many ways)
function balance(qs, ids) {
  const max = Object.fromEntries(ids.map((k) => [k, qs.reduce((t, q) => t + Math.max(0, ...q.opts.map((o) => o.styles[k] || 0)), 0)]))
  const win = Object.fromEntries(ids.map((k) => [k, 0]))
  const n = qs.reduce((t, q) => t * q.opts.length, 1), exact = n <= 60000, runs = exact ? n : 30000
  for (let r = 0; r < runs; r++) {
    let x = r; const tot = Object.fromEntries(ids.map((k) => [k, 0]))
    qs.forEach((q) => { const i = exact ? x % q.opts.length : Math.floor(Math.random() * q.opts.length); if (exact) x = Math.floor(x / q.opts.length); ids.forEach((k) => { tot[k] += q.opts[i].styles[k] || 0 }) })
    const best = ids.slice().sort((a, b) => (tot[b] / (max[b] || 1)) - (tot[a] / (max[a] || 1)) || tot[b] - tot[a])[0]; win[best]++
  }
  return { max, win, runs, exact }
}

export default function Survey() {
  const S = useLoad('/api/survey'); const notify = useNotify()
  const [pool, setPool] = useState([]), [part1, setPart1] = useState({ mode: 'questions', rounds: 8, perRound: 4 })
  const [qs, setQs] = useState(null), [ps, setPs] = useState([]), [dirty, setDirty] = useState(false), [view, setView] = useState('pool'), [busy, setBusy] = useState(false), [ver, setVer] = useState({})
  useEffect(() => { if (S.data && !dirty) setPs((S.data.pairs || []).map((p) => ({ title: p.title, axis: p.axis, text: p.text, maximal: p.maximal, weight: p.weight, a: { img: p.a.img, caption: p.a.caption, find: p.a.find || '', has: !!p.a.image }, ...(p.mid ? { mid: { img: p.mid.img, caption: p.mid.caption, find: p.mid.find || '', has: !!p.mid.image } } : {}), b: { img: p.b.img, caption: p.b.caption, find: p.b.find || '', has: !!p.b.image } }))) }, [S.data]) // eslint-disable-line
  useEffect(() => { if (S.data && !dirty) { setPool((S.data.pool || []).map((e) => ({ img: e.img, file: e.file, folder: e.folder, styles: { ...e.styles }, off: !!e.off, note: e.note, space: e.space || '' }))); setPart1(S.data.part1 || { mode: 'questions', rounds: 8, perRound: 4 }) } }, [S.data]) // eslint-disable-line
  useEffect(() => { if (S.data && !dirty) setQs(S.data.questions.map((q) => ({ title: q.title, text: q.text, opts: q.opts.map((o) => ({ img: o.img, text: o.text, find: o.find || '', styles: { ...o.styles }, has: !!o.image })) }))) }, [S.data]) // eslint-disable-line
  const styles = S.data?.styles || {}, ids = Object.keys(styles), axes = S.data?.axes || {}
  const edit = (fn) => { setQs((cur) => { const c = JSON.parse(JSON.stringify(cur)); fn(c); return c }); setDirty(true) }
  const editPool = (fn) => { setPool((cur) => { const c = JSON.parse(JSON.stringify(cur)); fn(c); return c }); setDirty(true) }
  const setP1 = (k, v) => { setPart1((c) => ({ ...c, [k]: v })); setDirty(true) }
  const body = () => ({ questions: qs, pairs: ps, pool, part1 })
  const reimport = async () => { if (dirty && !confirm('Read Style_Data again? Unsaved changes are lost, and every photo takes its 1st, 2nd and 3rd style from its .txt file again.')) return
    try { const r = await api.post('/api/survey/import-style-data', { replace: true }); setDirty(false); await S.reload(); notify(`Style_Data read: ${r.total} photos (${r.added} new)` + (r.skipped.length ? `, ${r.skipped.length} skipped: ${r.skipped.slice(0, 3).join('; ')}` : '')) } catch (e) { notify(e.message, 'bad') } }
  // a pair photo that is one of the Style_Data photos: a new photo gets its own id, so the pool photo is left alone
  const upSide = (pi, k, files, urls) => { const cur = ps[pi][k].img; if (!/^sd-/.test(cur)) return upload(cur, files, urls); const id = vpId(); editP((c) => { c[pi][k].img = id; c[pi][k].has = false }); setTimeout(() => upload(id, files, urls), 0) }
  const editP = (fn) => { setPs((cur) => { const c = JSON.parse(JSON.stringify(cur)); fn(c); return c }); setDirty(true) }
  const save = async () => { setBusy(true); try { await api.put('/api/survey', body()); setDirty(false); await S.reload(); notify('Survey saved. The experience uses it from the next session.') } catch (e) { notify(e.message, 'bad') } setBusy(false) }
  const codex = async (all) => { try { if (dirty) await api.put('/api/survey', body()); setDirty(false); await api.post('/api/jobs', { type: 'survey-images', prompt: all ? 'all' : '' }); notify('Codex is looking for the photos on Pinterest (see Codex jobs)') } catch (e) { notify(e.message, 'bad') } }
  const upload = async (img, files, urls) => { try { await api.upload('/api/survey/image/' + img, files, urls); setVer((v) => ({ ...v, [img]: Date.now() })); edit((c) => c.forEach((q) => q.opts.forEach((o) => { if (o.img === img) o.has = true }))); editP((c) => c.forEach((p) => SIDES(p).forEach((k) => { if (p[k].img === img) p[k].has = true }))); notify('Photo added') } catch (e) { notify(e.message, 'bad') } }
  const bal = useMemo(() => (qs && ids.length ? balance(qs.filter((q) => q.opts.length), ids) : null), [qs, ids.join()])
  if (!qs) return <Page title="Style survey"><Card><div className="empty">Loading…</div></Card></Page>

  return <Page title="Style survey" subtitle="The two survey parts of the Accord experience. Part 1: photo questions whose answers give points to the interior styles (the buyer gets a 1st, 2nd and 3rd style). Part 2: A-or-B photo pairs on warmth, density and the rest, which decide minimalistic or maximalistic. The experience reads this live."
    actions={<><Seg options={[{ value: 'pool', label: 'Part 1 · Photo pool' }, { value: 'edit', label: 'Part 1 · Questions' }, { value: 'pairs', label: 'Part 2 · Minimal or maximal' }, { value: 'flow', label: 'Flowchart' }, { value: 'table', label: 'Points table' }]} value={view} onChange={setView} />
      <Button size="sm" onClick={() => codex(false)}>Find missing photos</Button><Button size="sm" variant="ghost" onClick={() => confirm('Ask Codex to find new photos for every answer? The current ones are kept in survey/_replaced.') && codex(true)}>Find all again</Button>
      <Button size="sm" variant="primary" disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : dirty ? 'Save survey' : 'Saved'}</Button></>}>
    {view !== 'pairs' && view !== 'pool' && <p className="small muted" style={{ marginTop: 0 }}>Part 1 now runs from <b>{part1.mode === 'pool' ? `the photo pool (${pool.filter((e) => !e.off).length} photos, ${part1.rounds} rounds of ${part1.perRound})` : 'the written questions below'}</b>. Change it under Part 1 · Photo pool.</p>}
    {view === 'pool' && <PoolView pool={pool} part1={part1} styles={styles} ids={ids} spaces={S.data?.spaces || []} setP1={setP1} editPool={editPool} reimport={reimport} hasData={S.data?.hasStyleData} importedAt={S.data?.importedAt} />}
    {bal && view !== 'pairs' && view !== 'pool' && part1.mode !== 'pool' && <Card title={`Balance · which style comes out 1st, over ${bal.exact ? 'every one of the' : 'a sample of'} ${bal.runs.toLocaleString('en-IN')} ways of answering`}>
      <div className="sv-bal">{ids.map((k) => { const p = Math.round(100 * bal.win[k] / bal.runs); return <div key={k} className={cx('sv-bal-row', !bal.win[k] && 'warn')}><span>{styles[k]}</span><span className="sv-bar"><span style={{ width: Math.min(100, p * 3) + '%' }} /></span><b>{p}%</b><span className="small muted">max {bal.max[k]} pts</span></div> })}</div>
      <p className="small muted" style={{ marginBottom: 0 }}>Even is about {Math.round(100 / ids.length)}% each. A style at 0% can never come out first: give it a 3 on some answer. Real buyers answer coherently, so this is a check of fairness, not a forecast.</p>
    </Card>}

    {view === 'edit' && <>
      {qs.map((q, qi) => <Card key={qi} title={<span className="row" style={{ gap: 8 }}><b>{String(qi + 1).padStart(2, '0')}</b><Input value={q.title} placeholder="Short title" onChange={(e) => edit((c) => { c[qi].title = e.target.value })} style={{ maxWidth: 260 }} /></span>}
        actions={<><Button size="sm" variant="ghost" disabled={!qi} onClick={() => edit((c) => c.splice(qi - 1, 0, c.splice(qi, 1)[0]))}>↑</Button><Button size="sm" variant="ghost" disabled={qi === qs.length - 1} onClick={() => edit((c) => c.splice(qi + 1, 0, c.splice(qi, 1)[0]))}>↓</Button>
          <Button size="sm" variant="ghost" disabled={qs.length < 2} onClick={() => confirm('Remove this question?') && edit((c) => c.splice(qi, 1))}>Remove</Button></>}>
        <Input value={q.text} placeholder="The question the buyer reads" onChange={(e) => edit((c) => { c[qi].text = e.target.value })} style={{ width: '100%', marginBottom: 12 }} />
        <div className={cx('sv-opts', 'n' + q.opts.length)}>{q.opts.map((o, oi) => <div key={o.img} className="sv-opt">
          <label className="sv-photo" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = [...e.dataTransfer.files].filter((x) => x.type.startsWith('image/')); const u = e.dataTransfer.getData('text/uri-list'); upload(o.img, f.slice(0, 1), f.length ? [] : [u].filter(Boolean)) }}>
            {o.has ? <img src={photo(o.img, ver[o.img])} alt="" /> : <span className="small muted">No photo yet<br />choose or drop one, or let Codex find it</span>}
            <input type="file" accept="image/*" hidden onChange={(e) => { upload(o.img, [...e.target.files].slice(0, 1), []); e.target.value = '' }} />
            <span className="sv-no">{String.fromCharCode(65 + oi)}</span></label>
          <Input value={o.text} placeholder="What the photo shows (the buyer reads this)" onChange={(e) => edit((c) => { c[qi].opts[oi].text = e.target.value })} />
          <Input value={o.find} placeholder="Pinterest search words (for Codex)" onChange={(e) => edit((c) => { c[qi].opts[oi].find = e.target.value })} style={{ marginTop: 6 }}
            onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/^https?:\/\//.test(t) && /pin|\.(jpe?g|png|webp)/i.test(t)) { e.preventDefault(); upload(o.img, [], [t]) } }} />
          <div className="sv-w">{ids.map((k) => { const w = o.styles[k] || 0; return <button key={k} className={cx('sv-chip', 'w' + w)} title="Click: 0 → 1 → 2 → 3 points" onClick={() => edit((c) => { const s = c[qi].opts[oi].styles; s[k] = ((s[k] || 0) + 1) % 4; if (!s[k]) delete s[k] })}>{styles[k]}{w ? <b>+{w}</b> : null}</button> })}</div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}><Button size="sm" variant="ghost" disabled={q.opts.length < 3} onClick={() => edit((c) => c[qi].opts.splice(oi, 1))}>Remove answer</Button></div>
        </div>)}
          {q.opts.length < 4 && <button className="sv-add" onClick={() => edit((c) => c[qi].opts.push(blankOpt()))}>+ Add an answer<br /><span className="small muted">two to four per question</span></button>}
        </div>
      </Card>)}
      <div className="row" style={{ justifyContent: 'center', marginBottom: 24 }}><Button onClick={() => edit((c) => c.push({ title: '', text: '', opts: [blankOpt(), blankOpt(), blankOpt()] }))}>+ Add a question</Button></div>
      <p className="small muted">Paste a Pinterest pin or image link into an answer's search box to use that photo. Points: 3 = this is the style, 2 = close, 1 = a hint of it. Each answer's Host / Seeker / Settler points (used later in the experience) follow from its styles automatically.</p>
    </>}

    {view === 'pairs' && <>
      <p className="muted" style={{ marginTop: 0 }}>Each question shows three photos side by side: A, the middle one and B (a question without a middle photo shows A, B and a "both or neither" button). The buyer picks one. Each pair moves its slider (warmth, density, rootedness, formality or the object), which the experience uses to choose the palette, and counts towards minimal or maximal by its weight. Over all the pairs answered: 60% or more towards maximal is <b>Maximalistic</b>, 40% or less is <b>Minimalistic</b>, between is <b>Balanced</b>.</p>
      {ps.map((p, pi) => <Card key={pi} title={<span className="row" style={{ gap: 8 }}><b>{String(pi + 1).padStart(2, '0')}</b><Input value={p.title} placeholder="Short title" onChange={(e) => editP((c) => { c[pi].title = e.target.value })} style={{ maxWidth: 220 }} />
        <select className="input" value={p.axis} onChange={(e) => editP((c) => { c[pi].axis = e.target.value })} style={{ maxWidth: 170 }}>{Object.entries(axes).map(([k, v]) => <option key={k} value={k}>Measures: {v}</option>)}</select></span>}
        actions={<><Button size="sm" variant="ghost" disabled={!pi} onClick={() => editP((c) => c.splice(pi - 1, 0, c.splice(pi, 1)[0]))}>↑</Button><Button size="sm" variant="ghost" disabled={pi === ps.length - 1} onClick={() => editP((c) => c.splice(pi + 1, 0, c.splice(pi, 1)[0]))}>↓</Button>
          <Button size="sm" variant="ghost" onClick={() => confirm('Remove this pair?') && editP((c) => c.splice(pi, 1))}>Remove</Button></>}>
        <Input value={p.text} placeholder="The question the buyer reads" onChange={(e) => editP((c) => { c[pi].text = e.target.value })} style={{ width: '100%', marginBottom: 12 }} />
        <div className={cx('sv-opts', p.mid ? 'n3' : 'n2')}>{SIDES(p).map((k) => <div key={k} className="sv-opt">
          <label className="sv-photo" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = [...e.dataTransfer.files].filter((x) => x.type.startsWith('image/')); const u = e.dataTransfer.getData('text/uri-list'); upSide(pi, k, f.slice(0, 1), f.length ? [] : [u].filter(Boolean)) }}>
            {p[k].has ? <img src={photo(p[k].img, ver[p[k].img])} alt="" /> : <span className="small muted">No photo yet<br />choose or drop one, or let Codex find it</span>}
            <input type="file" accept="image/*" hidden onChange={(e) => { upSide(pi, k, [...e.target.files].slice(0, 1), []); e.target.value = '' }} />
            <span className="sv-no">{SIDE_NAME[k]} · {lean(p, k)}</span></label>
          <Input value={p[k].caption} placeholder="Caption under the photo" onChange={(e) => editP((c) => { c[pi][k].caption = e.target.value })} />
          <Input value={p[k].find} placeholder="Pinterest search words (for Codex)" onChange={(e) => editP((c) => { c[pi][k].find = e.target.value })} style={{ marginTop: 6 }}
            onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/^https?:\/\//.test(t) && /pin|\.(jpe?g|png|webp)/i.test(t)) { e.preventDefault(); upSide(pi, k, [], [t]) } }} />
          {k === 'mid' && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}><Button size="sm" variant="ghost" onClick={() => editP((c) => { delete c[pi].mid })}>Remove the middle photo</Button></div>}
        </div>)}
          <div className="sv-opt"><div className="field-label" style={{ marginBottom: 6 }}>Which side is the maximal one?</div>
            <Seg options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} value={p.maximal} onChange={(v) => editP((c) => { c[pi].maximal = v })} />
            <div className="field-label" style={{ margin: '14px 0 6px' }}>How much it counts</div>
            <Seg options={[1, 2, 3].map((w) => ({ value: w, label: '+' + w }))} value={p.weight} onChange={(v) => editP((c) => { c[pi].weight = v })} />
            <p className="small muted">{p.mid ? 'The middle photo counts half-way.' : '"Both or neither" counts for neither side.'}</p>
            {!p.mid && <Button size="sm" onClick={() => editP((c) => { c[pi].mid = { img: vpId(), caption: '', find: '' } })}>+ Add a middle photo</Button>}</div>
        </div>
      </Card>)}
      <div className="row" style={{ justifyContent: 'center', marginBottom: 24 }}><Button onClick={() => editP((c) => c.push(blankPair()))}>+ Add a pair</Button></div>
    </>}
    {view === 'flow' && <Flow pool={part1.mode === 'pool' ? pool.filter((e) => !e.off) : null} part1={part1} qs={qs} ps={ps} axes={axes} styles={styles} ver={ver} />}
    {view === 'table' && part1.mode === 'pool' && <Card title={`Part 1 · photo pool points (${pool.length} photos; each photo picked gives its 1st style 3, 2nd 2, 3rd 1)`}><div style={{ overflowX: 'auto' }}><table className="table dense sv-table"><thead><tr><th>Photo</th><th>Space</th><th>Folder</th>{ids.map((k) => <th key={k} className="right">{styles[k]}</th>)}</tr></thead>
      <tbody>{pool.map((e) => <tr key={e.img} className={e.off ? 'muted' : ''}><td><b>{e.img}</b>{e.off && ' (off)'}</td><td>{(S.data?.spaces || []).find((x) => x.id === e.space)?.name || e.space || '—'}</td><td>{e.folder}</td>{ids.map((k) => <td key={k} className={cx('right', e.styles[k] && 'sv-pts w' + e.styles[k])}>{e.styles[k] || ''}</td>)}</tr>)}
        <tr className="sv-first"><td colSpan={3}><b>Photos with this style 1st</b></td>{ids.map((k) => <td key={k} className="right"><b>{pool.filter((e) => !e.off && e.styles[k] === 3).length}</b></td>)}</tr></tbody></table></div></Card>}
    {view === 'table' && <Card title={part1.mode === 'pool' ? 'Written questions (not in use while the photo pool is on)' : 'Points per answer'}><div style={{ overflowX: 'auto' }}><table className="table dense sv-table"><thead><tr><th>Question</th><th>Answer</th>{ids.map((k) => <th key={k} className="right">{styles[k]}</th>)}</tr></thead>
      <tbody>{qs.map((q, qi) => q.opts.map((o, oi) => <tr key={qi + '-' + oi} className={oi === 0 ? 'sv-first' : ''}>{oi === 0 && <td rowSpan={q.opts.length}><b>{String(qi + 1).padStart(2, '0')} · {q.title}</b><div className="small muted">{q.text}</div></td>}
        <td><b>{String.fromCharCode(65 + oi)}</b> {o.text || <span className="muted">(no text)</span>}</td>{ids.map((k) => <td key={k} className={cx('right', o.styles[k] && 'sv-pts w' + o.styles[k])}>{o.styles[k] || ''}</td>)}</tr>))}
        {bal && <tr className="sv-first"><td colSpan={2}><b>Most points a style can get</b></td>{ids.map((k) => <td key={k} className="right"><b>{bal.max[k]}</b></td>)}</tr>}</tbody></table></div></Card>}
    {view === 'table' && <Card title="Part 2 · points towards minimal or maximal"><table className="table dense sv-table"><thead><tr><th>Question</th><th>Measures</th><th>A</th><th>Middle</th><th>B</th></tr></thead>
      <tbody>{ps.map((p, pi) => <tr key={pi}><td><b>{String(pi + 1).padStart(2, '0')} · {p.title}</b><div className="small muted">{p.text}</div></td><td>{axes[p.axis]}</td>
        {['a', 'mid', 'b'].map((k) => p[k] ? <td key={k}>{p[k].caption}<div className={cx('small', k === 'mid' ? '' : p.maximal === k ? 'sv-max' : 'sv-min')}>{k === 'mid' ? 'Halfway: counts, towards neither' : `${lean(p, k)} +${p.weight}`}</div></td> : <td key={k} className="muted">Both or neither: not counted</td>)}</tr>)}
        <tr className="sv-first"><td colSpan={5} className="small">Result: the photos picked, each by its weight: the maximal end counts fully, the middle photo half, the minimal end not at all, as a share of the questions answered. 60% or more: <b>Maximalistic</b> · 40% or less: <b>Minimalistic</b> · between: <b>Balanced</b>.</td></tr></tbody></table></Card>}
  </Page>
}

// The survey as a branching flowchart: question → its answers (with the points each gives) → the next question … → result
function Flow({ pool, part1 = {}, qs, ps = [], axes = {}, styles, ver }) {
  const per = {}; (pool || []).forEach((e) => { const f = RANKS(e.styles)[0]; per[f] = (per[f] || 0) + 1 })
  return <div className="sv-flow">
    <div className="sv-node sv-start">Start · the buyer opens the Accord experience</div>
    {pool && <><div className="sv-link" />
      <div className="sv-node sv-q"><span className="sv-k">Part 1 · {part1.rounds} rounds from the photo pool ({pool.length} photos)</span>Each round shows {part1.perRound} photos whose 1st styles all differ, the styles shown least so far first; no photo comes twice in a session.</div>
      <div className="sv-branch n3">{[3, 2, 1].map((w, i) => <div key={w} className="sv-arm"><div className="sv-node sv-a"><div><span className="sv-k">The photo picked</span>its {PRI[i]} priority style</div>
        <div className="sv-pts-row"><span className={cx('sv-chip', 'w' + w)}>{PRI[i]} style <b>+{w}</b></span></div></div></div>)}</div>
      <div className="sv-node sv-a" style={{ maxWidth: 720, margin: '10px auto 0' }}><span className="sv-k">Photos per 1st style</span><div className="sv-pts-row">{Object.keys(styles).map((k) => <span key={k} className="sv-chip">{styles[k]} <b>{per[k] || 0}</b></span>)}</div></div></>}
    {!pool && qs.map((q, qi) => <React.Fragment key={qi}>
      <div className="sv-link" />
      <div className="sv-node sv-q"><span className="sv-k">{String(qi + 1).padStart(2, '0')} · {q.title || 'Question'}</span>{q.text}</div>
      <div className={cx('sv-branch', 'n' + q.opts.length)}>{q.opts.map((o, oi) => <div key={oi} className="sv-arm">
        <div className="sv-node sv-a">{o.has && <img src={photo(o.img, ver[o.img])} alt="" />}<div><span className="sv-k">{String.fromCharCode(65 + oi)}</span>{o.text || '(no text)'}</div>
          <div className="sv-pts-row">{Object.entries(o.styles).sort((a, b) => b[1] - a[1]).map(([k, w]) => <span key={k} className={cx('sv-chip', 'w' + w)}>{styles[k]} <b>+{w}</b></span>)}</div></div>
      </div>)}</div>
    </React.Fragment>)}
    <div className="sv-link" />
    <div className="sv-node sv-mid"><span className="sv-k">End of part 1 · the buyer sees their 1st, 2nd and 3rd style</span>then the persona, and part 2</div>
    {ps.map((p, pi) => <React.Fragment key={'p' + pi}>
      <div className="sv-link" />
      <div className="sv-node sv-q"><span className="sv-k">Part 2 · {String(pi + 1).padStart(2, '0')} · {p.title || 'Pair'} · {axes[p.axis]}</span>{p.text}</div>
      <div className="sv-branch n3">{['a', 'mid', 'b'].map((k) => <div key={k} className="sv-arm"><div className="sv-node sv-a">
        {p[k]?.has && <img src={photo(p[k].img, ver[p[k].img])} alt="" />}
        <div><span className="sv-k">{k === 'mid' ? (p.mid ? 'Middle' : 'Both or neither') : k.toUpperCase()}</span>{k === 'mid' ? (p.mid ? p.mid.caption : 'No lean') : p[k].caption}</div>
        <div className="sv-pts-row">{k === 'mid' ? <span className="sv-chip">{p.mid ? 'halfway' : 'counts for neither'}</span> : <span className={cx('sv-chip', p.maximal === k ? 'w3' : 'w1')}>{lean(p, k)} <b>+{p.weight}</b></span>}</div></div></div>)}</div>
    </React.Fragment>)}
    <div className="sv-link" />
    <div className="sv-node sv-end"><span className="sv-k">Result · shown after part 2 and saved to the session</span>
      Points are added up per style and taken as a share of the most that style could have scored.
      <ol className="sv-pri">{PRI.map((p) => <li key={p}><b>{p} priority</b> the style with the {p === '1st' ? 'highest' : p === '2nd' ? 'next' : 'third'} share</li>)}</ol>
      <div style={{ textAlign: 'left' }}><b>Minimalistic</b>, <b>Balanced</b> or <b>Maximalistic</b> from part 2: points towards maximal as a share of all points of the pairs answered (60% or more maximal, 40% or less minimal).</div>
      <span className="small muted">The 1st style becomes the residence style in the Design Engine; the 2nd, 3rd and the minimal or maximal result go to the brief.</span></div>
  </div>
}

// Part 1 from the photo pool: settings, and every photo with its 1st, 2nd and 3rd style (grouped by its 1st style)
function PoolView({ pool, part1, styles, ids, spaces, setP1, editPool, reimport, hasData, importedAt }) {
  const [space, setSpace] = useState('') // 21 Nov: filter by the space a photo shows
  const [only, setOnly] = useState('')
  const groups = ids.map((k) => ({ k, list: pool.map((e, i) => ({ e, i })).filter(({ e }) => RANKS(e.styles)[0] === k && (!space || (space === '-' ? !e.space : e.space === space))) })).filter((g) => !only || g.k === only)
  const bySpace = (id) => pool.filter((e) => (id === '-' ? !e.space : e.space === id)).length
  const live = pool.filter((e) => !e.off)
  const setRank = (i, r, v) => editPool((c) => { const rk = RANKS(c[i].styles); while (rk.length < 3) rk.push(''); const was = rk.indexOf(v); if (was >= 0 && was !== r) rk[was] = rk[r]; rk[r] = v; c[i].styles = fromRanks(rk) })
  return <>
    <Card title="Part 1 from the photo pool" actions={<Button size="sm" onClick={reimport} disabled={!hasData}>Read Style_Data again</Button>}>
      <div className="row" style={{ gap: 18, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div><div className="field-label">Part 1 uses</div><Seg options={[{ value: 'pool', label: 'Photo pool' }, { value: 'questions', label: 'Written questions' }]} value={part1.mode} onChange={(v) => setP1('mode', v)} /></div>
        <div><div className="field-label">Rounds per session</div><Input type="number" min={1} max={20} value={part1.rounds} onChange={(e) => setP1('rounds', Number(e.target.value))} style={{ width: 90 }} /></div>
        <div><div className="field-label">Photos per round</div><Seg options={[2, 3, 4].map((n) => ({ value: n, label: String(n) }))} value={part1.perRound} onChange={(v) => setP1('perRound', v)} /></div>
      </div>
      <p className="small muted" style={{ marginBottom: 0 }}>{live.length} photos in use{pool.length > live.length ? ` (${pool.length - live.length} switched off)` : ''}, from Design_Model/Style_Data{importedAt ? `, read ${String(importedAt).slice(0, 10)}` : ''}. Each round shows {part1.perRound} photos whose 1st styles all differ, the styles shown least so far first, and no photo twice, so a session of {part1.rounds} rounds shows {part1.rounds * part1.perRound} different photos and every photo gets used across sessions. The photo the buyer picks gives its 1st style 3 points, its 2nd 2 and its 3rd 1; the result is each style's points as a share of the most it could have scored on the photos shown. "Read Style_Data again" takes every photo's styles from its .txt file again.</p>
      <div className="sv-pts-row" style={{ marginTop: 10 }}><button className={cx('sv-chip', !only && 'w3')} onClick={() => setOnly('')}>All <b>{pool.length}</b></button>{ids.map((k) => <button key={k} className={cx('sv-chip', only === k && 'w3')} onClick={() => setOnly(only === k ? '' : k)}>{styles[k]} <b>{live.filter((e) => RANKS(e.styles)[0] === k).length}</b></button>)}</div>
      <div className="sv-pts-row" style={{ marginTop: 8 }}><span className="small muted" style={{ marginRight: 4 }}>Space:</span><button className={cx('sv-chip', !space && 'w2')} onClick={() => setSpace('')}>All</button>{spaces.filter((sp) => bySpace(sp.id)).map((sp) => <button key={sp.id} className={cx('sv-chip', space === sp.id && 'w2')} onClick={() => setSpace(space === sp.id ? '' : sp.id)}>{sp.name} <b>{bySpace(sp.id)}</b></button>)}{bySpace('-') > 0 && <button className={cx('sv-chip', space === '-' && 'w2')} onClick={() => setSpace(space === '-' ? '' : '-')}>Not set <b>{bySpace('-')}</b></button>}</div>
    </Card>
    {!pool.length && <Card><div className="empty">No photos yet. Put the photos in Design_Model/Style_Data/&lt;Style&gt;/image_NNN/ with a .txt naming the 1st, 2nd and 3rd priority, then "Read Style_Data again".</div></Card>}
    {groups.filter((g) => g.list.length).map((g) => <Card key={g.k} title={`${styles[g.k]} first · ${g.list.length} photos`}>
      <div className="sv-pool">{g.list.map(({ e, i }) => { const rk = RANKS(e.styles); return <div key={e.img} className={cx('sv-pool-item', e.off && 'off')}>
        <img src={photo(e.img)} alt="" loading="lazy" />
        <div className="row" style={{ justifyContent: 'space-between' }}><b className="small">{e.img}</b><label className="small"><input type="checkbox" checked={!e.off} onChange={(x) => editPool((c) => { if (x.target.checked) delete c[i].off; else c[i].off = true })} /> in use</label></div>
        {[0, 1, 2].map((r) => <label key={r} className="sv-rank"><span>{PRI[r]} +{3 - r}</span><select className="input" value={rk[r] || ''} onChange={(x) => setRank(i, r, x.target.value)}>{r > 0 && <option value="">(none)</option>}{ids.map((k) => <option key={k} value={k}>{styles[k]}</option>)}</select></label>)}
        <label className="sv-rank"><span>Space</span><select className="input" value={e.space || ''} onChange={(x) => editPool((c) => { c[i].space = x.target.value })}><option value="">(not set)</option>{spaces.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}</select></label>
        {e.note && <div className="small muted">{e.note}</div>}
      </div> })}</div>
    </Card>)}
  </>
}
