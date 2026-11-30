// 30 Nov: a memory layer between the engine and Google Drive.
// Every file operation on the Drive takes a few to tens of milliseconds, and pages were making thousands of them per
// request (does this render exist? what is in this folder? read this small JSON again). This layer remembers, for the
// Design_Model folder only:
//   - folder listings (readdirSync), and answers existsSync from the parent folder's listing
//   - the contents of small text files (.json .md .txt .csv), read with readFileSync
// It forgets an entry the moment the engine writes, copies, renames, deletes or creates anything there, and in any case
// after `ttl` ms, so files the team adds on the Drive by hand still show up within a minute. clear() forgets everything.
import fs from 'node:fs'
import path from 'node:path'

export function installDriveCache(ROOT, { ttl = 60000 } = {}) {
  const root = path.resolve(ROOT)
  const win = process.platform === 'win32'
  const norm = (p) => { const r = path.resolve(String(p)); return win ? r.toLowerCase() : r }
  const rootN = norm(root)
  const under = (p) => (typeof p === 'string' || p instanceof URL) && (() => { const n = norm(p instanceof URL ? p.pathname : p); return n === rootN || n.startsWith(rootN + path.sep) })()
  const TEXT = /\.(json|md|txt|csv)$/i, MAX = 4 * 1024 * 1024
  const L = new Map() // folder -> { at, ents: Dirent[] | null }
  const T = new Map() // file -> { at, buf }
  const S = new Map() // file -> { at, st } (size and dates, e.g. for ?v= on image links)
  const stats = { hits: 0, misses: 0 }
  const o = {}
  for (const k of ['existsSync', 'readdirSync', 'readFileSync', 'statSync', 'writeFileSync', 'appendFileSync', 'copyFileSync', 'renameSync', 'rmSync', 'unlinkSync', 'rmdirSync', 'mkdirSync', 'cpSync', 'createWriteStream', 'writeFile', 'appendFile', 'copyFile', 'rename', 'rm', 'unlink', 'rmdir', 'mkdir', 'cp']) o[k] = fs[k]
  const P = fs.promises, op = {}
  for (const k of ['writeFile', 'appendFile', 'copyFile', 'rename', 'rm', 'unlink', 'rmdir', 'mkdir', 'cp']) op[k] = P[k]
  const fresh = (e) => e && Date.now() - e.at < ttl
  // an entry older than ttl is still answered at once, and read again in the background (the next request sees the new one).
  // A write in the meantime wins: the background answer is dropped if anything was forgotten while it was being read.
  let gen = 0
  const busy = new Set()
  function refresh(map, n, read) {
    if (busy.has(map === L ? 'L' + n : map === T ? 'T' + n : 'S' + n)) return
    const key = map === L ? 'L' + n : map === T ? 'T' + n : 'S' + n, g = gen; busy.add(key)
    read().then((v) => { if (g === gen) map.set(n, { at: Date.now(), ...v }) }, () => { if (g === gen) map.delete(n) }).finally(() => busy.delete(key))
  }
  const stale = (e) => e && !fresh(e)

  function forget(p) {
    if (!under(p)) return
    gen++
    const n = norm(p)
    T.delete(n); L.delete(n); S.delete(n)
    // the folder it is in, and every folder above it up to Design_Model (a new folder changes its parent's listing)
    for (let d = path.dirname(n); d.length >= rootN.length; d = path.dirname(d)) { L.delete(d); if (d === path.dirname(d)) break }
    // anything inside it (a folder that was removed or renamed)
    const pre = n + path.sep
    for (const k of L.keys()) if (k.startsWith(pre)) L.delete(k)
    for (const k of T.keys()) if (k.startsWith(pre)) T.delete(k)
    for (const k of S.keys()) if (k.startsWith(pre)) S.delete(k)
  }
  function listing(d) {
    const n = norm(d); let e = L.get(n)
    if (fresh(e)) { stats.hits++; return e }
    if (stale(e)) { stats.hits++; refresh(L, n, () => P.readdir(d, { withFileTypes: true }).then((ents) => ({ ents }), (err) => (err.code === 'ENOENT' ? { ents: null } : Promise.reject(err)))); return e }
    stats.misses++
    let ents = null; try { ents = o.readdirSync.call(fs, d, { withFileTypes: true }) } catch { ents = null }
    e = { at: Date.now(), ents }; L.set(n, e); return e
  }
  function exists(p) {
    const n = norm(p); if (n === rootN) return o.existsSync.call(fs, p)
    const e = listing(path.dirname(path.resolve(String(p)))); if (!e.ents) return false
    const b = path.basename(n)
    return e.ents.some((x) => (win ? x.name.toLowerCase() : x.name) === b)
  }

  const enoent = (p, syscall) => Object.assign(new Error(`ENOENT: no such file or directory, ${syscall} '${p}'`), { code: 'ENOENT', errno: -2, syscall, path: String(p) })
  fs.existsSync = function (p) { try { if (under(p)) return exists(p) } catch { /* fall through */ } return o.existsSync.call(fs, p) }
  fs.readdirSync = function (p, opt) {
    if (!under(p) || (opt && typeof opt === 'object' && opt.recursive)) return o.readdirSync.call(fs, p, opt)
    const e = listing(p); if (!e.ents) throw enoent(p, 'scandir') // a missing folder is remembered too
    return opt && typeof opt === 'object' && opt.withFileTypes ? e.ents.slice() : e.ents.map((x) => x.name)
  }
  fs.readFileSync = function (p, opt) {
    if (!(typeof p === 'string' && TEXT.test(p) && under(p))) return o.readFileSync.call(fs, p, opt)
    const n = norm(p); let e = T.get(n)
    if (stale(e)) { refresh(T, n, () => P.readFile(p).then((buf) => ({ buf }))); e = { ...e, at: Date.now() - ttl + 1 } } // answer now, refresh in the background
    if (!fresh(e) && !exists(p)) throw enoent(p, 'open') // a missing file is answered from its folder's listing
    if (!fresh(e)) { stats.misses++; const buf = o.readFileSync.call(fs, p); if (buf.length > MAX) return opt ? buf.toString(typeof opt === 'string' ? opt : opt.encoding || undefined) : buf; e = { at: Date.now(), buf }; T.set(n, e) } else stats.hits++
    const enc = typeof opt === 'string' ? opt : opt?.encoding
    return enc ? e.buf.toString(enc) : Buffer.from(e.buf)
  }
  fs.statSync = function (p, opt) {
    if (!(typeof p === 'string' && under(p)) || (opt && opt.bigint)) return o.statSync.call(fs, p, opt)
    const n = norm(p); let e = S.get(n)
    if (fresh(e)) { stats.hits++; return e.st }
    if (stale(e)) { stats.hits++; refresh(S, n, () => P.stat(p).then((st) => ({ st }))); return e.st }
    if (!exists(p)) { if (opt && opt.throwIfNoEntry === false) return undefined; throw enoent(p, 'stat') }
    stats.misses++; const st = o.statSync.call(fs, p); S.set(n, { at: Date.now(), st }); return st
  }
  // writes: do them, then forget what they touched
  const wrap = (k, ...argIdx) => { fs[k] = function (...a) { try { return o[k].apply(fs, a) } finally { for (const i of argIdx) forget(a[i]) } } }
  wrap('writeFileSync', 0); wrap('appendFileSync', 0); wrap('copyFileSync', 1); wrap('renameSync', 0, 1); wrap('rmSync', 0); wrap('unlinkSync', 0); wrap('rmdirSync', 0); wrap('cpSync', 1)
  // a folder that already exists changes nothing: forget only when one was made (recursive mkdir returns the first folder it made)
  fs.mkdirSync = function (p, opt) { const r = o.mkdirSync.call(fs, p, opt); if (r !== undefined || !(opt && typeof opt === 'object' && opt.recursive)) forget(p); return r }
  fs.createWriteStream = function (p, ...a) { forget(p); const s = o.createWriteStream.call(fs, p, ...a); s.on('close', () => forget(p)); return s }
  const wrapCb = (k, ...argIdx) => { fs[k] = function (...a) { const cb = a[a.length - 1]; if (typeof cb === 'function') a[a.length - 1] = (...r) => { for (const i of argIdx) forget(a[i]); cb(...r) }; for (const i of argIdx) forget(a[i]); return o[k].apply(fs, a) } }
  wrapCb('writeFile', 0); wrapCb('appendFile', 0); wrapCb('copyFile', 1); wrapCb('rename', 0, 1); wrapCb('rm', 0); wrapCb('unlink', 0); wrapCb('rmdir', 0); wrapCb('mkdir', 0); wrapCb('cp', 1) // (async mkdir: forgetting too often is only a little slower, never wrong)
  const wrapP = (k, ...argIdx) => { P[k] = async function (...a) { try { return await op[k].apply(P, a) } finally { for (const i of argIdx) forget(a[i]) } } }
  wrapP('writeFile', 0); wrapP('appendFile', 0); wrapP('copyFile', 1); wrapP('rename', 0, 1); wrapP('rm', 0); wrapP('unlink', 0); wrapP('rmdir', 0); wrapP('mkdir', 0); wrapP('cp', 1)

  return {
    clear() { L.clear(); T.clear(); S.clear() },
    forget,
    stats: () => ({ ...stats, folders: L.size, files: T.size, fileDates: S.size, ttlSeconds: ttl / 1000 }),
  }
}
