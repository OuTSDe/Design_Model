// 1 Dec: the render language: what every mood-board render is taught before it is made.
// Design_Model/Render_Language/ holds plain-language files written from a study of all the team's reference photos:
//   site.md (the sea view), composition.md, placement.md (one section per room), lighting.md (general + light moods),
//   styling.md, styles/<style>.md, options.json (the Ceiling and Light choices on the mood board), trained.json.
// Sections start with "## <name>"; this module picks the ones a render needs and joins them into the prompt.
// "Train again" queues a Codex job that re-reads every reference photo and rewrites the files (the old ones go to _history/).
// A copy of the first language ships in engine/defaults/Render_Language and is put in place when the folder is missing.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const DEF = path.join(HERE, 'defaults', 'Render_Language')
export const LANG_FILES = ['site.md', 'composition.md', 'placement.md', 'lighting.md', 'styling.md', 'options.json', 'README.md', 'ceilings.md', 'sources.md', 'trained.json']

// the typology room ids → the section of placement.md that describes that kind of room
export const spaceOf = (rid) => {
  const r = String(rid || '').split('~')[0]
  if (/^bedroom|master-bedroom/.test(r)) return 'bedroom'
  if (/^bath|master-bath/.test(r)) return 'bathroom'
  if (r === 'powder') return 'powder'
  if (/lounge|family/.test(r)) return 'lounge'
  if (r === 'home-theatre' || r === 'theatre') return 'home-theatre'
  return ['living', 'dining', 'kitchen', 'foyer', 'passage', 'staircase', 'study', 'pooja', 'utility', 'balcony', 'terrace'].includes(r) ? r : 'living'
}
// the composition.md by-space line for each kind of room
const COMP_KEY = { living: 'Living', lounge: 'Living', 'home-theatre': 'Living', dining: 'Dining', kitchen: 'Kitchen', utility: 'Kitchen', bedroom: 'Bedrooms', study: 'Bedrooms',
  bathroom: 'Bathrooms', powder: 'Bathrooms', pooja: 'Bathrooms', passage: 'Passage', foyer: 'Passage', staircase: 'Passage', balcony: 'Balcony', terrace: 'Balcony' }

export function createRenderLanguage({ ROOT, readJson, writeJson, ensure, now }) {
  const DIR = path.join(ROOT, 'Render_Language')
  // put the first language in place when there is none (a new Design_Model folder, or the tests)
  function seed() {
    if (fs.existsSync(path.join(DIR, 'options.json')) || !fs.existsSync(DEF)) return
    fs.cpSync(DEF, DIR, { recursive: true })
  }
  seed()
  const read = (f) => { try { return fs.readFileSync(path.join(DIR, f), 'utf8').replace(/^﻿/, '') } catch { return '' } }
  // "## name" sections of a markdown file → { name: text }
  const sections = (f) => { const out = {}; let cur = null
    for (const line of read(f).split(/\r?\n/)) { const m = line.match(/^##\s+(.+?)\s*$/); if (m) { cur = m[1].trim().toLowerCase(); out[cur] = []; continue } if (cur) out[cur].push(line) }
    for (const k of Object.keys(out)) out[k] = out[k].join('\n').trim(); return out }
  const options = () => { const o = readJson(path.join(DIR, 'options.json')) || {}
    return { ceilings: o.ceilings || [], lights: o.lights || [], defaults: { light: 'golden-hour', sea: true, ceilingByStyle: {}, ...(o.defaults || {}) } } }
  const meta = () => { const t = readJson(path.join(DIR, 'trained.json')) || null; return { trained: t, folder: 'Render_Language', files: fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => /\.(md|json)$/.test(f)) : [] } }
  // the brief saved on a board, with the defaults filled in
  const brief = (b, primary) => { const o = options(), x = b?.brief || {}
    return { ceiling: x.ceiling || o.defaults.ceilingByStyle[primary] || o.ceilings[0]?.id || '', light: x.light || o.defaults.light, sea: x.sea === undefined ? o.defaults.sea !== false : !!x.sea, notes: String(x.notes || '') } }
  const cleanBrief = (x = {}) => { const o = options(), out = {}
    if (x.ceiling !== undefined) out.ceiling = o.ceilings.some((c) => c.id === x.ceiling) ? x.ceiling : ''
    if (x.light !== undefined) out.light = o.lights.some((l) => l.id === x.light) ? x.light : ''
    if (x.sea !== undefined) out.sea = !!x.sea
    if (x.notes !== undefined) out.notes = String(x.notes).slice(0, 2000)
    return out }
  // what one render is taught: the parts of the language for this style, room, ceiling, light and view
  function compile({ primary, secondary, roomId, frameName, brief: br }) {
    const o = options(), sp = spaceOf(roomId), site = sections('site.md'), comp = sections('composition.md'), place = sections('placement.md'), light = sections('lighting.md'), styl = sections('styling.md')
    const st = (id) => sections(`styles/${id}.md`), P = primary ? st(primary) : {}, S = secondary ? st(secondary) : {}
    const ceil = o.ceilings.find((c) => c.id === br.ceiling), lm = o.lights.find((l) => l.id === br.light)
    const byLine = (comp['by-space'] || '').split('\n').find((l) => l.toLowerCase().includes((COMP_KEY[sp] || 'Living').toLowerCase())) || ''
    const parts = []
    const add = (title, text) => { if (text && text.trim()) parts.push(`### ${title}\n${text.trim()}`) }
    add('The site', site.site)
    add(br.sea ? 'The view: the sea' : 'The view', br.sea ? site['sea-view'] : 'Keep whatever the base render shows outside; do not add a sea view.')
    add('Composition', [comp.general, byLine && `For this room: ${byLine.replace(/^-\s*/, '')}`].filter(Boolean).join('\n'))
    add(`Placement in this room (${sp.replace('-', ' ')})`, place[sp])
    add(`Light: ${lm?.name || br.light}`, [light.general, light[br.light]].filter(Boolean).join('\n\n'))
    add(`Ceiling: ${ceil?.name || 'as the base render'}`, ceil ? `${ceil.render} (Keep the base render's ceiling height and beams; change only its finish and lighting to this.)` : '')
    add('Styling objects', styl.general)
    const styleText = (s, only) => only.map((k) => s[k] && `${k[0].toUpperCase() + k.slice(1)}: ${s[k]}`).filter(Boolean).join('\n')
    add(`Style: ${primary}${secondary ? ' (about 70%)' : ''}`, styleText(P, ['character', 'materials', 'placement', 'lighting', 'styling', 'avoid']))
    if (secondary) add(`Essence of ${secondary} (about 30%)`, styleText(S, ['character', 'materials', 'styling']))
    if (br.notes) add('The team\'s brief for this render', br.notes)
    return parts.join('\n\n')
  }
  // copy the current language aside before it is rewritten
  function archive() {
    if (!fs.existsSync(DIR)) return null
    const stamp = now().replace(/[:.]/g, '-').slice(0, 19), d = path.join(DIR, '_history', stamp); ensure(d)
    for (const f of fs.readdirSync(DIR)) { const p = path.join(DIR, f); if (f === '_history' || f === '_work') continue; fs.cpSync(p, path.join(d, f), { recursive: true }) }
    return path.relative(ROOT, d).split(path.sep).join('/')
  }
  // "Train again": Codex re-reads every reference photo and rewrites the files in this folder
  function trainJob() {
    seed(); ensure(DIR)
    const idx = path.join(ROOT, 'Reference_Images', 'index.csv')
    const n = fs.existsSync(idx) ? fs.readFileSync(idx, 'utf8').split(/\r?\n/).slice(1).filter((l) => /,yes,/.test(l)).length : 0
    return { cwd: DIR, out: 'trained.json', vars: { refs: path.join(ROOT, 'Reference_Images'), index: idx, photos: String(n), today: now().slice(0, 10), output: 'trained.json' } }
  }
  // after training: every file must still be there and readable; otherwise the last good language is put back
  function afterTrain(job) {
    const bad = ['site.md', 'composition.md', 'placement.md', 'lighting.md', 'styling.md'].filter((f) => read(f).split('\n## ').length < 2)
    if (!readJson(path.join(DIR, 'options.json'))?.ceilings?.length) bad.push('options.json')
    if (bad.length) { const H = path.join(DIR, '_history'); const last = fs.existsSync(H) ? fs.readdirSync(H).sort().pop() : null
      if (last) for (const f of bad) { const src = path.join(H, last, f); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(DIR, f)) }
      throw new Error(`Training left ${bad.join(', ')} unreadable; the last good version was put back.`) }
    const t = readJson(path.join(DIR, 'trained.json')) || {}; writeJson(path.join(DIR, 'trained.json'), { ...t, trainedAt: t.trainedAt || now(), by: t.by || 'Codex (Train again)', job: job.id })
  }
  return { DIR, options, meta, brief, cleanBrief, compile, archive, trainJob, afterTrain, spaceOf, seed }
}
