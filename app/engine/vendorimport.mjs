// Vendor collections (23 Nov): the team gives a list of vendor sites; the engine collects every furniture, lighting and
// decor product into the asset library (Library/<group>/<kind>/<asset>/asset.json + images/), with price, sizes,
// material, link, and then Codex tags every product with the styles it suits (0–1 per style), its rooms and colours,
// and reads the vendor's shipping policy for the transport charge.
//   Vendors/_sources.json                 the list of sites, how each is read, and the last import
//   Vendors/<vendor>/vendor.json          the vendor (+ shipping: transport rule, charge per piece, free above, cities)
//   Vendors/<vendor>/_scrape/products.json  what Codex found on a site that is not a Shopify store
// Shopify stores publish their catalogue as JSON (/products.json), so the engine reads those itself; other sites are
// browsed by Codex on the server laptop (vendor-scrape job). Nothing is ever removed: a product found again is updated.
import fs from 'node:fs'
import path from 'node:path'

// product type / title words → library kind (first match wins); null = not furniture, lighting or decor (skipped)
const KIND = [
  [/pendant|hanging light|hanging lamp/i, 'lighting/pendant'], [/chandelier/i, 'lighting/chandelier'], [/floor lamp|standing lamp/i, 'lighting/floor-lamp'],
  [/table lamp|desk lamp|bedside lamp/i, 'lighting/table-lamp'], [/wall light|wall lamp|sconce/i, 'lighting/wall-light'], [/ceiling light|flush mount|spot ?light|downlight/i, 'lighting/ceiling-light'],
  [/outdoor light/i, 'lighting/outdoor-light'], [/\blamp\b|lighting|\blight\b/i, 'lighting/table-lamp'],
  [/arm ?chair|lounge chair|accent chair|easy chair|recliner/i, 'furniture/seating/armchair'], [/sofa|couch|settee|sectional|loveseat|daybed|diwan|divan/i, 'furniture/seating/sofa'],
  [/bench|ottoman|pouf/i, 'furniture/seating/bench'], [/stool/i, 'furniture/seating/stool'], [/swing|jhoola|jhula/i, 'furniture/seating/swing'],
  [/dining table/i, 'furniture/tables/dining-table'], [/coffee table|centre table|center table/i, 'furniture/tables/coffee-table'],
  [/side table|end table|nightstand|bedside|night stand/i, 'furniture/tables/side-table'], [/console/i, 'furniture/tables/console'], [/desk|study table|writing table/i, 'furniture/tables/desk'],
  [/wardrobe|armoire|almirah/i, 'furniture/storage/wardrobe'], [/sideboard|buffet|credenza|cabinet|chest of drawers|drawer/i, 'furniture/storage/sideboard'],
  [/tv unit|tv console|media unit|entertainment/i, 'furniture/storage/tv-unit'], [/book ?shelf|bookcase|shelf|shelving|etagere/i, 'furniture/storage/bookshelf'],
  [/trunk|chest\b|storage box/i, 'furniture/storage/chest'], [/pooja|mandir|temple/i, 'furniture/storage/pooja-unit'], [/headboard/i, 'furniture/beds/headboard'], [/\bbed\b|bed frame|king bed|queen bed/i, 'furniture/beds/bed'],
  [/\bchair\b|chairs/i, 'furniture/seating/chair'], [/\btable\b|tables/i, 'furniture/tables/side-table'],
  [/mirror/i, 'decor/mirror'], [/vase/i, 'decor/vase'], [/planter|plant pot/i, 'decor/planter'], [/sculpture|figurine|objet|object d/i, 'decor/sculpture'], [/clock/i, 'decor/clock'],
  [/wall art|painting|print|art\b/i, 'decor/art'], [/\brug\b|carpet|dhurrie/i, 'fabrics/rug'], [/cushion/i, 'fabrics/cushion']]
export const kindOf = (...texts) => { const t = texts.filter(Boolean).join(' | '); if (/gst|not sold on its own|gift card|swatch|sample|fabric component|bundle discount|warranty|installation charge/i.test(t)) return null; for (const [re, k] of KIND) if (re.test(t)) return k; return null }
const text = (html) => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, ' ').replace(/\n\s*/g, '\n').trim()
// sizes written as "W 80 x D 75 x H 90 cm", "180 x 90 x 75 cm", "Dimensions: 32"W x 30"D x 31"H", "Width: 80 cm" …
export function sizesOf(t) {
  const mm = (v, u) => Math.round(Number(v) * ({ mm: 1, cm: 10, m: 1000, in: 25.4, inch: 25.4, inches: 25.4, '"': 25.4, ft: 304.8, feet: 304.8 }[String(u || 'cm').toLowerCase()] || 10))
  const out = {}, s = String(t || '')
  const one = (re, k) => { const m = s.match(re); if (m) out[k] = mm(m[1], m[2]) }
  one(/(?:width|\bW)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|"|ft)?/i, 'width_mm'); one(/(?:depth|\bD)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|"|ft)?/i, 'depth_mm')
  one(/(?:height|\bH)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|"|ft)?/i, 'height_mm')
  if (!out.width_mm || !out.height_mm) { const m = s.match(/(\d+(?:\.\d+)?)\s*(?:"|cm|mm|in)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(?:"|cm|mm|in)?\s*(?:[x×*]\s*(\d+(?:\.\d+)?))?\s*(mm|cm|m|in|inch|inches|"|ft)?/i)
    if (m) { const u = m[4] || (/inch|"/i.test(s) ? 'in' : 'cm'); out.width_mm = mm(m[1], u); if (m[3]) { out.depth_mm = mm(m[2], u); out.height_mm = mm(m[3], u) } else out.height_mm = mm(m[2], u) } }
  Object.keys(out).forEach((k) => { if (!(out[k] > 20 && out[k] < 8000)) delete out[k] })
  return out
}
const SLOTS = { furniture: ['front', 'axo', 'side', 'context'], lighting: ['front', 'lit', 'axo', 'context'], decor: ['front', 'context', 'detail', 'side'], fabrics: ['front', 'context', 'detail', 'side'] }

export function createVendorImport({ app, ROOT, DIR, h, readJson, writeJson, ensure, now, slug, A, fetchImage, queue, jobs, fileUrl, studyPhotos, searchPinterest }) {
  const SRC = path.join(DIR.vendors, '_sources.json')
  const sources = () => readJson(SRC, { sources: [] })
  const saveSources = (s) => { ensure(DIR.vendors); writeJson(SRC, s) }
  const UAH = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-IN,en;q=0.9' }
  const status = {} // live progress of an import, by source id
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  // image servers refuse when asked too fast (Objectry and Josmo lost their photos on 23 Nov): pause between downloads, retry with back-off
  let lastGet = 0
  async function getImage(u) { let err
    for (const wait of [0, 2000, 6000, 15000]) { if (wait) await sleep(wait); const gap = 350 - (Date.now() - lastGet); if (gap > 0) await sleep(gap); lastGet = Date.now()
      try { return await fetchImage(u) } catch (e) { err = e } }
    throw err }
  const host = (u) => new URL(u).hostname.replace(/^www\./, '')
  const vendorName = (u) => host(u).split('.')[0].replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  async function probe(u) { // a Shopify store? else a site with schema.org products the engine can walk? else Codex
    try { const r = await fetch(new URL('/products.json?limit=1', u).href, { headers: { 'user-agent': 'Mozilla/5.0 AccordDesignEngine' } }); if (r.ok) { const j = await r.json().catch(() => null); if (Array.isArray(j?.products)) return 'shopify' } } catch { /* */ }
    return 'web' }
  function addSources(urls) { const s = sources(); let added = 0
    for (const it of urls) { const raw = typeof it === 'object' ? it.url : it; let u; try { u = new URL(String(raw).trim().replace(/^\d+\.\s*/, '')) } catch { continue }; if (!/^https?:$/.test(u.protocol)) continue
      ;['srsltid', 'gclid', 'gbraid', 'gad_source', 'gad_campaignid', 'p'].forEach((k) => u.searchParams.delete(k))
      const id = slug(host(u.href)); if (s.sources.some((x) => x.id === id)) continue
      s.sources.push({ id, url: u.href, vendor: id, name: (typeof it === 'object' && it.name) || vendorName(u.href), kind: '', addedAt: now() }); added++ }
    saveSources(s); return { added, sources: s.sources } }

  // one product → a library asset (new, or the same link found again: updated)
  const existing = () => { const m = new Map(); A.scan().forEach((a) => { if (a.fields?.url) m.set(a.fields.url, a) }); return m }
  async function saveProduct(vid, p, seen) {
    const kind = p.kind || kindOf(p.category, p.name, (p.tags || []).join(' ')); if (!kind || !A.node(kind)?.leaf) return 'skipped'
    const fields = { name: p.name, model: p.sku, collection: p.collection, price_inr: p.price_inr, price_unit: 'piece', price_type: p.price_type || 'MRP', url: p.url, notes: String(p.description || '').slice(0, 1500),
      material: p.material, finish: p.finish, colour: p.colour, colours_available: p.colours_available, lead_time_days: p.lead_time_days, warranty: p.warranty, customisable: p.customisable,
      transport_charge_inr: p.transport_charge_inr, availability: p.availability, compare_at_inr: p.compare_at_inr, ...sizesOf(p.dimensions || p.description), ...(p.sizes || {}) }
    Object.keys(fields).forEach((k) => (fields[k] == null || fields[k] === '') && delete fields[k])
    let a = seen.get(p.url); const isNew = !a
    const src_images = (p.images || []).slice(0, 12)
    // 26 Nov (Sanath): a product is only added with a photo. For a new product the first photo that downloads comes first;
    // if none does, it is not added (it is tried again on the next collection).
    let first = null
    if (isNew) { for (const [i, src] of src_images.entries()) { try { const r = await getImage(src); if (r.buf.length >= 3000) { first = { ...r, i }; break } } catch { /* try the next */ } }
      if (!first) return 'nophoto' }
    if (a) { a = A.saveAsset({ ...a, src_images, fields: A.cleanFields({ ...a.fields, ...fields }, A.node(a.category)) }) } else { a = A.create({ category: kind, vendor_id: vid, fields, source: 'vendor-site' }); a = A.saveAsset({ ...a, src_images }); seen.set(p.url, a) }
    // 25 Nov: every photo the vendor shows, in its order (photo-01 …), no fixed views; photos saved under view names
    // on 23–24 Nov (front, axo, side, context …, in that order) are renamed to their place
    const slots = SLOTS[kind.split('/')[0]] || SLOTS.decor, idir = path.join(a._dir, 'images'); ensure(idir)
    for (const f of fs.readdirSync(idir)) { const k = slots.indexOf(path.parse(f).name); if (k >= 0) { const to = path.join(idir, `photo-${String(k + 1).padStart(2, '0')}${path.extname(f)}`); if (!fs.existsSync(to)) try { fs.renameSync(path.join(idir, f), to) } catch { /* */ } } }
    if (first) fs.writeFileSync(path.join(idir, `photo-${String(first.i + 1).padStart(2, '0')}.${first.ext === 'png' || first.ext === 'webp' ? first.ext : 'jpg'}`), first.buf)
    A.forgetDir(a._dir); const have = fs.readdirSync(idir)
    for (const [i, src] of (p.images || []).slice(0, 12).entries()) { const nm = `photo-${String(i + 1).padStart(2, '0')}`; if (have.some((f) => path.parse(f).name === nm)) continue
      try { const { buf, ext } = await getImage(src); if (buf.length < 3000) continue; fs.writeFileSync(path.join(idir, `${nm}.${ext === 'png' || ext === 'webp' ? ext : 'jpg'}`), buf) } catch { /* one image failed: carry on */ } }
    A.forgetDir(a._dir)
    return isNew ? 'added' : 'updated' }

  async function importShopify(s) {
    const st = status[s.id] = { state: 'reading', msg: 'Reading the store catalogue…', added: 0, updated: 0, skipped: 0, nophoto: 0, at: now() }
    // 26 Nov: asked like a browser, and retried (Objectry refused the engine's own name after a busy day)
    const list = []; for (let page = 1; page <= 40; page++) { let r, last = ''
      for (const wait of [0, 3000, 10000, 30000]) { if (wait) await sleep(wait); try { r = await fetch(new URL(`/products.json?limit=250&page=${page}`, s.url).href, { headers: { ...UAH, accept: 'application/json' } }); if (r.ok) break; last = 'the store answered ' + r.status } catch (e) { last = e.message; r = null } }
      if (!r?.ok) { if (!list.length) throw new Error(`Could not read the store catalogue (${last}). Try "Collect again" later.`); break }
      const j = await r.json().catch(() => ({})); if (!j.products?.length) break; list.push(...j.products); st.msg = `Read ${list.length} products…` }
    const origin = new URL(s.url).origin, seen = existing(); A.saveVendor({ name: s.name, website: origin, categories: ['Furniture', 'Lighting', 'Decor & art'], notes: 'Imported from the store catalogue (' + s.url + ')' }, s.vendor)
    for (const [i, x] of list.entries()) {
      const d = text(x.body_html), vs = x.variants || [], prices = vs.map((v) => Number(v.price)).filter((v) => v > 0), cmp = vs.map((v) => Number(v.compare_at_price)).filter((v) => v > 0)
      const opt = (re) => (x.options || []).find((o) => re.test(o.name))?.values
      const p = { name: x.title, sku: vs[0]?.sku, category: x.product_type, collection: x.product_type, tags: Array.isArray(x.tags) ? x.tags : String(x.tags || '').split(','), url: `${origin}/products/${x.handle}`,
        price_inr: prices.length ? Math.min(...prices) : undefined, compare_at_inr: cmp.length ? Math.min(...cmp) : undefined, price_type: prices.length > 1 && Math.min(...prices) !== Math.max(...prices) ? 'Starting from' : 'MRP',
        description: d, dimensions: d, material: (d.match(/material[s]?\s*[:\-]\s*([^\n.]{3,80})/i) || [])[1], finish: (d.match(/finish\s*[:\-]\s*([^\n.]{3,60})/i) || [])[1],
        colours_available: opt(/colou?r|finish|fabric/i), availability: vs.some((v) => v.available) ? 'In stock' : 'Made to order / sold out',
        lead_time_days: (() => { const m = d.match(/(\d+)\s*(?:-|to|–)?\s*(\d+)?\s*(week|day)s?/i); return m ? Number(m[2] || m[1]) * (/week/i.test(m[3]) ? 7 : 1) : undefined })(),
        images: (x.images || []).map((im) => im.src + (im.src.includes('?') ? '&' : '?') + 'width=1000') }
      try { const r = await saveProduct(s.vendor, p, seen); st[r] = (st[r] || 0) + 1 } catch { st.skipped++ }
      if (i % 10 === 0) st.msg = `Saving products: ${i + 1} of ${list.length} (${st.added} new, ${st.updated} updated, ${st.skipped} not furniture or lighting)`
    }
    return list.length }
  /* ── 24 Nov: sites that are not Shopify stores but describe their products as schema.org Product (JSON-LD) on their
     own pages (Gulmohar Lane, Phantom Hands): the engine walks the vendor's category pages and product pages itself ── */
  let lastPage = 0
  async function page(u) { const gap = 450 - (Date.now() - lastPage); if (gap > 0) await sleep(gap); lastPage = Date.now()
    const r = await fetch(u, { headers: UAH, redirect: 'follow' }); const html = await r.text()
    if ((r.status === 403 || r.status === 503) && /just a moment|cf-chl|challenge-platform|captcha/i.test(html)) { const e = new Error('blocked'); e.blocked = true; throw e }
    return { ok: r.ok, html, url: r.url || u } }
  const decode = (x) => String(x || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#039;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  function ldProducts(html) { const out = []
    const walk = (o, d = 0) => { if (!o || typeof o !== 'object' || d > 12) return; if (Array.isArray(o)) return o.forEach((x) => walk(x, d + 1))
      const t = [].concat(o['@type'] || []); if (t.includes('Product')) out.push(o); for (const k of ['@graph', 'itemListElement', 'item', 'mainEntity', 'hasVariant']) if (o[k]) walk(o[k], d + 1) }
    for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) { try { walk(JSON.parse(m[1].trim().replace(/,\s*([}\]])/g, '$1'))) } catch { /* not JSON */ } }
    return out }
  const imgList = (im) => [].concat(im || []).map((x) => (typeof x === 'string' ? x : x?.url || x?.contentUrl)).filter(Boolean)
  const ldPrice = (o) => { const of = [].concat(o.offers || [])[0] || {}; const v = Number(of.price ?? of.lowPrice ?? [].concat(of.offers || [])[0]?.price); return v > 0 ? v : undefined }
  const sameHost = (u, h) => { try { return new URL(u).hostname.replace(/^www\./, '') === h } catch { return false } }
  const isProductLink = (u) => { try { const p = new URL(u).pathname; return /\/products?\/[^/]+\/?$/.test(p) && !/\/(type|types|collection|collections|designer|designers|categories|category|tag|tags)\//.test(p) && !/\/products?\/?$/.test(p) } catch { return false } }
  const isListing = (u, start) => { try { const x = new URL(u), p = x.pathname; return !isProductLink(u) && (p.startsWith(start.pathname.replace(/\/[^/]*\.html$/, '/')) || /categor|collection|\/type\/|\/types\/|\/designer\/|\/shop\b/i.test(p) || x.searchParams.has('page') || x.searchParams.has('p')) && !/\.(jpe?g|png|webp|pdf|svg)$/i.test(p) && !/account|cart|checkout|login|wishlist|blog|journal|about|contact|policy|terms/i.test(p) } catch { return false } }
  async function importWeb(s) {
    const st = status[s.id] = { state: 'reading', msg: 'Reading the vendor\'s category pages…', added: 0, updated: 0, skipped: 0, nophoto: 0, at: now() }
    const start = new URL(s.url), h = start.hostname.replace(/^www\./, ''), queue0 = [s.url], seenPg = new Set(), prods = new Map(), hint = new Map()
    const addLd = (o, ctx) => { const u = decode(o.offers?.url || [].concat(o.offers || [])[0]?.url || o.url || ''); if (!u || !sameHost(u, h)) return; const k = u.split('#')[0].split('?')[0]
      const prev = prods.get(k) || {}; prods.set(k, { ...prev, name: decode(o.name) || prev.name, images: [...new Set([...(prev.images || []), ...imgList(o.image).map(decode)])], price_inr: ldPrice(o) ?? prev.price_inr, sku: o.sku || prev.sku, description: prev.description || decode(o.description), category: o.category || prev.category, availability: /InStock/i.test(JSON.stringify(o.offers || '')) ? 'In stock' : prev.availability }); if (ctx && !hint.has(k)) hint.set(k, ctx) }
    while (queue0.length && seenPg.size < 150) { const u = queue0.shift(); if (seenPg.has(u)) continue; seenPg.add(u)
      let pg; try { pg = await page(u) } catch (e) { if (e.blocked) throw new Error('The site shows a bot check (Cloudflare) to the engine, so it cannot be read automatically. Ask the vendor for their catalogue (PDF or Excel), or add the products by hand.'); continue }
      const ctx = decodeURIComponent(new URL(u).pathname.split('/').filter(Boolean).pop() || '').replace(/[-_]/g, ' ')
      ldProducts(pg.html).forEach((o) => addLd(o, ctx))
      for (const m of pg.html.matchAll(/href=["']([^"'#]+)["']/gi)) { let l; try { l = new URL(decode(m[1]), pg.url).href } catch { continue }; if (!sameHost(l, h)) continue
        if (isProductLink(l)) { const k = l.split('?')[0]; if (!prods.has(k)) prods.set(k, { images: [] }); if (!hint.has(k)) hint.set(k, ctx) } else if (isListing(l, start) && !seenPg.has(l) && !queue0.includes(l)) queue0.push(l) }
      st.msg = `Read ${seenPg.size} category page(s); ${prods.size} products found…` }
    if (!prods.size) throw new Error('No products found on the site (it does not describe them in a way the engine can read).')
    A.saveVendor({ name: s.name, website: start.origin, categories: ['Furniture', 'Lighting', 'Decor & art'], notes: 'Collected from the vendor\'s site (' + s.url + ')' }, s.vendor)
    const seen = existing(); let i = 0
    for (const [u, p0] of [...prods.entries()].slice(0, 1500)) { i++
      let p = { ...p0, url: u }
      try { const pg = await page(u); const lds = ldProducts(pg.html); lds.slice(0, 1).forEach((o) => { p = { ...p, name: decode(o.name) || p.name, images: [...new Set([...(p.images || []), ...imgList(o.image).map(decode)])], price_inr: ldPrice(o) ?? p.price_inr, sku: o.sku || p.sku, description: decode(o.description) || p.description, category: o.category || p.category } })
        const og = pg.html.match(/property=["']og:image["'][^>]*content=["']([^"']+)/i) || pg.html.match(/content=["']([^"']+)["'][^>]*property=["']og:image/i)
        const slug = new URL(u).pathname.split('/').filter(Boolean).pop()
        const gallery = [...pg.html.matchAll(/(?:src|data-src|href)=["']([^"']+\.(?:jpe?g|png|webp)(?:\?[^"']*)?)["']/gi)].map((m) => { try { return new URL(decode(m[1]), u).href } catch { return null } }).filter((x) => x && sameHost(x, h) && (x.includes(slug) || /\/products?\//.test(x)) && !/logo|icon|sprite|thumb|_s\./i.test(x))
        p.images = [...new Set([...(p.images || []).filter((x) => !/_s\./.test(x)), ...gallery, ...(og ? [decode(og[1])] : []), ...(p.images || [])])].slice(0, 12)
        const text = decode(pg.html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ')
        const di = text.search(/dimension|size\s*[:(]|measurements/i); p.dimensions = di >= 0 ? text.slice(di, di + 220) : ''
        p.material = p.material || (text.match(/material[s]?\s*[:\-]\s*([^.|]{3,80})/i) || [])[1]
        if (!p.name) p.name = decode((pg.html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]?.replace(/<[^>]+>/g, '').trim())
        if (!p.description) p.description = decode((pg.html.match(/name=["']description["'][^>]*content=["']([^"']+)/i) || [])[1])
      } catch (e) { if (e.blocked) throw new Error('The site started showing a bot check part-way; ' + i + ' products read.') }
      if (!p.name) { st.skipped++; continue }
      p.price_type = p.price_inr ? 'MRP' : 'On request'
      try { const r = await saveProduct(s.vendor, { ...p, category: [p.category, hint.get(u)].filter(Boolean).join(' ') }, seen); st[r] = (st[r] || 0) + 1 } catch { st.skipped++ }
      if (i % 5 === 0) st.msg = `Saving products: ${i} of ${Math.min(prods.size, 1500)} (${st.added} new, ${st.updated} updated, ${st.skipped} not furniture, lighting or decor)`
    }
    return prods.size }
  // what Codex found on a site that is not a Shopify store (vendor-scrape job writes _scrape/products.json)
  async function importScraped(s) { const f = path.join(DIR.vendors, s.vendor, '_scrape', 'products.json'), j = readJson(f, { products: [] }), seen = existing()
    const st = status[s.id] = { state: 'saving', msg: 'Saving what Codex found…', added: 0, updated: 0, skipped: 0, at: now() }
    if (j.vendor) A.saveVendor({ ...j.vendor, name: j.vendor.name || s.name, website: j.vendor.website || new URL(s.url).origin }, s.vendor); else A.saveVendor({ name: s.name, website: new URL(s.url).origin }, s.vendor)
    for (const p of j.products || []) { try { const r = await saveProduct(s.vendor, { ...p, price_inr: p.price_inr, images: p.image_urls || p.images || [] }, seen); st[r] = (st[r] || 0) + 1 } catch { st.skipped++ } }
    return (j.products || []).length }
  // after an import: Codex tags the vendor's untagged products in batches (styles, rooms, colours) and reads its shipping policy
  // tagging version 2 (25 Nov): rated next to the team's own reference photos of every style; earlier tags are redone
  const TAGV = 2
  function queueTagging(vid) { const mine = A.scan().filter((a) => a.vendor_id === vid && (a.ai?.tagVersion || 0) < TAGV && !a.aside); let n = 0
    const waiting = new Set(jobs().filter((j) => j.type === 'vendor-tag' && ['queued', 'running'].includes(j.status)).flatMap((j) => String(j.ext).split('|')[1]?.split(',') || []))
    const todo = mine.filter((a) => !waiting.has(a.id)), first = !A.listVendors().find((v) => v.id === vid)?.shipping
    for (let i = 0; i < todo.length; i += 30) { try { queue('vendor-tag', { ext: `${vid}|${todo.slice(i, i + 30).map((a) => a.id).join(',')}`, first: first && i === 0 }); n++ } catch { /* */ } }
    return n }
  async function run(s) {
    try { s.kind = s.kind || await probe(s.url); const all = sources(); const me = all.sources.find((x) => x.id === s.id); if (me) { me.kind = s.kind; saveSources(all) }
      if (s.kind === 'shopify') { const n = await importShopify(s); const st = status[s.id]; const tj = queueTagging(s.vendor)
        Object.assign(st, { state: 'done', msg: `${n} products read: ${st.added} new, ${st.updated} updated, ${st.skipped} not furniture, lighting or decor${st.nophoto ? `, ${st.nophoto} left out (no photo could be downloaded)` : ''}. Codex is now tagging them with styles (${tj} batch${tj === 1 ? '' : 'es'}).` }) }
      else if (s.kind === 'web' || s.kind === 'codex') { try { const n = await importWeb(s); const st = status[s.id]; const tj = queueTagging(s.vendor); s.kind = 'web'
          Object.assign(st, { state: 'done', msg: `${n} products found on the site: ${st.added} new, ${st.updated} updated, ${st.skipped} not furniture, lighting or decor${st.nophoto ? `, ${st.nophoto} left out (no photo could be downloaded)` : ''}. Codex is now tagging them with styles (${tj} batch${tj === 1 ? '' : 'es'}).` }) }
        catch (e) { status[s.id] = { state: 'failed', msg: e.message, at: now() } }
        const all2 = sources(); const me3 = all2.sources.find((x) => x.id === s.id); if (me3) { me3.kind = s.kind; saveSources(all2) } }
      const a2 = sources(); const me2 = a2.sources.find((x) => x.id === s.id); if (me2) { me2.lastImport = now(); saveSources(a2) }
    } catch (e) { status[s.id] = { state: 'failed', msg: e.message, at: now() } } }

  // the Codex jobs (built by buildJob in server.mjs)
  function scrapeJob(sid) { const s = sources().sources.find((x) => x.id === sid); if (!s) throw new Error('Unknown source'); const d = path.join(DIR.vendors, s.vendor, '_scrape'); ensure(d)
    return { cwd: d, out: 'products.json', vars: { vendor: s.name, url: s.url, kinds: A.nodes().filter((n) => n.leaf && /^(furniture|lighting|decor|fabrics\/(rug|cushion))/.test(n.id)).map((n) => n.id).join(', ') } } }
  function tagJob(ext, first) { const [vid, ids] = String(ext).split('|'), list = ids.split(',').map((id) => A.byId(id)).filter(Boolean), v = A.listVendors().find((x) => x.id === vid) || { name: vid }
    const pic = (a) => { for (const k of ['images']) { const d = path.join(a._dir, k); if (fs.existsSync(d)) { const f = fs.readdirSync(d).sort().find((x) => /\.(jpe?g|png|webp)$/i.test(x)); if (f) return path.join(d, f) } } return null }
    const refs = studyPhotos(12), imgs = [...refs.map((x) => [`TEAM REFERENCE (${x.styles}; ${x.space})`, x.file]), ...list.map((a) => [`PRODUCT ${a.id}: ${a.fields?.name}`, pic(a)]).filter((x) => x[1])]; const d = path.join(DIR.vendors, vid, '_tag'); ensure(d)
    const notes = ['modern', 'contemporary', 'mid-century-modern', 'traditional', 'farm-house', 'biophilic'].map((sid) => { const f = path.join(ROOT, 'Reference_Images', '_candidates', sid, 'style-notes.md'); return fs.existsSync(f) ? `### ${sid}\n` + fs.readFileSync(f, 'utf8').replace(/^#.*\n/, '').trim().slice(0, 900) : '' }).filter(Boolean).join('\n\n')
    return { cwd: d, out: 'tags.json', images: imgs, vars: { vendor: v.name, website: v.website || '', shipping: first ? 'yes' : 'no', styleNotes: notes || '(none written yet)', refList: refs.map((x, i) => `${i + 1}. ${x.styles} · ${x.space}`).join('\n'),
      products: list.map((a) => `- ${a.id} · ${a.fields?.name} · ${A.node(a.category)?.names?.join(' / ')} · ₹${a.fields?.price_inr ?? '?'}${a.fields?.material ? ' · ' + a.fields.material : ''}${a.fields?.url ? ' · ' + a.fields.url : ''}`).join('\n') } } }
  function afterTag(job) { const [vid] = String(job.ext).split('|'), d = path.join(DIR.vendors, vid, '_tag'), t = readJson(path.join(d, 'tags.json')); if (!t) throw new Error('tags.json missing')
    let n = 0; for (const [id, tg] of Object.entries(t.products || {})) { const a = A.byId(id); if (!a || !tg?.styles) continue
      const STY = Object.keys(tg.styles), rk = [...new Set([].concat(tg.ranks || tg.best_styles || []).filter((k) => STY.includes(k)))].slice(0, 3)
      A.saveAsset({ ...a, ai: { ...tg, ranks: rk.length ? rk : STY.sort((x, y) => (tg.styles[y] || 0) - (tg.styles[x] || 0)).slice(0, 3), taggedAt: now(), job: job.id, tagVersion: TAGV }, fields: A.cleanFields({ ...(tg.fields_found || {}), ...a.fields }, A.node(a.category)) }); n++ }
    if (t.shipping) { const v = A.listVendors().find((x) => x.id === vid); if (v) A.saveVendor({ ...v, delivery: t.shipping.rule || v.delivery, shipping: t.shipping }, vid)
      const per = Number(t.shipping.charge_per_piece_inr); if (Number.isFinite(per) || t.shipping.free) A.scan().filter((a) => a.vendor_id === vid && a.fields?.transport_charge_inr == null).forEach((a) => {
        const free = t.shipping.free_above_inr && a.fields?.price_inr >= Number(t.shipping.free_above_inr); A.saveAsset({ ...a, fields: { ...a.fields, transport_charge_inr: t.shipping.free || free ? 0 : per, transport_note: t.shipping.rule || '' } }) }) }
    try { fs.renameSync(path.join(d, 'tags.json'), path.join(d, `tags-${Date.now()}.json`)) } catch { /* */ }
    return n }
  async function afterScrape(job) { const s = sources().sources.find((x) => x.id === job.ext); if (!s) return 0; const n = await importScraped(s); const st = status[s.id], tj = queueTagging(s.vendor)
    Object.assign(st, { state: 'done', msg: `Codex found ${n} products: ${st.added} new, ${st.updated} updated, ${st.skipped} skipped. Codex is now tagging them with styles (${tj} batch${tj === 1 ? '' : 'es'}).` }); return n }

  app.get('/api/vendor-sources', h(() => { const vm = Object.fromEntries(A.listVendors().map((v) => [v.id, v])), all = A.scan()
    return sources().sources.map((s) => { const mine = all.filter((a) => a.vendor_id === s.vendor); return { ...s, status: status[s.id] || null, products: mine.length, tagged: mine.filter((a) => a.ai?.taggedAt).length, photos: mine.filter((a) => A.hasPhoto(a)).length,
      shipping: vm[s.vendor]?.shipping || null, busy: jobs().some((j) => ['vendor-scrape', 'vendor-tag'].includes(j.type) && String(j.ext).split('|')[0] === (j.type === 'vendor-scrape' ? s.id : s.vendor) && ['queued', 'running'].includes(j.status)) } }) }))
  app.post('/api/vendor-sources', h((req) => addSources([].concat(req.body?.urls || String(req.body?.text || '').split(/\s+/)).filter(Boolean))))
  app.delete('/api/vendor-sources/:id', h((req) => { const s = sources(); s.sources = s.sources.filter((x) => x.id !== req.params.id); saveSources(s); return { ok: true } })) // the products stay
  app.post('/api/vendor-sources/:id/import', h((req) => { const s = sources().sources.find((x) => x.id === req.params.id); if (!s) throw new Error('Unknown source'); if (['reading', 'saving'].includes(status[s.id]?.state)) throw new Error('Already importing')
    status[s.id] = { state: 'reading', msg: 'Starting…', at: now() }; run(s); return { started: true } }))
  function importAll() { const l = sources().sources.filter((s) => !['reading', 'saving'].includes(status[s.id]?.state)); l.forEach((s) => { status[s.id] = { state: 'reading', msg: 'Waiting…', at: now() } })
    ;(async () => { for (const s of l) await run(s) })(); return { started: l.length } }
  app.post('/api/vendor-sources-import-all', h(() => importAll()))
  app.post('/api/vendors/:id/tag', h((req) => ({ batches: queueTagging(req.params.id) })))

  /* ── new vendors (23 Nov): Codex looks for vendors whose style matches the team's reference photos; the team approves
     a vendor before its catalogue is collected. Vendors/_discover/candidates.json + <id>/sample-N.jpg ── */
  const DISC = path.join(DIR.vendors, '_discover'), CJ = path.join(DISC, 'candidates.json')
  const cands = () => readJson(CJ, { candidates: [] })
  function discoverJob(count) { ensure(DISC); const known = [...sources().sources.map((x) => x.url), ...cands().candidates.map((x) => x.website)]
    const photos = studyPhotos(12)
    return { cwd: DISC, out: 'found.json', images: photos.map((x) => [`the team's reference (${x.styles})`, x.file]),
      vars: { count: String(count), known: known.map((x) => '- ' + x).join('\n') || '(none yet)', photos: photos.map((x, i) => `${i + 1}. ${x.styles}; ${x.space}`).join('\n') } } }
  async function afterDiscover(job) { const f = path.join(DISC, 'found.json'), j = readJson(f, { vendors: [] }), C = cands(); let n = 0
    for (const v of j.vendors || []) { let u; try { u = new URL(v.website) } catch { continue }; const id = slug(host(u.href)); if (C.candidates.some((x) => x.id === id) || sources().sources.some((x) => x.id === id)) continue
      const d = path.join(DISC, id); ensure(d); const samples = []
      for (const [i, sm] of (v.samples || []).slice(0, 6).entries()) { try { const { buf, ext } = await fetchImage(sm.image_url); if (buf.length < 3000) continue; const fn = `sample-${i + 1}.${ext === 'png' || ext === 'webp' ? ext : 'jpg'}`; fs.writeFileSync(path.join(d, fn), buf); samples.push({ file: fn, name: sm.name || '', url: sm.url || '', price_inr: sm.price_inr ?? null }) } catch { /* */ } }
      C.candidates.push({ id, name: v.name || vendorName(u.href), website: u.origin, url: v.catalogue_url || u.href, city: v.city || '', styles: v.styles || [], why: v.why || '', price_band: v.price_band || '', categories: v.categories || [], samples, status: 'waiting', foundAt: now(), job: job.id }); n++ }
    writeJson(CJ, C); try { fs.renameSync(f, path.join(DISC, `found-${Date.now()}.json`)) } catch { /* */ } return n }
  app.get('/api/vendor-candidates', h(() => cands().candidates.map((c) => ({ ...c, samples: c.samples.map((x) => ({ ...x, image: fs.existsSync(path.join(DISC, c.id, x.file)) ? fileUrl(path.join(DISC, c.id, x.file)) : null })) }))))
  app.post('/api/vendor-candidates/find', h((req) => { if (jobs().some((j) => j.type === 'vendor-discover' && ['queued', 'running'].includes(j.status))) throw new Error('Already searching for vendors'); return queue('vendor-discover', { ext: String(Math.max(3, Math.min(25, Number(req.body?.count) || 10))) }) }))
  // approve: the vendor becomes a source and its catalogue is collected; set aside: it stays in the list as not wanted
  app.post('/api/vendor-candidates/:id/:what', h((req) => { const C = cands(), c = C.candidates.find((x) => x.id === req.params.id); if (!c) throw new Error('Not found')
    if (req.params.what === 'approve') { c.status = 'approved'; c.decidedAt = now(); writeJson(CJ, C); addSources([c.url]); const s = sources().sources.find((x) => x.id === c.id) || sources().sources.find((x) => x.url.includes(host(c.website)))
      if (s) { if (s.name !== c.name) { const all = sources(); const me = all.sources.find((x) => x.id === s.id); me.name = c.name; saveSources(all) } status[s.id] = { state: 'reading', msg: 'Starting…', at: now() }; run({ ...s, name: c.name }) } return { ok: true } }
    if (req.params.what === 'reject') { c.status = 'rejected'; c.decidedAt = now(); writeJson(CJ, C); return { ok: true } }
    throw new Error('approve or reject') }))
  // products can be set aside one by one (kept, but never offered to a mood board)
  app.post('/api/assets/:id/aside', h((req) => { const a = A.byId(req.params.id); if (!a) throw new Error('Asset not found'); return A.saveAsset({ ...a, aside: !!req.body?.aside }).id }))

  /* ── the schedule (off until the team turns it on): look for new vendors and new Pinterest references; all wait for approval ── */
  const SCH = path.join(DIR.vendors, '_schedule.json'), DAY = 86400000, EVERY = { off: 0, daily: DAY, weekly: 7 * DAY, monthly: 30 * DAY }
  const schedule = () => readJson(SCH, { vendors: 'off', pinterest: 'off', last: {} })
  app.get('/api/schedule', h(() => schedule()))
  app.put('/api/schedule', h((req) => { const s = schedule(); ;['vendors', 'pinterest'].forEach((k) => { if (EVERY[req.body?.[k]] !== undefined) s[k] = req.body[k] }); ensure(DIR.vendors); writeJson(SCH, s); return s }))
  function tick() { const s = schedule(), t = Date.now(); let changed = false
    if (EVERY[s.vendors] && t - Date.parse(s.last?.vendors || 0) > EVERY[s.vendors]) { try { if (!jobs().some((j) => j.type === 'vendor-discover' && ['queued', 'running'].includes(j.status))) queue('vendor-discover', { ext: '10' }) } catch { /* */ } s.last = { ...s.last, vendors: now() }; changed = true }
    if (EVERY[s.pinterest] && t - Date.parse(s.last?.pinterest || 0) > EVERY[s.pinterest]) { try { searchPinterest() } catch { /* */ } s.last = { ...s.last, pinterest: now() }; changed = true }
    if (changed) writeJson(SCH, s) }
  if (!process.env.SMOKE) setInterval(tick, 3600000)
  // re-rate every collected product with the team's reference photos (once, 25 Nov; and from the Vendors page)
  function retagAll() { const ids = new Set(jobs().filter((j) => j.type === 'vendor-tag' && j.status === 'queued').map((j) => j.id)); let dropped = 0
    for (const j of jobs()) if (ids.has(j.id)) { j.status = 'cancelled'; j.finishedAt = now(); j.log = (j.log || '') + '\n[engine] replaced by the new rating (with the team\'s reference photos)'; dropped++ }
    let n = 0; for (const s of sources().sources) n += queueTagging(s.vendor); return { batches: n, replaced: dropped } }
  app.post('/api/vendors-retag', h(() => retagAll()))
  const importOne = (id) => { const s = sources().sources.find((x) => x.id === id); if (!s) return false; status[s.id] = { state: 'reading', msg: 'Starting…', at: now() }; run(s); return true }
  return { importOne, retagAll, discoverJob, afterDiscover, schedule, tick, scrapeJob, tagJob, afterTag, afterScrape, addSources, sources, kindOf, importAll }
}
