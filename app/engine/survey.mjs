// The style survey of the Accord experience, in two parts. Kept in the Drive:
//   Design_Model/Vocabulary/style-survey.json   (both parts)
//   Design_Model/Vocabulary/survey/<img>.jpg    (answer photos; uploaded, or found on Pinterest by Codex)
// Part 1, questions: each answer is a room photo that gives points to the six interior styles (Industrial taken out 21 Nov). Any number of questions,
//   two to four answers each. The buyer ends with a 1st, 2nd and 3rd style.
// Part 2, pairs: A-or-B photo pairs on warmth, density, rootedness, formality and the object. Each moves its slider (the
//   experience picks the palette from them) and leans minimal or maximal; together they give Minimalistic, Balanced or
//   Maximalistic.
// Part 1 can also run from a photo pool (18 Nov): Design_Model/Style_Data/<Style>/image_NNN/image_NNN.jpg, each with a .txt
//   naming its 1st, 2nd and 3rd priority style (3, 2 and 1 points). Each session draws its rounds from the pool: every
//   round shows photos whose 1st styles all differ, the styles shown least so far first, no photo twice.
// The experience reads it live when it opens (GET /api/survey/experience), so edits apply without rebuilding the site.
import fs from 'node:fs'
import path from 'node:path'

// each style also gives Host / Seeker / Settler points, which the experience's persona, palettes and wording use
// 21 Nov: Industrial is out of the survey (six styles)
export const PERSONA_OF = { modern: 'HOST', contemporary: 'HOST', 'mid-century-modern': 'SEEKER', traditional: 'SETTLER', 'farm-house': 'SETTLER', biophilic: 'SETTLER' }
export const SURVEY_STYLES = { modern: 'Modern', contemporary: 'Contemporary', 'mid-century-modern': 'Mid-Century Modern', 'farm-house': 'Farm House', traditional: 'Traditional', biophilic: 'Biophilic' }
export const AXES = { warmth: 'Warmth', density: 'Density', indiaRoot: 'Rootedness', formality: 'Formality', objectDom: 'The object' }
const SET = 2   // the survey format; an older, unedited file is replaced by the new default (a copy is kept)
const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp']
const IMG_ID = /^[a-z0-9-]{3,40}$/
const PAIRS_SET = 3  // 18 Nov: Part 2 has three photos per question (a, the middle one, b)
const OLD_PAIR_IMGS = ['warm-a', 'warm-b', 'dens-a', 'dens-b', 'vp-shelf-a', 'vp-shelf-b', 'vp-wall-a', 'vp-wall-b', 'root-a', 'root-b', 'form-a', 'form-b', 'obj-a', 'obj-b']
// 21 Nov: the space each Style_Data photo shows (a room id of the typologies), first set by looking at the photos
const SPACE_SEED = Object.fromEntries(Object.entries({ 'living': '001 003 004 006 007 008 010 012 013 018 022 023 024 026 027 029 031 032 033 035 037 039 042 043 044 045 047 050 051 053 054 055 057 058 061 063 064 067 068 069 070 071 072 073 074 078 081 082 084 086 087 088 089 090 091 092 093 095 097 098 099 100 102 103 104 106 109 110 111 112 113 117', 'dining': '002 009 015 016 021 059 060 075 079 096 108 116', 'kitchen': '011 014 025 038 115', 'master-bedroom': '019 030 040 065 083 094 107', 'master-bath': '020 034 036', 'powder': '041', 'passage': '005 017 028 046 048 049 052 056 062 066 076 077 080 085 101 114', 'balcony': '105' }).flatMap(([k, v]) => v.split(' ').map((n) => ['sd-' + n, k])))
const RANK_PTS = [3, 2, 1]   // 1st, 2nd, 3rd priority
const PART1 = { mode: 'pool', rounds: 8, perRound: 4 }
const PROMPTS = ['Which room feels like you?', 'Which one feels like home?', 'Where would you unwind?', 'Which room draws you in?', 'Where would you spend Sunday?',
  'Which space suits you?', 'Which one would you live in?', 'Which room feels calm?', 'Which one would you keep?', 'Where would you come home to?']
// style names as they are written in the Style_Data folders and .txt files
const STYLE_NAME = { modern: 'modern', contemporary: 'contemporary', 'mid-century modern': 'mid-century-modern', 'mid century modern': 'mid-century-modern', 'midcentury modern': 'mid-century-modern', 'mid-century-modern': 'mid-century-modern',
  'farm house': 'farm-house', farmhouse: 'farm-house', 'farm-house': 'farm-house', industrial: 'industrial', traditional: 'traditional', biophilic: 'biophilic' }
const styleId = (t) => STYLE_NAME[String(t || '').trim().toLowerCase().replace(/\s+/g, ' ')] || null
// a small seeded random (the same seed gives the same draw, so a reload mid-session shows the same photos)
function rng(seed) { let a = (Number(seed) >>> 0) || 1; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
const firstOf = (styles) => Object.entries(styles || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || null
// draw a session's rounds from the pool
export function drawRounds(pool, part1 = PART1, seed = 1) {
  const r = rng(seed), per = Math.max(2, Math.min(4, part1.perRound || 4)), rounds = Math.max(1, Math.min(20, part1.rounds || 8)), prompts = shuffle(PROMPTS.slice(), r)
  const by = {}; pool.forEach((e) => { const f = firstOf(e.styles); if (f) (by[f] = by[f] || []).push(e) })
  const used = new Set(), shown = {}; const out = []
  for (let q = 0; q < rounds; q++) {
    const open = shuffle(Object.keys(by).filter((k) => by[k].some((e) => !used.has(e.img))), r).sort((a, b) => (shown[a] || 0) - (shown[b] || 0))
    const pick = open.slice(0, per); if (pick.length < 2) break
    const opts = pick.map((k) => { const c = by[k].filter((e) => !used.has(e.img)), e = c[Math.floor(r() * c.length)]; used.add(e.img); shown[k] = (shown[k] || 0) + 1
      return { img: e.img, text: '', styles: e.styles, scores: personaFor(e.styles) } })
    out.push({ label: `${String(q + 1).padStart(2, '0')} · Round ${q + 1}`, text: prompts[q % prompts.length], opts: shuffle(opts, r) })
  }
  return out
}

export function personaFor(styles = {}) {
  const t = { HOST: 0, SEEKER: 0, SETTLER: 0 }
  Object.entries(styles).forEach(([k, w]) => { if (PERSONA_OF[k]) t[PERSONA_OF[k]] += Number(w) || 0 })
  const m = Math.max(...Object.values(t)); if (!m) return { HOST: 1, SEEKER: 1, SETTLER: 1 }
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.round((3 * v) / m)]))
}

export function createSurvey({ app, ROOT, DIR, HERE, readJson, writeJson, ensure, now, h, upload, fetchImage, spaces = () => [] }) {
  const FILE = path.join(DIR.vocab, 'style-survey.json'); const IMG = path.join(DIR.vocab, 'survey')
  const SITE_QUIZ = path.join(ROOT, 'CRM_Application', 'site', 'experience', 'library', 'quiz')
  const STYLE_DATA = path.join(ROOT, 'Style_Data')
  // read Style_Data: one entry per image folder that has a photo and a .txt with its three priorities
  function readStyleData() {
    const found = [], skipped = []
    if (!fs.existsSync(STYLE_DATA)) return { found, skipped: ['There is no Style_Data folder in Design_Model'] }
    for (const sd of fs.readdirSync(STYLE_DATA, { withFileTypes: true })) {
      if (!sd.isDirectory() || sd.name.startsWith('.') || sd.name.startsWith('_')) continue
      const folderStyle = styleId(sd.name)
      for (const im of fs.readdirSync(path.join(STYLE_DATA, sd.name), { withFileTypes: true })) {
        if (!im.isDirectory() || im.name.startsWith('.')) continue
        const dir = path.join(STYLE_DATA, sd.name, im.name), files = fs.readdirSync(dir), where = `${sd.name}/${im.name}`
        const txt = files.find((f) => /\.txt$/i.test(f)), pic = files.find((f) => IMG_EXT.includes(path.extname(f).toLowerCase()))
        if (!txt || !pic) { skipped.push(`${where}: ${!pic ? 'no photo' : 'no .txt'}`); continue }
        const t = fs.readFileSync(path.join(dir, txt), 'utf8').replace(/^\uFEFF/, '')
        const ranks = ['First', 'Second', 'Third'].map((w) => styleId((t.match(new RegExp(w + '\\s+priority\\s*:\\s*(.+)', 'i')) || [])[1])).filter((k) => k && SURVEY_STYLES[k]) // a style not in the survey (Industrial) drops out; the next moves up
        if (!ranks[0]) { skipped.push(`${where}: no priority style the survey knows`); continue }
        const styles = {}; ranks.forEach((k, i) => { if (k && !(k in styles)) styles[k] = RANK_PTS[i] })
        const no = (im.name.match(/(\d+)/) || [])[1] || im.name.replace(/[^a-z0-9]/gi, '').toLowerCase()
        found.push({ img: 'sd-' + no, file: `${sd.name}/${im.name}/${pic}`, folder: sd.name, styles, ...(folderStyle && folderStyle !== ranks[0] ? { note: SURVEY_STYLES[folderStyle] ? `in the ${sd.name} folder, 1st priority ${SURVEY_STYLES[ranks[0]]}` : `${sd.name} is not a survey style: 1st priority now ${SURVEY_STYLES[ranks[0]]}` } : {}) })
      }
    }
    return { found: found.sort((a, b) => a.img.localeCompare(b.img, 'en', { numeric: true })), skipped }
  }
  // replace = take every priority from the files again; otherwise only add photos the pool does not have yet
  function importStyleData(s, replace) {
    const { found, skipped } = readStyleData(), have = new Map((s.pool || []).map((e) => [e.img, e]))
    let added = 0, updated = 0
    const keep = (e) => { const o = have.get(e.img); return o?.space ? { ...e, space: o.space } : SPACE_SEED[e.img] ? { ...e, space: SPACE_SEED[e.img] } : e } // reading again keeps each photo's space
    const pool = replace ? found.map((e) => { if (have.has(e.img)) updated++; else added++; return keep(e) }) : [...(s.pool || []), ...found.filter((e) => !have.has(e.img) && ++added).map(keep)]
    return { pool, added, updated, skipped, total: pool.length }
  }
  const rid = (p = 'sv') => p + '-' + Math.random().toString(36).slice(2, 8)
  const fresh = () => { const s = readJson(path.join(HERE, 'style-survey.default.json')); delete s._about; return { ...s, set: SET, version: 1, updatedAt: now() } }
  function load() {
    let s = readJson(FILE)
    if (s && s.set !== SET) { // the 13 Nov format (nine styles, no pairs): keep a copy, start from the new set
      writeJson(path.join(DIR.vocab, `style-survey.before-set${SET}.json`), s); s = null }
    if (!s) { s = fresh(); ensure(DIR.vocab); writeJson(FILE, s) }
    if (s.pairsSet !== PAIRS_SET) { // Part 2 with three photos: the two-photo pairs, if not edited, become the new set (a copy is kept)
      const untouched = (s.pairs || []).every((p) => !p.mid && OLD_PAIR_IMGS.includes(p.a?.img) && OLD_PAIR_IMGS.includes(p.b?.img))
      if (untouched) { writeJson(path.join(DIR.vocab, 'style-survey.before-3-photos.json'), s); s = { ...s, pairs: fresh().pairs } }
      s = { ...s, pairsSet: PAIRS_SET }; writeJson(FILE, s) }
    if (!s.noIndustrial) { // 21 Nov: Industrial out of the survey. Written answers lose its points; a pool photo's styles move up (3, 2, 1)
      const strip = (st) => Object.fromEntries(Object.entries(st || {}).filter(([k]) => SURVEY_STYLES[k]))
      const rerank = (st) => Object.fromEntries(Object.entries(st || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k).filter((k) => SURVEY_STYLES[k]).slice(0, 3).map((k, i) => [k, RANK_PTS[i]]))
      // the two written answers that showed industrial rooms become Modern ones (only if they were not edited)
      const NEW = { 'Exposed brick, raw concrete and blackened steel.': { img: 'sq2-a2', text: 'Smooth lacquer, polished stone and brushed metal.', find: 'modern interior smooth lacquer polished stone brushed metal', styles: { modern: 3, contemporary: 1 } },
        'A leather armchair under a factory pendant, books on metal shelves.': { img: 'sq5-b2', text: 'A low lounge chair by a big window, books on a slim built-in shelf.', find: 'modern reading corner low lounge chair large window slim built-in shelf', styles: { modern: 3, 'mid-century-modern': 1 } } }
      s = { ...s, noIndustrial: 1, questions: (s.questions || []).map((q) => ({ ...q, opts: (q.opts || []).map((o) => { const n = NEW[o.text]; const styles = n ? n.styles : strip(o.styles); return { ...o, ...(n || {}), styles, scores: personaFor(styles) } }) })),
        ...(Array.isArray(s.pool) ? { pool: s.pool.map((e) => { const st = rerank(e.styles); return Object.keys(st).length ? { ...e, styles: st } : { ...e, styles: st, off: true } }) } : {}) }
      writeJson(FILE, s) }
    if (Array.isArray(s.pool) && !s.spacesSet) { // 21 Nov: every pool photo gets the space it shows (once; edits stay)
      s = { ...s, spacesSet: 1, pool: s.pool.map((e) => (e.space || !SPACE_SEED[e.img] ? e : { ...e, space: SPACE_SEED[e.img] })) }; writeJson(FILE, s) }
    if (!Array.isArray(s.pool) && fs.existsSync(STYLE_DATA)) { // first start with the Style_Data folder: the photo pool becomes Part 1
      const r = importStyleData(s, true); s = { ...s, pool: r.pool, part1: s.part1 || { ...PART1, mode: r.pool.length >= 4 ? 'pool' : 'questions' }, importedAt: now() }; writeJson(FILE, s) }
    return s
  }
  const find = (dir, img) => { for (const e of IMG_EXT) { const f = path.join(dir, img + e); if (fs.existsSync(f)) return f } return null }
  const poolFile = (img) => { if (!/^sd-/.test(img)) return null; const e = (load().pool || []).find((x) => x.img === img); const f = e && path.join(STYLE_DATA, e.file)
    return f && f.startsWith(STYLE_DATA) && fs.existsSync(f) ? f : null }
  const imgFile = (img) => poolFile(img) || find(IMG, img)       // a pool photo (Style_Data), or a survey photo (uploaded or found by Codex)
  const hasImg = (img) => !!(imgFile(img) || find(SITE_QUIZ, img)) // …or one of the experience's own photos
  const title = (q, i, word) => String(q.title ?? String(q.label || '').replace(/^\s*\d+\s*·\s*/, '')).trim().slice(0, 60) || `${word} ${i + 1}`
  const clean = (q, i) => {
    const opts = (q.opts || []).slice(0, 4).map((o) => {
      const styles = Object.fromEntries(Object.entries(o.styles || {}).filter(([k, w]) => SURVEY_STYLES[k] && Number(w) > 0).map(([k, w]) => [k, Math.min(3, Math.round(Number(w)))]))
      return { img: IMG_ID.test(o.img || '') ? o.img : rid(), text: String(o.text || '').trim().slice(0, 240), find: String(o.find || '').trim().slice(0, 160), styles, scores: personaFor(styles) }
    })
    if (opts.length < 2) throw new Error(`Question ${i + 1} needs at least two answers`)
    opts.forEach((o, k) => { if (!o.text) throw new Error(`Question ${i + 1}, answer ${k + 1}: write what the photo shows`); if (!Object.keys(o.styles).length) throw new Error(`Question ${i + 1}, answer ${k + 1}: choose at least one style it leads to`) })
    const t = title(q, i, 'Question'); return { label: `${String(i + 1).padStart(2, '0')} · ${t}`, title: t, text: String(q.text || '').trim().slice(0, 240) || 'Which one feels like you?', opts }
  }
  const side = (x = {}, i, s) => { const c = String(x.caption || '').trim().slice(0, 80); if (!c) throw new Error(`Pair ${i + 1}: write a caption for ${s}`)
    return { img: IMG_ID.test(x.img || '') ? x.img : rid('vp'), caption: c, find: String(x.find || '').trim().slice(0, 160) } }
  const cleanPair = (p, i, n) => {
    if (!AXES[p.axis]) throw new Error(`Pair ${i + 1}: choose what it measures (warmth, density, rootedness, formality or the object)`)
    return { axis: p.axis, title: title(p, i, 'Pair'), label: `Visual ${String(i + 1).padStart(2, '0')} of ${String(n).padStart(2, '0')}`, text: String(p.text || '').trim().slice(0, 240) || 'Which one keeps you there?',
      a: side(p.a, i, 'A'), ...(p.mid && (p.mid.caption || p.mid.img) ? { mid: side(p.mid, i, 'the middle photo') } : {}), b: side(p.b, i, 'B'), maximal: p.maximal === 'a' ? 'a' : 'b', weight: Math.max(1, Math.min(3, Math.round(Number(p.weight) || 1))) }
  }
  const cleanPool = (e, i) => {
    const ranks = (e.ranks || []).length ? e.ranks : Object.entries(e.styles || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k)
    const styles = {}; ranks.slice(0, 3).forEach((k, j) => { if (SURVEY_STYLES[k] && !(k in styles)) styles[k] = RANK_PTS[j] })
    if (!Object.keys(styles).length) throw new Error(`Photo ${e.img || i + 1}: choose its 1st priority style`)
    const file = String(e.file || '').replace(/\\/g, '/'); if (!file || file.includes('..')) throw new Error(`Photo ${e.img || i + 1}: bad file`)
    return { img: /^sd-[a-z0-9]{1,12}$/.test(e.img || '') ? e.img : 'sd-' + (i + 1), file, folder: String(e.folder || file.split('/')[0]), styles, ...(/^[a-z0-9-]{1,40}$/.test(e.space || '') ? { space: e.space } : {}), ...(e.off ? { off: true } : {}) }
  }
  const cleanPart1 = (p = {}) => ({ mode: p.mode === 'questions' ? 'questions' : 'pool', rounds: Math.max(1, Math.min(20, Math.round(Number(p.rounds) || PART1.rounds))), perRound: Math.max(2, Math.min(4, Math.round(Number(p.perRound) || PART1.perRound))) })
  const livePool = (s) => (s.pool || []).filter((e) => !e.off)
  const usePool = (s) => s.part1?.mode === 'pool' && livePool(s).length >= 2
  const photo = (img) => (hasImg(img) ? `/crm/experience/library/quiz/${img}.jpg` : null)
  // what the editor sees: with each photo (if there is one yet)
  function view() { const s = load(); return { ...s, spaces: spaces(), styles: SURVEY_STYLES, axes: AXES, personaOf: PERSONA_OF, part1: cleanPart1(s.part1 || { mode: 'questions' }), hasStyleData: fs.existsSync(STYLE_DATA),
    pool: (s.pool || []).map((e) => ({ ...e, image: `/crm/experience/library/quiz/${e.img}.jpg` })),
    questions: s.questions.map((q, i) => ({ ...q, title: q.title || title(q, i, 'Question'), opts: q.opts.map((o) => ({ ...o, image: photo(o.img) })) })),
    pairs: (s.pairs || []).map((p, i) => ({ ...p, title: p.title || title(p, i, 'Pair'), a: { ...p.a, image: photo(p.a.img) }, ...(p.mid ? { mid: { ...p.mid, image: photo(p.mid.img) } } : {}), b: { ...p.b, image: photo(p.b.img) } })) } }

  app.get('/api/survey', h(() => view()))
  app.put('/api/survey', h((req) => { const s = load(); const qs = req.body?.questions ?? s.questions, ps = req.body?.pairs ?? s.pairs ?? []
    if (!Array.isArray(qs) || !qs.length) throw new Error('Part 1 needs at least one question')
    if (!Array.isArray(ps)) throw new Error('Bad pairs')
    const pool = Array.isArray(req.body?.pool) ? req.body.pool.slice(0, 2000).map(cleanPool) : s.pool, part1 = req.body?.part1 ? cleanPart1(req.body.part1) : s.part1
    if (pool && new Set(pool.map((e) => e.img)).size !== pool.length) throw new Error('Two photos in the pool have the same id')
    writeJson(FILE, { set: SET, pairsSet: PAIRS_SET, noIndustrial: 1, ...(s.spacesSet ? { spacesSet: s.spacesSet } : {}), styles: SURVEY_STYLES, part1, questions: qs.slice(0, 20).map(clean), pairs: ps.slice(0, 20).map((p, i) => cleanPair(p, i, Math.min(ps.length, 20))), ...(pool ? { pool } : {}),
      ...(s.importedAt ? { importedAt: s.importedAt } : {}), version: (s.version || 1) + 1, updatedAt: now() }); if (pool) tryExport(); return view() }))
  // 21 Nov: the reference images as a folder anyone can browse: Design_Model/Reference_Images/<Space>/
  //   "sd-003 - 1st Modern - 2nd Mid-Century Modern - 3rd Contemporary.jpg", plus index.csv. Rebuilt after every change;
  //   a photo whose name changed moves its old copy to Reference_Images/_old (nothing is deleted). Other files are left alone.
  const REF = path.join(ROOT, 'Reference_Images'), OURS = /^sd-[a-z0-9]+ - /i
  const refName = (e) => { const rk = Object.entries(e.styles || {}).sort((a, b) => b[1] - a[1]).map(([k]) => SURVEY_STYLES[k] || k)
    return `${e.img} - ${rk.map((n, i) => `${['1st', '2nd', '3rd'][i]} ${n}`).join(' - ')}${path.extname(e.file || '.jpg').toLowerCase() || '.jpg'}`.replace(/[<>:"/\\|?*]/g, '') }
  function exportReferences() {
    const s = load(), sp = Object.fromEntries(spaces().map((x) => [x.id, x.name])), want = new Map()
    for (const e of s.pool || []) { const src = path.join(STYLE_DATA, e.file || ''); if (!e.file || !fs.existsSync(src)) continue
      want.set(path.join(REF, (sp[e.space] || (e.space ? e.space : 'Space not set')).replace(/[<>:"/\\|?*]/g, ''), refName(e)), src) }
    ensure(REF); let copied = 0, moved = 0
    for (const d of fs.readdirSync(REF, { withFileTypes: true })) { if (!d.isDirectory() || d.name.startsWith('_')) continue
      for (const f of fs.readdirSync(path.join(REF, d.name))) { const full = path.join(REF, d.name, f); if (OURS.test(f) && !want.has(full)) { const old = path.join(REF, '_old'); ensure(old); fs.renameSync(full, path.join(old, `${Date.now()}-${f}`)); moved++ } } }
    for (const [dst, src] of want) { ensure(path.dirname(dst)); if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size) { fs.copyFileSync(src, dst); copied++ } }
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`, rows = [['Photo', 'Space', '1st (+3)', '2nd (+2)', '3rd (+1)', 'In use', 'File in Reference_Images', 'Original in Style_Data']]
    for (const e of s.pool || []) { const rk = Object.entries(e.styles || {}).sort((a, b) => b[1] - a[1]).map(([k]) => SURVEY_STYLES[k] || k), dir = sp[e.space] || e.space || 'Space not set'
      rows.push([e.img, dir, rk[0], rk[1], rk[2], e.off ? 'no' : 'yes', `${dir}/${refName(e)}`, e.file]) }
    fs.writeFileSync(path.join(REF, 'index.csv'), '\uFEFF' + rows.map((r) => r.map(q).join(',')).join('\r\n'))
    return { folder: REF, photos: want.size, copied, moved }
  }
  const tryExport = () => { try { return exportReferences() } catch (e) { console.warn('Reference_Images:', e.message); return null } }
  app.post('/api/references/export', h(() => exportReferences()))
  // read Style_Data again (replace: every photo's priorities from its .txt; otherwise only new photos are added)
  app.post('/api/survey/import-style-data', h((req) => { const s = load(), r = importStyleData(s, req.body?.replace !== false)
    if (!r.total) throw new Error(r.skipped[0] || 'No photos with a .txt found in Style_Data')
    writeJson(FILE, { ...s, pool: r.pool, part1: s.part1 || PART1, importedAt: now(), version: (s.version || 1) + 1, updatedAt: now() }); tryExport()
    return { added: r.added, updated: r.updated, total: r.total, skipped: r.skipped } }))
  // the experience: both parts in its own shape
  app.get('/api/survey/experience', h((req) => { const s = load(), pool = usePool(s), seed = (Number(req.query.seed) >>> 0) || (Date.now() >>> 0)
    return { version: s.version, styles: SURVEY_STYLES, part1: pool ? 'pool' : 'questions', ...(pool ? { seed, poolSize: livePool(s).length } : {}),
    questions: pool ? drawRounds(livePool(s), s.part1, seed) : s.questions.map((q) => ({ label: q.label, text: q.text, opts: q.opts.map(({ img, text, scores, styles }) => ({ img, text, scores, styles })) })),
    pairs: (s.pairs || []).map((p) => ({ axis: p.axis, label: p.label, text: p.text, a: { img: p.a.img, caption: p.a.caption }, ...(p.mid ? { mid: { img: p.mid.img, caption: p.mid.caption } } : {}), b: { img: p.b.img, caption: p.b.caption }, maximal: p.maximal, weight: p.weight })) } }))
  // one photo per answer or pair side: upload a file or a link (image, Pinterest pin)
  app.post('/api/survey/image/:img', upload.array('files', 1), h(async (req) => {
    const img = req.params.img; if (!IMG_ID.test(img)) throw new Error('Bad photo id'); ensure(IMG)
    let buf, ext; const f = (req.files || [])[0]
    if (f) { if (!/^image\//.test(f.mimetype)) throw new Error('Not an image'); buf = f.buffer; ext = (path.extname(f.originalname).toLowerCase() || '.jpg').replace('.jpeg', '.jpg') }
    else { const u = [].concat(req.body?.urls || [])[0]; if (!u) throw new Error('No image'); const r = await fetchImage(u); buf = r.buf; ext = '.' + r.ext }
    if (!IMG_EXT.includes(ext)) ext = '.jpg'
    const old = imgFile(img); if (old) { const bin = path.join(IMG, '_replaced'); ensure(bin); fs.renameSync(old, path.join(bin, Date.now() + '-' + path.basename(old))) }
    fs.writeFileSync(path.join(IMG, img + ext), buf); return { saved: 1 }
  }))
  // the experience asks for library/quiz/<img>.jpg: a survey photo (whatever its type) wins; otherwise the site's own file
  app.get('/crm/experience/library/quiz/:file', (req, res, next) => { const f = imgFile(String(req.params.file).replace(/\.[a-z]+$/i, '')); if (!f) return next(); res.set('Cache-Control', 'no-cache'); res.sendFile(f) })

  // for the Codex job that finds the photos on Pinterest (all, or only the ones without a photo)
  const missing = (all) => { const s = load(); return [
    ...s.questions.flatMap((q) => q.opts.filter((o) => all || !hasImg(o.img)).map((o) => ({ img: o.img, question: q.text, shows: o.text, search: o.find || o.text, styles: Object.keys(o.styles) }))),
    ...(s.pairs || []).flatMap((p) => ['a', 'mid', 'b'].filter((k) => p[k] && (all ? !/^sd-/.test(p[k].img) : !hasImg(p[k].img))).map((k) => ({ img: p[k].img, question: p.text, shows: p[k].caption, search: p[k].find || p[k].caption,
      note: `one of ${p.mid ? 'three photos' : 'an A-or-B pair'} on ${AXES[p.axis].toLowerCase()}, from least to most: ${['a', 'mid', 'b'].filter((x) => p[x]).map((x) => `"${p[x].caption}"`).join(', ')}. This one is "${p[k].caption}". The photos should differ mainly in that.` })))] }
  // the folder is made on the first start that has photos and no Reference_Images yet
  setTimeout(() => { try { if ((load().pool || []).length && !fs.existsSync(path.join(REF, 'index.csv'))) tryExport() } catch { /* */ } }, 1500)
  // 21 Nov: add approved photos to Style_Data the same way the team's own are kept (image_NNN folder: the photo and a .txt
  // with its 1st, 2nd and 3rd priority), then into the pool with their space, and into Reference_Images.
  //   items: [{ src (absolute path), ranks: [styleId, ...], space, source }]
  function addPhotos(items) {
    if (!fs.existsSync(STYLE_DATA)) ensure(STYLE_DATA)
    const dirs = fs.readdirSync(STYLE_DATA, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('_'))
    const folderOf = (sid) => dirs.find((d) => styleId(d.name) === sid)?.name || SURVEY_STYLES[sid]
    let next = 0; for (const d of dirs) for (const im of fs.readdirSync(path.join(STYLE_DATA, d.name))) { const n = Number((im.match(/^image_(\d+)$/) || [])[1]); if (n > next) next = n }
    const added = []
    for (const it of items) { const ranks = (it.ranks || []).filter((k) => SURVEY_STYLES[k]); if (!ranks.length || !fs.existsSync(it.src)) continue
      const no = String(++next).padStart(3, '0'), dir = path.join(STYLE_DATA, folderOf(ranks[0]), `image_${no}`); ensure(dir)
      const ext = (path.extname(it.src).toLowerCase() || '.jpg').replace('.jpeg', '.jpg'); fs.copyFileSync(it.src, path.join(dir, `image_${no}${ext}`))
      fs.writeFileSync(path.join(dir, `image_${no}.txt`), `Image ${Number(no)}\r\n\r\n${['First', 'Second', 'Third'].map((w, i) => ranks[i] ? `${w} priority: ${SURVEY_STYLES[ranks[i]]}` : '').filter(Boolean).join('\r\n')}\r\n\r\nOriginal file: ${it.source || path.basename(it.src)}\r\n`)
      added.push({ img: 'sd-' + no, space: it.space || '', src: it.src }) }
    if (!added.length) return { added: [] }
    const s = load(), r = importStyleData(s, false), sp = Object.fromEntries(added.map((a) => [a.img, a.space]))
    const pool = r.pool.map((e) => (sp[e.img] && !e.space ? { ...e, space: sp[e.img] } : e))
    writeJson(FILE, { ...s, pool, part1: s.part1 || PART1, version: (s.version || 1) + 1, updatedAt: now() }); tryExport()
    return { added }
  }
  return { load, missing, IMG, imgFile, exportReferences, addPhotos, styleId, STYLE_DATA }
}
