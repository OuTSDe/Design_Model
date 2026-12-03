// Accord Design Engine · local engine server (OuTSDe)
// Runs on the design PC. The web UI cannot start Codex CLI or touch Drive files, so this does it:
//   - reads clients, residences and Accord experience sessions from the nightly Accord export (read-only, no money or contact fields)
//   - keeps projects, rooms, references, vocabulary and the job log as plain files inside Design_Model
//   - runs Codex CLI jobs (codex exec) one at a time, with images attached, and records every input and output
// Nothing outside Design_Model is written.

import express from 'express'
import multer from 'multer'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import zlib from 'node:zlib'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import crypto from 'node:crypto'
import XLSX from 'xlsx'
import { STYLES, briefFor, styleMdFor, roomsFor } from './seed.mjs'
import { createAssets } from './assets.mjs'
import { createCrm } from './crm.mjs'
import { createSurvey } from './survey.mjs'
import { createTypology } from './typology.mjs'
import { createRefHunt, HUNT_SPACES } from './refhunt.mjs'
import { createPinBrowser } from './pinbrowser.mjs'
import { createMoodboards } from './moodboard.mjs'
import { createVendorImport } from './vendorimport.mjs'
import { SURVEY_STYLES } from './survey.mjs'
import { installDriveCache } from './drivecache.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const APP = path.resolve(HERE, '..')
// Design_Model: the folder that holds app/, or DESIGN_MODEL when the launcher runs the app from a local copy
// (npm cannot install into the Google Drive H: disk, so the code runs from C: and the data stays in Drive).
const ROOT = process.env.DESIGN_MODEL ? path.resolve(process.env.DESIGN_MODEL) : path.resolve(APP, '..')
// 30 Nov: remember Drive folder listings and small text files (see drivecache.mjs); forgotten on every write, and after a minute
const DC = installDriveCache(ROOT, { ttl: Number(process.env.DRIVE_CACHE_MS) || 60000 })
const CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf8'))
const EXPORT = path.resolve(ROOT, CFG.accordExport)
const DIR = { vocab: path.join(ROOT, 'Vocabulary'), styles: path.join(ROOT, 'Vocabulary', 'styles'), projects: path.join(ROOT, 'Projects'),
  library: path.join(ROOT, 'Library'), vendors: path.join(ROOT, 'Vendors'), state: path.join(ROOT, '.engine') }
const IMG = /\.(png|jpe?g|webp|gif|avif)$/i

/* ── small file helpers ─────────────────────────────────────── */
const ensure = (p) => { if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true }) }
const readJson = (p, dflt = null) => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) } catch { return dflt } } // Codex on Windows may write a BOM
const writeJson = (p, v) => { ensure(path.dirname(p)); fs.writeFileSync(p + '.tmp', JSON.stringify(v, null, 2)); fs.renameSync(p + '.tmp', p) }
const readText = (p, dflt = '') => { try { return fs.readFileSync(p, 'utf8') } catch { return dflt } }
const safe = (s) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80)
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
const now = () => new Date().toISOString()
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/')
const fileUrl = (p) => '/files/' + rel(p).split('/').map(encodeURIComponent).join('/')
// 25 Nov: a small preview of a photo (400 px JPEG, made once and kept on this laptop, not in the Drive)
const thumbUrl = (p) => '/thumb/' + rel(p).split('/').map(encodeURIComponent).join('/')
const inside = (base, p) => { const r = path.relative(base, p); return r && !r.startsWith('..') && !path.isAbsolute(r) }
const images = (dir) => { try { return fs.readdirSync(dir).filter((f) => IMG.test(f)).sort().map((f) => ({ name: f, url: fileUrl(path.join(dir, f)), path: path.join(dir, f) })) } catch { return [] } }

const A = createAssets({ ROOT, DIR, ensure, readJson, writeJson, safe, slug, now, rel, fileUrl, thumbUrl, IMG })

/* ── first run: vocabulary and folders ──────────────────────── */
function seedVocabulary() {
  ;[DIR.styles, DIR.projects, DIR.library, DIR.vendors, DIR.state].forEach(ensure)
  const sj = path.join(DIR.vocab, 'styles.json')
  if (!fs.existsSync(sj)) writeJson(sj, { note: 'The Accord styles. category 2 = shared furniture pool. Edit names or add styles here; each id has a folder in styles/.', styles: STYLES })
  // 20 Nov: only the seven styles of the style survey stay in the list; the others are hidden (their folders are kept)
  const sv = readJson(sj, {}); if ((sv.set || 1) < 2) { writeJson(path.join(DIR.vocab, 'styles.before-7.json'), sv)
    writeJson(sj, { ...sv, set: 2, note: 'The Accord styles. category 2 = shared furniture pool. hidden: true = not in the list (folder kept). blends = a primary style with the essence of a secondary one (folder styles/<primary>--<secondary>).',
      styles: (sv.styles || STYLES).map((x) => (KEEP_STYLES.includes(x.id) ? { ...x, hidden: undefined } : { ...x, hidden: true })), blends: sv.blends || [] }) }
  // 20 Nov (later): Industrial out of the list; Farm House and Biophilic are secondary only (an essence, never a primary)
  const s3 = readJson(sj, {}); if ((s3.set || 1) < 3) { writeJson(path.join(DIR.vocab, 'styles.before-4.json'), s3)
    writeJson(sj, { ...s3, set: 3, styles: (s3.styles || []).map((x) => (x.id === 'industrial' ? { ...x, hidden: true } : SECONDARY_ONLY.includes(x.id) ? { ...x, role: 'secondary' } : x)) }) }
  const all = flatStyles().filter((s) => !s.hidden)
  for (const s of all) {
    const d = path.join(DIR.styles, s.id); ensure(path.join(d, 'render-ref')); ensure(path.join(d, 'moodboard-ref'))
    if (!fs.existsSync(path.join(d, 'brief.md'))) fs.writeFileSync(path.join(d, 'brief.md'), briefFor(s))
    if (!fs.existsSync(path.join(d, 'style.md'))) fs.writeFileSync(path.join(d, 'style.md'), styleMdFor(s))
  }
  A.seed()
  const readme = path.join(ROOT, 'README.md')
  if (!fs.existsSync(readme)) fs.writeFileSync(readme, '# Design_Model\n\nThe Accord Design Engine. See DESIGN_ENGINE_SPEC.md, and app/README.md to run it.\n')
}
const KEEP_STYLES = ['modern', 'contemporary', 'mid-century-modern', 'farm-house', 'traditional', 'biophilic'] // Industrial out (21 Nov)
const SECONDARY_ONLY = ['farm-house', 'biophilic'] // set 3: an essence only, never a primary (role: 'secondary' in styles.json)
// every style (hidden ones too, so old projects still find theirs), plus the blends: a primary style with the essence
// of a secondary one, id "<primary>--<secondary>", its own folder in styles/
function flatStyles() {
  const sj = readJson(path.join(DIR.vocab, 'styles.json'), { styles: STYLES }), list = sj.styles || STYLES
  const out = []
  list.forEach((s) => { out.push({ ...s, parent: null }); (s.subs || []).forEach((x) => out.push({ ...x, category: s.category, parent: s.id, ...(s.hidden ? { hidden: true } : {}) })) })
  for (const b of sj.blends || []) { const P = out.find((x) => x.id === b.primary), S = out.find((x) => x.id === b.secondary); if (!P || !S) continue
    out.push({ id: `${P.id}--${S.id}`, name: `${P.name} with ${S.name}`, category: P.category, parent: null, blend: true, primary: P.id, secondary: S.id, ...(P.hidden || S.hidden || P.role === 'secondary' ? { hidden: true } : {}) }) }
  return out
}
const blendBrief = (P, S) => `# ${P.name}, with an essence of ${S.name}

_Primarily ${P.name} (about 70%), with an essence of ${S.name} (about 30%). This is a placeholder: write what this combination means to OuTSDe, or press "Write brief" and Codex writes it from both styles' briefs._

## What stays ${P.name} (the primary)
- The structure, base palette and main furniture forms.

## What ${S.name} brings (the essence)
- A few chosen elements: accents, a material, one or two pieces, the lighting.
`
const blendStyleMd = (P, S, pMd) => pMd.replace(/^# .*$/m, `# ${P.name} with an essence of ${S.name} · render values`).trim() + `\n- secondary essence: ${S.name}, in a few chosen elements only; the render reads as ${P.name}\n`

/* ── Accord export (read-only) ──────────────────────────────── */
let accordCache = { mtime: 0, data: null }
function sheetRows(wb, name) {
  const ws = wb.Sheets[name]; if (!ws) return []
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null })
  const keys = rows[1] || []
  return rows.slice(2).map((r) => { const o = {}; keys.forEach((k, i) => { if (k) o[k] = r[i] })
    if (o._extra) { try { Object.assign(o, JSON.parse(o._extra)) } catch { /* */ } delete o._extra }
    return o })
}
// the bookings and experience sessions a designer may see: from the test CRM on this server when it has data, else from the Accord export
const readAccord = () => crmLink?.accord() || readAccordExport()
function readAccordExport() {
  let st; try { st = fs.statSync(EXPORT) } catch { return { ok: false, path: EXPORT, error: 'Accord export not found. Check accordExport in engine/config.json.', clients: [], sessions: [] } }
  if (accordCache.data && accordCache.mtime === st.mtimeMs) return accordCache.data
  const wb = XLSX.read(fs.readFileSync(EXPORT), { type: 'buffer' })
  const units = {}; sheetRows(wb, 'units').forEach((u) => { if (u.unit) units[String(u.unit)] = u })
  // only what a designer needs: no phone, e-mail, address, PAN, money
  const clients = sheetRows(wb, 'clients').filter((c) => c.bookingId && c.unit).map((c) => {
    const u = units[String(c.unit)] || {}
    return { bookingId: c.bookingId, clientId: c.clientId, unit: String(c.unit), title: c.title || '', name: c.name || '', status: c.status || '', owner: c.owner || '',
      occupant: c.occupant || '', familyProfile: c.familyProfile || '', purpose: c.purpose || '', type: u.type || c.config || '', area: u.area || '', floor: u.floor ?? Math.floor(Number(c.unit) / 100), pos: u.pos || '', band: u.band || '' }
  }).sort((a, b) => Number(a.unit) - Number(b.unit))
  const sessions = sheetRows(wb, 'accordSessions').filter((s) => s.id).map((s) => ({ id: s.id, buyer: s.buyer, unitRef: s.unitRef, recordId: s.recordId, residence: s.residence,
    persona: s.persona || '', palette: s.palette || '', register: s.register || '', coherence: s.coherence ?? '', configId: s.configId || '', screen: s.screen || '', by: s.by || '', unit: s.unit || '', floor: s.floor || '', updatedAt: s.updatedAt || s.startedAt || '',
    ...SURVEY_FIELDS(s) }))
  const data = { ok: true, path: EXPORT, exportedAt: new Date(st.mtimeMs).toISOString(), clients, sessions }
  accordCache = { mtime: st.mtimeMs, data }
  return data
}
// what the style survey saved on a session (1st, 2nd and 3rd style, design intensity)
const SURVEY_FIELDS = (s) => ({ style: s.style || '', style1: s.style1 || '', style2: s.style2 || '', style3: s.style3 || '', styleMix: s.styleMix || '', intensity: s.intensity || '', intensityPct: s.intensityPct ?? '', startedAt: s.startedAt || '' })
const sessionsOf = (acc, c) => acc.sessions.filter((s) => (c.clientId && s.recordId === c.clientId) || String(s.unitRef || '').replace(/\D/g, '') === String(c.unit))
  .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))

/* ── projects ───────────────────────────────────────────────── */
const projDir = (id) => { const d = path.join(DIR.projects, id); if (!inside(DIR.projects, d)) throw new Error('Bad project id'); return d }
const roomDir = (pid, rid) => path.join(projDir(pid), 'rooms', slug(rid))
function listProjects() {
  ensure(DIR.projects)
  return fs.readdirSync(DIR.projects, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => readJson(path.join(DIR.projects, d.name, 'project.json'))).filter(Boolean)
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
}
function productView(x) {
  const dir = path.join(DIR.vendors, x.dir || '')
  return { ...x, imageUrls: (x.images || []).filter((f) => fs.existsSync(path.join(dir, f))).map((f) => ({ name: f, url: fileUrl(path.join(dir, f)) })) }
}
function hydrate(p) {
  const rooms = p.rooms.map((r) => { const d = roomDir(p.id, r.id)
    return { ...r, principal: images(path.join(d, 'principal')), blank: images(path.join(d, 'blank')), moodboard: images(path.join(d, 'moodboard')), renders: images(path.join(d, 'renders')),
      needs: readJson(path.join(d, 'needs.json')),
      references: (readJson(path.join(d, 'expanded', 'references.json'), { items: [] }).items || []).filter((x) => x.file && fs.existsSync(path.join(d, 'expanded', x.file))).map((x) => ({ ...x, url: fileUrl(path.join(d, 'expanded', x.file)) })),
      products: (readJson(path.join(d, 'products.json'), { items: [] }).items || []).map((x) => { if (!x.asset_id) return productView(x); const a = A.byId(x.asset_id); if (!a) return null
        const s = A.summary(a); return { ...s, element: x.element, imageUrls: s.thumb ? [{ name: 'front', url: s.thumb }] : [], material: a.fields?.material, finish: a.fields?.finish, dimensions_mm: [a.fields?.width_mm, a.fields?.depth_mm, a.fields?.height_mm].filter(Boolean).join(' x ') || a.fields?.size_mm, lead_time: a.fields?.lead_time_days ? a.fields.lead_time_days + ' days' : '', url: a.fields?.url, price_note: a.fields?.price_type, assetId: a.id } }).filter(Boolean) } })
  return { ...p, rooms }
}
const saveProject = (p) => { p.updatedAt = now(); writeJson(path.join(projDir(p.id), 'project.json'), p); return p }
function roomFolders(pid, r) { const d = roomDir(pid, r.id); ['principal', 'expanded', 'moodboard', 'blank', 'renders'].forEach((x) => ensure(path.join(d, x))) }

/* ── jobs: codex exec, one at a time ────────────────────────── */
const JOBS = path.join(DIR.state, 'jobs.json')
let jobs = []
const running = new Map()
let draining = false // set by "restart when idle"
// Codex usage limit: the whole queue waits until the time Codex gives ("try again at 1:26 PM"), then carries on by itself
let pausedUntil = 0, pauseReason = ''
// 30 Nov: the team can pause the whole queue (kept across restarts). While paused nothing starts by itself; Run on a job starts that one.
const QSTATE = path.join(DIR.state, 'queue.json')
let held = !!readJson(QSTATE)?.held
const setHeld = (v) => { held = v; writeJson(QSTATE, { held: v, at: now() }) }
const LIMIT = /usage limit|rate limit|too many requests|quota/i
// 2 Dec: Codex signed out on the server laptop (401 "Missing bearer or basic authentication"): 292 jobs failed in an hour,
// one every 20 s, each also wasting its retry. Now that is not the job's fault: the job goes back to the queue, the queue
// waits, and the engine asks `codex login status` every minute; as soon as Codex is signed in again the queue carries on.
const AUTH = /401 Unauthorized|Missing bearer|not logged in|logged out|refresh[_ ]token|token (?:has |is )?expired|invalid_api_key|Please (?:run|log in|sign in)[^\n]{0,30}codex login/i
const authErr = (log) => String(log || '').split('\n').slice(-40).filter((l) => /error|unauthori[sz]ed|login|token/i.test(l)).some((l) => AUTH.test(l))
const SIGNED_OUT = 'Codex is signed out'
function loginStatus() {
  return new Promise((res) => { let out = ''; let p
    try { p = spawn(CFG.codex.bin, ['login', 'status'], { shell: process.platform === 'win32' }) } catch { return res({ ok: null, detail: '' }) }
    const t = setTimeout(() => { try { p.kill() } catch { /* */ } res({ ok: null, detail: 'no answer' }) }, 20000)
    p.stdout?.on('data', (d) => (out += d)); p.stderr?.on('data', (d) => (out += d))
    p.on('error', () => { clearTimeout(t); res({ ok: null, detail: '' }) })
    p.on('close', (code) => { clearTimeout(t); const o = out.trim()
      // only a clear "not logged in" counts: an older Codex without `login status` must not look signed out
      if (/not logged in|logged out|no credentials|not signed in/i.test(o)) return res({ ok: false, detail: o })
      res({ ok: code === 0 && /logged in|signed in|api key/i.test(o) ? true : null, detail: o }) }) })
}
function authTimer() {
  clearTimeout(authTimer.t); if (pauseReason !== SIGNED_OUT) return
  authTimer.t = setTimeout(async () => { const r = await loginStatus()
    if (pauseReason !== SIGNED_OUT) return
    if (r.ok === true || (r.ok === null && Date.now() - (authTimer.since || 0) > 10 * 60e3)) { // signed in again (or, if Codex cannot say, try one job every 10 min)
      if (r.ok === null) { authTimer.since = Date.now(); probing = true; pump(); authTimer(); return }
      pausedUntil = 0; pauseReason = ''; probing = false; codexMemo = null; console.log('[engine] Codex is signed in again: the queue carries on'); pump(); return }
    authTimer() }, Number(process.env.AUTH_RECHECK_MS) || 60000)
  authTimer.t.unref?.()
}
function limitTime(log) {
  const m = log.match(/try again (?:at|in) ([^\n.]+)/i); const now = new Date()
  if (m) { const t = m[1].trim()
    const hm = t.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i)
    if (hm) { const d = new Date(now); let h = Number(hm[1]) % 12; if (/pm/i.test(hm[3])) h += 12; d.setHours(h, Number(hm[2] || 0), 30, 0); if (d <= now) d.setDate(d.getDate() + 1); return d.getTime() }
    const mins = t.match(/(\d+)\s*(minute|min|hour|hr)/i); if (mins) return now.getTime() + Number(mins[1]) * (/h/i.test(mins[2]) ? 3600e3 : 60e3) + 30e3 }
  return now.getTime() + 60 * 60e3
}
// 30 Nov: the job list on the Drive keeps only the end of each log (the whole log is in .engine/jobs/<id>/log.txt), so saving it is quick
const saveJobs = () => writeJson(JOBS, jobs.slice(0, 500).map((j) => (j.log && j.log.length > 6000 ? { ...j, log: '…\n' + j.log.slice(-6000) } : j)))
const fill = (tpl, v) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (v[k] ?? '').toString())
const quote = (s) => (process.platform === 'win32' ? `"${String(s).replace(/"/g, '\\"')}"` : `'${String(s).replace(/'/g, `'\\''`)}'`)

// 30 Nov: the sidebar asks every 15 s; starting the codex program each time took seconds on Windows. Asked at most every 2 min.
let codexMemo = null
function codexCheck() {
  if (pauseReason === SIGNED_OUT) return Promise.resolve({ ok: false, detail: 'Codex is signed out on this laptop: run "codex login" in a terminal here. Waiting jobs start again by themselves once it is signed in.' })
  if (codexMemo && Date.now() - codexMemo.at < 120000) return codexMemo.p
  const p = codexCheckNow(); codexMemo = { at: Date.now(), p }; p.then((r) => { if (!r.ok) codexMemo.at = Date.now() - 100000 }) // a failure is asked again after 20 s
  return p
}
function codexCheckNow() {
  return new Promise((res) => {
    let out = ''; const p = spawn(CFG.codex.bin, ['--version'], { shell: process.platform === 'win32' })
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d))
    p.on('error', () => res({ ok: false, detail: 'Codex CLI not found. Install it (npm i -g @openai/codex) and sign in with `codex login`.' }))
    p.on('close', (code) => res({ ok: code === 0, detail: out.trim() || 'exit ' + code }))
  })
}

// Job types. cwd = where Codex works (its sandbox can write only there); output = the file that proves the job worked.
// 13 Nov: vendor products come before the mood board, so the generated board shows the real, priced pieces
const PIPELINE = ['research-room', 'find-references', 'vendor-research', 'compose-moodboard', 'render-room']
const JOB_LABEL = { 'research-room': 'Research the room', 'find-references': 'Find references', 'compose-moodboard': 'Make the mood board', 'vendor-research': 'Find vendor products',
  'render-room': 'Render', 'style-references': 'Style references', 'survey-images': 'Survey photos (Pinterest)', 'reference-hunt': 'Reference images (Pinterest)', 'reference-check': 'Check Pinterest finds against the team\'s photos', 'render-board': 'Render from the mood board', 'render-language': 'Train the render language (all reference photos)', 'vendor-scrape': 'Collect a vendor\'s catalogue', 'vendor-tag': 'Tag vendor products with styles', 'vendor-discover': 'Find new vendors that match the references', 'style-brief': 'Style brief and render values', 'find-principal': 'Principal references (Pinterest)', 'make-blank': 'Blank view (Codex)', 'asset-tag': 'Research and tag', 'asset-standardise': 'Standardise images', 'analyse-reference': 'Research the room', ping: 'Test Codex', free: 'Free prompt' }
const seq = (dir, prefix, ext) => { const n = (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith(ext)).length : 0) + 1; return `${prefix}${String(n).padStart(3, '0')}${ext}` }

const RULES = `

Working rules (from the engine): work ONLY inside the current folder and use relative paths; never write to any Google Drive path (H:\\, G:\\ or any "My Drive" folder): the engine copies your results there. Keep temporary files in a _tmp folder and delete it at the end. Batch downloads in one script. If one image or product fails, skip it and carry on; finish with whatever you have rather than stopping.`
const busyRoom = (projectId, roomId) => roomId && jobs.some((j) => j.projectId === projectId && j.roomId === roomId && ['queued', 'running'].includes(j.status))
function buildJob(type, { projectId, roomId, prompt, output, then, styleId, assetId, ext, frame: boardFrame, first } = {}) {
  if (type === 'analyse-reference') type = 'research-room'
  let frame = ''; if (type.startsWith('render-room@')) { frame = type.slice('render-room@'.length); type = 'render-room' } // one render per frame (blank view)
  let tplPath = path.join(HERE, 'prompts', type + '.md')
  if (!fs.existsSync(tplPath)) throw new Error('No prompt template for ' + type)
  let cwd = DIR.state, imgs = [], out = '', v = { prompt: prompt || '' }
  const id = 'J' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase()
  let extra = []
  if (type === 'asset-tag' || type === 'asset-standardise') {
    const a = A.byId(assetId); if (!a) throw new Error('Asset not found')
    const n = A.node(a.category), fa = A.full(a)
    const have = (n?.slots || []).filter((sl) => A.imgFile(a._dir, 'images', sl.key))
    Object.assign(v, { assetName: a.fields?.name || a.id, category: (n?.names || [a.category]).join(' / '), vendor: fa.vendor || a.vendor_id || '(unknown)', city: fa.city || '',
      fields: JSON.stringify(a.fields || {}, null, 1), styleIds: flatStyles().filter((x) => !x.hidden).map((x) => `${x.id} (${x.name}, Cat ${x.category})`).join(', '),
      slotSpec: have.map((sl) => `- images/${path.basename(A.imgFile(a._dir, 'images', sl.key))} → std/${sl.key}.png : ${sl.label}. Make it: ${sl.std}`).join('\n') || '(no images yet)' })
    if (type === 'asset-standardise' && !have.length) throw new Error('Upload at least one image for this asset first.')
    imgs = have.slice(0, 6).map((sl) => [sl.label, A.imgFile(a._dir, 'images', sl.key)])
    cwd = a._dir; out = type === 'asset-tag' ? 'tags.json' : ''
  }
  if (type === 'survey-images') { // Pinterest photos for the style survey's answers (all, or only the missing ones)
    const items = survey.missing(!!prompt); if (!items.length) throw new Error('Every answer already has a photo. Use "Find all again" to replace them.')
    ensure(survey.IMG); cwd = survey.IMG; out = `_found/${id}.json`; v.output = out; v.prompt = ''; v.items = JSON.stringify(items, null, 1)
  }
  if (type === 'reference-hunt') { // 21 Nov: study the team's photos of a style, then find new ones on Pinterest (they wait for approval)
    const r = refhunt.jobFor(styleId, Math.max(10, Math.min(150, Number(prompt) || 100))); cwd = path.join(ROOT, r.cwd); out = 'candidates.json'
    Object.assign(v, r.vars, { prompt: '' }); imgs = r.images.map((im) => ['the team\'s ' + (r.vars.style || r.vars.space) + ' reference', path.join(ROOT, im)])
    if (r.template) tplPath = path.join(HERE, 'prompts', r.template + '.md') // a hunt for one space
  }
  // 23 Nov: mood-board renders and the vendor collection jobs (engine/moodboard.mjs, engine/vendorimport.mjs)
  if (type === 'render-board') { const [tid, sid, rid] = String(ext || '').split('/'); const r = boards.renderJob({ tid, sid, rid, frame: boardFrame }); cwd = r.cwd; out = r.out; Object.assign(v, r.vars); imgs = r.images }
  if (type === 'render-language') { const r = boards.lang.trainJob(); cwd = r.cwd; out = r.out; Object.assign(v, r.vars) }
  if (type === 'vendor-scrape') { const r = vendorImport.scrapeJob(ext); cwd = r.cwd; out = r.out; Object.assign(v, r.vars) }
  if (type === 'vendor-discover') { const r = vendorImport.discoverJob(Number(ext) || 10); cwd = r.cwd; out = r.out; Object.assign(v, r.vars); imgs = r.images }
  if (type === 'vendor-tag') { const r = vendorImport.tagJob(ext, first); cwd = r.cwd; out = r.out; Object.assign(v, r.vars); imgs = r.images }
  if (type === 'reference-check') { // 21 Nov (evening): Codex looks at the Pinterest downloads next to the team's photos; only matches go on
    const r = refhunt.checkJob(styleId); cwd = path.join(ROOT, r.cwd); out = 'decisions.json'
    Object.assign(v, r.vars, { prompt: '' }); imgs = r.images.map((im) => ['the team\'s ' + r.vars.group + ' reference', path.join(ROOT, im)])
  }
  if (type === 'style-references' || type === 'style-brief') {
    const st = flatStyles().find((x) => x.id === styleId); if (!st) throw new Error('Unknown style')
    const sd = path.join(DIR.styles, st.id); ensure(path.join(sd, 'render-ref')); ensure(path.join(sd, 'moodboard-ref'))
    Object.assign(v, { style: st.name, styleId: st.id, category: st.category, parentNote: st.parent ? ', a kind of ' + (flatStyles().find((x) => x.id === st.parent)?.name || st.parent) : '',
      brief: readText(path.join(sd, 'brief.md'), '(none)'), styleMd: readText(path.join(sd, 'style.md'), '(none)'), blendNote: '' })
    if (st.blend) { const P = flatStyles().find((x) => x.id === st.primary), S = flatStyles().find((x) => x.id === st.secondary)
      v.blendNote = `\nThis is a BLEND: primarily ${P.name} (about 70%), with an essence of ${S.name} (about 30%). Keep ${P.name}'s structure, base palette and furniture forms; bring ${S.name} in through a few chosen elements (accents, a material, one or two pieces, the lighting). The result must read as ${P.name} first.\n\nThe ${P.name} brief:\n${readText(path.join(DIR.styles, P.id, 'brief.md'), '(none)')}\n\nThe ${S.name} brief:\n${readText(path.join(DIR.styles, S.id, 'brief.md'), '(none)')}\n` }
    cwd = sd; out = type === 'style-brief' ? 'brief.md' : 'sources.json'
    if (type === 'style-brief') { // keep the first version of each file before Codex rewrites it
      ;['brief.md', 'style.md'].forEach((f) => { const b = path.join(sd, f.replace('.md', '.original.md')); if (!fs.existsSync(b) && fs.existsSync(path.join(sd, f))) fs.copyFileSync(path.join(sd, f), b) })
      imgs = [...images(path.join(sd, 'render-ref')).slice(0, 3).map((i) => ['render reference', i.path]), ...images(path.join(sd, 'moodboard-ref')).slice(0, 2).map((i) => ['mood-board reference', i.path])] }
  }
  if (projectId) {
    const p = readJson(path.join(projDir(projectId), 'project.json')); if (!p) throw new Error('Project not found')
    const r = roomId ? p.rooms.find((x) => x.id === roomId) : null
    if (roomId && !r) throw new Error('Room not found')
    v.project = `${p.name} · ${p.type}${p.area ? ' · ' + p.area + ' sft' : ''}${p.persona ? ' · persona ' + p.persona : ''}${p.palette ? ' · palette ' + p.palette : ''}${p.register ? ' · register ' + p.register : ''}`
    v.notes = [p.brief && 'Project brief: ' + p.brief, r?.notes && 'Room notes: ' + r.notes].filter(Boolean).join('\n\n') || '(none yet)'
    if (r) {
      const st = flatStyles().find((s) => s.id === (r.style || p.style))
      if (!st && type !== 'ping') throw new Error('Choose a style for this room (or the residence) first.')
      const sd = path.join(DIR.styles, st?.id || '_')
      const d = roomDir(projectId, roomId)
      Object.assign(v, { room: r.name, roomGroup: r.group || '', style: st?.name || '', styleId: st?.id || '', category: st?.category || '',
        brief: readText(path.join(sd, 'brief.md'), '(none)'), styleMd: readText(path.join(sd, 'style.md'), '(none)'),
        styleIds: flatStyles().filter((s) => !s.hidden).map((s) => s.id).join(', '), roomDir: d, vendorsDir: DIR.vendors, jobId: id })
      cwd = d
      const principal = images(path.join(d, 'principal'))
      if (type === 'find-principal') { out = '' }
      if (type === 'make-blank') { imgs = principal.slice(0, 1).map((i) => ['principal reference (for the kind of space only; do NOT copy its furniture)', i.path]); out = 'blank/' + seq(path.join(d, 'blank'), 'blank-', '.png'); v.output = out }
      if (type === 'research-room') { imgs = principal.slice(0, 4).map((i) => ['principal reference', i.path]); out = 'needs.json' }
      if (type === 'find-references') {
        if (!fs.existsSync(path.join(d, 'needs.json'))) throw new Error('Run "Research the room" first.')
        v.needs = readText(path.join(d, 'needs.json')); imgs = principal.slice(0, 2).map((i) => ['principal reference (match this)', i.path]); out = 'expanded/references.json'
      }
      if (type === 'compose-moodboard') {
        // 13 Nov: the board is made by Codex image generation. The real pieces go in as attached images: asset-library
        // products that fit this room's style first, then the room's references and vendor products, then the OuTSDe examples.
        const refs = readJson(path.join(d, 'expanded', 'references.json'))
        if (!refs?.items?.length && !principal.length) throw new Error('Find references (or add principal references) first.')
        const prods = readJson(path.join(d, 'products.json'), { items: [] }).items || []
        const fit = A.forStyle(st.id, { category2: st.category === 2, min: 0.6 }).slice(0, 40)
        const pick = (a) => ['std', 'images'].map((k) => ['front', 'face', 'axo', 'swatch', 'seamless', 'lit'].map((sl) => A.imgFile(a._dir, k, sl)).find(Boolean)).find(Boolean)
        // products chosen for this room (vendor research) come before other style-fitting library pieces
        const chosen = prods.filter((x) => x.asset_id).map((x) => ({ a: A.byId(x.asset_id), element: x.element })).filter((x) => x.a)
        const lib = [...chosen, ...fit.filter((a) => !chosen.some((c) => c.a.id === a.id)).map((a) => ({ a, element: '' }))].map((x) => ({ ...x, file: pick(x.a) })).filter((x) => x.file).slice(0, 8)
        const refImgs = (refs?.items || []).filter((x) => x.file && fs.existsSync(path.join(d, 'expanded', x.file))).slice(0, Math.max(3, 12 - lib.length))
        const old = prods.filter((x) => x.dir && x.images?.[0]).slice(0, 2).map((x) => ({ x, file: path.join(DIR.vendors, x.dir, x.images[0]) })).filter((x) => fs.existsSync(x.file))
        imgs = [...lib.map((x) => [`asset-library product: ${x.a.fields?.name || x.a.id}${x.element ? ' (' + x.element + ')' : ''}`, x.file]),
          ...old.map((y) => [`vendor product: ${y.x.name}`, y.file]),
          ...refImgs.map((x) => [`reference: ${x.element || x.type || 'element'}`, path.join(d, 'expanded', x.file)]),
          ...(lib.length + refImgs.length ? [] : principal.slice(0, 3).map((i) => ['principal reference', i.path])),
          ...images(path.join(sd, 'moodboard-ref')).slice(0, 2).map((i) => ['OuTSDe mood-board example (layout language only)', i.path])].slice(0, 16)
        v.pieces = JSON.stringify([...lib.map((x) => ({ source: path.basename(x.file), asset_id: x.a.id, name: x.a.fields?.name, element: x.element || A.node(x.a.category)?.names?.slice(-1)[0], vendor: x.a.vendor_id, price_inr: x.a.fields?.price_inr, price_unit: x.a.fields?.price_unit, style_score: x.a.ai?.styles?.[st.id] })),
          ...old.map((y) => ({ source: path.basename(y.file), name: y.x.name, vendor: y.x.vendor, price_inr: y.x.price_inr })),
          ...refImgs.map((x) => ({ source: x.file, element: x.element, type: x.type, colours: x.colours }))], null, 1)
        if (!lib.length) v.pieces += '\n(The asset library has no pieces tagged for this style yet, so the board uses the references.)'
        const n = seq(path.join(d, 'moodboard'), 'board-', '.png'); out = 'moodboard/' + n; v.output = out; v.layers = out.replace('.png', '.json')
      }
      if (type === 'vendor-research') {
        if (!fs.existsSync(path.join(d, 'needs.json'))) throw new Error('Run "Research the room" first.')
        v.needs = readText(path.join(d, 'needs.json')); v.knownVendors = JSON.stringify(listVendors().map((x) => ({ id: x.id, name: x.name, city: x.city, categories: x.categories })))
        cwd = DIR.library; out = `_runs/${id}.json`; v.output = out
      }
      if (type === 'render-room') {
        const blanks = images(path.join(d, 'blank')), blank = (frame && blanks.find((b) => b.name === frame)) || blanks[0]; if (!blank) throw new Error('Upload a blank view for this room first.')
        if (frame && blank.name !== frame) throw new Error(`The frame ${frame} is no longer in this room`)
        const fr = (r.frames || []).find((x) => blank.name.startsWith(`frame-${x.id}.`)); if (fr) v.notes += `\n\nFrame: ${fr.name} (${r.name}). Keep this camera exactly.`
        const board = images(path.join(d, 'moodboard')); const refs = board.length ? board.slice(-1) : principal.slice(0, 3)
        if (!refs.length) throw new Error('Make a mood board (or add principal references) first.')
        imgs = [['blank view (keep this architecture and camera)', blank.path], ...refs.map((i) => [board.length ? 'mood board' : 'reference', i.path]),
          ...images(path.join(sd, 'render-ref')).slice(0, 2).map((i) => ['render reference (light and frame)', i.path])]
        const stem = path.parse(blank.name).name.replace(/^frame-/, ''); out = 'renders/' + (output || seq(path.join(d, 'renders'), blanks.length > 1 ? `r-${stem}-` : 'r', '.png')); v.output = out
      }
    }
  }
  v.imageList = imgs.length ? imgs.map((x, i) => `${i + 1}. ${x[0]} (${path.basename(x[1])})`).join('\n') : '(none)'
  return { id, type, frame, label: (JOB_LABEL[type] || type) + (frame ? ' · ' + frame.replace(/^frame-|\.\w+$/g, '') : '') + (assetId ? ' · ' + (A.byId(assetId)?.fields?.name || assetId) : '') + (type === 'render-board' ? ' · ' + String(ext).split('/').join(' · ') : type === 'vendor-scrape' ? ' · ' + ext : type === 'vendor-tag' ? ' · ' + String(ext).split('|')[0] : '') + (styleId ? ' · ' + (flatStyles().find((x) => x.id === styleId)?.name || SURVEY_STYLES[styleId] || (HUNT_SPACES.find((x) => 'space-' + x[0] === styleId)?.[1]) || styleId) : ''), ext: ext || '', ...(boardFrame ? { frame: boardFrame } : {}), styleId: styleId || '', projectId: projectId || '', roomId: roomId || '', status: 'queued', createdAt: now(), cwd: rel(cwd) || '.',
    extra: extra.map((x) => ({ from: rel(x.from), to: x.to })), assetId: assetId || '', images: imgs.map((x) => rel(x[1])), prompt: fill(fs.readFileSync(tplPath, 'utf8'), v) + RULES, output: out, then: then || [], attempt: 1, log: '' }
}

/* ── after a job: read what Codex wrote into the Library and Vendors database ── */
const LIB = path.join(DIR.library, 'index.json')
const lib = () => readJson(LIB, { note: 'Asset database: every reference and vendor product Codex found, with tags and style scores. Files stay where they were saved.', items: [] })
function addToLibrary(items) { const L = lib(); const ids = new Set(L.items.map((x) => x.id)); items.forEach((x) => { if (ids.has(x.id)) L.items[L.items.findIndex((y) => y.id === x.id)] = x; else L.items.push(x) }); writeJson(LIB, L) }
const listVendors = () => A.listVendors()
function afterJob(job) {
  // 25 Nov: re-read the whole library only after jobs that write asset files themselves (tagging saves in place)
  // 30 Nov: a job on one product (tag, standardise) refreshes only that product's folder, not all 1,700 products
  if (/^asset-/.test(job.type) && job.assetId && A.byId(job.assetId)) A.forgetDir(A.byId(job.assetId)._dir)
  else if (/^asset-|vendor-research|find-|research-room/.test(job.type)) A.invalidate()
  if (job.type === 'render-board') { boards.afterRender(job); return }
  if (job.type === 'render-language') { boards.lang.afterTrain(job); return }
  if (job.type === 'vendor-tag') { const n = vendorImport.afterTag(job); job.log += `\n[engine] tagged ${n} product(s)`; return }
  if (job.type === 'vendor-discover') { vendorImport.afterDiscover(job).then((n) => { job.log += `\n[engine] ${n} new vendor(s) wait for approval`; saveJobs() }).catch((e) => { job.log += '\n[engine] ' + e.message; saveJobs() }); return }
  if (job.type === 'vendor-scrape') { vendorImport.afterScrape(job).then((n) => { job.log += `\n[engine] saved ${n} product(s) from the site`; saveJobs() }).catch((e) => { job.log += '\n[engine] could not save the products: ' + e.message; saveJobs() }); return }
  if (job.type === 'reference-check') { const r = refhunt.applyCheck(job.styleId); job.log += `\n[engine] kept ${r.kept} matching image(s) for approval; deleted ${r.dropped} that did not match` }
  if (job.type === 'asset-tag') {
    const a = A.byId(job.assetId); const t = a && readJson(path.join(a._dir, 'tags.json'))
    if (t) A.saveAsset({ ...a, ai: { ...t, taggedAt: now(), job: job.id }, fields: A.cleanFields({ ...(t.fields_found || {}), ...a.fields }, A.node(a.category)) })
    return
  }
  if (!job.projectId || !job.roomId) return
  const d = roomDir(job.projectId, job.roomId), base = { project: job.projectId, room: job.roomId, addedAt: now(), job: job.id }
  if (job.type === 'find-references') {
    const R = readJson(path.join(d, 'expanded', 'references.json'), { items: [] })
    addToLibrary((R.items || []).filter((x) => x.file && fs.existsSync(path.join(d, 'expanded', x.file))).map((x) => ({ ...x, ...base, kind: 'reference', id: 'R-' + slug(job.projectId).slice(0, 12) + '-' + slug(job.roomId) + '-' + slug(x.file), path: rel(path.join(d, 'expanded', x.file)) })))
  }
  if (job.type === 'vendor-research' && fs.existsSync(path.join(DIR.library, job.output))) {
    const run = readJson(path.join(DIR.library, job.output), { assets: [], vendors: [] })
    ;(run.vendors || []).forEach((v) => { try { A.saveVendor(v, slug(v.id || v.name)) } catch { /* */ } })
    const vd = path.join(DIR.library, '_vendors'); if (fs.existsSync(vd)) fs.readdirSync(vd).filter((f) => f.endsWith('.json')).forEach((f) => { const v = readJson(path.join(vd, f)); if (v?.name) try { A.saveVendor(v, slug(v.id || v.name)) } catch { /* */ } })
    A.invalidate()
    const ids = new Set((run.assets || []).map((x) => x.id)); const P = readJson(path.join(d, 'products.json'), { items: [] })
    P.items = [...(P.items || []).filter((x) => !ids.has(x.asset_id)), ...(run.assets || []).filter((x) => A.byId(x.id)).map((x) => ({ asset_id: x.id, element: x.element }))]
    writeJson(path.join(d, 'products.json'), P)
    // new assets get tagged and standardised by Codex
    ;(run.assets || []).filter((x) => A.byId(x.id)).forEach((x) => { try { jobs.unshift(buildJob('asset-tag', { assetId: x.id, then: ['asset-standardise'] })) } catch { /* */ } })
    return
  }
  if (job.type === 'vendor-research') {
    const run = readJson(path.join(DIR.vendors, job.output), { products: [] })
    const prods = (run.products || []).map((x) => ({ ...x, dir: x.dir || `${x.vendor_id}/products/${x.id}` })).filter((x) => fs.existsSync(path.join(DIR.vendors, x.dir)))
    const P = readJson(path.join(d, 'products.json'), { items: [] }); const ids = new Set(prods.map((x) => x.id))
    P.items = [...(P.items || []).filter((x) => !ids.has(x.id)), ...prods.map((x) => ({ ...(readJson(path.join(DIR.vendors, x.dir, 'product.json')) || {}), ...x, element: x.element }))]
    writeJson(path.join(d, 'products.json'), P)
    addToLibrary(P.items.filter((x) => ids.has(x.id)).map((x) => ({ ...x, ...base, kind: 'product', id: 'P-' + x.id, path: rel(path.join(DIR.vendors, x.dir, (x.images || [])[0] || '')) })))
  }
}

// Waiting jobs start by themselves whenever a slot is free, unless the team paused the queue.
// During a Codex usage-limit wait one job is tried every 15 minutes (Codex often frees up before the time it gives).
let probing = false
function pump() {
  const max = CFG.maxParallelJobs || 1
  const q = jobs.filter((j) => j.status === 'queued').reverse()
  if (held) return
  if (pausedUntil > Date.now() && !probing) return
  const lim = probing ? 1 : max
  while (!draining && running.size < lim && q.length) runJob(q.shift())
}
const LIMIT_RECHECK = Number(process.env.LIMIT_RECHECK_MS) || 15 * 60 * 1000
function limitTimer() {
  clearTimeout(limitTimer.t)
  if (!(pausedUntil > Date.now())) return
  limitTimer.t = setTimeout(() => {
    if (Date.now() >= pausedUntil) { pausedUntil = 0; pauseReason = ''; probing = false } else probing = true
    pump()
  }, Math.max(1000, Math.min(pausedUntil - Date.now(), LIMIT_RECHECK)))
}
// safety net: every 30 s, start waiting jobs if a slot is free
setInterval(() => { try { pump() } catch { /* */ } }, 30000).unref?.()
// Codex's Windows sandbox cannot set itself up inside the Google Drive H: disk, so each job works in a local scratch copy
// of its folder (in %TEMP%) and the engine copies new or changed files back into Design_Model when it ends.
const WORK = path.join(os.tmpdir(), 'AccordDesignEngine-work')
function copyTree(from, to, keep = () => true) {
  if (!fs.existsSync(from)) return
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.name === '_removed' || e.name === 'node_modules') continue
    const a = path.join(from, e.name), b = path.join(to, e.name)
    if (e.isDirectory()) { ensure(b); copyTree(a, b, keep) }
    else if (keep(a)) { ensure(to); fs.copyFileSync(a, b) }
  }
}
function copyBack(work, src, since) {
  let n = 0
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const a = path.join(dir, e.name); if (e.isDirectory()) { walk(a); continue }
    const r = path.relative(work, a); if (r.startsWith('library' + path.sep) || r.startsWith('_tmp' + path.sep)) continue
    const b = path.join(src, r); const st = fs.statSync(a)
    if (!fs.existsSync(b) || st.mtimeMs >= since || fs.statSync(b).size !== st.size) { ensure(path.dirname(b)); fs.copyFileSync(a, b); n++ } } }
  walk(work); return n
}
function runJob(job) {
  const src = path.join(ROOT, job.cwd); ensure(src)
  const local = CFG.codex.localWorkdir !== false
  const cwd = local ? path.join(WORK, job.id) : src
  if (local) { fs.rmSync(cwd, { recursive: true, force: true }); ensure(cwd)
    // a room folder is small: copy it all. The Vendors folder grows with images: copy only its JSON so Codex can merge vendor.json.
    copyTree(src, cwd, src === DIR.vendors || src === DIR.library || job.type === 'reference-hunt' ? (f) => f.endsWith('.json') || f.endsWith('.md') : () => true)
    ;(job.extra || []).forEach((x) => { try { const to = path.join(cwd, x.to); ensure(path.dirname(to)); fs.copyFileSync(path.join(ROOT, x.from), to) } catch { /* skip */ } }) }
  job.workdir = cwd; const started = Date.now() - 1000
  const args = [...CFG.codex.args]
  job.images.forEach((im) => { const abs = path.join(ROOT, im); const r = path.relative(src, abs)
    args.push(CFG.codex.imageFlag, quote(local && !r.startsWith('..') ? path.join(cwd, r) : abs)) })
  const stdin = CFG.codex.promptFromStdin !== false
  args.push(stdin ? '-' : quote(job.prompt))
  delete job.waitNote; job.status = 'running'; job.startedAt = now(); job.command = `${CFG.codex.bin} ${args.join(' ')}`; saveJobs()
  const jd = path.join(DIR.state, 'jobs', job.id); ensure(jd); fs.writeFileSync(path.join(jd, 'prompt.md'), job.prompt)
  let p
  try { p = spawn(CFG.codex.bin, args, { cwd, shell: true, env: process.env }) } catch (e) { return finish(job, 'failed', String(e.message)) }
  running.set(job.id, p)
  const add = (d) => { job.log = (job.log + d.toString()).slice(-60000) }
  p.stdout.on('data', add); p.stderr.on('data', add)
  p.on('error', (e) => add('\n' + e.message))
  // Codex that exits at once (not installed, not logged in) closes its input early: note it on the job, never crash the engine
  p.stdin.on('error', (e) => add('\n[engine] could not send the prompt to Codex: ' + e.code))
  if (stdin) { p.stdin.write(job.prompt); p.stdin.end() }
  const t = setTimeout(() => { add('\n[engine] timed out'); p.kill() }, (['reference-hunt', 'reference-check', 'vendor-scrape', 'vendor-tag', 'vendor-discover', 'render-language'].includes(job.type) ? Math.max(job.type === 'vendor-scrape' || job.type === 'render-language' ? 180 : 90, CFG.codex.timeoutMinutes || 20) : (CFG.codex.timeoutMinutes || 20)) * 60000) // a 100-image hunt needs longer
  p.on('close', (code) => { clearTimeout(t); running.delete(job.id)
    if (local) { try { const n = copyBack(cwd, src, started); add(`\n[engine] copied ${n} file(s) back to ${job.cwd}`); fs.rmSync(cwd, { recursive: true, force: true }) } catch (e) { add('\n[engine] copy back failed: ' + e.message + ' (the files are still in ' + cwd + ')') } }
    const outOk = !job.output || fs.existsSync(path.join(src, job.output))
    if (job.pauseReq) { job.pauseReq = false; job.status = 'queued'; delete job.startedAt; job.log += '\n[engine] paused by the team: stopped and put back in the queue (it starts again from the beginning)'; saveJobs(); return }
    if (job.cancelReq) return finish(job, 'cancelled', '\n[engine] cancelled by the team')
    finish(job, code === 0 && outOk ? 'done' : 'failed', code === 0 && !outOk ? `\n[engine] Codex finished but ${job.output} was not written.` : '') })
}
// stop a running job: the whole process tree (on Windows the shell's child codex.exe too); it ends as cancelled, not retried
function killJob(job) {
  const p = running.get(job.id); if (!p) return false
  job.cancelReq = true
  if (process.platform === 'win32' && p.pid) { try { spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { shell: false }) } catch { p.kill() } } else p.kill()
  return true
}
// pause a running job: stop it and put it back in the queue (not cancelled, not retried)
function holdJob(job) {
  const p = running.get(job.id); if (!p) return false
  job.pauseReq = true
  if (process.platform === 'win32' && p.pid) { try { spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { shell: false }) } catch { p.kill() } } else p.kill()
  return true
}
function finish(job, status, extra = '') {
  try { DC.forget(path.join(ROOT, job.cwd || '.')) } catch { /* */ } // whatever the job wrote in its folder is read fresh
  job.status = status; job.finishedAt = now(); job.log += extra
  if (status === 'cancelled') { try { fs.writeFileSync(path.join(DIR.state, 'jobs', job.id, 'log.txt'), job.log) } catch { /* */ } saveJobs(); pump(); return }
  if (status === 'failed' && authErr(job.log)) {
    const first = pauseReason !== SIGNED_OUT
    pausedUntil = Date.now() + 30 * 24 * 3600e3; pauseReason = SIGNED_OUT; probing = false; clearTimeout(limitTimer.t); if (first) authTimer.since = Date.now()
    job.status = 'queued'; delete job.finishedAt; job.waitNote = 'Codex is signed out on the engine laptop: open a terminal there and run "codex login". The queue carries on by itself once Codex is signed in.'
    job.log += '\n[engine] Codex is signed out (401). This job went back to the queue; the queue waits until Codex is signed in again.'
    try { fs.writeFileSync(path.join(DIR.state, 'jobs', job.id, 'log.txt'), job.log) } catch { /* */ }
    if (first) console.log('[engine] Codex is signed out: the queue waits. Run "codex login" on this laptop.')
    saveJobs(); authTimer(); return
  }
  if (status === 'failed' && LIMIT.test(job.log.slice(-3000))) { // not the job's fault: put it back and pause the queue
    pausedUntil = Math.max(pausedUntil, limitTime(job.log.slice(-3000))); pauseReason = 'Codex usage limit'; probing = false
    job.status = 'queued'; job.waitNote = `Codex usage limit: Codex said try again at ${new Date(pausedUntil).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} (the engine checks every 15 min)`; job.log += `\n[engine] Codex usage limit: queue paused until ${new Date(pausedUntil).toLocaleString('en-IN')}; this job will run again then.`
    try { fs.writeFileSync(path.join(DIR.state, 'jobs', job.id, 'log.txt'), job.log) } catch { /* */ }
    saveJobs(); limitTimer(); pump(); return
  }
  // a job got an answer from Codex (done, or failed for another reason): the usage-limit wait is over
  if (pausedUntil || probing) { pausedUntil = 0; pauseReason = ''; probing = false; clearTimeout(limitTimer.t) }
  if (status === 'done') { try { afterJob(job) } catch (e) { job.log += '\n[engine] could not read the results: ' + e.message } }
  fs.writeFileSync(path.join(DIR.state, 'jobs', job.id, 'log.txt'), job.log)
  // a failed Codex step is tried once more before the pipeline stops
  const RETRY = ['vendor-discover', 'render-board', 'render-language', 'vendor-scrape', 'vendor-tag', 'reference-check', 'reference-hunt', 'survey-images', 'asset-tag', 'asset-standardise', 'find-principal', 'research-room', 'find-references', 'compose-moodboard', 'vendor-research', 'make-blank', 'render-room', 'style-references', 'style-brief']
  if (status === 'failed' && RETRY.includes(job.type) && (job.attempt || 1) < 2) {
    try { const again = buildJob(job.type === 'render-room' && job.frame ? `render-room@${job.frame}` : job.type, { projectId: job.projectId, roomId: job.roomId, styleId: job.styleId, assetId: job.assetId, then: job.then, ext: job.ext, frame: job.type === 'render-room' ? undefined : job.frame || undefined, first: /shipping policy this time: yes/i.test(job.prompt || '') }); again.attempt = (job.attempt || 1) + 1; again.retryOf = job.id; jobs.unshift(again) } catch (e) { job.log += '\n[engine] could not retry: ' + e.message }
  }
  // pipeline: queue the next step when this one worked
  if (status === 'done' && job.then?.length) {
    const [next, ...rest] = job.then
    try { jobs.unshift(buildJob(next, { projectId: job.projectId, roomId: job.roomId, styleId: job.styleId, assetId: job.assetId, then: rest })) } catch (e) { job.log += `\n[engine] pipeline stopped before "${next}": ${e.message}` }
  }
  saveJobs(); pump()
}

/* ── image intake: file upload or link (image, Pinterest pin, any page with og:image) ── */
async function fetchImage(url) {
  const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36' }
  let r = await fetch(url, { headers: UA, redirect: 'follow' })
  if (!r.ok) throw new Error('Could not open the link (' + r.status + ')')
  let type = r.headers.get('content-type') || ''
  if (!type.startsWith('image/')) {
    const html = await r.text()
    const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i) || html.match(/content=["']([^"']+)["'][^>]+property=["']og:image/i)
    if (!m) throw new Error('No image found on that page')
    r = await fetch(m[1].replace(/&amp;/g, '&'), { headers: UA }); type = r.headers.get('content-type') || ''
    if (!r.ok || !type.startsWith('image/')) throw new Error('The page image could not be downloaded')
  }
  const ext = (type.split('/')[1] || 'jpg').replace('jpeg', 'jpg').split(';')[0]
  return { buf: Buffer.from(await r.arrayBuffer()), ext }
}
const stamp = () => new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)

/* ── HTTP ───────────────────────────────────────────────────── */
seedVocabulary()
jobs = readJson(JOBS, [])
// a job cut off by a closed window or a restart goes back in the queue (once)
jobs.forEach((j) => { if (j.status === 'running') { if ((j.attempt || 1) < 2) { j.status = 'queued'; j.attempt = (j.attempt || 1) + 1; j.log = (j.log || '') + '\n[engine] interrupted; queued again' } else j.status = 'failed' } })
const app = express()
// Who may talk to the engine from a browser: the app itself, and the GitHub Pages copy of the UI listed in config.allowedOrigins.
// Other websites are refused, so no outside page can start Codex jobs or read the files on this PC.
const ORIGINS = new Set(['http://localhost:5174', 'http://127.0.0.1:5174', 'http://localhost:4317', ...(CFG.allowedOrigins || [])].map((o) => o.replace(/\/$/, '')))
// Server mode: DESIGN_HOST=0.0.0.0 (Start Design Server.cmd) lets the other laptops reach this one. Then every request that
// does not come from this laptop itself must carry the access key (header x-engine-key, or ?k= on image links).
const HOST = process.env.DESIGN_HOST || CFG.host || '127.0.0.1'
const SERVER = HOST !== '127.0.0.1' && HOST !== 'localhost'
// the key lives in Design_Model/.engine/access-key.txt (in Drive), so it stays the same across restarts and updates;
// accessKey in config.json, if set, wins. Delete the file to get a new key.
const KEYF = path.join(DIR.state, 'access-key.txt')
if (!CFG.accessKey && fs.existsSync(KEYF)) CFG.accessKey = fs.readFileSync(KEYF, 'utf8').trim()
if (SERVER && !CFG.accessKey) { CFG.accessKey = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 6)).join('-'); ensure(DIR.state); fs.writeFileSync(KEYF, CFG.accessKey) }
const cookieOf = (req, k) => decodeURIComponent((String(req.headers.cookie || '').split(/;\s*/).find((x) => x.startsWith(k + '=')) || '').slice(k.length + 1))
let crmLink = null, survey = null, typo = null, refhunt = null, boards = null, vendorImport = null // set below, once the routes exist
const isLocal = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['x-forwarded-for'] && !req.headers['tailscale-user-login']
const sameOrigin = (req, o) => { try { return new URL(o).host === req.headers.host } catch { return false } }
app.use((req, res, next) => {
  const o = req.headers.origin
  if (o && (ORIGINS.has(o) || sameOrigin(req, o))) {
    res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'content-type, x-engine-key')
    res.setHeader('Access-Control-Allow-Private-Network', 'true') // Chrome: a public page (GitHub Pages) calling this PC
  } else if (o && req.path.startsWith('/api') && req.method !== 'GET') return res.status(403).json({ error: `This page (${o}) is not allowed to use the engine. Add it to allowedOrigins in engine/config.json.` })
  if (req.method === 'OPTIONS') return res.sendStatus(o && (ORIGINS.has(o) || sameOrigin(req, o)) ? 204 : 403)
  // the test CRM's own data (accounts, client files) is never served as a plain file
  if (/^\/files\/(CRM_Test_Data|\.engine)(\/|$)/i.test(decodeURIComponent(req.path))) return res.status(403).send('Not served')
  // access key for everyone who is not on this laptop (the built UI itself, /index.html and /assets, stays open so the login screen loads).
  // The key comes as a header, ?k= or the de_k cookie (set by the Connect screen); someone signed in to the test CRM on this server also counts.
  const k = req.headers['x-engine-key'] || req.query.k || cookieOf(req, 'de_k')
  req.engineOk = !CFG.accessKey || isLocal(req) || k === CFG.accessKey || !!crmLink?.userOf(req)
  if (!req.engineOk && (req.path.startsWith('/api') || req.path.startsWith('/files') || req.path.startsWith('/thumb'))) return res.status(401).json({ error: 'Access key needed', needKey: true })
  next()
})
app.use(express.json({ limit: '4mb' }))
// 30 Nov: big answers (the library list is over 1 MB) are sent compressed: much quicker for the other laptops on the network
app.use((req, res, next) => {
  if (!/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return next()
  const json = res.json.bind(res)
  res.json = (v) => { const body = Buffer.from(JSON.stringify(v)); if (body.length < 16384) return json(v)
    res.set({ 'content-type': 'application/json; charset=utf-8', 'content-encoding': 'gzip', vary: 'Accept-Encoding' }); return res.send(zlib.gzipSync(body, { level: 4 })) }
  next()
})
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * 1024 * 1024 } })
const h = (fn) => async (req, res) => { try { const v = await fn(req, res); if (v !== undefined) res.json(v) } catch (e) { res.status(400).json({ error: e.message }) } }

// 30 Nov: a link with ?v=<file date> changes whenever the file does, so the browser may keep it (no trip to the Drive on every visit)
app.use('/files', (req, res, next) => { if (req.query.v) res.set('cache-control', 'private, max-age=31536000, immutable'); next() }, express.static(ROOT, { dotfiles: 'deny', index: false, setHeaders: (res) => { if (!res.get('cache-control')) res.set('cache-control', 'private, no-cache') } }))
{ const TH = path.join(os.tmpdir(), 'AccordDesignEngine-thumbs'); let sharp = null, tried = false, busy = 0; const waiters = []
  const slot = () => new Promise((r) => { if (busy < 4) { busy++; r() } else waiters.push(r) }), done = () => { const n = waiters.shift(); if (n) n(); else busy-- }
  app.get(/^\/thumb\/(.+)$/, async (req, res) => {
    let f; try { f = path.join(ROOT, decodeURIComponent(req.params[0])) } catch { return res.status(400).end() }
    if (!f.startsWith(ROOT + path.sep) || /(^|[\\/])\./.test(path.relative(ROOT, f)) || !IMG.test(f) || !fs.existsSync(f)) return res.status(404).end()
    if (!tried) { tried = true; try { sharp = (await import('sharp')).default } catch { sharp = null } }
    if (!sharp) return res.sendFile(f) // no image tool installed yet: the full photo
    const st = fs.statSync(f), key = crypto.createHash('sha1').update(f + '|' + st.mtimeMs + '|' + st.size).digest('hex'), out = path.join(TH, key + '.jpg')
    if (fs.existsSync(out)) return res.set('cache-control', req.query.v ? 'private, max-age=31536000, immutable' : 'private, max-age=3600').sendFile(out)
    await slot(); try { ensure(TH); await sharp(f, { failOn: 'none' }).rotate().resize(400, 400, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 78 }).toFile(out)
      res.set('cache-control', req.query.v ? 'private, max-age=31536000, immutable' : 'private, max-age=3600').sendFile(out) } catch { res.sendFile(f) } finally { done() } }) }

app.get('/api/health', h(async () => ({ engine: '0.6.0', root: ROOT, codexCommand: `${CFG.codex.bin} ${CFG.codex.args.join(' ')} ${CFG.codex.imageFlag} <image> … ${CFG.codex.promptFromStdin !== false ? '-' : '"<prompt>"'}`, export: fs.existsSync(EXPORT) ? EXPORT : null, codex: await codexCheck(), jobs: { running: running.size, queued: jobs.filter((j) => j.status === 'queued').length } })))

app.get('/api/accord', h(() => {
  const a = readAccord(); const projects = listProjects()
  return { ...a, clients: a.clients.map((c) => ({ ...c, sessions: sessionsOf(a, c), projectId: projects.find((p) => p.bookingId === c.bookingId)?.id || null })) }
}))

app.get('/api/projects', h(() => listProjects().map((p) => { const x = hydrate(p)
  return { ...p, roomCount: x.rooms.length, frameCount: x.rooms.reduce((s, r) => s + r.blank.length, 0), refCount: x.rooms.reduce((s, r) => s + r.principal.length, 0), renderCount: x.rooms.reduce((s, r) => s + r.renders.length, 0),
    cover: x.rooms.flatMap((r) => r.renders.concat(r.principal))[0]?.url || null } })))

app.post('/api/projects', h((req) => {
  const a = readAccord(); const c = a.clients.find((x) => x.bookingId === req.body.bookingId)
  if (!c) throw new Error('Booking not found in the Accord export')
  const existing = listProjects().find((p) => p.bookingId === c.bookingId); if (existing) return existing
  const s = sessionsOf(a, c)[0] || {}
  const id = safe(`${c.unit} ${c.name}`)
  const p = { id, bookingId: c.bookingId, clientId: c.clientId, unit: c.unit, name: `Residence ${c.unit} · ${c.name}`, client: [c.title, c.name].filter(Boolean).join(' '), type: c.type, area: c.area, floor: c.floor, band: c.band,
    status: 'Brief', designer: req.body.designer || '', createdAt: now(), session: s.id || '', persona: s.persona || '', palette: s.palette || '', register: s.register || '', sessionScreen: s.screen || '',
    style: '', brief: '', rooms: roomsFor(c.type).map((r) => ({ ...r, style: '', notes: '' })) }
  ensure(projDir(id)); p.rooms.forEach((r) => roomFolders(id, r)); saveProject(p)
  return p
}))

app.get('/api/projects/:id', h((req) => { const p = readJson(path.join(projDir(req.params.id), 'project.json')); if (!p) throw new Error('Project not found'); return hydrate(p) }))

app.put('/api/projects/:id', h((req) => {
  const p = readJson(path.join(projDir(req.params.id), 'project.json')); if (!p) throw new Error('Project not found')
  const before = Object.fromEntries((p.rooms || []).map((r) => [r.id, r])) // frames and Accord room ids stay with their rooms
  const allowed = ['status', 'designer', 'style', 'brief', 'rooms', 'persona', 'palette']
  allowed.forEach((k) => { if (req.body[k] !== undefined) p[k] = req.body[k] })
  p.rooms = (p.rooms || []).map((r) => { const id = slug(r.id || r.name), old = before[id] || {}
    return { id, name: String(r.name || '').slice(0, 60), group: r.group || '', style: r.style || '', notes: String(r.notes || '').slice(0, 4000), ...(old.frames ? { frames: old.frames } : {}), ...(old.crmRoomId ? { crmRoomId: old.crmRoomId } : {}) } }).filter((r) => r.id)
  p.rooms.forEach((r) => roomFolders(p.id, r))
  return hydrate(saveProject(p))
}))

// images for a room: kind = principal | blank | moodboard
const KINDS = ['principal', 'blank', 'moodboard']
app.post('/api/projects/:id/rooms/:room/:kind', upload.array('files', 20), h(async (req) => {
  const { id, room, kind } = req.params; if (!KINDS.includes(kind)) throw new Error('Unknown image kind')
  const d = path.join(roomDir(id, room), kind); ensure(d); const saved = []
  for (const f of req.files || []) { if (!/^image\//.test(f.mimetype)) continue; const n = `${stamp()}-${slug(path.parse(f.originalname).name) || 'image'}${path.extname(f.originalname).toLowerCase() || '.jpg'}`; fs.writeFileSync(path.join(d, n), f.buffer); saved.push(n) }
  for (const url of [].concat(req.body?.urls || []).filter(Boolean)) { const { buf, ext } = await fetchImage(url); const n = `${stamp()}-link-${saved.length + 1}.${ext}`; fs.writeFileSync(path.join(d, n), buf); saved.push(n)
    fs.appendFileSync(path.join(d, 'sources.txt'), `${n}\t${url}\n`) }
  if (!saved.length) throw new Error('No image received')
  return { saved }
}))
app.delete('/api/projects/:id/rooms/:room/:kind/:file', h((req) => {
  const { id, room, kind, file } = req.params; if (!KINDS.includes(kind) && kind !== 'renders') throw new Error('Unknown image kind')
  const f = path.join(roomDir(id, room), kind, path.basename(file)); if (!fs.existsSync(f)) throw new Error('File not found')
  // nothing is deleted: the file moves to the room's _removed folder
  const bin = path.join(roomDir(id, room), '_removed'); ensure(bin); fs.renameSync(f, path.join(bin, `${stamp()}-${kind}-${path.basename(file)}`)); return { ok: true }
}))

// vocabulary
// a blend: primary style + the essence of a secondary one (made once, with its own brief, style.md and references)
app.post('/api/vocabulary-blend', h((req) => { const all = flatStyles(), P = all.find((x) => x.id === req.body?.primary && !x.blend && !x.hidden), S = all.find((x) => x.id === req.body?.secondary && !x.blend && !x.hidden)
  if (!P || !S) throw new Error('Choose a primary and a secondary style'); if (P.role === 'secondary') throw new Error(`${P.name} is a secondary style only`); if (P.id === S.id) throw new Error('The secondary style must be a different one')
  addBlend(P, S); return flatStyles().find((x) => x.id === `${P.id}--${S.id}`) }))
function addBlend(P, S) { const sj = path.join(DIR.vocab, 'styles.json'), cur = readJson(sj, { styles: STYLES }), id = `${P.id}--${S.id}`
  if (!(cur.blends || []).some((b) => b.primary === P.id && b.secondary === S.id)) writeJson(sj, { ...cur, blends: [...(cur.blends || []), { primary: P.id, secondary: S.id, createdAt: now() }] })
  const d = path.join(DIR.styles, id); ensure(path.join(d, 'render-ref')); ensure(path.join(d, 'moodboard-ref'))
  if (!fs.existsSync(path.join(d, 'brief.md'))) fs.writeFileSync(path.join(d, 'brief.md'), blendBrief(P, S))
  if (!fs.existsSync(path.join(d, 'style.md'))) fs.writeFileSync(path.join(d, 'style.md'), blendStyleMd(P, S, readText(path.join(DIR.styles, P.id, 'style.md'), styleMdFor(P)))) }
// a blend leaves the list; its folder (brief, references) stays
app.delete('/api/vocabulary-blend/:id', h((req) => { const sj = path.join(DIR.vocab, 'styles.json'), cur = readJson(sj, { styles: STYLES })
  const blends = (cur.blends || []).filter((b) => `${b.primary}--${b.secondary}` !== req.params.id); if (blends.length === (cur.blends || []).length) throw new Error('Blend not found')
  writeJson(sj, { ...cur, blends }); return { ok: true } }))
// delete a style from the list (20 Nov): it is hidden, with its blends; its folder (brief, references) stays and it can
// be brought back. Old projects that use it keep working.
const setHidden = (id, hidden) => { const sj = path.join(DIR.vocab, 'styles.json'), cur = readJson(sj, { styles: STYLES }); let hit = false
  const styles = (cur.styles || STYLES).map((x) => { if (x.id === id) { hit = true; return { ...x, hidden: hidden || undefined } }
    const subs = (x.subs || []).map((y) => { if (y.id === id) { hit = true; return { ...y, hidden: hidden || undefined } } return y }); return x.subs ? { ...x, subs } : x })
  if (!hit) throw new Error('Style not found'); writeJson(sj, { ...cur, styles }) }
app.delete('/api/vocabulary-style/:id', h((req) => { const all = flatStyles(), st = all.find((x) => x.id === req.params.id && !x.blend); if (!st) throw new Error('Style not found')
  if (all.filter((x) => !x.blend && !x.hidden && x.id !== st.id).length < 1) throw new Error('Keep at least one style'); setHidden(st.id, true); return { ok: true } }))
// primary (a folder of its own) or secondary only (an essence in other styles' combinations)
app.put('/api/vocabulary-style/:id/role', h((req) => { const role = req.body?.role === 'secondary' ? 'secondary' : 'primary', sj = path.join(DIR.vocab, 'styles.json'), cur = readJson(sj, { styles: STYLES })
  if (!(cur.styles || []).some((x) => x.id === req.params.id)) throw new Error('Style not found')
  if (role === 'secondary' && flatStyles().filter((x) => !x.blend && !x.hidden && !x.parent && x.role !== 'secondary' && x.id !== req.params.id).length < 1) throw new Error('Keep at least one primary style')
  writeJson(sj, { ...cur, styles: cur.styles.map((x) => (x.id === req.params.id ? { ...x, role: role === 'secondary' ? 'secondary' : undefined } : x)) }); return flatStyles().find((x) => x.id === req.params.id) }))
app.post('/api/vocabulary-style/:id/restore', h((req) => { setHidden(req.params.id, false); const st = flatStyles().find((x) => x.id === req.params.id)
  const d = path.join(DIR.styles, st.id); ensure(path.join(d, 'render-ref')); ensure(path.join(d, 'moodboard-ref'))
  if (!fs.existsSync(path.join(d, 'brief.md'))) fs.writeFileSync(path.join(d, 'brief.md'), briefFor(st)); if (!fs.existsSync(path.join(d, 'style.md'))) fs.writeFileSync(path.join(d, 'style.md'), styleMdFor(st))
  return st }))
app.get('/api/vocabulary', h(() => flatStyles().map((s) => { const d = path.join(DIR.styles, s.id)
  return { ...s, brief: readText(path.join(d, 'brief.md')), styleMd: readText(path.join(d, 'style.md')), renderRef: images(path.join(d, 'render-ref')), moodboardRef: images(path.join(d, 'moodboard-ref')) } })))
app.put('/api/vocabulary/:style', h((req) => {
  const s = flatStyles().find((x) => x.id === req.params.style); if (!s) throw new Error('Unknown style')
  const d = path.join(DIR.styles, s.id); ensure(d)
  if (typeof req.body.brief === 'string') fs.writeFileSync(path.join(d, 'brief.md'), req.body.brief)
  if (typeof req.body.styleMd === 'string') fs.writeFileSync(path.join(d, 'style.md'), req.body.styleMd)
  return { ok: true }
}))
app.post('/api/vocabulary/:style/:kind', upload.array('files', 20), h(async (req) => {
  const s = flatStyles().find((x) => x.id === req.params.style); if (!s) throw new Error('Unknown style')
  if (!['render-ref', 'moodboard-ref'].includes(req.params.kind)) throw new Error('Unknown folder')
  const d = path.join(DIR.styles, s.id, req.params.kind); ensure(d); let n = 0
  for (const f of req.files || []) { if (!/^image\//.test(f.mimetype)) continue; fs.writeFileSync(path.join(d, `${stamp()}-${slug(path.parse(f.originalname).name)}${path.extname(f.originalname).toLowerCase()}`), f.buffer); n++ }
  for (const url of [].concat(req.body?.urls || []).filter(Boolean)) { const { buf, ext } = await fetchImage(url); fs.writeFileSync(path.join(d, `${stamp()}-link.${ext}`), buf); n++ }
  return { saved: n }
}))

// jobs
app.get('/api/jobs', h((req) => jobs.filter((j) => (!req.query.projectId || j.projectId === req.query.projectId) && (!req.query.roomId || j.roomId === req.query.roomId)).slice(0, 200).map(({ log, prompt, ...j }) => ({ ...j, tail: (log || '').slice(-400) }))))
app.get('/api/jobs/:id', h((req) => { const j = jobs.find((x) => x.id === req.params.id); if (!j) throw new Error('Job not found'); return j }))
app.post('/api/jobs', h((req) => { if (busyRoom(req.body.projectId, req.body.roomId)) throw new Error('Codex is already working on this room. Wait for it, or cancel it in Codex jobs.'); const j = buildJob(req.body.type, req.body); jobs.unshift(j); saveJobs(); pump(); return j }))
app.post('/api/jobs/:id/rerun', h((req) => { const o = jobs.find((x) => x.id === req.params.id); if (!o) throw new Error('Job not found')
  const j = buildJob(o.type, { projectId: o.projectId, roomId: o.roomId, styleId: o.styleId, assetId: o.assetId, prompt: req.body?.prompt }); if (req.body?.promptOverride) j.prompt = req.body.promptOverride
  j.rerunOf = o.id; jobs.unshift(j); saveJobs(); pump(); return j }))
app.post('/api/queue/resume', h(() => { pausedUntil = 0; pauseReason = ''; probing = false; clearTimeout(limitTimer.t); clearTimeout(authTimer.t); setHeld(false); pump(); return { ok: true } }))
// pause everything: nothing starts by itself; running jobs are stopped and go back to the queue (unless { running: false })
app.post('/api/queue/pause', h((req) => { setHeld(true); let stopped = 0
  if (req.body?.running !== false) for (const j of jobs) if (j.status === 'running' && holdJob(j)) stopped++
  return { ok: true, stopped } }))
// the queue's state, for the Codex jobs page
app.get('/api/queue', h(() => ({ held, pausedUntil: pausedUntil > Date.now() ? new Date(pausedUntil).toISOString() : null, pauseReason, draining, max: CFG.maxParallelJobs || 1,
  running: jobs.filter((j) => j.status === 'running').length, queued: jobs.filter((j) => j.status === 'queued').length })))
// run one waiting job now, whatever the queue is doing (paused, usage-limit wait, or both slots busy)
app.post('/api/jobs/:id/run', h((req) => { const j = jobs.find((x) => x.id === req.params.id); if (!j) throw new Error('Job not found')
  if (j.status !== 'queued') throw new Error('Only a waiting job can be started')
  if (pauseReason === SIGNED_OUT && !req.body?.force) { const e = new Error('Codex is signed out on the engine laptop: run "codex login" there first. Running now will be refused and the job comes back to the queue.'); e.status = 409; e.code = 'limit'; throw e }
  if (pausedUntil > Date.now() && !req.body?.force) { const e = new Error(`Codex has hit its usage limit and said to try again at ${new Date(pausedUntil).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}. Running now will most likely be refused and the job comes back to the queue.`); e.status = 409; e.code = 'limit'; throw e }
  runJob(j); return { ok: true, id: j.id, status: j.status } }))
app.post('/api/jobs/:id/cancel', h((req) => { const j = jobs.find((x) => x.id === req.params.id); if (!j) throw new Error('Job not found')
  if (j.status === 'queued') { j.status = 'cancelled'; j.finishedAt = now(); saveJobs() } else killJob(j); return { ok: true } }))
// clear the Codex queue: every waiting job is cancelled; with {running:true} the running ones are stopped too
app.post('/api/queue/clear', h((req) => {
  let waiting = 0, stopped = 0
  for (const j of jobs) { if (j.status === 'queued') { j.status = 'cancelled'; j.finishedAt = now(); j.log = (j.log || '') + '\n[engine] removed from the queue'; waiting++ } else if (req.body?.running && j.status === 'running' && killJob(j)) stopped++ }
  pausedUntil = 0; pauseReason = ''; saveJobs(); return { waiting, stopped }
}))
// 2 Dec: put failed jobs back in the queue (by default only those that failed because Codex was signed out). One per
// target (asset, vendor batch, style, board…), and none whose target has since been done or is already waiting.
const jobKey = (j) => [j.type, j.assetId || '', j.styleId || '', j.projectId || '', j.roomId || '', j.frame || '', j.type === 'vendor-tag' ? j.ext : String(j.ext || '').slice(0, 200), j.cwd || ''].join('|')
function requeueFailed({ all = false, start = true } = {}) {
  const seen = new Set(jobs.filter((j) => ['done', 'queued', 'running'].includes(j.status)).map(jobKey)); let n = 0, skipped = 0
  for (const j of jobs) { // newest first
    if (j.status !== 'failed' || !(all || authErr(j.log)) || typeof j.cwd !== 'string' || typeof j.prompt !== 'string') continue
    const k = jobKey(j); if (seen.has(k)) { skipped++; continue } seen.add(k)
    j.status = 'queued'; j.attempt = 1; delete j.finishedAt; delete j.startedAt; delete j.waitNote
    j.log = (j.log || '') + `\n[engine] ${now()}: put back in the queue (${all ? 'run failed jobs again' : 'it failed only because Codex was signed out'})`; n++ }
  saveJobs(); if (start) pump(); return { requeued: n, skipped }
}
app.post('/api/jobs/requeue-failed', h((req) => requeueFailed({ all: !!req.body?.all })))
// delete job records (not waiting or running ones): one, or all finished ones of the given statuses
const dropJob = (j) => { try { fs.rmSync(path.join(DIR.state, 'jobs', j.id), { recursive: true, force: true }) } catch { /* */ } }
app.delete('/api/jobs/:id', h((req) => { const j = jobs.find((x) => x.id === req.params.id); if (!j) throw new Error('Job not found')
  if (['queued', 'running'].includes(j.status)) throw new Error('Cancel the job first'); jobs = jobs.filter((x) => x !== j); dropJob(j); saveJobs(); return { ok: true } }))
app.post('/api/jobs-clear', h((req) => { const st = req.body?.statuses || ['done', 'failed', 'cancelled']
  const gone = jobs.filter((j) => st.includes(j.status) && !['queued', 'running'].includes(j.status)); gone.forEach(dropJob)
  jobs = jobs.filter((j) => !gone.includes(j)); saveJobs(); return { removed: gone.length } }))

// Codex fills a style's render and mood-board references (one style, or every style with { all: true })
app.post('/api/vocabulary-find', h((req) => {
  const ids = req.body.all ? flatStyles().filter((s) => !s.hidden).map((s) => s.id) : [req.body.styleId]
  const busy = new Set(jobs.filter((j) => j.type === (req.body.kind === 'brief' ? 'style-brief' : 'style-references') && ['queued', 'running'].includes(j.status)).map((j) => j.styleId))
  const made = ids.filter((id) => !busy.has(id)).map((id) => { const j = buildJob(req.body.kind === 'brief' ? 'style-brief' : 'style-references', { styleId: id }); jobs.unshift(j); return j.id })
  saveJobs(); pump(); return { queued: made.length, skipped: ids.length - made.length }
}))
app.get('/api/vocabulary/:style/sources', h((req) => readJson(path.join(DIR.styles, path.basename(req.params.style), 'sources.json'), { items: [] })))

// vendor asset library and vendors (engine/assets.mjs)
const busyAsset = (assetId) => jobs.some((j) => j.assetId === assetId && ['queued', 'running'].includes(j.status))
A.routes(app, h, upload, fetchImage, (steps, opts) => { if (opts.assetId && busyAsset(opts.assetId)) throw new Error('Codex is already working on this asset.')
  const j = buildJob(steps[0], { ...opts, then: steps.slice(1) }); jobs.unshift(j); saveJobs(); pump(); return { id: j.id, steps } })

// Pinterest references found for rooms (Library/index.json)
app.get('/api/library', h(() => lib().items.map((x) => ({ ...x, url: x.path && fs.existsSync(path.join(ROOT, x.path)) ? fileUrl(path.join(ROOT, x.path)) : null })).reverse()))
// run the whole room with Codex, from a step onwards
app.post('/api/pipeline', h((req) => { const { projectId, roomId, from = PIPELINE[0], to, steps: only } = req.body
  if (busyRoom(projectId, roomId)) throw new Error('Codex is already working on this room. Wait for it, or cancel it in Codex jobs.')
  let steps = Array.isArray(only) && only.length ? only : PIPELINE.slice(PIPELINE.indexOf(from)); if (to) steps = steps.slice(0, steps.indexOf(to) + 1)
  const pr = readJson(path.join(projDir(projectId), 'project.json')); const d = roomDir(projectId, roomId)
  const blanks = images(path.join(d, 'blank'))
  if (!blanks.length && !steps.includes('make-blank')) steps = steps.filter((x) => x !== 'render-room') // no blank view yet: stop at the mood board
  else if (blanks.length > 1) steps = steps.flatMap((x) => (x === 'render-room' ? blanks.map((b) => `render-room@${b.name}`) : [x])) // a render for every frame
  if (!steps.length) throw new Error('Nothing to run')
  const j = buildJob(steps[0], { projectId, roomId, then: steps.slice(1) }); jobs.unshift(j); saveJobs(); pump(); return { ...j, steps, project: pr?.name } }))

// typologies (engine/typology.mjs): every apartment type, its rooms and the frames each room is rendered from
typo = createTypology({ app, ROOT, readJson, writeJson, ensure, slug, now, h, upload, fetchImage, fileUrl, roomsFor, styles: flatStyles })
// everyone who took the style survey (Accord experience sessions), with the typology they chose and their styles
function takers() {
  const a = readAccord(), projects = listProjects()
  return (a.sessions || []).filter((s) => s.style1 || s.styleMix || s.persona).map((s) => {
    const c = a.clients.find((x) => sessionsOf(a, x).some((y) => y.id === s.id)) || null
    const t = typo.match(s.residence, s.configId, c?.type)
    const p = projects.find((x) => x.session === s.id) || (c && projects.find((x) => x.bookingId === c.bookingId)) || null
    return { id: s.id, buyer: s.buyer || c?.name || '', unitRef: s.unitRef || '', residence: s.residence || '', unit: s.unit || c?.unit || '', floor: s.floor || c?.floor || '', updatedAt: s.updatedAt || '',
      persona: s.persona, palette: s.palette, register: s.register, style: s.style, style1: s.style1, style2: s.style2, style3: s.style3, styleMix: s.styleMix, intensity: s.intensity, intensityPct: s.intensityPct, screen: s.screen,
      booking: c ? { bookingId: c.bookingId, clientId: c.clientId, unit: c.unit, title: c.title, name: c.name, status: c.status, type: c.type, area: c.area, floor: c.floor, familyProfile: c.familyProfile, purpose: c.purpose } : null,
      typology: t ? { id: t.id, name: t.name } : null, projectId: p?.id || null }
  }).sort((x, y) => String(y.updatedAt).localeCompare(String(x.updatedAt)))
}
app.get('/api/survey-takers', h(() => ({ takers: takers(), typologies: typo.all().map((t) => ({ id: t.id, name: t.name, frameCount: t.frameCount, readyCount: t.readyCount,
  frames: t.rooms.flatMap((r) => r.frames.map((f) => ({ room: r.name, name: f.name, image: f.image }))) })) })))
const STYLE_IDS = () => new Set(flatStyles().map((x) => x.id))
// a project for one survey taker: the typology's rooms and frames, the survey's styles
app.post('/api/projects/from-session', h((req) => {
  const s = takers().find((x) => x.id === req.body?.sessionId); if (!s) throw new Error('Survey session not found')
  if (s.projectId) return readJson(path.join(projDir(s.projectId), 'project.json'))
  const tid = req.body?.typologyId || s.typology?.id; if (!tid) throw new Error('Choose the typology for this buyer first')
  const t = typo.one(tid), b = s.booking || {}
  let id = safe(`${s.unit || b.unit || s.unitRef || t.name} ${s.buyer || 'buyer'}`); if (fs.existsSync(path.join(projDir(id), 'project.json'))) id = safe(id + ' ' + s.id)
  // the buyer's highest-ranked primary style, with the essence of their next style, when that combination exists
  const fl = flatStyles(), ranked = [s.style || slug(s.style1), slug(s.style2), slug(s.style3)].filter(Boolean), isP = (id) => fl.some((x) => x.id === id && !x.blend && !x.hidden && x.role !== 'secondary')
  const pri = ranked.find(isP) || '', sec = ranked.find((id) => id !== pri && fl.some((x) => x.id === id && !x.hidden)), blend = pri && sec ? `${pri}--${sec}` : ''
  const ids = STYLE_IDS(), style = ids.has(blend) && !fl.find((x) => x.id === blend)?.hidden ? blend : pri || (ids.has(s.style) ? s.style : '')
  const p = { id, name: `Residence ${s.unit || b.unit || s.unitRef || ''} · ${s.buyer || b.name || 'Buyer'}`.replace(/\s+·/, ' ·'), client: [b.title, s.buyer || b.name].filter(Boolean).join(' '), bookingId: b.bookingId || '', clientId: b.clientId || '',
    unit: s.unit || b.unit || '', type: t.name, typology: t.id, area: b.area || t.saleable || '', floor: s.floor || b.floor || '', band: '', status: 'Brief', designer: req.body?.designer || '', createdAt: now(),
    session: s.id, persona: s.persona || '', palette: s.palette || '', register: s.register || '', sessionScreen: s.screen || '', style, suggestedStyle: style,
    stylePriorities: s.styleMix || [s.style1, s.style2, s.style3].filter(Boolean).join(' · '), intensity: s.intensity || '', intensityPct: s.intensityPct ?? '',
    brief: [s.styleMix && `Style survey: ${s.styleMix}`, s.intensity && `Design intensity: ${s.intensity} (${s.intensityPct}% towards maximal)`].filter(Boolean).join('\n\n'), rooms: typo.roomsOf(t.id) }
  ensure(projDir(id)); p.rooms.forEach((r) => roomFolders(id, r)); const copied = typo.copyFrames(t.id, p, roomDir); saveProject(p)
  return { ...p, framesCopied: copied }
}))
// take the frames (base renders) from the project's typology again: new or changed frames are copied
app.post('/api/projects/:id/frames', h((req) => { const p = readJson(path.join(projDir(req.params.id), 'project.json')); if (!p) throw new Error('Project not found')
  const tid = req.body?.typologyId || p.typology || typo.match(p.type)?.id; if (!tid) throw new Error('This project has no typology. Choose one.')
  const t = typo.one(tid), have = new Set(p.rooms.map((r) => r.id)); p.typology = t.id
  typo.roomsOf(t.id).forEach((r) => { if (!have.has(r.id)) p.rooms.push(r) }); p.rooms.forEach((r) => roomFolders(p.id, r))
  const copied = typo.copyFrames(t.id, p, roomDir); saveProject(p); return { ...hydrate(p), framesCopied: copied } }))

// the style survey of the Accord experience (engine/survey.mjs): questions, answer photos, style weights
// every space of the apartments (the rooms of all typologies, once each), for tagging the survey's photos
const allSpaces = () => { const seen = new Map(); for (const t of typo.all()) for (const r of t.rooms) if (!seen.has(r.id)) seen.set(r.id, { id: r.id, name: r.name }); return [...seen.values()] }
survey = createSurvey({ app, ROOT, DIR, HERE, readJson, writeJson, ensure, now, h, upload, fetchImage, spaces: allSpaces })
// reference images from Pinterest, waiting for approval (engine/refhunt.mjs)
refhunt = createRefHunt({ app, ROOT, h, readJson, writeJson, ensure, now, fileUrl, survey, SURVEY_STYLES, spaces: allSpaces, fetchImage,
  pinBrowser: createPinBrowser(process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'AccordDesignEngine-pinterest') : path.join(os.tmpdir(), 'AccordDesignEngine-pinterest')) })
// queue the check by hand (also used when a search's check job failed), and apply a decisions.json that is already there
app.post('/api/references/check/:style', h((req) => { const sid = req.params.style; if (jobs.some((j) => j.type === 'reference-check' && j.styleId === sid && ['queued', 'running'].includes(j.status))) throw new Error('Already checking')
  const jb = buildJob('reference-check', { styleId: sid }); jobs.unshift(jb); saveJobs(); pump(); return jb }))
app.post('/api/references/review/:style/apply', h((req) => refhunt.applyCheck(req.params.style)))
// 23 Nov: mood boards per typology × style × space, and the vendor collection importer
const queueJob = (type, opts) => { const j = buildJob(type, opts); jobs.unshift(j); saveJobs(); pump(); return j }
boards = createMoodboards({ app, ROOT, h, upload, readJson, writeJson, ensure, now, fileUrl, A, typo, survey, styles: flatStyles, queue: queueJob, jobs: () => jobs })
vendorImport = createVendorImport({ app, ROOT, DIR, h, readJson, writeJson, ensure, now, slug, A, fetchImage, queue: queueJob, jobs: () => jobs, fileUrl,
  // the team's reference photos a vendor search studies: a few of each style's 1st-priority photos
  studyPhotos: (n) => { const pool = (survey.load().styleData?.pool || survey.load().pool || []).filter((x) => !x.off), by = {}; pool.forEach((x) => { const f = Object.entries(x.styles || {}).sort((a, b) => b[1] - a[1])[0]?.[0]; if (f) (by[f] = by[f] || []).push(x) })
    const out = []; for (let i = 0; out.length < n && i < 10; i++) for (const k of Object.keys(by)) { const x = by[k][i]; const f = x && survey.imgFile(x.img); if (f && out.length < n) out.push({ file: f, styles: Object.entries(x.styles).sort((a, b) => b[1] - a[1]).map(([s2]) => s2).join(' > '), space: x.space || '' }) }
    return out },
  // the scheduled Pinterest search: every style section, through the signed-in Pinterest window (finds wait for approval)
  searchPinterest: () => Object.keys(SURVEY_STYLES).forEach((sid, i) => setTimeout(() => { try { refhunt.search(sid, 50, app.locals.queueCheck) } catch { /* */ } }, i * 60000)) })
// 23 Nov, once: (1) the old vendor data and asset library move to _archive/2026-11-23 (nothing is deleted; the library's
// folder system taxonomy.json stays); (2) Sanath's vendor list is added as sources and collected; (3) the rooms each
// typology was missing are added (never removed): foyer, utility, pooja, family lounge, study, and the 5 BHK duplex's
// staircase, upper lounge, home theatre and terrace; rooms with one view get a second.
{ const MIG = path.join(DIR.state, 'migrations.json'), mg = readJson(MIG, {})
  if (!mg.authRequeue1202) { const r = requeueFailed({ start: false }); mg.authRequeue1202 = now(); writeJson(MIG, mg); if (r.requeued) console.log(`Put ${r.requeued} job(s) back in the queue that failed only because Codex was signed out (${r.skipped} already done again).`) }
  if (!mg.vendorsArchived1123) { const arch = path.join(ROOT, '_archive', '2026-11-23'); let moved = 0
    for (const [from, name, keep] of [[DIR.vendors, 'Vendors', []], [DIR.library, 'Library', ['taxonomy.json', '_taxonomy-flat.json']]]) { if (!fs.existsSync(from)) continue
      for (const e of fs.readdirSync(from)) { if (keep.includes(e)) continue; const to = path.join(arch, name); ensure(to)
        try { fs.renameSync(path.join(from, e), path.join(to, e)); moved++ } catch (err) { try { fs.cpSync(path.join(from, e), path.join(to, e), { recursive: true }); fs.rmSync(path.join(from, e), { recursive: true, force: true }); moved++ } catch { console.log('Could not archive ' + e + ': ' + err.message) } } } }
    A.invalidate(); A.seed(); mg.vendorsArchived1123 = now(); writeJson(MIG, mg); console.log(`Archived the old vendor data and asset library (${moved} item(s)) to _archive/2026-11-23.`) }
  if (!mg.vendorList1123) { vendorImport.addSources([{ url: 'https://thehouseofthings.com/furniture.html', name: 'The House of Things' }, { url: 'https://objectry.com/collections/furniture', name: 'Objectry' }, { url: 'https://phantomhands.in', name: 'Phantom Hands' }, { url: 'https://www.josmostudio.com', name: 'Josmo Studio' }, { url: 'https://www.gulmoharlane.com/categories/furniture', name: 'Gulmohar Lane' }, { url: 'https://magari.in/collections/armchairs', name: 'Magari' }])
    mg.vendorList1123 = now(); writeJson(MIG, mg)
    if (!process.env.SMOKE) setTimeout(() => { try { vendorImport.importAll() } catch (e) { console.log('Vendor import: ' + e.message) } }, 8000) }
  // 24 Nov, once: collect every vendor site again: fills the photos that the image servers refused on 23 Nov (downloads
  // are now paced and retried) and reads Gulmohar Lane and Phantom Hands with the engine's own site reader
  if (!mg.vendorRetry1124) { mg.vendorRetry1124 = now(); writeJson(MIG, mg); if (!process.env.SMOKE) setTimeout(() => { try { vendorImport.importAll() } catch (e) { console.log('Vendor import: ' + e.message) } }, 10000) }
  // 25 Nov, once: re-rate every collected product next to the team's reference photos (tagging version 2), and collect
  // every site again for ALL its photos (up to 12 per product, in the vendor's order; Objectry's last run lost its connection)
  if (!mg.retag1125) { mg.retag1125 = now(); writeJson(MIG, mg); if (!process.env.SMOKE) setTimeout(() => { try { const r = vendorImport.retagAll(); console.log(`Re-rating vendor products: ${r.batches} Codex batch(es)`); vendorImport.importAll() } catch (e) { console.log('Re-rating: ' + e.message) } }, 15000) }
  // 26 Nov, once (Sanath): products with no photo leave the library (moved to _archive/2026-11-26-no-photo), then Objectry is
  // collected again (its 112 photo-less products return as soon as their photos download)
  if (!mg.noPhoto1126) { const n = A.archiveNoPhoto('2026-11-26'); mg.noPhoto1126 = now(); writeJson(MIG, mg); console.log(`Moved ${n} product(s) without a photo to _archive/2026-11-26-no-photo.`)
    if (!process.env.SMOKE) setTimeout(() => { try { vendorImport.importOne('objectry-com') } catch (e) { console.log('Objectry: ' + e.message) } }, 12000) }
  // 26 Nov, once (Sanath): every primary style gets every other style as a secondary (Contemporary + Modern, + Mid-Century
  // Modern, + Traditional, + Farm House, + Biophilic …); a style is never its own secondary. Existing blends are kept.
  if (!mg.allBlends1126) { let n = 0; const all = flatStyles().filter((x) => !x.blend && !x.hidden && !x.parent)
    for (const P of all.filter((x) => x.role !== 'secondary')) for (const S of all) if (S.id !== P.id && !flatStyles().some((b) => b.id === `${P.id}--${S.id}` && !b.hidden)) { try { addBlend(P, S); n++ } catch (e) { console.log('Blend ' + P.id + '--' + S.id + ': ' + e.message) } }
    mg.allBlends1126 = now(); writeJson(MIG, mg); if (n) console.log(`Added ${n} style combination(s).`) }
  if (!mg.typologyRooms1123) { typo.all(); const F = path.join(ROOT, 'Typologies', 'typologies.json'), T = readJson(F)
    if (T?.typologies) { const R = (id, name, group, views = ['Main view']) => ({ id, name, group, frames: views.map((n, i) => ({ id: 'f' + (i + 1), name: n })) })
      const ADD = { all: [['foyer', R('foyer', 'Foyer', 'Transitional', ['From the entrance', 'Towards the entrance']), null], ['pooja', R('pooja', 'Pooja', 'Secondary'), 'dining'], ['utility', R('utility', 'Utility', 'Secondary'), 'kitchen']],
        big: [['family-lounge', R('family-lounge', 'Family lounge', 'Primary', ['Main view', 'Towards the windows']), 'living'], ['study', R('study', 'Study', 'Primary', ['Towards the desk', 'From the desk'])]],
        duplex: [['staircase', R('staircase', 'Staircase / double height', 'Transitional', ['From below', 'From the upper landing']), 'passage'], ['upper-lounge', R('upper-lounge', 'Upper lounge', 'Primary', ['Main view', 'Towards the stair']), 'staircase'],
          ['home-theatre', R('home-theatre', 'Home theatre', 'Primary', ['Towards the screen', 'From the screen'])], ['terrace', R('terrace', 'Terrace', 'Transitional', ['Towards the view', 'Towards the house']), 'balcony']] }
      let added = 0
      for (const t of T.typologies) { const list = [...ADD.all, ...(Number(t.bhk) >= 4 ? ADD.big : []), ...(Number(t.bhk) >= 5 ? ADD.duplex : [])]
        for (const [id, room, after] of list) { if (t.rooms.some((r) => r.id === id)) continue; const i = after === null ? -1 : t.rooms.findIndex((r) => r.id === after); t.rooms.splice(after === null ? 0 : i >= 0 ? i + 1 : t.rooms.length, 0, room); added++ }
        t.rooms.forEach((r) => { if (r.frames.length === 1 && /bedroom/.test(r.id)) { r.frames.push({ id: 'f2', name: 'From the bed' }); added++ } })
        if (t.id === '5bhk' && /full floor/i.test(t.name)) t.name = '5 BHK Duplex' }
      T.updatedAt = now(); writeJson(F, T); console.log(`Typologies: added ${added} room(s) / view(s).`) }
    mg.typologyRooms1123 = now(); writeJson(MIG, mg) } }
if (process.env.PERF) app.get('/api/_perf', (req, res) => { const t = [...(globalThis.__trace || new Map())].sort((x, y) => y[1] - x[1]).slice(0, 12); if (req.query.reset) globalThis.__trace?.clear(); res.json({ fs: globalThis.__fsCount || 0, trace: t }) }) // speed tests only
// the memory of Drive folders and small files (drivecache.mjs): how full it is, and "re-read the Drive now" for files added by hand
app.get('/api/drive-cache', h(() => DC.stats()))
app.post('/api/drive-cache/clear', h(() => { DC.clear(); A.invalidate(); return { ok: true } }))
if (process.env.SMOKE) app.post('/api/jobs-apply-test', h((req) => { const jb = jobs.find((x) => x.id === req.body?.id); if (!jb) throw new Error('No job'); DC.forget(path.join(ROOT, jb.cwd || '.')); afterJob(jb); return { ok: true } })) // tests only
app.locals.queueCheck = (sid) => { if (jobs.some((j) => j.type === 'reference-check' && j.styleId === sid && ['queued', 'running'].includes(j.status))) return
  jobs.unshift(buildJob('reference-check', { styleId: sid })); saveJobs(); pump() }
// "find for every style": one job per survey style
// {style} one style · {space: 'living'} one space · {spaces: true} the eight spaces · {} every style
app.post('/api/references/hunt', h((req) => { const sids = req.body?.space ? ['space-' + req.body.space] : req.body?.spaces ? HUNT_SPACES.map((x) => 'space-' + x[0]) : req.body?.style ? [req.body.style] : Object.keys(SURVEY_STYLES), made = []
  for (const sid of sids) { if (jobs.some((j) => j.type === 'reference-hunt' && j.styleId === sid && ['queued', 'running'].includes(j.status))) continue
    const j = buildJob('reference-hunt', { styleId: sid, prompt: String(req.body?.count || 100) }); jobs.unshift(j); made.push(j) }
  saveJobs(); pump(); return { queued: made.length, jobs: made.map((j) => ({ id: j.id, styleId: j.styleId })) } }))
// the test copy of Accord CRM on this server, and the link between Accord Design and the engine (engine/crm.mjs)
crmLink = createCrm({ app, express, ROOT, readJson, writeJson, ensure, safe, slug, now, h, fileUrl, A, readAccord: readAccordExport, listProjects, hydrate, saveProject, projDir, roomFolders, roomsFor, STYLES })

// Update and restart: dev.mjs copies the latest code from Design_Model\app and starts the engine again (exit code 75).
// with { wait: true } the engine stops starting new jobs, waits for the running ones, then restarts; the queue carries on afterwards.
app.post('/api/restart', h((req) => {
  if (running.size && !req.body?.wait) throw new Error('Codex is working. Use "restart when idle" or wait for the jobs.')
  if (!running.size) { setTimeout(() => process.exit(75), 300); return { ok: true, now: true } }
  draining = true; const t = setInterval(() => { if (!running.size) { clearInterval(t); saveJobs(); process.exit(75) } }, 3000); return { ok: true, waitingFor: running.size } }))

// built UI (npm start)
const DIST = path.join(APP, 'dist')
if (process.argv.includes('--serve') && fs.existsSync(DIST)) { app.use(express.static(DIST)); app.get(/^\/(?!api|files|crm)/, (_, res) => res.sendFile(path.join(DIST, 'index.html'))) }

// Autorun: a plan file in Design_Model/.engine/autorun.json is queued when the engine starts, then renamed to autorun.done-<time>.json.
// { "tasks": [ { "kind": "style-references" | "style-brief", "all": true } | { "kind": "pipeline", "projectId": "", "roomId": "", "steps": [] } ] }
function autorun() {
  const f = path.join(DIR.state, 'autorun.json'); const plan = readJson(f); if (!plan?.tasks) return
  let n = 0
  for (const t of plan.tasks) {
    try {
      if (t.kind === 'style-references' || t.kind === 'style-brief') (t.all ? flatStyles().filter((s) => !s.hidden).map((s) => s.id) : t.styles || []).forEach((id) => { jobs.unshift(buildJob(t.kind, { styleId: id })); n++ })
      if (t.kind === 'pipeline') { const steps = t.steps?.length ? t.steps : PIPELINE; jobs.unshift(buildJob(steps[0], { projectId: t.projectId, roomId: t.roomId, then: steps.slice(1) })); n++ }
    } catch (e) { console.log('autorun: skipped a task: ' + e.message) }
  }
  fs.renameSync(f, path.join(DIR.state, `autorun.done-${stamp()}.json`)); saveJobs()
  console.log(`  Autorun: queued ${n} Codex job(s) from autorun.json`)
}
try { autorun() } catch (e) { console.log('autorun failed: ' + e.message) }

// progress of the whole queue, for the Overview
app.get('/api/summary', h(() => { const c = {}; jobs.forEach((j) => { c[j.status] = (c[j.status] || 0) + 1 })
  const active = jobs.filter((j) => j.status === 'running').map((j) => ({ id: j.id, label: j.label, room: j.roomId, project: j.projectId, startedAt: j.startedAt }))
  return { counts: c, held, pausedUntil: pausedUntil > Date.now() ? new Date(pausedUntil).toISOString() : null, pauseReason, active, recentFailed: jobs.filter((j) => j.status === 'failed').slice(0, 8).map((j) => ({ id: j.id, label: j.label, room: j.roomId, tail: (j.log || '').slice(-300) })) } }))

app.get('/api/server', h((req) => { // how to reach this engine from the other laptops (the key only for this laptop's own screen)
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address)
  return { server: SERVER, host: HOST, port: CFG.port, addresses: ips.map((ip) => `http://${ip}:${CFG.port}`), accessKey: isLocal(req) ? CFG.accessKey || '' : undefined, allowedOrigins: [...ORIGINS] }
}))

app.listen(CFG.port, HOST, () => {
  console.log(`Accord Design Engine on http://localhost:${CFG.port}${SERVER ? '  (server mode: other laptops can connect)' : ''}`)
  if (SERVER) {
    Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).forEach((i) => console.log(`  Team address: http://${i.address}:${CFG.port}`))
    console.log(`  Access key:   ${CFG.accessKey}   (give this to the team; a new one: delete .engine/access-key.txt and restart)`)
  }
  console.log(`  Design_Model: ${ROOT}`)
  console.log(`  Accord export: ${fs.existsSync(EXPORT) ? EXPORT : 'NOT FOUND (' + EXPORT + ')'}`)
  pump()
})
