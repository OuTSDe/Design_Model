// Smoke test for the Design Engine (used by GitHub Actions; also runs locally with `npm test`).
// Starts the engine against an empty, temporary Design_Model folder, then checks the main API end to end.
// Codex is not needed: jobs are not run, only queued and inspected.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'design-model-'))
const B = 'http://127.0.0.1:4317'
let failed = 0
const ok = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failed++ }
// files this test writes straight into the folder are like files added on the Drive by hand: the engine is told to re-read the Drive
let dirty = false
for (const k of ['writeFileSync', 'mkdirSync', 'copyFileSync', 'rmSync', 'renameSync', 'unlinkSync']) { const o = fs[k]; fs[k] = (...a) => { dirty = true; return o.apply(fs, a) } }
const j = async (url, opt = {}) => { if (dirty) { dirty = false; await fetch(B + '/api/drive-cache/clear', { method: 'POST' }) } const r = await fetch(B + url, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers || {}) } }); return { status: r.status, body: await r.json().catch(() => ({})) } }

const engine = spawn(process.execPath, [path.join(here, 'server.mjs')], { env: { ...process.env, DESIGN_MODEL: tmp, SMOKE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
let out = ''; engine.stdout.on('data', (d) => (out += d)); engine.stderr.on('data', (d) => (out += d))
const stop = (code) => { engine.kill(); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(code) }
setTimeout(() => { console.log('timed out\n' + out); stop(1) }, 60000)

for (let i = 0; i < 40 && !/Design Engine on/.test(out); i++) await new Promise((r) => setTimeout(r, 250))
for (let i = 0; i < 40; i++) { try { if ((await fetch(B + '/api/health')).ok) break } catch { /* not listening yet */ } await new Promise((r) => setTimeout(r, 250)) }
try {
  const h = await j('/api/health'); ok(h.status === 200 && h.body.engine, `engine answers (${h.body.engine})`)
  const v = await j('/api/vocabulary'); ok(Array.isArray(v.body) && v.body.length >= 13, `vocabulary seeded (${v.body.length} styles)`)
  const t = await j('/api/taxonomy'); const chair = t.body.nodes?.find((n) => n.id === 'furniture/seating/chair'); const tile = t.body.nodes?.find((n) => n.id === 'surfaces/tiles/floor-tile')
  ok(t.body.nodes?.length > 50, `taxonomy (${t.body.nodes?.length} folders)`)
  ok(chair && ['front', 'side', 'axo', 'material'].every((k) => chair.slots.some((s) => s.key === k && s.required)), 'chair needs front, side, three-quarter and material images')
  ok(tile && ['face', 'seamless', 'reflection'].every((k) => tile.slots.some((s) => s.key === k)), 'tile needs face, seamless and reflection images')
  const vd = await j('/api/vendors', { method: 'POST', body: JSON.stringify({ name: 'Smoke Test Vendor', city: 'Mangaluru', categories: 'Furniture' }) }); ok(vd.body.id === 'smoke-test-vendor', 'vendor created')
  const a = await j('/api/assets', { method: 'POST', body: JSON.stringify({ category: 'furniture/seating/chair', vendor_id: 'smoke-test-vendor', fields: { name: 'Test chair', price_inr: '12,000', price_unit: 'piece', width_mm: 450 } }) })
  ok(a.body.id && a.body.price_inr === 12000, 'asset created, price parsed')
  ok(fs.existsSync(path.join(tmp, 'Library', 'Furniture', 'Seating', 'Chair', a.body.id, 'asset.json')), 'asset stored in Library/Furniture/Seating/Chair')
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  const fd = new FormData(); fd.append('files', new Blob([png], { type: 'image/png' }), 'front.png')
  const up = await fetch(`${B}/api/assets/${a.body.id}/images/front`, { method: 'POST', body: fd }); ok(up.status === 200, 'front image uploaded')
  const full = await j('/api/assets/' + a.body.id); ok(full.body.slots?.find((s) => s.key === 'front')?.original, 'front image listed on the asset')
  ok(!full.body.missing?.includes('Side view') && Array.isArray(full.body.photos), 'views are not required: an asset shows the photos it has')
  const list = await j('/api/assets?cat=furniture'); ok(list.body.length === 1, 'asset found in the Furniture folder')
  const vl = await j('/api/vendors'); ok(vl.body.find((x) => x.id === 'smoke-test-vendor')?.assetCount === 1, 'vendor library counts the asset')
  const q = await j(`/api/assets/${a.body.id}/codex`, { method: 'POST', body: JSON.stringify({ kind: 'tag' }) }); ok(q.body.id, 'Codex tag job queued')
  const jobs = await j('/api/jobs'); ok(jobs.body.some((x) => x.type === 'asset-tag'), 'job listed')
  const cq = await j('/api/queue/clear', { method: 'POST', body: '{"running":true}' }); ok(cq.status === 200 && typeof cq.body.waiting === 'number', `queue cleared (${cq.body.waiting} waiting, ${cq.body.stopped} stopped)`)
  // 30 Nov: pause the queue, run one job by hand, resume
  const qp_pz = await j('/api/queue/pause', { method: 'POST', body: '{}' }), qp_pj = (await j('/api/jobs', { method: 'POST', body: JSON.stringify({ type: 'ping' }) })).body
  await new Promise((r) => setTimeout(r, 400))
  const qp_pq = (await j('/api/queue')).body, qp_pst = (await j('/api/jobs/' + qp_pj.id)).body.status
  ok(qp_pz.status === 200 && qp_pq.held === true && qp_pst === 'queued' && (await j('/api/summary')).body.held === true, 'Pause all: a new job waits in the queue and nothing starts by itself')
  const qp_pr = await j('/api/jobs/' + qp_pj.id + '/run', { method: 'POST', body: '{}' }), qp_pst2 = (await j('/api/jobs/' + qp_pj.id)).body.status
  ok(qp_pr.status === 200 && qp_pst2 !== 'queued' && (await j('/api/jobs/' + qp_pj.id + '/run', { method: 'POST', body: '{}' })).status !== 200, 'Run starts one waiting job while the queue is paused (and only a waiting job)')
  const qp_pres = await j('/api/queue/resume', { method: 'POST', body: '{}' }); ok(qp_pres.status === 200 && (await j('/api/queue')).body.held === false, 'Resume: the queue runs by itself again')
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  await new Promise((r) => setTimeout(r, 1500))
  const after = await j('/api/jobs'); ok(!after.body.some((x) => x.status === 'queued'), 'nothing left waiting')
  const dc = await j('/api/jobs-clear', { method: 'POST', body: '{}' }); ok(dc.status === 200 && dc.body.removed >= 1, `finished job records deleted (${dc.body.removed})`)
  // the test copy of Accord CRM (engine/crm.mjs)
  const crm = (body) => fetch(B + '/crm-api', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) }).then((r) => r.json())
  ok((await crm({ action: 'ping' })).empty === true, 'test CRM starts empty')
  await crm({ action: 'seed', db: { settings: [{ id: 'main', authMode: 'password' }], users: [{ id: 'U-1', username: 'tester', name: 'Tester', appRole: 'admin' }], vendors: [{ id: 'V-001', name: 'Smoke Stone Co', city: 'Mangaluru', category: 'Stone', status: 'Approved', bankAccount: '123456' }],
    units: [{ unit: '1203', type: '3 BHK', area: 2205, floor: 12 }], clients: [{ bookingId: 'B-1203', clientId: 'C-1203', unit: '1203', name: 'Asha Rao', phone: '9999999999' }],
    accordSessions: [{ id: 'AX-1', buyer: 'Asha Rao', unitRef: '1203', recordId: 'C-1203', residence: '3 BHK', style: 'contemporary', style1: 'Contemporary', style2: 'Modern', style3: 'Biophilic', styleMix: '1st Contemporary 82% · 2nd Modern 64% · 3rd Biophilic 40%', intensity: 'Balanced', intensityPct: 50, updatedAt: '2026-11-19T10:00:00Z' },
      { id: 'AX-2', buyer: 'Ravi Walk-in', residence: '4 BHK Sky Residence', style: 'industrial', style1: 'Industrial', style2: 'Modern', style3: 'Mid-Century Modern', intensity: 'Maximalistic', intensityPct: 72, updatedAt: '2026-11-19T11:00:00Z' }] } })
  const li = await crm({ action: 'login', username: 'tester', password: 'Accord2026' }); ok(li.token && li.user?.appRole === 'admin', 'test CRM sign-in with the temporary password')
  const sn = await crm({ action: 'login', username: 'sanath', password: 'Accord2026' }); ok(sn.token && sn.user?.appRole === 'admin' && sn.user.name === 'Sanath', 'Sanath has an admin account in the test copy')
  const pl = await crm({ action: 'pull', token: li.token }); ok(pl.db?.users?.length >= 1 && pl.db.users.every((x) => !('pwHash' in x) && !('totpSecret' in x)), 'pull sends the data without sign-in secrets')
  await crm({ action: 'push', token: li.token, ops: [{ coll: 'projects', op: 'upsert', rec: { id: 'PR-009', name: 'Smoke project' }, isNew: true }] })
  await new Promise((r) => setTimeout(r, 800))
  ok(JSON.parse(fs.readFileSync(path.join(tmp, 'CRM_Test_Data', 'db.json'), 'utf8')).projects?.some((x) => x.id === 'PR-009'), 'test CRM saves to CRM_Test_Data')
  const mv = (await j('/api/vendors')).body.find((x) => x.crm_id === 'V-001'); ok(mv && !JSON.stringify(mv).includes('123456'), 'directory vendor mirrored to the engine, without bank details')
  const lk = await j('/api/crm/link', { method: 'POST', body: JSON.stringify({ crm: { id: 'PR-009', name: 'Smoke project' }, facts: { unitNo: '101', name: 'Smoke Buyer', type: '3 BHK' }, session: { id: 'S-1', persona: 'Quiet minimalist' } }) })
  ok(lk.body.project?.crmId === 'PR-009' && lk.body.project.rooms.length > 0 && lk.body.project.style === 'minimalism', 'Accord project linked to the engine, style from the experience')
  ok((await fetch(B + '/files/CRM_Test_Data/db.json')).status === 403, 'test CRM data is never served as a file')
  // the style survey (engine/survey.mjs)
  const sv = await j('/api/survey'); ok(sv.status === 200 && sv.body.questions.length >= 1 && Object.keys(sv.body.styles).length === 6 && !sv.body.styles.minimalism && !sv.body.styles.industrial && !JSON.stringify(sv.body.questions).includes('industrial') && sv.body.pairs?.length >= 5, `style survey loads (${sv.body.questions?.length} questions, ${sv.body.pairs?.length} pairs, 7 styles)`)
  const qs = sv.body.questions.map((q) => ({ title: q.title, text: q.text, opts: q.opts.map((o) => ({ img: o.img, text: o.text, find: o.find, styles: o.styles })) }))
  qs.push({ title: 'Smoke', text: 'Which?', opts: [{ text: 'Glass', styles: { modern: 3, minimalism: 2 } }, { text: 'Teak', styles: { traditional: 3, industrial: 1 } }] })
  const sp = await j('/api/survey', { method: 'PUT', body: JSON.stringify({ questions: qs }) }); const last = sp.body.questions?.at(-1)
  ok(sp.status === 200 && last?.label === `${String(qs.length).padStart(2, '0')} · Smoke` && last.opts[0].styles.minimalism === undefined && last.opts[1].scores.SETTLER === 3, 'survey saved: numbered label, only the seven styles, persona points from the styles')
  const one = await j('/api/survey', { method: 'PUT', body: JSON.stringify({ questions: [{ title: 'x', text: 'y', opts: [{ text: 'only one', styles: { modern: 3 } }] }] }) }); ok(one.status >= 400, 'a question with one answer is refused')
  const ex = (await j('/api/survey/experience')).body; ok(ex.questions.length === qs.length && ex.pairs[0].label === `Visual 01 of ${String(ex.pairs.length).padStart(2, '0')}` && ['a', 'b'].includes(ex.pairs[0].maximal), 'the experience gets both parts')
  ok(ex.pairs.length === 7 && ex.pairs.every((p) => p.mid?.img && p.mid.caption && p.text.length <= 40), 'Part 2: three photos per question, short questions')
  const badPair = await j('/api/survey', { method: 'PUT', body: JSON.stringify({ pairs: [{ axis: 'colour', text: 'x', a: { caption: 'A' }, b: { caption: 'B' } }] }) }); ok(badPair.status >= 400, 'a pair must measure one of the five things')
  const lk2 = await j('/api/crm/link', { method: 'POST', body: JSON.stringify({ crm: { id: 'PR-010', name: 'Survey project' }, facts: { unitNo: '102', name: 'Survey Buyer', type: '3 BHK' }, session: { id: 'S-2', style: 'traditional', styleMix: '1st Traditional 90% · 2nd Modern 70%' } }) })
  ok(lk2.body.project?.style === 'traditional' && /1st Traditional/.test(lk2.body.project.brief), "the survey's 1st style becomes the residence style")
  // Part 1 from the photo pool (Style_Data/<Style>/image_NNN/image_NNN.jpg + .txt with the 1st, 2nd and 3rd style)
  const sd = path.join(tmp, 'Style_Data'), JPG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64')
  const put = (st, n, p) => { const d = path.join(sd, st, `image_${n}`); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `image_${n}.jpg`), JPG)
    fs.writeFileSync(path.join(d, `image_${n}.txt`), `Image ${Number(n)}\r\n\r\nFirst priority: ${p[0]}\r\nSecond priority: ${p[1]}\r\nThird priority: ${p[2]}\r\n\r\nOriginal file: x.jpg`) }
  const names = ['Modern', 'Contemporary', 'Mid-Century Modern', 'Farm House', 'Industrial', 'Traditional', 'Biophilic']; let n = 1
  names.forEach((st, i) => { for (let k = 0; k < 6; k++) put(st, String(n++).padStart(3, '0'), [st, names[(i + 1) % 7], names[(i + 2) % 7]]) })
  fs.mkdirSync(path.join(sd, 'Modern', 'image_999'), { recursive: true }); fs.writeFileSync(path.join(sd, '.DS_Store'), 'x')
  const im = await j('/api/survey/import-style-data', { method: 'POST', body: '{}' }); ok(im.status === 200 && im.body.total === 42 && im.body.skipped.length === 1, `Style_Data imported (${im.body.total} photos, ${im.body.skipped?.length} skipped)`)
  const pv = (await j('/api/survey')).body, e48 = pv.pool?.find((e) => e.img === 'sd-001')
  ok(e48 && e48.styles.modern === 3 && e48.styles.contemporary === 2 && e48.styles['mid-century-modern'] === 1 && pv.pool.find((e) => e.img === 'sd-019').styles['farm-house'] === 3, '1st, 2nd and 3rd priority give 3, 2 and 1 points')
  const ind = pv.pool.find((e) => e.img === 'sd-025'); ok(JSON.stringify(ind.styles) === JSON.stringify({ traditional: 3, biophilic: 2 }) && !JSON.stringify(pv.pool).includes('industrial'), 'Industrial is out: a photo with it 1st moves its next styles up')
  const rf = path.join(tmp, 'Reference_Images'), rfl = fs.existsSync(path.join(rf, 'Living')) ? fs.readdirSync(path.join(rf, 'Living')) : []
  ok(rfl.includes('sd-001 - 1st Modern - 2nd Contemporary - 3rd Mid-Century Modern.jpg') && fs.readFileSync(path.join(rf, 'index.csv'), 'utf8').includes('"sd-025","') && fs.existsSync(path.join(rf, 'Dining')), 'Reference_Images: a folder per space, each photo named with its styles, and index.csv')
  // Pinterest hunt: the job studies the team's photos; found images wait; approve / set aside
  const hj = (await j('/api/references/hunt', { method: 'POST', body: JSON.stringify({ style: 'traditional' }) })).body, hjob = (await j('/api/jobs/' + hj.jobs?.[0]?.id)).body
  ok(hj.queued === 1 && /style-notes\.md/.test(hjob.prompt || '') && /Traditional/.test(hjob.prompt) && hjob.images?.length >= 1 && /Style_Data/.test(hjob.images[0]) && /ref-0001/.test(hjob.prompt), 'Find on Pinterest: Codex studies the team\'s photos of the style first')
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  const cd = path.join(tmp, 'Reference_Images', '_candidates', 'traditional'); fs.mkdirSync(cd, { recursive: true }); ['ref-0001.jpg', 'ref-0002.jpg', 'ref-0003.jpg'].forEach((f) => fs.writeFileSync(path.join(cd, f), JPG))
  fs.writeFileSync(path.join(cd, 'candidates.json'), JSON.stringify({ style: 'traditional', items: [{ file: 'ref-0001.jpg', space: 'dining', ranks: ['traditional', 'contemporary', 'industrial'], source_url: 'https://pin.it/x', why: 'carved wood' }, { file: 'ref-0002.jpg', space: 'living', ranks: ['traditional'] }] }))
  const cv = (await j('/api/references/candidates')).body.styles.find((x) => x.id === 'traditional')
  ok(cv.pending.length === 3 && JSON.stringify(cv.pending[0].ranks) === '["traditional","contemporary"]' && cv.pending[0].space === 'dining', 'found images wait for approval, with their styles (no Industrial) and space')
  await j('/api/references/candidates/traditional/edit', { method: 'POST', body: JSON.stringify({ file: 'ref-0002.jpg', space: 'kitchen' }) })
  const before = (await j('/api/survey')).body.pool.length, ap = (await j('/api/references/approve', { method: 'POST', body: JSON.stringify({ style: 'traditional', files: ['ref-0001.jpg', 'ref-0002.jpg'] }) })).body
  const pv2 = (await j('/api/survey')).body, novel = pv2.pool.slice(-2)
  const nn = novel[0]?.img.slice(3), ntxt = path.join(tmp, 'Style_Data', 'Traditional', `image_${nn}`, `image_${nn}.txt`)
  ok(ap.approved === 2 && pv2.pool.length === before + 2 && novel[0].space === 'dining' && novel[1].space === 'kitchen' && novel[0].styles.traditional === 3 && fs.existsSync(ntxt)
    && /First priority: Traditional\r\nSecond priority: Contemporary/.test(fs.readFileSync(ntxt, 'utf8')) && fs.existsSync(path.join(tmp, 'Reference_Images', 'Dining', `sd-${nn} - 1st Traditional - 2nd Contemporary.jpg`)), 'approving adds the image to Style_Data (photo + .txt), the pool and Reference_Images')
  const rj = (await j('/api/references/reject', { method: 'POST', body: JSON.stringify({ style: 'traditional', files: ['ref-0003.jpg'] }) })).body
  ok(rj.rejected === 1 && fs.existsSync(path.join(cd, '_rejected', 'ref-0003.jpg')) && (await j('/api/references/candidates')).body.styles.find((x) => x.id === 'traditional').pending.length === 0, 'set aside: moved to _rejected, not deleted')
  // a hunt per space: 100 living rooms, kitchens, … across the styles
  const hs = (await j('/api/references/hunt', { method: 'POST', body: JSON.stringify({ spaces: true }) })).body, kj = (await j('/api/jobs/' + hs.jobs.find((x) => x.styleId === 'space-kitchen').id)).body
  ok(hs.queued === 8 && /Kitchen \(room id kitchen\)/.test(kj.prompt) && /Every image must show this space/.test(kj.prompt) && /Kitchen/.test(kj.label), 'Find 100 for every space: eight searches, one per space')
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  const kd = path.join(tmp, 'Reference_Images', '_candidates', 'space-kitchen'); fs.mkdirSync(kd, { recursive: true }); fs.writeFileSync(path.join(kd, 'ref-0001.jpg'), JPG); fs.writeFileSync(path.join(kd, 'ref-0002.jpg'), JPG)
  fs.writeFileSync(path.join(kd, 'candidates.json'), JSON.stringify({ space: 'kitchen', items: [{ file: 'ref-0001.jpg', ranks: ['modern', 'contemporary'] }] }))
  const kv = (await j('/api/references/candidates')).body.styles.find((x) => x.id === 'space-kitchen')
  ok(kv.kind === 'space' && kv.name === 'Kitchen' && kv.pending[0].space === 'kitchen' && kv.pending[1].ranks.length === 0, 'space candidates carry their space; one without a style waits for it')
  const ka = (await j('/api/references/approve', { method: 'POST', body: JSON.stringify({ style: 'space-kitchen' }) })).body
  ok(ka.approved === 1 && ka.skipped === 1 && fs.readdirSync(path.join(tmp, 'Reference_Images', 'Kitchen')).some((f) => / - 1st Modern - 2nd Contemporary\.jpg$/.test(f)), 'approving a space: the ones with a style go in, the rest keep waiting')
  // add candidates by image link (collected in the browser): downloaded into the folder, links never twice
  fs.writeFileSync(path.join(tmp, 'Reference_Images', 'link-test.jpg'), Buffer.concat([JPG, Buffer.alloc(6000)]))
  const lu = B + '/files/Reference_Images/link-test.jpg', la = (await j('/api/references/candidates/space-dining/add', { method: 'POST', body: JSON.stringify({ items: [{ image_url: lu, source_url: 'https://example.com/pin/1/', ranks: ['modern', 'traditional'], why: 'walnut table' }, { image_url: lu }, { image_url: 'ftp://x/y.jpg' }, { image_url: B + '/crm/experience/library/quiz/sd-001.jpg' }] }) })).body
  const dv = (await j('/api/references/candidates')).body.styles.find((x) => x.id === 'space-dining')
  ok(la.added === 1 && la.skipped === 2 && la.failed.length === 1 && dv.pending.length === 1 && dv.pending[0].file === 'ref-0001.jpg' && dv.pending[0].space === 'dining' && dv.pending[0].ranks.join() === 'modern,traditional', 'images added by link: downloaded, tagged, the same link and tiny images skipped')
  ok((await j('/api/references/candidates/space-dining/add', { method: 'POST', body: JSON.stringify({ items: [{ image_url: lu }] }) })).body.skipped === 1, 'a link already in the folder is not added again')
  const lr = B + '/files/Reference_Images/link-test.jpg?r', rv = (await j('/api/references/candidates/space-kitchen/add', { method: 'POST', body: JSON.stringify({ review: true, items: [{ image_url: lr + '1' }, { image_url: lr + '2' }] }) })).body
  const rl = (await j('/api/references/review/space-kitchen')).body.items, kb = (await j('/api/references/candidates')).body.styles.find((x) => x.id === 'space-kitchen').pending.length
  ok(rv.added === 2 && rl.length === 2 && fs.existsSync(path.join(tmp, '_review', 'space-kitchen', rl[0].file)) && kb === 1, 'review downloads stay out of the reference folder')
  const kp = (await j('/api/references/review/space-kitchen/keep', { method: 'POST', body: JSON.stringify({ items: [{ file: rl[0].file, ranks: ['modern', 'contemporary'] }] }) })).body, dp = (await j('/api/references/review/space-kitchen/drop', { method: 'POST', body: JSON.stringify({ files: [rl[1].file] }) })).body
  const kw = (await j('/api/references/candidates')).body.styles.find((x) => x.id === 'space-kitchen').pending
  ok(kp.kept === 1 && dp.dropped === 1 && kw.length === 2 && kw.some((x) => x.ranks.join() === 'modern,contemporary') && (await j('/api/references/review/space-kitchen')).body.items.length === 0, 'only the images kept after checking go into the reference folder; the rest are deleted')
  // a space section also shows that space's images found under the styles; sections can be deleted and brought back
  await j('/api/references/candidates/space-dining/add', { method: 'POST', body: JSON.stringify({ items: [] }) })
  const md = path.join(tmp, 'Reference_Images', '_candidates', 'modern'); fs.mkdirSync(md, { recursive: true }); fs.writeFileSync(path.join(md, 'ref-0001.jpg'), JPG)
  fs.writeFileSync(path.join(md, 'candidates.json'), JSON.stringify({ items: [{ file: 'ref-0001.jpg', space: 'balcony', ranks: ['modern'] }] }))
  const svw = (await j('/api/references/candidates')).body.styles, bal = svw.find((x) => x.id === 'space-balcony')
  ok(bal.pending.some((c) => c.from === 'modern' && c.file === 'ref-0001.jpg'), 'a space section shows the waiting images of that space found under the styles')
  await j('/api/references/candidates/space-balcony/hide', { method: 'POST', body: '{}' })
  const hv = (await j('/api/references/candidates')).body.styles.find((x) => x.id === 'space-balcony')
  await j('/api/references/candidates/space-balcony/show', { method: 'POST', body: '{}' })
  ok(hv.hidden === true && (await j('/api/references/candidates')).body.styles.find((x) => x.id === 'space-balcony').hidden === false && fs.existsSync(path.join(md, 'ref-0001.jpg')), 'a section can be deleted from the page and brought back; its files stay')
  // the checking job: Codex looks at the downloads next to the team's photos; its decisions keep or delete them
  const cr = (await j('/api/references/candidates/modern/add', { method: 'POST', body: JSON.stringify({ review: true, items: [{ image_url: lr + '3', space: 'living' }, { image_url: lr + '4', space: 'living' }] }) })).body
  const ck = await j('/api/references/check/modern', { method: 'POST', body: '{}' }); await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  const rvd = path.join(tmp, '_review', 'modern'), qzf = (await j('/api/references/review/modern')).body.items.map((x) => x.file)
  ok(cr.added === 2 && ck.status === 200 && /compare|LOOK/i.test(ck.body.prompt) && /decisions\.json/.test(ck.body.prompt) && ck.body.cwd === '_review/modern', 'Find on Pinterest: the downloads wait in _review for a Codex check against the team\'s photos')
  fs.writeFileSync(path.join(rvd, 'decisions.json'), JSON.stringify({ keep: [{ file: qzf[0], ranks: ['modern', 'contemporary'], space: 'kitchen', why: 'walnut' }], drop: [qzf[1]] }))
  const apx = (await j('/api/references/review/modern/apply', { method: 'POST', body: '{}' })).body, mvx = (await j('/api/references/candidates')).body.styles.find((x) => x.id === 'modern')
  ok(apx.kept === 1 && apx.dropped === 1 && mvx.pending.some((c) => c.space === 'kitchen' && c.ranks.join() === 'modern,contemporary') && !fs.existsSync(path.join(rvd, qzf[1])), 'after the check only the matching images wait for approval; the others are deleted')
  // ── 23 Nov: typology rooms, mood boards, render rounds, learning, vendor collections ──
  const q_mbm = (await j('/api/moodboards')).body, q_t5 = q_mbm.typologies.find((x) => x.id === '5bhk'), q_t2 = q_mbm.typologies.find((x) => x.id === '2bhk')
  ok(q_t2.rooms[0].id === 'foyer' && q_t2.rooms.some((r) => r.id === 'pooja') && q_t5.name === '5 BHK Duplex' && ['staircase', 'upper-lounge', 'terrace', 'family-lounge', 'study'].every((k) => q_t5.rooms.some((r) => r.id === k)) && !q_t2.rooms.some((r) => r.id === 'staircase'), 'typologies: missing rooms added (foyer, pooja, utility; lounge and study for 4–5 BHK; the 5 BHK duplex upper floor)')
  ok(q_mbm.styles.some((x) => x.id === 'modern') && !q_mbm.styles.some((x) => x.id === 'farm-house'), 'mood-board matrix: the primary styles and combinations (no secondary-only styles)')
  const q_mb = (await j('/api/moodboards/2bhk/modern/living')).body
  ok(q_mb.board.items.some((x) => x.type === 'colour') && q_mb.board.items.some((x) => x.type === 'text') && q_mb.room.frames.length === 2, 'a board is made the first time it is opened: title, palette (and a reference photo / products when there are some)')
  const q_its = [...q_mb.board.items, { id: 'zz', type: 'colour', x: 10, y: 10, w: 50, h: 50, hex: '#123abc' }, { id: 'bad', type: 'script', x: 'a', text: '<b>' }]
  const q_pb = (await j('/api/moodboards/2bhk/modern/living', { method: 'PUT', body: JSON.stringify({ items: q_its }) })).body
  ok(q_pb.items.length === q_its.length && q_pb.items.find((x) => x.id === 'zz').hex === '#123ABC' && q_pb.items.find((x) => x.id === 'bad').type === 'text' && (await j('/api/moodboards')).body.made['2bhk/modern/living'], 'the board is edited and saved (items cleaned)')
  const q_rq = await j('/api/moodboards/2bhk/modern/living/render', { method: 'POST', body: '{}' })
  ok(q_rq.status === 200 && q_rq.body.type === 'render-board' && /round-01\.png/.test(q_rq.body.prompt) && /NO base render/.test(q_rq.body.prompt) && /nothing learned yet/.test(q_rq.body.prompt), 'Render: a Codex job from the board (first round, no base render yet)')
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  const q_bd = path.join(tmp, 'Moodboards', '2bhk', 'modern', 'living'); fs.mkdirSync(path.join(q_bd, 'renders'), { recursive: true }); fs.writeFileSync(path.join(q_bd, 'renders', 'round-01.png'), JPG)
  fs.writeFileSync(path.join(q_bd, 'rounds.json'), JSON.stringify({ rounds: [{ n: 1, file: 'round-01.png', boxes: [], note: '' }] }))
  const q_PNG1 = 'data:image/png;base64,' + Buffer.from(JPG).toString('base64')
  const q_fbk = await j('/api/moodboards/2bhk/modern/living/rounds/1/feedback', { method: 'POST', body: JSON.stringify({ note: 'too bright', boxes: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.2, note: 'make the sofa tobacco leather' }], marked: q_PNG1 }) })
  const q_rq2 = await j('/api/moodboards/2bhk/modern/living/render', { method: 'POST', body: '{}' })
  ok(q_fbk.status === 200 && fs.existsSync(path.join(q_bd, 'renders', 'round-01-marked.png')) && /round-02\.png/.test(q_rq2.body.prompt) && /Box 1 \(10% from left/.test(q_rq2.body.prompt) && /tobacco leather/.test(q_rq2.body.prompt) && /Don't \(Living\): make the sofa tobacco leather/.test(q_rq2.body.prompt), 'feedback boxes go into the next round, and into what the style has learned')
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  await j('/api/moodboards/2bhk/modern/living/rounds/1/final', { method: 'POST', body: JSON.stringify({ why: 'warm and calm' }) })
  const q_lrn = (await j('/api/moodboards-learning/modern')).body.text
  ok(/Do \(Living, approved round 1\): warm and calm/.test(q_lrn) && (await j('/api/moodboards/2bhk/modern/living')).body.rounds[0].final === true, 'approving a round marks it final and records what to do')
  // 26 Nov: a board per frame, opened from the typology style page
  const q_fb = (await j('/api/moodboards/2bhk/modern/living~f2')).body
  ok(q_fb.frame?.id === 'f2' && q_fb.frame.index === 2 && q_fb.board.items.length > 0 && fs.existsSync(path.join(tmp, 'Moodboards', '2bhk', 'modern', 'living', 'f2', 'board.json')) && (await j('/api/moodboards')).body.made['2bhk/modern/living~f2'], 'a frame opens its own board (copied from the room board), saved under the frame')
  const q_fr = await j('/api/moodboards/2bhk/modern/living~f2/render', { method: 'POST', body: '{}' })
  ok(q_fr.status === 200 && q_fr.body.type === 'render-board' && /round-01\.png/.test(q_fr.body.prompt) && q_fr.body.prompt.includes(q_fb.frame.name) && /living[\\/]f2$/.test(q_fr.body.cwd), 'Render from a frame board renders that frame (its own rounds)')
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  ok((await j('/api/moodboards/2bhk/modern/living~f9')).status === 404 || (await j('/api/moodboards/2bhk/modern/living~f9')).status === 400, 'an unknown frame is refused')
  // 1 Dec: the render brief (ceiling, light, sea) and the render language every render is taught
  const L_b = (await j('/api/moodboards/2bhk/modern/living~f2')).body
  ok(L_b.brief?.ceiling === 'perimeter-cove' && L_b.brief.light === 'golden-hour' && L_b.brief.sea === true && L_b.options.ceilings.length >= 15 && L_b.options.lights.length === 5 && L_b.language.trained?.photos > 0, 'a board has a render brief with the style\'s default ceiling, golden hour and the sea view, and the language is in place')
  const L_p = await j('/api/moodboards/2bhk/modern/living~f2/brief', { method: 'PUT', body: JSON.stringify({ ceiling: 'timber-planks', light: 'night', notes: 'keep the oak floor' }) })
  const L_t = (await j('/api/moodboards/2bhk/modern/living~f2/language')).body.text
  ok(L_p.status === 200 && L_p.body.ceiling === 'timber-planks' && /Ceiling: Timber planks/.test(L_t) && /### Light: Night/.test(L_t) && /Arabian Sea/.test(L_t) && /Placement in this room \(living\)/.test(L_t) && /keep the oak floor/.test(L_t) && /Style: modern/.test(L_t), 'the brief is saved and the language sent is the one for this room, ceiling, light and style')
  ok((await j('/api/moodboards/2bhk/modern/living~f2/brief', { method: 'PUT', body: JSON.stringify({ ceiling: 'no-such' }) })).body.ceiling === 'perimeter-cove', 'an unknown ceiling falls back to the style default')
  await j('/api/moodboards/2bhk/modern/living~f2/brief', { method: 'PUT', body: JSON.stringify({ ceiling: 'timber-planks', sea: false }) })
  const L_r = (await j('/api/moodboards/2bhk/modern/living~f2/render', { method: 'POST', body: '{}' })).body
  ok(/THE RENDER LANGUAGE/.test(L_r.prompt) && /Timber planks/.test(L_r.prompt) && /do not add a sea view/.test(L_r.prompt) && !/\{\{language\}\}/.test(L_r.prompt), 'a render is taught the language (here without the sea, as the brief says)')
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  ok((await j('/api/moodboards/2bhk/contemporary--modern/master-bedroom~f1/language')).body.text.includes('Placement in this room (bedroom)') && (await j('/api/moodboards/3bhk/traditional/bath-2~f1')).body.brief.ceiling === 'cornice-rose', 'bedrooms get the bedroom placement, a bathroom of a traditional board gets its default ceiling')
  await j('/api/queue/pause', { method: 'POST', body: '{}' })
  const L_tr = await j('/api/render-language/train', { method: 'POST', body: '{}' })
  const L_job = (await j('/api/jobs/' + L_tr.body.id)).body
  ok(L_tr.status === 200 && L_job.type === 'render-language' && /Reference_Images/.test(L_job.prompt) && fs.existsSync(path.join(tmp, L_tr.body.kept, 'placement.md')) && (await j('/api/render-language/train', { method: 'POST', body: '{}' })).body.already, 'Train again queues one Codex job that re-reads the reference photos; the old language is kept in _history')
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) }); await j('/api/queue/resume', { method: 'POST', body: '{}' })
  const q_vs = (await j('/api/vendor-sources', { method: 'POST', body: JSON.stringify({ text: '1. https://studio-one.example.com/collections/furniture?srsltid=abc 2. https://maker-two.example.in/lamps not-a-link' }) })).body
  ok(q_vs.added === 2 && q_vs.sources.some((x) => x.url === 'https://studio-one.example.com/collections/furniture') && q_vs.sources.some((x) => x.id === 'objectry-com'), 'vendor list: links added once, tracking parameters removed')
  const { kindOf, sizesOf } = await import('./vendorimport.mjs')
  ok(kindOf('Armchair', 'Ella Lounge Chair') === 'furniture/seating/armchair' && kindOf('', 'Brass Pendant Lamp') === 'lighting/pendant' && kindOf('Table', 'Dome Coffee Table') === 'furniture/tables/coffee-table' && kindOf('', 'Vigo - Fabric', 'GST') === null
    && sizesOf('Dimensions: W 80 x D 75 x H 90 cm').width_mm === 800 && sizesOf('180 x 90 x 75 cm').height_mm === 750 && sizesOf('32" x 30" x 31"').depth_mm === 762, 'vendor products: kind and sizes read from the catalogue')
  const q_sch = (await j('/api/schedule', { method: 'PUT', body: JSON.stringify({ vendors: 'weekly', pinterest: 'nonsense' }) })).body
  ok(q_sch.vendors === 'weekly' && q_sch.pinterest === 'off', 'the search schedule is off until the team turns it on')
  const q_dj = await j('/api/vendor-candidates/find', { method: 'POST', body: JSON.stringify({ count: 5 }) })
  ok(q_dj.status === 200 && q_dj.body.type === 'vendor-discover' && /find 5 NEW/.test(q_dj.body.prompt), 'Find new vendors: a Codex search that studies the team\'s photos (vendors wait for approval)')
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  // a Shopify store's catalogue is read by the engine itself: furniture and lighting become library assets, the rest is skipped, then Codex tags them
  const z_http = await import('node:http'), z_BIG = Buffer.concat([JPG, Buffer.alloc(5000)])
  const z_shop = z_http.createServer((rq, rs) => { if (rq.url.startsWith('/products.json')) { const pg = Number(new URL(rq.url, 'http://x').searchParams.get('page') || 1); rs.setHeader('content-type', 'application/json')
      return rs.end(JSON.stringify({ products: pg > 1 ? [] : [
        { title: 'Ella Lounge Chair', handle: 'ella', product_type: 'Armchair', body_html: '<p>Teak frame, cane back.</p><p>Dimensions: W 72 x D 80 x H 78 cm</p><p>Material: Teak and cane</p><p>Dispatch in 4 weeks</p>', tags: ['teak'], variants: [{ price: '45000.00', compare_at_price: '52000.00', available: true, sku: 'EL-1' }], options: [{ name: 'Colour', values: ['Natural', 'Walnut'] }], images: [{ src: 'http://127.0.0.1:' + z_shop.address().port + '/img/1.jpg' }] },
        { title: 'Halo Brass Pendant', handle: 'halo', product_type: 'Lighting', body_html: '<p>Brass pendant, 40 cm diameter.</p>', variants: [{ price: '18000', available: false }], images: [{ src: 'http://127.0.0.1:' + z_shop.address().port + '/img/2.jpg' }] },
        { title: 'Gift card', handle: 'gift', product_type: 'Gift Card', variants: [{ price: '1000' }], images: [] }] })) }
    if (rq.url.startsWith('/img/')) { rs.setHeader('content-type', 'image/jpeg'); return rs.end(z_BIG) } rs.statusCode = 404; rs.end() })
  await new Promise((r) => z_shop.listen(0, '127.0.0.1', r)); const z_shopUrl = `http://127.0.0.1:${z_shop.address().port}/collections/furniture`
  await j('/api/vendor-sources', { method: 'POST', body: JSON.stringify({ urls: [z_shopUrl] }) }); const z_sid0 = (await j('/api/vendor-sources')).body.find((x) => x.url === z_shopUrl).id
  await j(`/api/vendor-sources/${z_sid0}/import`, { method: 'POST', body: '{}' }); let z_src0; for (let k = 0; k < 40; k++) { await new Promise((r) => setTimeout(r, 250)); z_src0 = (await j('/api/vendor-sources')).body.find((x) => x.id === z_sid0); if (z_src0.status?.state === 'done') break }
  const z_lib0 = (await j('/api/assets')).body, z_chair = (z_lib0.items || z_lib0).find((a) => a.name === 'Ella Lounge Chair'), z_full0 = z_chair && (await j('/api/assets/' + z_chair.id)).body
  const z_tj = (await j('/api/jobs')).body; const z_tagJob = (z_tj.jobs || z_tj).find((x) => x.type === 'vendor-tag')
  const z_tjp = z_tagJob ? (await j('/api/jobs/' + z_tagJob.id)).body.prompt : ''; ok(z_src0.kind === 'shopify' && z_src0.products === 2 && z_chair?.category === 'furniture/seating/armchair' && z_full0.fields.width_mm === 720 && z_full0.fields.price_inr === 45000 && z_full0.fields.compare_at_inr === 52000 && z_full0.fields.lead_time_days === 28 && /Teak and cane/.test(z_full0.fields.material) && z_chair.thumb
    && /Ella Lounge Chair/.test(z_tjp) && /Read the shipping policy this time: yes/.test(z_tjp) && /TEAM'S OWN REFERENCE PHOTOS/.test(z_tjp) && z_full0.photos?.[0]?.name.startsWith('photo-01') && z_chair.thumb.startsWith('/thumb/'), 'a Shopify vendor: products read with price, sizes, material, lead time and photos; gift cards skipped; Codex queued to tag them')
  // Codex's tags: style scores per product, and the vendor's delivery charge for every product
  const z_tagd = path.join(tmp, 'Vendors', z_src0.vendor, '_tag'); fs.writeFileSync(path.join(z_tagd, 'tags.json'), '﻿' + JSON.stringify({ products: { [z_chair.id]: { styles: { modern: 0.8, 'mid-century-modern': 0.9, contemporary: 0.5, traditional: 0.2, 'farm-house': 0.6, biophilic: 0.7 }, rooms: ['living'], colours: ['#8A5A2B'] } }, shipping: { rule: '₹1,500 per piece', charge_per_piece_inr: 1500 } }))
  const z_ap0 = await j('/api/jobs-apply-test', { method: 'POST', body: JSON.stringify({ id: z_tagJob.id }) })
  const z_chair2 = (await j('/api/assets/' + z_chair.id)).body, z_mbp = (await j('/api/moodboards/2bhk/modern/living/products')).body, z_mbt = (await j('/api/moodboards/2bhk/traditional/living/products')).body
  ok(z_ap0.status === 200 && z_chair2.ai?.tagVersion === 2 && z_chair2.ai?.styles?.modern === 0.8 && z_chair2.fields.transport_charge_inr === 1500 && z_mbp.some((x) => x.id === z_chair.id && x.transport_inr === 1500) && !z_mbt.some((x) => x.id === z_chair.id), 'tagged products appear only on the boards of the styles they suit, with the transport charge')
  // node view (1 Dec): only nodes wired into the Scene go into the render; the library by its folders; a product chosen for a render box
  { await j('/api/queue/pause', { method: 'POST', body: '{}' })
    const N_u = '/api/moodboards/2bhk/modern/living~f1', N_b = (await j(N_u)).body.board
    const N_its = [...N_b.items.filter((x) => x.type !== 'product'), { id: 'pa', type: 'product', assetId: z_chair.id, label: 'Wired Chair', x: 300, y: 40 }, { id: 'pb', type: 'product', assetId: z_chair.id, label: 'Loose Chair', x: 530, y: 40 }]
    const N_p = (await j(N_u, { method: 'PUT', body: JSON.stringify({ items: N_its, links: ['pa', 'nope', ...N_its.filter((x) => x.type !== 'product').map((x) => x.id)], scene: { x: 1200.4, y: 90 } }) })).body
    const N_p2 = (await j(N_u, { method: 'PUT', body: JSON.stringify({ items: N_its }) })).body
    ok(N_p.links.includes('pa') && !N_p.links.includes('pb') && !N_p.links.includes('nope') && N_p.scene.x === 1200 && N_p2.links.join() === N_p.links.join() && N_p2.scene.y === 90, 'the board keeps its wires and Scene position (unknown ids dropped)')
    const N_r = (await j(N_u + '/render', { method: 'POST', body: '{}' })).body
    ok(/Wired Chair/.test(N_r.prompt + JSON.stringify(N_r.images || [])) && !/Loose Chair/.test(N_r.prompt + JSON.stringify(N_r.images || [])), 'only the nodes connected to the Scene go into the render')
    await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
    const N_g = (await j(N_u + '/groups')).body, N_lk = (await j(N_u + '/products?all=1&like=' + encodeURIComponent(z_chair.id))).body
    ok(Array.isArray(N_g) && N_g.some((g) => g.depth === 0 && z_chair.category.startsWith(g.id) && g.all >= 1) && N_g.some((g) => g.id === z_chair.category) && N_lk.some((x) => x.id === z_chair.id) && N_lk.every((x) => x.category.startsWith(z_chair.category)), 'the product picker: library groups with counts, and "same kind" for Replace')
    const N_bd = path.join(tmp, 'Moodboards', '2bhk', 'modern', 'living', 'f1'); fs.mkdirSync(path.join(N_bd, 'renders'), { recursive: true }); fs.writeFileSync(path.join(N_bd, 'renders', 'round-01.png'), Buffer.from(JPG))
    fs.writeFileSync(path.join(N_bd, 'rounds.json'), JSON.stringify({ rounds: [{ n: 1, file: 'round-01.png', frame: 'f1', at: new Date().toISOString(), boxes: [], note: '' }] }))
    const N_fb = await j(N_u + '/rounds/1/feedback', { method: 'POST', body: JSON.stringify({ note: '', boxes: [{ x: 0.5, y: 0.1, w: 0.2, h: 0.2, note: '', product: { assetId: z_chair.id } }, { x: 0.1, y: 0.1, w: 0.1, h: 0.1, note: '' }] }) })
    const N_r2 = (await j(N_u + '/render', { method: 'POST', body: '{}' })).body
    ok(N_fb.status === 200 && (await j(N_u)).body.rounds[0].boxes.length === 1 && /Box 1 .*put THIS product here/.test(N_r2.prompt) && (N_r2.images || []).length > 0 && /Do \(Living\): the team chose/.test((await j('/api/moodboards-learning/modern')).body.text), 'a product chosen for a render box goes into the next render (prompt and image) and is learned')
    await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) }); await j('/api/queue/resume', { method: 'POST', body: '{}' }) }
  { const r1 = (await j('/api/assets/' + z_chair.id)).body
    const r2 = (await j('/api/assets/' + z_chair.id + '/ranks', { method: 'PUT', body: JSON.stringify({ ranks: ['contemporary', 'modern', 'nonsense', 'modern', 'biophilic'] }) })).body
    const r3 = (await j('/api/assets/' + z_chair.id + '/ranks', { method: 'PUT', body: JSON.stringify({ ranks: [] }) })).body
    ok(r1.ranks.join() === 'mid-century-modern,modern,biophilic' && r1.ranksBy === 'codex' && r2.ranks.join() === 'contemporary,modern,biophilic' && r2.ranksBy === 'team' && r3.ranksBy === 'codex', 'every asset has a 1st, 2nd and 3rd style preference (Codex\'s, or the team\'s when set)') }
  { const tr = await fetch(B + z_chair.thumb); const tb = Buffer.from(await tr.arrayBuffer()); ok(tr.status === 200 && /image\/jpeg/.test(tr.headers.get('content-type') || '') && tb.length > 0, 'product photos are shown as small previews (made once, kept off the Drive)') }
  z_shop.close()
  // sites that are not Shopify: the engine walks category pages (with ?page=N) and product pages, reading schema.org Product
  const w_ld = (o) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'http://schema.org/', '@type': 'Product', ...o })}</script>`
  const w_site = z_http.createServer((rq, rs) => { const u = new URL(rq.url, 'http://x'), P = (b) => { rs.setHeader('content-type', 'text/html'); rs.end('<html><body>' + b + '</body></html>') }, port = w_site.address().port, I = (n) => `http://localhost:${port}/uploads/products/${n}.jpg`
    if (u.pathname === '/categories/furniture' && !u.searchParams.get('page')) return P(w_ld({ name: 'Orchard Carved Dining Chair', image: I('chair_s'), sku: 'GL-1', offers: { '@type': 'Offer', url: `http://localhost:${port}/products/orchard-chair`, price: '34500.00', availability: 'http://schema.org/InStock' } }) + '<a href="/categories/furniture?page=2">2</a><a href="/cart">cart</a><a href="/blog/x">blog</a>')
    if (u.pathname === '/categories/furniture' && u.searchParams.get('page') === '2') return P(w_ld({ name: 'Brass Arc Floor Lamp', image: I('lamp_s'), offers: { url: `http://localhost:${port}/products/arc-lamp`, price: '22000' } }) + '<a href="/products/type/lamps">lamps</a>')
    if (u.pathname === '/products/type/lamps') return P('<a href="/products/nandi-lamp">Nandi</a><a href="/products/arc-lamp">Arc</a><a href="/products/ghost-chair">Ghost</a>')
    if (u.pathname === '/products/ghost-chair') return P(w_ld({ name: 'Ghost Lounge Chair', image: `http://localhost:${port}/missing/ghost.jpg` }))
    if (u.pathname === '/products/orchard-chair') return P(w_ld({ name: 'Orchard Carved Dining Chair', image: [I('chair-1'), I('chair-2')], description: 'Hand carved teak dining chair.', offers: { price: '34500' } }) + '<h1>Orchard</h1><p>Dimensions: W 55 x D 60 x H 95 cm</p><p>Material: Teak wood</p>')
    if (u.pathname === '/products/arc-lamp') return P(w_ld({ name: 'Brass Arc Floor Lamp', image: { '@type': 'ImageObject', url: I('arc-lamp-1') } }) + '<p>Size: H 180 cm</p>')
    if (u.pathname === '/products/nandi-lamp') return P(w_ld({ '@graph': [] }).replace('"@type":"Product",', '') + w_ld({ name: 'Nandi Lamp', image: I('nandi-lamp-1'), description: 'Table lamp in brass and linen.' }) + '<p>Dimensions ( cm / in ) H 45 / D 30 / W 30</p><p>How to buy Enquire</p>')
    if (u.pathname.startsWith('/uploads/')) { rs.setHeader('content-type', 'image/jpeg'); return rs.end(z_BIG) }
    rs.statusCode = 404; rs.end() })
  await new Promise((r) => w_site.listen(0, '127.0.0.1', r)); const w_url = `http://localhost:${w_site.address().port}/categories/furniture`
  const w_cf = z_http.createServer((rq, rs) => { rs.statusCode = 403; rs.end('<html><title>Just a moment...</title><script src="/cdn-cgi/challenge-platform/x"></script></html>') })
  await new Promise((r) => w_cf.listen(0, '0.0.0.0', r)); const w_cfu = `http://127.0.0.2:${w_cf.address().port}/furniture.html`
  await j('/api/vendor-sources', { method: 'POST', body: JSON.stringify({ urls: [w_url, w_cfu] }) }); const w_src = (await j('/api/vendor-sources')).body, w_id = w_src.find((x) => x.url === w_url).id, w_cid = w_src.find((x) => x.url === w_cfu).id
  await j(`/api/vendor-sources/${w_id}/import`, { method: 'POST', body: '{}' }); await j(`/api/vendor-sources/${w_cid}/import`, { method: 'POST', body: '{}' })
  let w_s, w_c; for (let k = 0; k < 200; k++) { await new Promise((r) => setTimeout(r, 300)); const all = (await j('/api/vendor-sources')).body; w_s = all.find((x) => x.id === w_id); w_c = all.find((x) => x.id === w_cid); if (['done', 'failed'].includes(w_s.status?.state) && ['done', 'failed'].includes(w_c.status?.state)) break }
  const w_lib = ((await j('/api/assets')).body.items || (await j('/api/assets')).body).filter((a) => a.vendor_id === w_s.vendor), w_ch = w_lib.find((a) => /Orchard/.test(a.name)), w_nl = w_lib.find((a) => /Nandi/.test(a.name))
  const w_chf = w_ch && (await j('/api/assets/' + w_ch.id)).body, w_nlf = w_nl && (await j('/api/assets/' + w_nl.id)).body
  ok(w_s.kind === 'web' && w_lib.length === 3 && w_ch?.category === 'furniture/seating/chair' && w_chf.fields.price_inr === 34500 && w_chf.fields.width_mm === 550 && w_chf.fields.height_mm === 950 && /Teak/.test(w_chf.fields.material) && w_ch.thumb
    && !w_lib.some((a) => /Ghost/.test(a.name)) && /1 left out \(no photo/.test(w_s.status.msg) && w_nl?.category === 'lighting/table-lamp' && w_nlf.fields.price_type === 'On request' && w_nlf.fields.height_mm === 450 && w_lib.some((a) => a.category === 'lighting/floor-lamp'), 'a vendor site without a Shopify catalogue: category pages and product pages read (price, sizes, material, photos; no price = on request; no photo = not added)')
  ok(w_c.status?.state === 'failed' && /bot check/.test(w_c.status.msg), 'a site behind a bot check is reported, not forced')
  w_site.close(); w_cf.close()
  await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  ok(e48.space === 'living' && pv.pool.find((e) => e.img === 'sd-002').space === 'dining' && pv.spaces.some((x) => x.id === 'master-bath') && pv.spaces.some((x) => x.id === 'powder'), 'every pool photo has the space it shows, from the apartment rooms')
  await j('/api/survey', { method: 'PUT', body: JSON.stringify({ part1: { mode: 'pool', rounds: 8, perRound: 4 } }) })
  const d1 = (await j('/api/survey/experience?seed=42')).body, d2 = (await j('/api/survey/experience?seed=42')).body, imgs = d1.questions.flatMap((q) => q.opts.map((o) => o.img))
  const firsts = d1.questions.map((q) => new Set(q.opts.map((o) => Object.entries(o.styles).find(([, w]) => w === 3)[0])).size)
  ok(d1.part1 === 'pool' && d1.questions.length === 8 && firsts.every((x) => x === 4) && new Set(imgs).size === 32 && JSON.stringify(d1.questions) === JSON.stringify(d2.questions), 'each session draws 8 rounds of 4 different styles, no photo twice, the same seed gives the same draw')
  const cnt = {}; d1.questions.forEach((q) => q.opts.forEach((o) => { const f = Object.entries(o.styles).find(([, w]) => w === 3)[0]; cnt[f] = (cnt[f] || 0) + 1 })); ok(Math.max(...Object.values(cnt)) - Math.min(...Object.values(cnt)) <= 1 && Object.keys(cnt).length === 6, 'every style is shown about as often (' + Object.values(cnt).join(',') + ')')
  const ph = await fetch(B + '/crm/experience/library/quiz/sd-001.jpg'); ok(ph.status === 200 && (await ph.arrayBuffer()).byteLength === JPG.length, 'pool photos are served from Style_Data')
  await j('/api/survey', { method: 'PUT', body: JSON.stringify({ part1: { mode: 'questions' } }) }); ok((await j('/api/survey/experience')).body.questions.length === qs.length, 'Part 1 can be switched back to the written questions')
  // typologies: rooms and frames; survey takers by typology; a project from a survey session takes the frames
  const ty = (await j('/api/typologies')).body; ok(ty.length === 4 && ty.map((t) => t.id).join() === '2bhk,3bhk,4bhk,5bhk' && ty[1].rooms.find((r) => r.id === 'living').frames.length === 2, 'four typologies, with rooms and frames (living: 2 frames)')
  const tf = new FormData(); tf.append('files', new Blob([JPG], { type: 'image/jpeg' }), 'living.jpg')
  const tu = await fetch(B + '/api/typologies/3bhk/frames/living/f1', { method: 'POST', body: tf }).then((r) => r.json()); ok(tu.readyCount === 1 && tu.rooms.find((r) => r.id === 'living').frames[0].image, 'a base render goes into a frame')
  const tk = (await j('/api/survey-takers')).body, asha = tk.takers.find((x) => x.id === 'AX-1'), ravi = tk.takers.find((x) => x.id === 'AX-2')
  ok(asha?.typology?.id === '3bhk' && asha.booking?.bookingId === 'B-1203' && !JSON.stringify(asha).includes('9999') && ravi?.typology?.id === '4bhk' && !ravi.booking && asha.style2 === 'Modern', 'survey takers: typology from the residence chosen, booking matched, no phone numbers')
  const np = await j('/api/projects/from-session', { method: 'POST', body: JSON.stringify({ sessionId: 'AX-1' }) }); const pj = np.body
  ok(np.status === 200 && pj.typology === '3bhk' && pj.style === 'contemporary--modern' && pj.framesCopied === 1 && pj.rooms.find((r) => r.id === 'living').frames.length === 2 && fs.existsSync(path.join(tmp, 'Projects', pj.id, 'rooms', 'living', 'blank', 'frame-f1.jpg')), 'Start project: rooms and frames from the typology, styles from the survey')
  ok((await j('/api/survey-takers')).body.takers.find((x) => x.id === 'AX-1').projectId === pj.id && (await j('/api/projects/from-session', { method: 'POST', body: JSON.stringify({ sessionId: 'AX-1' }) })).body.id === pj.id, 'a survey taker with a project opens it, not a second one')
  const fd2 = new FormData(); fd2.append('files', new Blob([JPG], { type: 'image/jpeg' }), 'living2.jpg'); await fetch(B + '/api/typologies/3bhk/frames/living/f2', { method: 'POST', body: fd2 })
  const sy = (await j(`/api/projects/${encodeURIComponent(pj.id)}/frames`, { method: 'POST', body: '{}' })).body; ok(sy.framesCopied === 1 && sy.rooms.find((r) => r.id === 'living').blank.length === 2, 'Frames from typology copies only new frames')
  // per style: sections from the Space vocabulary; a style's own render, else the one without a style
  const tsec = (await j('/api/typologies/3bhk')).body; ok(tsec.sections?.map((x) => x.id).join() === 'contemporary,mid-century-modern,modern,traditional' && tsec.sections[0].cards.map((c) => c.id).sort().join() === 'contemporary--biophilic,contemporary--farm-house,contemporary--mid-century-modern,contemporary--modern,contemporary--traditional' && tsec.sections.every((x) => x.cards.length === 5 && !x.cards.some((c) => c.id === x.id || c.id === x.id + '--' + x.id)), 'a typology opens on its primary styles; each offers every other style as its secondary, never itself')
  const BIG = Buffer.concat([JPG, Buffer.alloc(64)]), sf = new FormData(); sf.append('files', new Blob([BIG], { type: 'image/jpeg' }), 'c.jpg')
  const cs = await fetch(B + '/api/typologies/3bhk/frames/living/f2?style=contemporary', { method: 'POST', body: sf }).then((r) => r.json())
  const lv = cs.rooms.find((r) => r.id === 'living'); ok(lv.frames[1].image && !lv.frames[1].fallback && lv.frames[0].fallback && cs.ownCount === 1 && fs.existsSync(path.join(tmp, 'Typologies', '3bhk', '_styles', 'contemporary', 'living', 'f2.jpg')), 'a style gets its own base render; the others show the one without a style')
  const sy2 = (await j(`/api/projects/${encodeURIComponent(pj.id)}/frames`, { method: 'POST', body: '{}' })).body
  ok(sy2.framesCopied === 1 && fs.statSync(path.join(tmp, 'Projects', pj.id, 'rooms', 'living', 'blank', 'frame-f2.jpg')).size === BIG.length, "a project takes its own style's base renders first")
  ok((await j('/api/typologies/3bhk?style=industrial')).status === 200 && (await j('/api/typologies/3bhk?style=nope')).status === 400, 'only Space vocabulary styles')
  const mb = new FormData(); mb.append('files', new Blob([JPG], { type: 'image/jpeg' }), 'board.jpg'); await fetch(B + `/api/projects/${encodeURIComponent(pj.id)}/rooms/living/moodboard`, { method: 'POST', body: mb })
  const fp = (await j('/api/pipeline', { method: 'POST', body: JSON.stringify({ projectId: pj.id, roomId: 'living', steps: ['render-room'] }) })).body
  ok(JSON.stringify(fp.steps) === JSON.stringify(['render-room@frame-f1.jpg', 'render-room@frame-f2.jpg']) && /f1/.test(fp.label), 'a room with two frames gets a render for each frame'); await j('/api/queue/clear', { method: 'POST', body: '{}' })
  const tput = await j('/api/typologies/3bhk', { method: 'PUT', body: JSON.stringify({ ...tu, rooms: [] }) }); ok(tput.status === 400, 'a typology without rooms is refused')
  // Space vocabulary: the seven survey styles only; a primary style with the essence of a secondary one
  const vo = (await j('/api/vocabulary')).body.filter((x) => !x.blend), shown = vo.filter((x) => !x.hidden).map((x) => x.id).sort()
  ok(shown.join() === 'biophilic,contemporary,farm-house,mid-century-modern,modern,traditional' && vo.some((x) => x.id === 'minimalism' && x.hidden) && vo.find((x) => x.id === 'industrial').hidden && fs.existsSync(path.join(tmp, 'Vocabulary', 'styles.before-7.json')), 'vocabulary: survey styles without Industrial; the others are hidden, not deleted')
  ok(vo.filter((x) => !x.hidden && x.role !== 'secondary').map((x) => x.id).sort().join() === 'contemporary,mid-century-modern,modern,traditional' && vo.find((x) => x.id === 'biophilic').role === 'secondary', 'primary styles: Contemporary, Mid-Century Modern, Modern, Traditional; Farm House and Biophilic secondary only')
  ok((await j('/api/vocabulary-blend', { method: 'POST', body: JSON.stringify({ primary: 'farm-house', secondary: 'modern' }) })).status === 400 && (await j('/api/vocabulary-blend', { method: 'POST', body: JSON.stringify({ primary: 'modern', secondary: 'biophilic' }) })).status === 200, 'a secondary-only style can be an essence, not a primary')
  const bl = await j('/api/vocabulary-blend', { method: 'POST', body: JSON.stringify({ primary: 'modern', secondary: 'contemporary' }) })
  const bd = path.join(tmp, 'Vocabulary', 'styles', 'modern--contemporary')
  ok(bl.status === 200 && bl.body.blend && bl.body.name === 'Modern with Contemporary' && /essence of Contemporary/.test(fs.readFileSync(path.join(bd, 'brief.md'), 'utf8')) && /secondary essence: Contemporary/.test(fs.readFileSync(path.join(bd, 'style.md'), 'utf8')) && fs.existsSync(path.join(bd, 'moodboard-ref')), 'a blend gets its own brief, style.md and reference folders')
  ok((await j('/api/vocabulary-blend', { method: 'POST', body: JSON.stringify({ primary: 'modern', secondary: 'modern' }) })).status === 400 && (await j('/api/vocabulary-blend', { method: 'POST', body: JSON.stringify({ primary: 'minimalism', secondary: 'modern' }) })).status === 400, 'a blend needs two different listed styles')
  const bj = (await j('/api/jobs', { method: 'POST', body: JSON.stringify({ type: 'style-brief', styleId: 'modern--contemporary' }) })).body
  ok(/BLEND: primarily Modern/.test((await j('/api/jobs/' + bj.id)).body.prompt || ''), 'Codex writes a blend brief from both styles'); await j('/api/queue/clear', { method: 'POST', body: JSON.stringify({ running: true }) })
  await j('/api/vocabulary-blend/modern--contemporary', { method: 'DELETE' }); ok(!(await j('/api/vocabulary')).body.some((x) => x.id === 'modern--contemporary') && fs.existsSync(path.join(bd, 'brief.md')), 'removing a blend keeps its folder')
  await j('/api/vocabulary-blend', { method: 'POST', body: JSON.stringify({ primary: 'traditional', secondary: 'modern' }) })
  const dl = await j('/api/vocabulary-style/traditional', { method: 'DELETE' }), vdel = (await j('/api/vocabulary')).body
  ok(dl.status === 200 && vdel.find((x) => x.id === 'traditional').hidden && vdel.find((x) => x.id === 'traditional--modern').hidden && fs.existsSync(path.join(tmp, 'Vocabulary', 'styles', 'traditional', 'brief.md')), 'delete a style: off the list with its combinations, folder kept')
  const rs = await j('/api/vocabulary-style/traditional/restore', { method: 'POST', body: '{}' }); ok(rs.status === 200 && !(await j('/api/vocabulary')).body.find((x) => x.id === 'traditional').hidden, 'a deleted style can be brought back')
  const bad = await fetch(B + '/api/vendors', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"name":"x"}' }); ok(bad.status === 403, 'other websites are refused')
} catch (e) { ok(false, 'error: ' + e.message); console.log(out) }
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed')
stop(failed ? 1 : 0)
