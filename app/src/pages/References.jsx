// Reference images (21 Nov): every photo of Design_Model/Style_Data with its 1st, 2nd and 3rd style (3, 2 and 1 points
// in the style survey) and the space it shows (a room of the typologies). Grouped by space or by 1st style, filtered, and
// editable here: the changes are saved into the style survey's photo pool (Vocabulary/style-survey.json).
import React, { useEffect, useMemo, useState } from 'react'
import { Page, Card, Button, Seg, Input, useLoad, useNotify, cx } from '../components/ui.jsx'
import { api } from '../api.js'

const PRI = ['1st', '2nd', '3rd']
const ranks = (st) => Object.entries(st || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k)
const fromRanks = (r) => Object.fromEntries(r.filter(Boolean).slice(0, 3).map((k, i) => [k, 3 - i]))

export default function References() {
  const S = useLoad('/api/survey'), notify = useNotify()
  const [pool, setPool] = useState([]), [dirty, setDirty] = useState(false), [open, setOpen] = useState(null)
  const [group, setGroup] = useState('space'), [space, setSpace] = useState(''), [style, setStyle] = useState(''), [q, setQ] = useState('')
  useEffect(() => { if (S.data && !dirty) setPool((S.data.pool || []).map((e) => ({ ...e, styles: { ...e.styles } }))) }, [S.data]) // eslint-disable-line
  const styles = S.data?.styles || {}, ids = Object.keys(styles), spaces = S.data?.spaces || []
  const spaceName = (id) => spaces.find((x) => x.id === id)?.name || id || 'Space not set'
  const edit = (img, fn) => { setPool((c) => c.map((e) => (e.img === img ? (() => { const x = JSON.parse(JSON.stringify(e)); fn(x); return x })() : e))); setDirty(true) }
  const setRank = (img, r, v) => edit(img, (x) => { const rk = ranks(x.styles); while (rk.length < 3) rk.push(''); const was = rk.indexOf(v); if (was >= 0 && was !== r) rk[was] = rk[r]; rk[r] = v; x.styles = fromRanks(rk) })
  const folder = async () => { try { const r = await api.post('/api/references/export', {}); notify(`Reference_Images folder up to date: ${r.photos} photos (${r.copied} copied${r.moved ? `, ${r.moved} renamed` : ''})`) } catch (e) { notify(e.message, 'bad') } }
  const save = async () => { try { const d = S.data; await api.put('/api/survey', { questions: d.questions, pairs: d.pairs, part1: d.part1, pool: pool.map(({ image, ...e }) => e) }); setDirty(false); await S.reload(); notify('Reference images saved') } catch (e) { notify(e.message, 'bad') } }
  const shown = useMemo(() => pool.filter((e) => (!space || (space === '-' ? !e.space : e.space === space)) && (!style || ranks(e.styles).includes(style))
    && (!q || [e.img, e.folder, spaceName(e.space), ...ranks(e.styles).map((k) => styles[k])].join(' ').toLowerCase().includes(q.toLowerCase()))), [pool, space, style, q, S.data]) // eslint-disable-line
  const groups = group === 'space'
    ? [...spaces.map((sp) => ({ key: sp.id, title: sp.name, list: shown.filter((e) => e.space === sp.id) })), { key: '-', title: 'Space not set', list: shown.filter((e) => !e.space) }]
    : ids.map((k) => ({ key: k, title: `${styles[k]} 1st`, list: shown.filter((e) => ranks(e.styles)[0] === k) }))
  const cur = open && pool.find((e) => e.img === open), at = open ? shown.findIndex((e) => e.img === open) : -1
  const count = (fn) => pool.filter(fn).length
  if (S.error) return <Page title="Reference images"><div className="note">{S.error}</div></Page>
  return <Page title="Reference images" subtitle={`${pool.length} photos from Design_Model/Style_Data. Each has a 1st, 2nd and 3rd style (3, 2 and 1 points in the style survey) and the space it shows. Changes here are the same as in Style survey > Photo pool. The same photos are in the folder Design_Model/Reference_Images, one folder per space, each file named with its styles (kept up to date when you save).`}
    actions={<><Button onClick={folder} title="Copy every photo into Design_Model/Reference_Images/<Space>/, named with its 1st, 2nd and 3rd style">Update the folder</Button><Button variant="primary" disabled={!dirty} onClick={save}>{dirty ? 'Save changes' : 'Saved'}</Button></>}>
    <Waiting spaces={spaces} onApproved={S.reload} />
    <Card>
      <div className="row between" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div className="row" style={{ gap: 8 }}><span className="small muted">Group by</span><Seg options={[{ value: 'space', label: 'Space' }, { value: 'style', label: '1st style' }]} value={group} onChange={setGroup} /></div>
        <Input placeholder="Search: id, folder, style, space" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 280 }} />
      </div>
      <div className="sv-pts-row" style={{ marginTop: 10 }}><span className="small muted" style={{ marginRight: 4 }}>Space:</span><button className={cx('sv-chip', !space && 'w3')} onClick={() => setSpace('')}>All <b>{pool.length}</b></button>
        {spaces.map((sp) => ({ sp, n: count((e) => e.space === sp.id) })).filter((x) => x.n).map(({ sp, n }) => <button key={sp.id} className={cx('sv-chip', space === sp.id && 'w3')} onClick={() => setSpace(space === sp.id ? '' : sp.id)}>{sp.name} <b>{n}</b></button>)}
        {count((e) => !e.space) > 0 && <button className={cx('sv-chip', space === '-' && 'w3')} onClick={() => setSpace(space === '-' ? '' : '-')}>Not set <b>{count((e) => !e.space)}</b></button>}</div>
      <div className="sv-pts-row" style={{ marginTop: 6 }}><span className="small muted" style={{ marginRight: 4 }}>Style (any of the three):</span><button className={cx('sv-chip', !style && 'w2')} onClick={() => setStyle('')}>All</button>
        {ids.map((k) => <button key={k} className={cx('sv-chip', style === k && 'w2')} onClick={() => setStyle(style === k ? '' : k)}>{styles[k]} <b>{count((e) => ranks(e.styles).includes(k))}</b></button>)}</div>
      <p className="small muted" style={{ margin: '8px 0 0' }}>{shown.length} shown. Click a photo to see it large and change its styles or space.</p>
    </Card>
    {groups.filter((g) => g.list.length).map((g) => <Card key={g.key} title={`${g.title} · ${g.list.length}`}>
      <div className="rf-grid">{g.list.map((e) => { const rk = ranks(e.styles); return <button key={e.img} className={cx('rf-card', e.off && 'off')} onClick={() => setOpen(e.img)}>
        <img src={e.image || `/crm/experience/library/quiz/${e.img}.jpg`} alt="" loading="lazy" />
        <div className="rf-meta"><div className="row between"><b>{e.img}</b><span className="rf-space">{spaceName(e.space)}</span></div>
          <div className="rf-ranks">{rk.map((k, i) => <span key={k} className={'rf-r r' + (i + 1)}><i>{PRI[i]}</i>{styles[k] || k}</span>)}</div></div>
      </button> })}</div>
    </Card>)}
    {!shown.length && !S.loading && <Card><div className="empty">No photos match. {pool.length ? 'Clear a filter.' : 'Put photos in Design_Model/Style_Data and use "Read Style_Data again" in Style survey.'}</div></Card>}
    {cur && <div className="rf-modal" onClick={() => setOpen(null)}><div className="rf-box" onClick={(e) => e.stopPropagation()}>
      <img src={cur.image || `/crm/experience/library/quiz/${cur.img}.jpg`} alt="" />
      <div className="rf-side">
        <div className="row between"><h3 style={{ margin: 0 }}>{cur.img}</h3><Button size="sm" variant="ghost" onClick={() => setOpen(null)}>Close</Button></div>
        <p className="small muted">{cur.file}</p>
        {[0, 1, 2].map((r) => <label key={r} className="sv-rank"><span>{PRI[r]} +{3 - r}</span><select className="input" value={ranks(cur.styles)[r] || ''} onChange={(x) => setRank(cur.img, r, x.target.value)}>{r > 0 && <option value="">(none)</option>}{ids.map((k) => <option key={k} value={k}>{styles[k]}</option>)}</select></label>)}
        <label className="sv-rank"><span>Space</span><select className="input" value={cur.space || ''} onChange={(x) => edit(cur.img, (e) => { e.space = x.target.value })}><option value="">(not set)</option>{spaces.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}</select></label>
        <label className="small"><input type="checkbox" checked={!cur.off} onChange={(x) => edit(cur.img, (e) => { if (x.target.checked) delete e.off; else e.off = true })} /> in use in the style survey</label>
        <div className="row" style={{ gap: 8, marginTop: 'auto' }}><Button size="sm" disabled={at <= 0} onClick={() => setOpen(shown[at - 1].img)}>← Previous</Button><Button size="sm" disabled={at < 0 || at >= shown.length - 1} onClick={() => setOpen(shown[at + 1].img)}>Next →</Button>
          {dirty && <Button size="sm" variant="primary" onClick={save}>Save changes</Button>}</div>
      </div></div></div>}
  </Page>
}

// 21 Nov: new reference images Codex found on Pinterest, waiting for the team: approve one by one, a style at a time or all
// 21 Nov (evening): every section shows its images (a space section also shows that space's images found under the
// styles); "Find 100 on Pinterest" has the ENGINE search Pinterest, download into _review/, and Codex keep only the ones
// that match the team's photos; a section can be deleted from the page (its files stay) and brought back.
function Waiting({ spaces, onApproved }) {
  const C = useLoad('/api/references/candidates'), J = useLoad('/api/jobs'), P = useLoad('/api/references/pinterest'), notify = useNotify()
  const [sel, setSel] = useState({}), [more, setMore] = useState({}), [notes, setNotes] = useState({}), [busy, setBusy] = useState(false)
  const all = C.data?.styles || [], styles = all.filter((x) => !x.hidden), hidden = all.filter((x) => x.hidden), names = C.data?.styleNames || {}
  const checking = (J.data?.jobs || J.data || []).filter?.((j) => ['reference-check', 'reference-hunt'].includes(j.type) && ['queued', 'running'].includes(j.status)) || []
  const live = (x) => ['searching', 'checking'].includes(x.search?.state) || checking.some((j) => j.styleId === x.id)
  const anyLive = styles.some(live)
  useEffect(() => { const t = setInterval(() => { C.reload(); J.reload() }, anyLive ? 8000 : 60000); return () => clearInterval(t) }, [anyLive]) // eslint-disable-line
  const total = styles.filter((x) => x.kind === 'style').reduce((n, x) => n + x.pending.length, 0) + styles.filter((x) => x.kind === 'space').reduce((n, x) => n + x.pending.filter((c) => !c.from).length, 0)
  const run = async (fn, ok) => { setBusy(true); try { const r = await fn(); notify(ok(r)); setSel({}); C.reload(); J.reload(); onApproved?.() } catch (e) { notify(e.message, 'bad') } setBusy(false) }
  const own = (x, c) => c.from || x.id, key = (x, c) => x.id + '/' + own(x, c) + ':' + c.file
  const byOrigin = (x, list) => { const g = {}; list.forEach((c) => { (g[own(x, c)] = g[own(x, c)] || []).push(c.file) }); return Object.entries(g) }
  const approveList = (x, list, what) => { if (!list.length || !confirm(`Approve ${what}? Each one becomes a new photo in Style_Data (with its 1st, 2nd and 3rd style), joins the reference folder and the style survey's photo pool.`)) return
    run(async () => { let a = 0, s = 0; for (const [g, files] of byOrigin(x, list)) { const r = await api.post('/api/references/approve', { style: g, files }); a += r.approved; s += r.skipped || 0 } return { approved: a, skipped: s } },
      (r) => `${r.approved} image(s) approved and added to the references${r.skipped ? `; ${r.skipped} without a 1st style were left waiting` : ''}`) }
  const rejectList = (x, list) => run(async () => { let n = 0; for (const [g, files] of byOrigin(x, list)) n += (await api.post('/api/references/reject', { style: g, files })).rejected; return n }, (n) => `${n} image(s) set aside`)
  const edit = async (g, file, body) => { try { await api.post(`/api/references/candidates/${g}/edit`, { file, ...body }); C.reload() } catch (e) { notify(e.message, 'bad') } }
  const find = (x) => run(() => api.post(`/api/references/search/${x.id}`, { count: 100 }), () => `Searching Pinterest for ${x.name}. The engine downloads the finds, Codex compares them with the team's photos, and only the matching ones appear here.`)
  const del = (x) => { if (!confirm(`Delete the section "${x.name}" from this page? Its waiting images are not deleted (they stay in Reference_Images/_candidates/${x.id}); you can bring the section back below.`)) return
    run(() => api.post(`/api/references/candidates/${x.id}/hide`, {}), () => `${x.name} section removed`) }
  const restore = (x) => run(() => api.post(`/api/references/candidates/${x.id}/show`, {}), () => `${x.name} section is back`)
  return <>
    <Card title={`New references from Pinterest · ${total} waiting for approval`} actions={<>
      <span className="small muted">{P.data?.signedIn ? 'Pinterest: signed in ✓' : 'Pinterest: not signed in'}</span>
      <Button size="sm" disabled={busy} onClick={() => run(() => api.post('/api/references/pinterest/signin', {}), () => 'A Pinterest window opened on the server laptop: sign in there (the engine never sees your password), then close the window and click "Check sign-in".')}>{P.data?.signedIn ? 'Pinterest window' : 'Sign in to Pinterest'}</Button>
      {!P.data?.signedIn && <Button size="sm" variant="ghost" disabled={busy} onClick={() => P.reload()}>Check sign-in</Button>}
      <Button size="sm" variant="primary" disabled={busy || !total} onClick={() => approveList({ id: '' }, styles.filter((x) => x.kind === 'style').flatMap((x) => x.pending.map((c) => ({ ...c, from: x.id }))).concat(styles.filter((x) => x.kind === 'space').flatMap((x) => x.pending.filter((c) => !c.from).map((c) => ({ ...c, from: x.id })))), `all ${total} waiting images`)}>Approve all ({total})</Button></>}>
      <p className="small muted" style={{ margin: 0 }}>Each section's images come from Pinterest and were first compared with the team's own photos of that style or space: only the ones that match in design language, colour and material wait here. Nothing reaches the reference folder until you approve it. A space section also shows the images of that space found under the styles.</p>
      {hidden.length > 0 && <div className="sv-pts-row" style={{ marginTop: 8 }}><span className="small muted" style={{ marginRight: 4 }}>Deleted sections (click to bring back):</span>{hidden.map((x) => <button key={x.id} className="sv-chip" disabled={busy} onClick={() => restore(x)}>{x.name}</button>)}</div>}
    </Card>
    {styles.map((x) => { const k = x.pending.filter((c) => sel[key(x, c)]), list = more[x.id] ? x.pending : x.pending.slice(0, 24), st = x.search
      return <Card key={x.id} title={`${x.kind === 'space' ? 'Space: ' : 'Style: '}${x.name} · ${x.pending.length} waiting${x.approved ? ` · ${x.approved} approved` : ''}`} actions={<>
        <Button size="sm" disabled={busy || live(x)} onClick={() => find(x)}>{live(x) ? (st?.state === 'checking' || checking.some((j) => j.styleId === x.id) ? 'Checking…' : 'Searching…') : 'Find 100 on Pinterest'}</Button>
        {k.length > 0 && <><Button size="sm" disabled={busy} onClick={() => rejectList(x, k)}>Set aside ({k.length})</Button><Button size="sm" disabled={busy} onClick={() => approveList(x, k, `${k.length} selected image(s)`)}>Approve selected ({k.length})</Button></>}
        <Button size="sm" variant="primary" disabled={busy || !x.pending.length} onClick={() => approveList(x, x.pending, `all ${x.pending.length} waiting ${x.name} images`)}>Approve all {x.name}</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => del(x)} title="Remove this section from the page">Delete section</Button></>}>
        {st?.msg && <p className={cx('small', st.state === 'failed' ? 'bad' : 'muted')} style={{ marginTop: 0 }}>{st.msg}</p>}
        {x.notes && <div style={{ marginBottom: 10 }}><a className="small" style={{ cursor: 'pointer' }} onClick={() => setNotes({ ...notes, [x.id]: !notes[x.id] })}>{notes[x.id] ? 'Hide' : 'Show'} what the team's {x.name} photos have in common</a>
          {notes[x.id] && <pre className="rf-notes">{x.notes}</pre>}</div>}
        {!x.pending.length && <p className="small muted" style={{ margin: 0 }}>{live(x) ? 'Working on it: images appear here once they have been checked.' : 'Nothing waiting. Use "Find 100 on Pinterest".'}</p>}
        {x.pending.length > 0 && <div className="row" style={{ gap: 8, marginBottom: 8 }}><Button size="sm" variant="ghost" onClick={() => setSel({ ...sel, ...Object.fromEntries(x.pending.map((c) => [key(x, c), true])) })}>Select all</Button><Button size="sm" variant="ghost" onClick={() => setSel(Object.fromEntries(Object.entries(sel).filter(([kk]) => !kk.startsWith(x.id + '/'))))}>Select none</Button></div>}
        <div className="rf-grid">{list.map((c) => { const kk = key(x, c), g = own(x, c); return <div key={kk} className={cx('rf-card rf-cand', sel[kk] && 'on')}>
          <label className="rf-pick"><input type="checkbox" checked={!!sel[kk]} onChange={(e) => setSel({ ...sel, [kk]: e.target.checked })} /></label>
          <a href={c.image} target="_blank" rel="noreferrer"><img src={c.image} alt="" loading="lazy" /></a>
          <div className="rf-meta"><div className="rf-ranks">{c.ranks.map((r, i) => <span key={r} className={'rf-r r' + (i + 1)}><i>{['1st', '2nd', '3rd'][i]}</i>{names[r] || r}</span>)}{!c.ranks.length && <span className="small muted">No style yet: set the 1st below</span>}</div>
            {c.from && <span className="small muted">Found under {c.fromName}</span>}
            {x.kind === 'space' && !c.from && <select className="input" value={c.ranks[0] || ''} onChange={(e) => edit(g, c.file, { ranks: [e.target.value, ...c.ranks.slice(1).filter((r) => r !== e.target.value)] })} style={{ minHeight: 28, padding: '2px 6px', fontSize: 12 }}><option value="">1st style…</option>{Object.entries(names).map(([kk2, n]) => <option key={kk2} value={kk2}>1st: {n}</option>)}</select>}
            <select className="input" value={c.space || ''} onChange={(e) => edit(g, c.file, { space: e.target.value })} style={{ minHeight: 28, padding: '2px 6px', fontSize: 12 }}><option value="">Space: not set</option>{spaces.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}</select>
            {c.why && <span className="small muted">{c.why}</span>}
            <div className="row" style={{ gap: 6 }}><Button size="sm" variant="primary" disabled={busy} onClick={() => run(() => api.post('/api/references/approve', { style: g, files: [c.file] }), () => 'Approved')}>Approve</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api.post('/api/references/reject', { style: g, files: [c.file] }), () => 'Set aside')}>Set aside</Button></div></div>
        </div> })}</div>
        {x.pending.length > 24 && <div style={{ marginTop: 10 }}><Button size="sm" variant="ghost" onClick={() => setMore({ ...more, [x.id]: !more[x.id] })}>{more[x.id] ? 'Show fewer' : `Show all ${x.pending.length}`}</Button></div>}
      </Card> })}
  </>
}
