// Pinterest through a real browser (21 Nov, evening). Pinterest shows only a few pins to a page fetched without a
// sign-in, so the engine opens its OWN Edge (or Chrome) window with a private profile kept on this laptop
// (%LOCALAPPDATA%\AccordDesignEngine-pinterest: on the laptop itself, not in Google Drive or Git). The team signs in to Pinterest there once, by hand; the
// engine never sees or stores the password, only the browser keeps the session. Searches then run in that profile
// (in the background, no window) and read the pins the page shows: image link, pin link and Pinterest's own alt text.
import fs from 'node:fs'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'

export function createPinBrowser(profileDir) {
  let ctx = null, headful = false, idle = null, cache = { at: 0, signedIn: false }
  const mod = async () => { try { return await import('playwright-core') } catch { return null } }
  async function open(show) {
    if (ctx && (!show || headful)) return ctx
    if (ctx) { await ctx.close().catch(() => {}); ctx = null }
    const pw = await mod(); if (!pw) throw new Error('The browser module is not installed yet: close Start Design Server and open it again (it installs it).')
    fs.mkdirSync(profileDir, { recursive: true }); let last
    for (const channel of ['msedge', 'chrome']) {
      try { ctx = await pw.chromium.launchPersistentContext(profileDir, { channel, headless: !show, userAgent: UA, viewport: { width: 1280, height: 900 } })
        headful = !!show; ctx.on('close', () => { ctx = null; headful = false; cache.at = 0 }); return ctx } catch (e) { last = e }
    }
    throw new Error('Could not open Microsoft Edge or Google Chrome for Pinterest: ' + (last?.message || '').split('\n')[0])
  }
  const later = () => { clearTimeout(idle); idle = setTimeout(() => { if (ctx && !headful) ctx.close().catch(() => {}) }, 5 * 60000) }
  async function signedIn(force) {
    if (!force && Date.now() - cache.at < 60000) return cache.signedIn
    if (!(await mod())) return false
    if (!fs.existsSync(profileDir)) { cache = { at: Date.now(), signedIn: false }; return false }
    try { const c = await open(false); const ck = await c.cookies('https://www.pinterest.com'); cache = { at: Date.now(), signedIn: ck.some((x) => x.name === '_auth' && x.value === '1') }; later() } catch { cache = { at: Date.now(), signedIn: false } }
    return cache.signedIn
  }
  // a window the team signs in with; it stays open until they close it
  async function signIn() { const c = await open(true); const p = c.pages()[0] || await c.newPage(); await p.goto('https://www.pinterest.com/login/'); cache.at = 0; return true }
  async function search(q, want = 60) {
    const c = await open(false); const p = await c.newPage()
    try {
      await p.goto('https://www.pinterest.com/search/pins/?q=' + encodeURIComponent(q), { waitUntil: 'domcontentloaded', timeout: 45000 })
      await p.waitForTimeout(2500)
      const seen = new Map()
      for (let i = 0; i < 12 && seen.size < want; i++) {
        const got = await p.evaluate(() => [...document.querySelectorAll('div[data-grid-item] img, [data-test-id="pin"] img')].map((im) => {
          const ss = (im.srcset || '').split(',').map((s) => s.trim().split(' ')[0]), big = ss.find((u) => u.includes('/736x/')) || ss.find((u) => u.includes('/474x/'))
          const a = im.closest('a[href*="/pin/"]'), id = a ? (a.href.match(/\/pin\/(\d+)/) || [])[1] : ''
          return big && id ? { image_url: big.replace('/474x/', '/736x/'), source_url: 'https://www.pinterest.com/pin/' + id + '/', why: (im.alt || '').replace(/^This (may )?contains?:?\s*/i, '').slice(0, 120) } : null }).filter(Boolean))
        got.forEach((x) => { if (!seen.has(x.image_url)) seen.set(x.image_url, x) })
        await p.mouse.wheel(0, 2400); await p.waitForTimeout(1300)
      }
      return [...seen.values()].slice(0, want)
    } finally { await p.close().catch(() => {}); later() }
  }
  return { signedIn, signIn, search, available: async () => !!(await mod()) }
}
