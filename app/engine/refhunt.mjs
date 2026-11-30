// Reference hunt (21 Nov): for every survey style, Codex studies the team's photos of that style (Style_Data, the
// ones with that style 1st), writes what they have in common, and finds new reference images on Pinterest. They wait
// in Design_Model/Reference_Images/_candidates/<style>/ until someone approves them in the Reference images tab:
//   approved → a new image_NNN in Style_Data (photo + .txt with 1st/2nd/3rd), into the pool and Reference_Images
//   rejected → _candidates/<style>/_rejected/ (kept, never deleted)
// The candidates folder holds the images Codex saved, candidates.json (Codex: file, space, ranks, links, why) and
// style-notes.md (what the team's photos say about the style). The engine keeps its decisions in _decisions.json.
import fs from 'node:fs'
import path from 'node:path'

const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp']
// 21 Nov (later): a hunt can also be for one SPACE (100 living rooms, 100 kitchens, …) across all the survey styles.
// Its folder is _candidates/space-<room id>/. The spaces hunted by "Find 100 for every space":
export const HUNT_SPACES = [['living', 'Living room'], ['bedroom-2', 'Bedroom'], ['dining', 'Dining'], ['kitchen', 'Kitchen'], ['master-bedroom', 'Master bedroom'], ['passage', 'Passage'], ['balcony', 'Balcony'], ['powder', 'Powder room']]
export function createRefHunt({ app, ROOT, h, readJson, writeJson, ensure, now, fileUrl, survey, SURVEY_STYLES, spaces, fetchImage, pinBrowser }) {
  const CAND = path.join(ROOT, 'Reference_Images', '_candidates')
  const spaceOf = (key) => (String(key).startsWith('space-') ? String(key).slice(6) : '')
  const spaceName = (id) => HUNT_SPACES.find((x) => x[0] === id)?.[1] || spaces().find((x) => x.id === id)?.name || id
  const sDir = (key) => { const sp = spaceOf(key)
    if (sp ? !/^[a-z0-9-]{1,40}$/.test(sp) || !(HUNT_SPACES.some((x) => x[0] === sp) || spaces().some((x) => x.id === sp)) : !SURVEY_STYLES[key]) throw new Error('Not a survey style or a space: ' + key)
    return path.join(CAND, key) }
  const items = (sid) => { const d = sDir(sid), j = readJson(path.join(d, 'candidates.json'), {}); return Array.isArray(j.items) ? j.items : Array.isArray(j) ? j : [] }
  const decisions = (sid) => readJson(path.join(sDir(sid), '_decisions.json'), { approved: {}, rejected: {}, edits: {} })
  // the images waiting in a style's folder (any image file directly in it), with what Codex said about each
  function pending(sid) {
    const d = sDir(sid); if (!fs.existsSync(d)) return []
    const info = Object.fromEntries(items(sid).map((x) => [String(x.file || '').replace(/^\.\//, ''), x])), dec = decisions(sid)
    return fs.readdirSync(d).filter((f) => IMG_EXT.includes(path.extname(f).toLowerCase())).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((f) => {
      const x = info[f] || {}, ed = dec.edits[f] || {}, file = path.join(d, f)
      const sp = spaceOf(sid), ranks = (ed.ranks || x.ranks || (sp ? [] : [sid])).map((k) => survey.styleId(k) || k).filter((k) => SURVEY_STYLES[k]).filter((k, i, a) => a.indexOf(k) === i).slice(0, 3)
      return { file: f, image: fileUrl(file) + '?v=' + Math.round(fs.statSync(file).mtimeMs), ranks: ranks.length || sp ? ranks : [sid], space: ed.space ?? x.space ?? sp, why: x.why || '', source: x.source_url || x.image_url || '' } })
  }
  const groups = () => [...Object.keys(SURVEY_STYLES), ...HUNT_SPACES.map((x) => 'space-' + x[0]),
    ...(fs.existsSync(CAND) ? fs.readdirSync(CAND).filter((f) => f.startsWith('space-') && !HUNT_SPACES.some((x) => 'space-' + x[0] === f)) : [])]
  function view() { const hd = hiddenList(), base = groups().map((sid) => { const d = sDir(sid), dec = fs.existsSync(d) ? decisions(sid) : { approved: {}, rejected: {} }
    const notes = fs.existsSync(path.join(d, 'style-notes.md')) ? fs.readFileSync(path.join(d, 'style-notes.md'), 'utf8') : ''
    return { id: sid, kind: spaceOf(sid) ? 'space' : 'style', name: spaceOf(sid) ? spaceName(spaceOf(sid)) : SURVEY_STYLES[sid], pending: pending(sid), approved: Object.keys(dec.approved || {}).length, rejected: Object.keys(dec.rejected || {}).length, notes, search: searching[sid] || null, hidden: hd.includes(sid) } })
    // a space section also shows the waiting images of that space found under the styles (approved from their own folder)
    return base.map((g) => g.kind !== 'space' ? g : { ...g, pending: [...g.pending, ...base.filter((x) => x.kind === 'style').flatMap((x) => x.pending.filter((c) => c.space === spaceOf(g.id) || (spaceOf(g.id) === 'bedroom-2' && /^bedroom-/.test(c.space || ''))).map((c) => ({ ...c, from: x.id, fromName: x.name })))] }) }
  const pick = (sid, files, all) => { const p = pending(sid); return all ? p : p.filter((x) => (files || []).includes(x.file)) }

  app.get('/api/references/candidates', h(() => ({ styles: view(), spaces: spaces(), styleNames: SURVEY_STYLES })))
  // change a waiting image's space or styles before approving it
  app.post('/api/references/candidates/:style/edit', h((req) => { const sid = req.params.style, d = sDir(sid), dec = decisions(sid), f = String(req.body?.file || '')
    if (!pending(sid).some((x) => x.file === f)) throw new Error('That image is not waiting')
    const ed = dec.edits[f] || {}; if (req.body.space !== undefined) ed.space = String(req.body.space).slice(0, 40)
    if (Array.isArray(req.body.ranks)) ed.ranks = req.body.ranks.filter((k) => SURVEY_STYLES[k]).slice(0, 3)
    dec.edits[f] = ed; writeJson(path.join(d, '_decisions.json'), dec); return { ok: true } }))
  // approve: { style, files } · { style, all: true } · { all: true } (every style)
  app.post('/api/references/approve', h((req) => { const sids = req.body?.style ? [req.body.style] : req.body?.all ? groups() : []
    if (!sids.length) throw new Error('Say which images to approve'); let total = 0
    let skipped = 0
    for (const sid of sids) { const all = pick(sid, req.body.files, !req.body.files), list = all.filter((x) => x.ranks.length); skipped += all.length - list.length; if (!list.length) continue
      const d = sDir(sid), dec = decisions(sid), r = survey.addPhotos(list.map((x) => ({ src: path.join(d, x.file), ranks: x.ranks, space: x.space, source: x.source || x.file })))
      const done = path.join(d, '_approved'); ensure(done)
      r.added.forEach((a) => { const f = path.basename(a.src); dec.approved[f] = { img: a.img, at: now() }; delete dec.edits[f]; try { fs.renameSync(a.src, path.join(done, f)) } catch { /* the copy in Style_Data is what counts */ } })
      writeJson(path.join(d, '_decisions.json'), dec); total += r.added.length }
    return { approved: total, skipped } }))
  app.post('/api/references/reject', h((req) => { const sid = req.body?.style, list = pick(sid, req.body?.files, !!req.body?.all); if (!list.length) throw new Error('Nothing to set aside')
    const d = sDir(sid), dec = decisions(sid), bin = path.join(d, '_rejected'); ensure(bin)
    list.forEach((x) => { fs.renameSync(path.join(d, x.file), path.join(bin, x.file)); dec.rejected[x.file] = { at: now() }; delete dec.edits[x.file] })
    writeJson(path.join(d, '_decisions.json'), dec); return { rejected: list.length } }))

  // 21 Nov (later): add candidates by image link. Claude collects pins in the browser pane (signed in to Pinterest)
  // and posts them here; the engine downloads each image on this computer into the group's folder as ref-NNNN.ext
  // and records it in candidates.json. Links already in the folder (waiting, approved or set aside) are skipped.
  // body: { items: [{ image_url, source_url?, space?, ranks?: [style ids], why? }] }
  const nextNo = (d) => { let n = 0; for (const sub of ['', '_approved', '_rejected']) { const x = path.join(d, sub); if (fs.existsSync(x)) fs.readdirSync(x).forEach((f) => { const m = f.match(/^ref-(\d+)\./); if (m) n = Math.max(n, +m[1]) }) } return n + 1 }
  // { review: true }: the images go to Design_Model/_review/<group>/ first, NOT the reference folder. Someone checks
  // them against the team's own photos; /review/:group/keep moves the matching ones in, /review/:group/drop deletes the rest.
  const rDir = (sid) => { sDir(sid); return path.join(ROOT, '_review', sid) }
  async function addLinks(sid, links, review) { const d = review ? rDir(sid) : sDir(sid); ensure(d)
    if (!fetchImage) throw new Error('This engine cannot download images')
    const list = [].concat(links || []).slice(0, 200), cj = path.join(d, 'candidates.json'), j = readJson(cj, {}), all = Array.isArray(j.items) ? j.items : Array.isArray(j) ? j : []
    const other = review ? items(sid) : readJson(path.join(rDir(sid), 'candidates.json'), { items: [] }).items || []
    const seen = new Set([...all, ...other].flatMap((x) => [x.image_url, x.source_url]).filter(Boolean)); let n = nextNo(d), added = 0, skipped = 0; const failed = []
    for (const it of list) { const url = String(it?.image_url || '')
      if (!/^https?:\/\//i.test(url) || seen.has(url) || (it.source_url && seen.has(it.source_url))) { skipped++; continue }
      try { const { buf, ext } = await fetchImage(url); if (buf.length < 5000) throw new Error('too small')
        const e = ['jpg', 'png', 'webp'].includes(ext) ? ext : 'jpg', file = `ref-${String(n++).padStart(4, '0')}.${e}`
        fs.writeFileSync(path.join(d, file), buf)
        all.push({ file, space: String(it.space ?? spaceOf(sid)).slice(0, 40), ranks: [].concat(it.ranks || []).map((k) => survey.styleId(k) || k).filter((k) => SURVEY_STYLES[k]).slice(0, 3), source_url: it.source_url || '', image_url: url, why: String(it.why || '').slice(0, 300) })
        seen.add(url); if (it.source_url) seen.add(it.source_url); added++ } catch (e) { failed.push({ url, error: e.message }) } }
    writeJson(cj, { ...(Array.isArray(j) ? {} : j), items: all }); return { added, skipped, failed, waiting: pending(sid).length } }
  app.post('/api/references/candidates/:style/add', h((req) => addLinks(req.params.style, req.body?.items, !!req.body?.review)))

  app.get('/api/references/review/:style', h((req) => { const sid = req.params.style, d = rDir(sid), j = readJson(path.join(d, 'candidates.json'), { items: [] })
    return { items: (j.items || []).filter((x) => fs.existsSync(path.join(d, x.file))) } }))
  // keep: { items: [{ file, ranks?, space? }] } → moved into the reference candidates folder (waiting for approval)
  function keepItems(sid, list) { const r = rDir(sid), d = sDir(sid); ensure(d)
    const rj = readJson(path.join(r, 'candidates.json'), { items: [] }), cj = path.join(d, 'candidates.json'), j = readJson(cj, {}), all = Array.isArray(j.items) ? j.items : Array.isArray(j) ? j : []
    let n = nextNo(d), kept = 0
    for (const it of [].concat(list || [])) { const x = (rj.items || []).find((y) => y.file === it.file), src = x && path.join(r, x.file); if (!src || !fs.existsSync(src)) continue
      const file = `ref-${String(n++).padStart(4, '0')}${path.extname(x.file)}`; fs.renameSync(src, path.join(d, file))
      const ranks = Array.isArray(it.ranks) ? it.ranks.filter((k) => SURVEY_STYLES[k]).slice(0, 3) : x.ranks
      all.push({ ...x, file, ranks, space: it.space ?? x.space, why: it.why || x.why || '' }); kept++ }
    writeJson(cj, { ...(Array.isArray(j) ? {} : j), items: all }); return { kept, waiting: pending(sid).length } }
  app.post('/api/references/review/:style/keep', h((req) => keepItems(req.params.style, req.body?.items)))
  // drop: { files } → deleted from the review folder (they never reached the reference folder)
  function dropFiles(sid, files) { const r = rDir(sid); let dropped = 0
    for (const f of [].concat(files || [])) { const p = path.join(r, path.basename(String(f))); if (fs.existsSync(p)) { fs.unlinkSync(p); dropped++ } }
    return { dropped } }
  app.post('/api/references/review/:style/drop', h((req) => dropFiles(req.params.style, req.body?.files)))
  // ── 21 Nov (evening): "Find 100 on Pinterest" without Codex searching ──────────────────────────────────────────
  // The engine reads Pinterest's search pages itself (the pins in the page's own data), downloads the images into
  // _review/<group>/, then a Codex job LOOKS at each one next to the team's photos and keeps only the ones that match
  // (decisions.json). The kept ones wait for the team's approval as before; the rest are deleted.
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
  async function pinSearch(q) {
    if (pinBrowser && await pinBrowser.signedIn()) return pinBrowser.search(q, 60) // the engine's own signed-in Pinterest window
    const r = await fetch('https://www.pinterest.com/search/pins/?q=' + encodeURIComponent(q), { headers: { 'user-agent': UA, 'accept-language': 'en-IN,en;q=0.9', accept: 'text/html' } })
    if (!r.ok) throw new Error('Pinterest answered ' + r.status)
    const html = await r.text(), out = new Map()
    const walk = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 40) return; if (Array.isArray(o)) { o.forEach((x) => walk(x, d + 1)); return }
      const b = o.images && (o.images['736x'] || o.images.orig)
      if (o.id && b?.url && /^\d+$/.test(String(o.id)) && !o.videos && !o.is_promoted) out.set(b.url, { image_url: b.url, source_url: 'https://www.pinterest.com/pin/' + o.id + '/', why: String(o.auto_alt_text || o.grid_title || o.title || '').slice(0, 120) })
      for (const k in o) walk(o[k], d + 1) }
    for (const m of html.matchAll(/<script[^>]*id="(?:__PWS_DATA__|__PWS_INITIAL_PROPS__)"[^>]*>([\s\S]*?)<\/script>/g)) { try { walk(JSON.parse(m[1])) } catch { /* not JSON */ } }
    if (!out.size) for (const m of html.matchAll(/https:\/\/i\.pinimg\.com\/736x\/[0-9a-f/]+\.(?:jpg|png|webp)/g)) out.set(m[0], { image_url: m[0], source_url: '', why: '' })
    return [...out.values()]
  }
  const SPACE_WORDS = { living: 'living room', 'bedroom-2': 'bedroom', dining: 'dining room', kitchen: 'kitchen', 'master-bedroom': 'master bedroom', passage: 'hallway passage', balcony: 'apartment balcony', powder: 'powder room' }
  // search phrases: the ones Codex wrote in style-notes.md (from the team's photos), else style × space
  function queries(sid) { const d = sDir(sid), nf = path.join(d, 'style-notes.md'), notes = fs.existsSync(nf) ? fs.readFileSync(nf, 'utf8') : ''
    const tail = notes.split(/search phrases|pinterest searches/i).slice(1).join(' ')
    const fromNotes = tail.split(/[;\n]|”|“|"/).map((x) => x.replace(/^[\s\-*•:]+/, '').replace(/[.”"]+$/, '').trim()).filter((x) => x.length > 6 && x.length < 70 && !/^#/.test(x))
    const sp = spaceOf(sid)
    const base = sp ? Object.values(SURVEY_STYLES).map((st) => `warm ${st} ${SPACE_WORDS[sp] || spaceName(sp)} interior`) : Object.entries(SPACE_WORDS).map(([, w]) => `${SURVEY_STYLES[sid]} ${w} interior warm wood`)
    return [...new Set([...fromNotes, ...base])] }
  const searching = {}
  app.get('/api/references/pinterest', h(async () => ({ available: pinBrowser ? await pinBrowser.available() : false, signedIn: pinBrowser ? await pinBrowser.signedIn(true) : false })))
  app.post('/api/references/pinterest/signin', h(async () => { if (!pinBrowser) throw new Error('Not available here'); await pinBrowser.signIn(); return { opened: true } }))
  async function search(sid, count, queueCheck) {
    const st = searching[sid] = { state: 'searching', found: 0, msg: 'Searching Pinterest…', at: now() }
    try { const want = Math.round(count * 1.6), pool = new Map(), sp = spaceOf(sid)
      for (const q of queries(sid)) { if (pool.size >= want) break
        let got = []; try { got = await pinSearch(q) } catch (e) { st.msg = e.message; continue }
        const w = Object.entries(SPACE_WORDS).find(([, x]) => q.toLowerCase().includes(x.split(' ')[0]))
        got.forEach((x) => { if (!pool.has(x.image_url) && pool.size < want) pool.set(x.image_url, { ...x, space: sp || w?.[0] || '', ranks: sp ? [] : [sid] }) })
        st.found = pool.size; st.msg = `Found ${pool.size} on Pinterest…` }
      if (!pool.size) { st.state = 'failed'; st.msg = (pinBrowser && await pinBrowser.signedIn()) ? 'Pinterest returned no pins for these searches.' : 'Pinterest shows pins only to a signed-in browser: click "Sign in to Pinterest" at the top of this page, sign in in the window that opens, close it, then click Find again.'; return }
      st.msg = `Downloading ${pool.size} images to check…`; const r = await addLinks(sid, [...pool.values()], true)
      if (!r.added) { st.state = 'done'; st.msg = 'No new images (all were seen before).'; return }
      queueCheck(sid); st.state = 'checking'; st.msg = `${r.added} downloaded; Codex is comparing them with the team's photos (only matching ones will appear here).`
    } catch (e) { st.state = 'failed'; st.msg = e.message } }
  app.post('/api/references/search/:style', h((req) => { const sid = req.params.style; sDir(sid)
    if (['searching'].includes(searching[sid]?.state)) throw new Error('Already searching')
    search(sid, Math.max(10, Math.min(150, Number(req.body?.count) || 100)), req.app.locals.queueCheck); return { started: true } }))
  // what the checking job needs: the review folder, the team's photos of this style or space, the notes
  function checkJob(sid) { const r = rDir(sid), rj = readJson(path.join(r, 'candidates.json'), { items: [] }), list = (rj.items || []).filter((x) => fs.existsSync(path.join(r, x.file)))
    if (!list.length) throw new Error('Nothing to check')
    const hunt = jobFor(sid, 100), sp = spaceOf(sid), nf = path.join(sDir(sid), 'style-notes.md')
    return { cwd: path.relative(ROOT, r), images: hunt.images, vars: { group: sp ? spaceName(sp) : SURVEY_STYLES[sid], kind: sp ? 'space' : 'style', groupId: sid,
      styles: hunt.vars.styles, spaces: hunt.vars.spaces || spaces().map((x) => `${x.id} (${x.name})`).join(', '), notes: fs.existsSync(nf) ? fs.readFileSync(nf, 'utf8') : '(none)',
      files: list.map((x) => `- ${x.file}: space ${x.space || '?'}${x.why ? '; Pinterest says: ' + x.why : ''}`).join('\n') } } }
  // after the checking job: keep what Codex kept (with its styles and space), delete what it dropped
  function applyCheck(sid) { const r = rDir(sid), dec = readJson(path.join(r, 'decisions.json'), null); if (!dec) throw new Error('decisions.json missing')
    const k = keepItems(sid, (dec.keep || []).map((x) => ({ file: x.file, ranks: x.ranks, space: x.space, why: x.why }))), dr = dropFiles(sid, dec.drop || [])
    try { fs.renameSync(path.join(r, 'decisions.json'), path.join(r, `decisions-${Date.now()}.json`)) } catch { /* */ }
    if (searching[sid]) Object.assign(searching[sid], { state: 'done', msg: `Checked: ${k.kept} matched the team's photos and wait for approval; ${dr.dropped} did not match and were deleted.` })
    return { kept: k.kept, dropped: dr.dropped } }
  // sections can be deleted from the page (hidden; their files stay) and brought back
  const SEC = path.join(CAND, '_sections.json'), hiddenList = () => readJson(SEC, { hidden: [] }).hidden || []
  app.post('/api/references/candidates/:style/hide', h((req) => { const sid = req.params.style; sDir(sid); ensure(CAND); const hd = hiddenList(); if (!hd.includes(sid)) hd.push(sid); writeJson(SEC, { hidden: hd }); return { ok: true } }))
  app.post('/api/references/candidates/:style/show', h((req) => { writeJson(SEC, { hidden: hiddenList().filter((x) => x !== req.params.style) }); return { ok: true } }))

  // what the hunt job needs: the folder, the team's photos of the style (to study), and the links already seen
  function jobFor(sid, count = 100) {
    if (spaceOf(sid)) return spaceJob(sid, count)
    const d = sDir(sid); ensure(d)
    const pool = survey.load().pool || [], first = (e) => Object.entries(e.styles || {}).sort((a, b) => b[1] - a[1])[0]?.[0]
    const mine = pool.filter((e) => first(e) === sid), also = pool.filter((e) => first(e) !== sid && e.styles?.[sid])
    const sp = Object.fromEntries(spaces().map((x) => [x.id, x.name])), line = (e) => `- ${e.img}: ${sp[e.space] || e.space || 'space not set'}; ${Object.entries(e.styles).sort((a, b) => b[1] - a[1]).map(([k], i) => `${['1st', '2nd', '3rd'][i]} ${SURVEY_STYLES[k] || k}`).join(', ')}`
    const seen = [...items(sid).flatMap((x) => [x.image_url, x.source_url]), ...Object.keys(decisions(sid).approved || {}), ...Object.keys(decisions(sid).rejected || {})].filter(Boolean)
    const study = mine.filter((e) => e.file && fs.existsSync(path.join(survey.STYLE_DATA, e.file))).slice(0, 10).map((e) => path.relative(ROOT, path.join(survey.STYLE_DATA, e.file)))
    const bySpace = {}; mine.forEach((e) => { const k = sp[e.space] || 'other'; bySpace[k] = (bySpace[k] || 0) + 1 })
    return { cwd: path.relative(ROOT, d), images: study, vars: {
      style: SURVEY_STYLES[sid], styleId: sid, count: String(count), styles: Object.entries(SURVEY_STYLES).map(([k, v]) => `${k} (${v})`).join(', '),
      spaces: spaces().map((x) => `${x.id} (${x.name})`).join(', '), mine: mine.map(line).join('\n') || '(none yet)', also: also.slice(0, 40).map(line).join('\n') || '(none)',
      mix: Object.entries(bySpace).map(([k, n]) => `${k} ${n}`).join(', ') || '(none)', seen: seen.slice(-400).join('\n') || '(none yet)', startAt: String(fs.readdirSync(d).filter((f) => IMG_EXT.includes(path.extname(f).toLowerCase())).length + Object.keys(decisions(sid).approved || {}).length + Object.keys(decisions(sid).rejected || {}).length + 1) } }
  }
  // a hunt for one space, across the survey styles: study the team's photos of that space, then find new ones
  function spaceJob(key, count) {
    const d = sDir(key); ensure(d); const sp = spaceOf(key), name = spaceName(sp)
    const pool = survey.load().pool || [], rk = (e) => Object.entries(e.styles || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k)
    const here = pool.filter((e) => e.space === sp || (sp === 'bedroom-2' && /^bedroom-/.test(e.space || ''))), likeRoom = sp === 'bedroom-2' ? pool.filter((e) => e.space === 'master-bedroom') : sp === 'powder' ? pool.filter((e) => /bath/.test(e.space || '')) : []
    const line = (e) => `- ${e.img}: ${rk(e).map((k, i) => `${['1st', '2nd', '3rd'][i]} ${SURVEY_STYLES[k] || k}`).join(', ')}`
    const taste = {}; pool.forEach((e) => { const f = rk(e)[0]; if (f) taste[f] = (taste[f] || 0) + 1 })
    const per = Object.keys(SURVEY_STYLES).map((k) => [k, Math.max(8, Math.round((count * (taste[k] || 0)) / Math.max(1, pool.length)))])
    const study = [...here, ...likeRoom, ...pool.filter((e) => !here.includes(e) && !likeRoom.includes(e))].filter((e) => e.file && fs.existsSync(path.join(survey.STYLE_DATA, e.file))).slice(0, 10).map((e) => path.relative(ROOT, path.join(survey.STYLE_DATA, e.file)))
    const seen = [...items(key).flatMap((x) => [x.image_url, x.source_url]), ...Object.keys(decisions(key).approved || {}), ...Object.keys(decisions(key).rejected || {})].filter(Boolean)
    return { cwd: path.relative(ROOT, d), images: study, template: 'reference-hunt-space', vars: {
      space: name, spaceId: sp, count: String(count), styles: Object.entries(SURVEY_STYLES).map(([k, v]) => `${k} (${v})`).join(', '),
      mine: here.map(line).join('\n') || '(none of this space yet: the attached photos show the team\'s taste in other rooms)', also: likeRoom.slice(0, 20).map(line).join('\n') || '(none)',
      perStyle: per.map(([k, n]) => `${SURVEY_STYLES[k]} about ${n}`).join(', '), taste: Object.entries(taste).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${SURVEY_STYLES[k]} ${n}`).join(', '),
      seen: seen.slice(-400).join('\n') || '(none yet)', startAt: String(fs.readdirSync(d).filter((f) => IMG_EXT.includes(path.extname(f).toLowerCase())).length + Object.keys(decisions(key).approved || {}).length + Object.keys(decisions(key).rejected || {}).length + 1) } }
  }
  return { view, jobFor, CAND, groups, checkJob, applyCheck, search }
}
