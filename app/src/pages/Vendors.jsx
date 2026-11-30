// Vendors and products: every vendor with location, categories and price range; a vendor's page is their own library,
// grouped by the same folders as the asset library.
import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Page, Card, Badge, Button, Field, Input, Textarea, Select, Modal, KV, Seg, useLoad, useNotify, dt } from '../components/ui.jsx'
import { api } from '../api.js'
import { AssetCard } from './Library.jsx'
import { inr } from './Project.jsx'

const BANDS = ['Composed', 'Provenance', 'Atelier']
const GROUPS = ['Furniture', 'Lighting', 'Tiles', 'Stone', 'Wood & veneers', 'Fabrics & wallcoverings', 'Paint & finishes', 'Sanitary & CP', 'Hardware', 'Decor & art', 'Appliances']
const blank = { name: '', city: 'Mangaluru', area: '', address: '', state: 'Karnataka', website: '', instagram: '', contact_person: '', phone: '', email: '', categories: [], price_band: '', showroom: '', delivery: '', gst: '', map_url: '', notes: '' }

export function VendorForm({ v, setV }) {
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })
  return <div className="grid g2" style={{ marginBottom: 0 }}>
    <Field label="Vendor name *"><Input value={v.name} onChange={set('name')} /></Field>
    <Field label="Price band"><Select value={v.price_band || ''} onChange={set('price_band')} placeholder="—" options={BANDS} /></Field>
    <Field label="City"><Input value={v.city || ''} onChange={set('city')} /></Field><Field label="Area / locality"><Input value={v.area || ''} onChange={set('area')} /></Field>
    <Field label="Address"><Textarea rows={2} value={v.address || ''} onChange={set('address')} /></Field><Field label="Map link"><Input value={v.map_url || ''} onChange={set('map_url')} placeholder="Google Maps link" /></Field>
    <Field label="Website"><Input value={v.website || ''} onChange={set('website')} /></Field><Field label="Instagram"><Input value={v.instagram || ''} onChange={set('instagram')} /></Field>
    <Field label="Contact person"><Input value={v.contact_person || ''} onChange={set('contact_person')} /></Field><Field label="Phone"><Input value={v.phone || ''} onChange={set('phone')} /></Field>
    <Field label="E-mail"><Input value={v.email || ''} onChange={set('email')} /></Field><Field label="GSTIN"><Input value={v.gst || ''} onChange={set('gst')} /></Field>
    <Field label="Showroom"><Input value={v.showroom || ''} onChange={set('showroom')} placeholder="Yes, open Mon–Sat 10–7" /></Field><Field label="Delivery to Mangaluru"><Input value={v.delivery || ''} onChange={set('delivery')} /></Field>
    <Field label="What they supply" hint="Click to toggle."><div className="row gap-s" style={{ flexWrap: 'wrap' }}>{GROUPS.map((g) => { const on = (v.categories || []).includes(g)
      return <button key={g} type="button" className={'chip' + (on ? ' on' : '')} onClick={() => setV({ ...v, categories: on ? v.categories.filter((x) => x !== g) : [...(v.categories || []), g] })}>{g}</button> })}</div></Field>
    <Field label="Notes"><Textarea rows={2} value={v.notes || ''} onChange={set('notes')} /></Field>
  </div>
}

export default function Vendors() {
  const V = useLoad('/api/vendors'); const nav = useNavigate(); const notify = useNotify()
  const [nv, setNv] = useState(null), [q, setQ] = useState(''), [grp, setGrp] = useState('')
  const vs = (V.data || []).filter((v) => (!q || JSON.stringify([v.name, v.city, v.area]).toLowerCase().includes(q.toLowerCase())) && (!grp || (v.categories || []).includes(grp) || (v.groups || []).includes(grp)))
  const create = async () => { try { const v = await api.post('/api/vendors', nv); setNv(null); nav('/vendors/' + v.id) } catch (e) { notify(e.message, 'bad') } }
  return <Page title={<>Vendors <em>and products</em></>} subtitle="Every vendor with their location, what they supply and their price range. Open a vendor to see their own library; everything they send is collected in the asset library with the same fixed form."
    actions={<Button variant="primary" onClick={() => setNv({ ...blank })}>+ Vendor</Button>}>
    <Sources onDone={V.reload} />
    <Candidates onDone={V.reload} />
    <Schedule />
    <Card><div className="row gap-s" style={{ flexWrap: 'wrap' }}>
      <div style={{ flex: 1, minWidth: 200 }}><Input placeholder="Search vendor, city, area…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div style={{ width: 230 }}><Select value={grp} onChange={(e) => setGrp(e.target.value)} placeholder="Everything they supply" options={GROUPS} /></div>
      <span className="small muted">{vs.length} vendor{vs.length === 1 ? '' : 's'}</span></div></Card>
    {!vs.length && <div className="empty"><h3>No vendors yet</h3>Add one with "+ Vendor", or run "Find vendor products" on a room.</div>}
    <div className="vendor-grid">{vs.map((v) => <div key={v.id} className="vendor-card" onClick={() => nav('/vendors/' + v.id)}>
      <div className="vendor-thumbs">{v.thumbs?.length ? v.thumbs.map((t) => <img key={t} src={t} alt="" loading="lazy" decoding="async" />) : <div className="lib-ph">No assets yet</div>}</div>
      <div className="lib-body"><div className="row between"><b>{v.name}</b>{v.price_band && <Badge>{v.price_band}</Badge>}</div>
        <div className="small muted">{[v.area, v.city].filter(Boolean).join(', ') || 'Location not set'}</div>
        <div className="small">{(v.categories?.length ? v.categories : v.groups || []).join(' · ')}</div>
        <div className="small"><b>{v.assetCount}</b> asset{v.assetCount === 1 ? '' : 's'}{v.priceMin ? ` · ${inr(v.priceMin)}${v.priceMax > v.priceMin ? ' – ' + inr(v.priceMax) : ''}` : ''}</div></div></div>)}</div>
    <Modal wide open={!!nv} onClose={() => setNv(null)} title="New vendor" footer={<><Button onClick={() => setNv(null)}>Cancel</Button><Button variant="primary" onClick={create}>Save vendor</Button></>}>{nv && <VendorForm v={nv} setV={setNv} />}</Modal>
  </Page>
}

export function Vendor() {
  const { id } = useParams(); const nav = useNavigate(); const notify = useNotify()
  const V = useLoad('/api/vendors/' + id), T = useLoad('/api/taxonomy')
  const [edit, setEdit] = useState(null), [pick, setPick] = useState('')
  const v = V.data
  if (V.error) return <Page back="/vendors" title="Vendor"><div className="note">{V.error}</div></Page>
  if (!v) return <Page title="Loading…" />
  const save = async () => { try { await api.put('/api/vendors/' + v.id, edit); setEdit(null); V.reload(); notify('Vendor saved') } catch (e) { notify(e.message, 'bad') } }
  const groups = {}; v.assets.forEach((a) => { const k = a.categoryNames.slice(0, -1).join(' › ') || a.categoryNames[0]; (groups[k] = groups[k] || []).push(a) })
  const leaves = (T.data?.nodes || []).filter((n) => n.leaf)
  return <Page back="/vendors" title={v.name} subtitle={[v.area, v.city, v.state].filter(Boolean).join(', ')}
    actions={<><Button onClick={() => setEdit({ ...v })}>Edit vendor</Button><div style={{ width: 230 }}><Select value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Add an asset of kind…" options={leaves.map((n) => ({ value: n.id, label: n.names.join(' › ') }))} /></div>
      <Button variant="primary" disabled={!pick} onClick={() => nav(`/library/new?cat=${encodeURIComponent(pick)}&vendor=${v.id}`)}>+ Add</Button></>}>
    <div className="split">
      <Card title="Vendor"><KV rows={[['Supplies', (v.categories || []).join(', ')], ['Price band', v.price_band], ['Address', v.address], ['Map', v.map_url && <a href={v.map_url} target="_blank" rel="noreferrer">Open map</a>], ['Website', v.website && <a href={v.website} target="_blank" rel="noreferrer">{v.website}</a>],
        ['Instagram', v.instagram], ['Contact', [v.contact_person, v.phone, v.email].filter(Boolean).join(' · ')], ['Showroom', v.showroom], ['Delivery', v.delivery], ['GSTIN', v.gst], ['Styles', (v.styles || []).join(', ')], ['Notes', v.notes]]} /></Card>
      <Card title={`Their library · ${v.assets.length}`}>
        {Object.entries(groups).map(([g, list]) => <div key={g} className="check-row"><span>{g}</span><span className="small muted">{list.length} · {list.map((a) => a.categoryNames.at(-1)).filter((x, i, arr) => arr.indexOf(x) === i).join(', ')}</span></div>)}
        {!v.assets.length && <div className="empty" style={{ padding: 20 }}>Nothing yet. Pick a kind above and add their first asset.</div>}
      </Card>
    </div>
    {Object.entries(groups).map(([g, list]) => <div key={g}><div className="label" style={{ margin: '18px 0 8px' }}>{g}</div>
      <div className="lib-grid">{list.map((a) => <AssetCard key={a.id} a={a} onClick={() => nav('/library/asset/' + encodeURIComponent(a.id))} />)}</div></div>)}
    <Modal wide open={!!edit} onClose={() => setEdit(null)} title={'Edit ' + v.name} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>{edit && <VendorForm v={edit} setV={setEdit} />}</Modal>
  </Page>
}

// 23 Nov: the vendor sites the team gave (each collected into the library, then tagged with styles by Codex)
function Sources({ onDone }) {
  const S = useLoad('/api/vendor-sources'), notify = useNotify(), [text, setText] = useState(''), [busy, setBusy] = useState(false)
  const live = (S.data || []).some((x) => ['reading', 'saving', 'codex'].includes(x.status?.state) || x.busy)
  useEffect(() => { const t = setInterval(() => { S.reload(); if (live) onDone?.() }, live ? 6000 : 60000); return () => clearInterval(t) }, [live]) // eslint-disable-line
  const run = async (fn, ok) => { setBusy(true); try { const r = await fn(); notify(ok(r)); S.reload() } catch (e) { notify(e.message, 'bad') } setBusy(false) }
  return <Card title={`Vendor sites · ${(S.data || []).length}`} actions={<Button size="sm" variant="primary" disabled={busy || live || !(S.data || []).length} onClick={() => run(() => api.post('/api/vendor-sources-import-all'), (r) => `Collecting ${r.started} vendor site(s)`)}>Collect all</Button>}>
    <p className="small muted" style={{ marginTop: 0 }}>Every furniture, lighting and decor product of these sites goes into the asset library with its price, sizes, material and link. Shopify stores are read from their catalogue; other sites from their own category and product pages (photos, price, sizes). A site behind a bot check cannot be read: ask the vendor for their catalogue instead. Then Codex tags each product with the styles it suits and reads the vendor's delivery terms for the transport charge. Mood boards only offer products tagged for their style.</p>
    <table className="table"><thead><tr><th>Vendor</th><th>Site</th><th>How</th><th>Products</th><th>With photos</th><th>Tagged</th><th>Transport</th><th>Status</th><th /></tr></thead><tbody>
      {(S.data || []).map((x) => <tr key={x.id}><td><b>{x.name}</b></td><td className="small"><a href={x.url} target="_blank" rel="noreferrer">{x.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}</a></td>
        <td className="small">{x.kind === 'shopify' ? 'Store catalogue' : x.kind === 'web' ? 'Site pages' : x.kind === 'codex' ? 'Codex browses' : '–'}</td><td>{x.products}</td><td>{x.photos ?? '–'}</td><td>{x.tagged}{x.products ? ` / ${x.products}` : ''}</td>
        <td className="small">{x.shipping?.rule || '–'}</td><td className="small">{x.status?.msg || (x.busy ? 'Codex is working on it…' : x.lastImport ? 'Collected ' + dt(x.lastImport) : 'Not collected yet')}</td>
        <td><Button size="sm" disabled={busy || x.busy || ['reading', 'saving'].includes(x.status?.state)} onClick={() => run(() => api.post(`/api/vendor-sources/${x.id}/import`), () => `Collecting ${x.name}`)}>{x.lastImport ? 'Collect again' : 'Collect'}</Button></td></tr>)}
    </tbody></table>
    <div className="row gap-s" style={{ marginTop: 10 }}><div style={{ flex: 1 }}><Textarea rows={2} placeholder="Paste more vendor links (one per line)" value={text} onChange={(e) => setText(e.target.value)} /></div>
      <Button size="sm" disabled={busy || !text.trim()} onClick={() => run(() => api.post('/api/vendor-sources', { text }), (r) => { setText(''); return `${r.added} site(s) added` })}>Add sites</Button></div>
  </Card>
}
// new vendors Codex found that match the team's reference photos: nothing is collected until the team approves one
function Candidates({ onDone }) {
  const C = useLoad('/api/vendor-candidates'), J = useLoad('/api/jobs'), notify = useNotify(), [busy, setBusy] = useState(false), [showOld, setShowOld] = useState(false)
  const searching = (J.data?.jobs || J.data || []).some?.((j) => j.type === 'vendor-discover' && ['queued', 'running'].includes(j.status))
  useEffect(() => { if (!searching) return; const t = setInterval(() => { C.reload(); J.reload() }, 15000); return () => clearInterval(t) }, [searching]) // eslint-disable-line
  const run = async (fn, ok) => { setBusy(true); try { await fn(); notify(ok); C.reload(); J.reload(); onDone?.() } catch (e) { notify(e.message, 'bad') } setBusy(false) }
  const list = C.data || [], waiting = list.filter((x) => x.status === 'waiting'), old = list.filter((x) => x.status !== 'waiting')
  return <Card title={`New vendors · ${waiting.length} waiting for approval`} actions={<Button size="sm" variant="primary" disabled={busy || searching} onClick={() => run(() => api.post('/api/vendor-candidates/find', { count: 10 }), 'Codex is looking for vendors that match the team\'s reference photos. They appear here for approval.')}>{searching ? 'Searching…' : 'Find new vendors'}</Button>}>
    <p className="small muted" style={{ marginTop: 0 }}>Codex studies the team's reference photos and looks on the web for vendors whose work matches them. Approve a vendor to collect its whole catalogue; set it aside to never see it again.</p>
    {!waiting.length && <p className="small muted">{searching ? 'Searching (this takes a while)…' : 'Nothing waiting.'}</p>}
    <div className="vd-cands">{waiting.map((c) => <div key={c.id} className="vd-cand">
      <div className="row" style={{ justifyContent: 'space-between' }}><b>{c.name}</b><span className="small muted">{c.city}</span></div>
      <a className="small" href={c.url} target="_blank" rel="noreferrer">{c.website.replace(/^https?:\/\//, '')}</a>
      <div className="vd-samples">{c.samples.filter((x) => x.image).map((x) => <a key={x.file} href={x.url || c.url} target="_blank" rel="noreferrer" title={`${x.name}${x.price_inr ? ' · ₹' + x.price_inr : ''}`}><img src={x.image} alt="" loading="lazy" /></a>)}</div>
      <p className="small" style={{ margin: '4px 0' }}>{c.why}</p>
      <p className="small muted" style={{ margin: '4px 0' }}>{[c.styles?.join(', '), c.categories?.join(', '), c.price_band].filter(Boolean).join(' · ')}</p>
      <div className="row gap-s"><Button size="sm" variant="primary" disabled={busy} onClick={() => run(() => api.post(`/api/vendor-candidates/${c.id}/approve`), `${c.name} approved: collecting its catalogue`)}>Approve and collect</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api.post(`/api/vendor-candidates/${c.id}/reject`), 'Set aside')}>Set aside</Button></div>
    </div>)}</div>
    {old.length > 0 && <><a className="small" style={{ cursor: 'pointer' }} onClick={() => setShowOld(!showOld)}>{showOld ? 'Hide' : 'Show'} {old.length} decided before</a>
      {showOld && <p className="small muted">{old.map((c) => `${c.name} (${c.status})`).join(' · ')}</p>}</>}
  </Card>
}
// the schedule: off until the team turns it on; everything it finds waits for approval
function Schedule() {
  const S = useLoad('/api/schedule'), notify = useNotify(), opts = [{ value: 'off', label: 'Off' }, { value: 'weekly', label: 'Weekly' }, { value: 'daily', label: 'Daily' }]
  const set = async (k, v) => { try { await api.put('/api/schedule', { [k]: v }); S.reload(); notify(v === 'off' ? 'Schedule off' : `Scheduled ${v}`) } catch (e) { notify(e.message, 'bad') } }
  if (!S.data) return null
  return <Card title="Search on a schedule">
    <p className="small muted" style={{ marginTop: 0 }}>Once the engine knows the team's style well, it can search by itself. Everything it finds still waits for your approval.</p>
    <div className="row gap-s" style={{ alignItems: 'center', marginBottom: 8 }}><span style={{ minWidth: 260 }}>New vendors on the web</span><Seg options={opts} value={S.data.vendors} onChange={(v) => set('vendors', v)} />{S.data.last?.vendors && <span className="small muted">last {dt(S.data.last.vendors)}</span>}</div>
    <div className="row gap-s" style={{ alignItems: 'center' }}><span style={{ minWidth: 260 }}>New Pinterest references (every style)</span><Seg options={opts} value={S.data.pinterest} onChange={(v) => set('pinterest', v)} />{S.data.last?.pinterest && <span className="small muted">last {dt(S.data.last.pinterest)}</span>}</div>
  </Card>
}
