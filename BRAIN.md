# Second brain · Accord Design Engine (read this first)

Short, curated memory for any assistant working here (Claude, Codex). Read this, then `graphify-out/GRAPH_REPORT.md`, and only then open files.
Updated 12 Nov 2026.

## The two codebases
| | Where | What |
|---|---|---|
| Accord CRM (live) | `../CRM_Application` | React/Vite site on GitHub Pages + Google Apps Script backend (`backend/Code.gs`, sheet "Accord Database", one tab per collection). **Do not edit from here.** |
| Design Engine (this) | `./app` | Separate build. Run with `Start Design Engine.cmd` (copies app to %LOCALAPPDATA%\\AccordDesignEngine, because npm fails on the Drive H: disk; data stays here via DESIGN_MODEL). React/Vite UI (:5174) + local Node engine (:4317) that runs Codex CLI. Merges into the CRM only after Sanath approves. |

## Rules agreed with Sanath
- Build only inside `Design_Model`. Read Accord data read-only. Never remove or overwrite existing work without being asked.
- The look must match Accord Design: `app/src/accord-base.css` is copied from CRM `styles.css` (Poppins, Space Mono, burgundy accent, Design colour `--m-accord #8DAE78`). Same class names as the CRM's `components/ui.jsx`.
- The image engine is **Codex CLI** (`codex exec … -i img -`). Prompts are in `app/engine/prompts/*.md`.
- All data stays in the OuTSDe Drive. Nothing is deleted: removed images go to the room's `_removed/` folder.

## Where Design plugs into the CRM (for the merge)
- `source/src/modules/accord/Accord.jsx`: `Projects()` shows "Ready for design" with **Start project** (buyers with an experience session and no project). `ProjectDetail` tabs: Design (Rooms: renders, finishes, notes), BOQ, Summary, Client and residence, Brief.
- `source/src/lib/designLink.js`: `sessionsFor`, `projectsFor`, `bookingFacts` (CRM facts without money), `bookingOptions`, `briefRows`.
- Collections (Code.gs `COLLECTIONS`): `projects`, `rooms` (renders[], finishes[], notes), `packages`, `boq`, `vendors`, `quotes`, `samples`, `trips`, `stops`, `accordSessions`. On 11 Nov all of the design tabs were empty.
- `accordSessions` fields: id, startedAt, buyer, unitRef (YSC-2706), recordId (YSC-C-…), residence, persona, palette, register, coherence, configId, total, screen, by, unit, floor, updatedAt.
- Vendor categories: `modules/vendors/Vendors.jsx` `CATEGORIES` (Stone, Tiles, Hardware, Sanitary & CP, Veneers & doors, Fabrics & wallcoverings, Lighting, Furniture, Paint & finishes, Glass & mirrors, Appliances…).

## The Accord experience (the questionnaire)
- Bundle: `CRM_Application/experience-src/accord-experience.dist.html`, bridged by `tools/experience-bridge.js`.
- Five persona questions score HOST, SEEKER and SETTLER. Five image pairs score the axes warmth, density, indiaRoot, formality and objectDom. Together they resolve to the nearest of 9 palettes.
- Palettes: seeker-p01 White Walls (ready), host-p02 Tobacco & Dusk (ready), settler-p02 Teak & Monsoon (direction). The other six are roadmap: Stone & Shadow, Noir & Amber, Grey Plaster & Living Art, Grand & Indian, Mud & Linen, Dusk & Gather.
- Each palette option carries brand, tier (COMPOSED, PROVENANCE, ATELIER), lead time, swatch and warmth/texture/pattern scores, per room (Living Room, Dining, Kitchen, Master Bedroom).

## Design logic (Flowchart/ACCORD Design Logic Map.html)
- **Process:** Study → Vision board → Reference images per space (Primary: living, bedrooms · Secondary: dining, kitchen, bathrooms · Transitional: passage, balcony).
- **Category 2** (shared furniture pool): Minimalism, Contemporary, Mid-Century Modern, Modern. **Category 1:** Maximalism (Rich Indian Traditional, Antique Eclectic, Maximal Traditional Minimal), Maximal Minimalism, Biophilic, Farm House, Industrial, Traditional.
- **Focus:** sense of arrival, sequence of spaces, depth; "controlled yet free"; Indian maximalist renders get no daylight (moody, glittering).

## Design Engine map (app/)
- `engine/server.mjs`:
  - `readAccord()` reads `Accord_Data/Exports/Accord Database.xlsx` (row 2 = keys, `_extra` JSON merged; no money or contact fields).
  - `buildJob()` and `runJob()` make up the Codex queue.
  - `fetchImage()` takes an image, Pinterest pin or og:image link.
  - Projects live in `Projects/<flat> <client>/rooms/<room>/{principal,expanded,blank,moodboard,renders}`.
- `engine/seed.mjs`: the styles, `brief.md` and `style.md` templates, `roomsFor(type)`.
- `src/pages/Project.jsx`: rooms, references, `needs.json` table, blank view, mood board, Render with Codex, JobRow.
- Built (13 Nov, engine 0.3.0): Codex pipeline per room = find-principal (Pinterest) → research-room → find-references (Pinterest) → compose-moodboard → vendor-research → make-blank → render-room; style-references + style-brief for the vocabulary; Library and Vendors pages; autorun.json, resume, retry, Update and restart, console.log. See RUN_NOTES.md.
- Next: mood board editor (board-*.json layers), node view for renders, real white models from Rhino.

## Style survey (18 Nov, set 2)
- Two parts, engine/survey.mjs, data Vocabulary/style-survey.json (set 2; an older unedited file is replaced, a copy kept as style-survey.before-set2.json) + photos Vocabulary/survey/<img>.jpg.
- Part 1 questions: answers give 1–3 pts to the SEVEN styles (modern, contemporary, mid-century-modern, farm-house, industrial, traditional, biophilic; no minimalism/maximalism). Host/Seeker/Settler derived (PERSONA_OF). Result 1st/2nd/3rd (share of the most each style could score), shown on the persona screen. Default: 6 questions × 3, balanced 13–15% each.
- Part 2 with THREE photos (18 Nov, evening; pairsSet 3): each pair has a, mid, b. mid = the middle photo, answer "mid" (slider stays centre, counts half-way towards maximal: adds weight to the total, 0 to the score). The 7 middle photos are Style_Data pool photos (sd-103, sd-061, sd-008, sd-102, sd-117, sd-057, sd-105); an upload on an sd- side gets a new vp- id. Questions shortened ("Which room feels warm to you?" …). An untouched two-photo file is upgraded on start (copy: style-survey.before-3-photos.json). The experience patch renders a/mid/b and hides "Both, or neither" when a pair has mid.
- Layout (both parts, ≥761px, CSS in the bridge): the question short, centred on top (axes readout hidden); photos big, side by side across the screen (Part 1 3:4, Part 2 4:5, max height 100vh-250px). Mobile unchanged.
- Part 1 photo pool (18 Nov, later): Design_Model/Style_Data/<Style>/image_NNN/image_NNN.jpg + .txt ("First/Second/Third priority: <Style>") → pool entries {img:'sd-NNN', file, folder, styles:{1st:3,2nd:2,3rd:1}, off?}. Imported automatically on the first start that finds Style_Data (POST /api/survey/import-style-data reads it again). part1 {mode:'pool'|'questions', rounds 8, perRound 4}. /api/survey/experience?seed= draws the rounds (drawRounds: each round = different 1st styles, least-shown styles first, no photo twice; seed kept per tab in sessionStorage by the bridge). Photos served straight from Style_Data at /crm/experience/library/quiz/sd-NNN.jpg. Session gets surveySeed + surveyPicks. Written questions kept as the other mode. Style_Data is gitignored. 117 photos on 18 Nov (Contemporary 34, Traditional 28, MCM 26, Biophilic 9, Industrial 9, Modern 7, Farm House 4).
- Part 2 pairs (the experience's "visual" A-or-B pairs): axis (warmth, density, indiaRoot, formality, objectDom) moves the slider (averaged per axis; picks the palette); maximal side a|b + weight 1–3. Result: share towards maximal over pairs answered → ≥60% Maximalistic, ≤40% Minimalistic, else Balanced. Default 7 pairs (the original 5 + "The shelves", "The walls" on density). Shown on the palette screen with the three styles.
- Session: style, style1–3, styleIds, styleMix, intensity, intensityPct → /api/crm/link puts styleMix + intensity in the brief; project.intensity.
- tools/patch-experience.mjs also updates an already-built page in place (keeps the rest): node tools/patch-experience.mjs ../site/experience/index.html ../site/experience/index.html. experience-src is OLDER than the live page: don't rebuild the experience from it.
- Editor: Accord Design → Accord design engine → Style survey (Part 1 · Style, Part 2 · Minimal or maximal, Flowchart, Points table).

## Mood board = Codex image generation (13 Nov)
- compose-moodboard uses Codex's image generation (prompts/compose-moodboard.md). Attached as images, in this order: the room's chosen products (products.json asset_id) and other asset-library pieces that fit the style (≤8), vendor products, references (expanded/), principal refs only if nothing else, then ≤2 OuTSDe mood-board examples (layout only). It must show those real pieces. Writes board-NNN.png + board-NNN.json {mode:'generated', palette, pieces[{element, source, asset_id, role}]}.
- Pipeline order is now research-room → find-references → vendor-research → compose-moodboard → render-room (vendor products before the board). The old code-made collage prompt is kept as prompts/compose-moodboard-collage.md (not used).

## Server mode (engine 0.5)
- `Start Design Server.cmd` → dev.mjs --server: builds the UI, engine serves it on 0.0.0.0:4317. Non-local requests need `accessKey` (config.json; generated on first server start) via header x-engine-key or ?k=. Connect screen in the UI stores engine address + key in localStorage. Remote/https (GitHub Pages) → Tailscale `tailscale serve --bg 4317`.

## Accord CRM test copy + design link (engine 0.6, 13 Nov)
- `Design_Model/CRM_Application` = Sanath's copy of the CRM (dummy, for testing the whole workflow before merging into the real CRM after his approval). Engine serves its `site/` at `<server>/crm/` and acts as its backend (`engine/crm.mjs`, POST /crm-api: ping, seed, login, pull, push, upload, punch, enrol…). Data: `Design_Model/CRM_Test_Data/db.json` + `Files/`. Never served via /files (403), gitignored. First visit seeds the CRM's starting set + design-safe test bookings/sessions from the Accord export. Sign-in = real flow (Accord2026 once → authenticator).
- Design link: CRM Accord project → tab "Design engine" → POST /api/crm/link (booking facts without money, latest experience session → suggested style, rooms) → engine project with crmId. Run rooms/steps via /api/pipeline. Renders → "Use in Accord" (CRM room renders). Products → GET /api/crm/boq → BOQ package "Design engine picks". "Start project" sends to the engine at once.
- Vendors: every CRM vendor save (and the public onboarding form) is mirrored into Vendors/ (crm_id; no bank/PAN/GST). Engine vendors without crm_id = "Found by Codex" on the CRM vendor page. Vendor detail shows its design library.
- Auth: crm_t cookie (CRM sign-in) or de_k cookie (engine key) count as engine access for /api and /files.
- Codex queue: Clear queue / Stop all / Delete finished (POST /api/queue/clear {running}, DELETE /api/jobs/:id, POST /api/jobs-clear). Cancel = taskkill /T, ends as cancelled (no retry).
- CRM source changes are marked "13 Nov (test copy)": lib/engine.js (new), lib/store.jsx (auto-seed, testBackend), Layout.jsx (banner), accord/Accord.jsx (DesignEngine tab), vendors/Vendors.jsx (FoundByCodex, DesignLibrary). Rebuild: `cd CRM_Application/source && npm run build:site`.

## GitHub
- Repo root = Design_Model. Workflows: .github/workflows/design-engine-ci.yml (check + smoke test) and design-engine-pages.yml (UI to Pages, VITE_ENGINE_URL=http://localhost:4317). Engine CORS only for config.allowedOrigins. Data folders are gitignored.

## Open items
- Google Drive for desktop sometimes reverts a file just after it is written: always write, re-read after ~45 s, write again if needed.
- Sachindra (2706, YSC-C-012, 2 BHK, floor 27 F6): his experience session stopped at "01 · Residence", so there is no persona yet.
- No interior blank volumes exist (WhiteModel has only the exterior). For now the blank views are uploaded.
- Style briefs, render references and mood-board references are still to be supplied by Sanath (placeholders are in `Vocabulary/`).
- Check that Codex image generation works on Sanath's PC (Engine page → Test Codex, then a real render).


## Typology and survey-taker projects (19 Nov)
- engine/typology.mjs: Design_Model/Typologies/typologies.json (seeded from the experience's residences: 2bhk, 3bhk, 4bhk Sky, 5bhk Full Floor; rooms from roomsFor(bhk); frames per room, living and master bedroom 2, others 1). Base render of a frame: Typologies/<typ>/<room>/<frameId>.<ext> (a replaced one moves to _removed). Routes /api/typologies (GET, POST), /api/typologies/:id (GET, PUT, DELETE = off the list, files kept), /api/typologies/:id/frames/:room/:frame (POST upload or urls, DELETE).
- UI: Typology tab (02b): cards (frames ready / total), detail page edits rooms and frames, drop a base render per frame.
- Projects tab: GET /api/survey-takers = Accord sessions with survey results (style1-3, styleMix, intensity now passed through readAccord: export and test CRM), matched to a typology by session.residence / configId / booked unit type, booking matched (no phone, e-mail or money). POST /api/projects/from-session {sessionId, typologyId?} makes the project: rooms + frames from the typology, frames copied into rooms/<room>/blank/frame-<id>.<ext>, style = survey 1st style, brief gets the style mix and intensity. POST /api/projects/:id/frames copies new or changed frames again ("Frames from typology" button).
- Rendering per frame: a room with several blank views gets one render-room job per frame (step "render-room@<file>", job.frame; output renders/r-<frame>-NN.png). Retry keeps the frame.
- PUT /api/projects/:id keeps rooms' frames and crmRoomId (it used to drop crmRoomId).

## Space vocabulary: seven styles and blends (20 Nov)
- styles.json set 2: only the seven survey styles are listed (modern, contemporary, mid-century-modern, farm-house, industrial, traditional, biophilic). The others (minimalism, maximalism + its three subs, maximal-minimalism) carry hidden: true; their folders stay; copy of the old file: Vocabulary/styles.before-7.json. flatStyles() still returns hidden ones (old projects keep working); lists, "every style" jobs and prompts use the visible ones.
- Blends: styles.json blends [{primary, secondary}] → style id "<primary>--<secondary>", name "<P> with <S>", own folder styles/<id>/ (brief.md placeholder, style.md from the primary's + a "secondary essence" line, render-ref, moodboard-ref). POST /api/vocabulary-blend {primary, secondary}, DELETE /api/vocabulary-blend/:id (folder kept). Codex brief/reference jobs get {{blendNote}}: about 70/30, both styles' briefs. Projects and rooms can use a blend as their style; Start project uses the blend of the buyer's 1st + 2nd survey style when it exists.
- Delete a style (20 Nov): DELETE /api/vocabulary-style/:id sets hidden: true in styles.json (its blends hide with it; folder kept; at least one style must stay). POST /api/vocabulary-style/:id/restore brings it back ("Deleted styles · Bring back" in Space vocabulary; sub-styles come back with their parent). The style survey's own seven styles (engine/survey.mjs) are separate and unchanged.
- styles.json set 3 (20 Nov, later): Industrial hidden; Farm House and Biophilic carry role: 'secondary' (an essence only: never a folder/primary, refused as a blend's primary; blends with them as primary hide). Primary folders: Contemporary, Mid-Century Modern, Modern, Traditional. PUT /api/vocabulary-style/:id/role {role: primary|secondary}. Copy before: styles.before-4.json. Start project picks the buyer's highest-ranked primary style + their next style as essence when that blend exists.
- Typology per style (20 Nov): /typology/:id = style sections (each visible primary style of the Space vocabulary: a card for the style on its own + one per blend), plus "Without a style". /typology/:id/:style (or /general) = the rooms and frames page for that style. Rooms and frames are shared by all styles; base renders per style in Typologies/<typ>/_styles/<style>/<room>/<frame>.<ext>; the style-less ones fill frames a style lacks (fallback: true). API: ?style= on GET/PUT /api/typologies/:id and POST/DELETE frames. A project's frames come from its room's or residence's style first, else the style-less render.

## 21 Nov: Industrial out; photo spaces
- Industrial removed from the survey (SURVEY_STYLES = 6) and everywhere else: vocabulary list (hidden), KEEP_STYLES, test-CRM style guess. Saved survey upgraded once (noIndustrial): written answers lose its points; sq2-a / sq5-b (industrial rooms) become Modern answers sq2-a2 / sq5-b2 (if unedited); pool photos drop it and move their next styles up (3/2/1). The importer skips styles not in the survey, so "Read Style_Data again" does not bring it back. On the real file: 117 photos, 1st: Contemporary 37, Traditional 29, MCM 27, Modern 10, Biophilic 10, Farm House 4.
- Pool photos carry space (a typology room id). Seeded once by eye (SPACE_SEED in survey.mjs, spacesSet): Living 72, Passage 16, Dining 12, Master bedroom 7, Kitchen 5, Master bathroom 3, Powder room 1, Balcony 1. Re-reading Style_Data keeps spaces. Survey view returns spaces = rooms of all typologies (server allSpaces). Editor: Space dropdown per photo, Space filter chips, Space column in the points table.
- Reference images tab (21 Nov, /references, 03c): every Style_Data pool photo with 1st/2nd/3rd style and space; group by space or 1st style, filters, search, large view with edit (saves via PUT /api/survey, same pool as Style survey > Photo pool).
- Reference_Images folder (21 Nov): Design_Model/Reference_Images/<Space>/'sd-NNN - 1st X - 2nd Y - 3rd Z.jpg' + index.csv, rebuilt by exportReferences() (survey.mjs) after every pool save/import, on first start, and by POST /api/references/export ('Update the folder' button). Renamed photos: old copy moves to Reference_Images/_old.
- Reference hunt (21 Nov, engine/refhunt.mjs): job 'reference-hunt' per survey style (POST /api/references/hunt {style?, count?}; one job per style, 90 min timeout, copies only json/md into the work folder). Codex is shown up to 10 of the team's photos with that style 1st, writes style-notes.md, then saves ~100 Pinterest images as ref-NNNN.ext in Reference_Images/_candidates/<style>/ with candidates.json (file, space, ranks, source_url, image_url, why). Waiting = image files directly in that folder. GET /api/references/candidates; POST …/candidates/:style/edit {file, space|ranks}; POST /api/references/approve ({style, files} | {style} | {all}) → survey.addPhotos: new Style_Data/<Style>/image_NNN (next number after the highest) with photo + .txt (First/Second/Third priority), pool (with space) and Reference_Images; candidate moves to _approved. POST /api/references/reject → _rejected. Decisions in _decisions.json.
- Space hunts (21 Nov, later): key 'space-<room id>' (folder _candidates/space-<id>/, prompt reference-hunt-space.md): ~100 images of one space spread over the survey styles by the team's taste (min 8 each), Codex gives ranks; space fixed. HUNT_SPACES = living, bedroom-2 (Bedroom), dining, kitchen, master-bedroom, passage, balcony, powder. POST /api/references/hunt {spaces:true} queues the eight, {space:'kitchen'} one. Approving skips images without a 1st style (they keep waiting; set the 1st in the tab).

## Reference images: checked downloads, sections (21 Nov, evening)
- Pinterest finds never go straight into the reference folder. They are downloaded into `Design_Model/_review/<group>/` (group = style id or `space-<room>`), compared with the team's own photos of that style/space, and only matches move to `Reference_Images/_candidates/<group>/` to wait for the team's approval in the Reference images tab. Non-matches are deleted.
- Routes: `POST /api/references/candidates/:g/add {items, review:true}` (download by link), `GET /api/references/review/:g`, `POST /api/references/review/:g/keep {items:[{file,ranks,space,why}]}`, `.../drop {files}`, `.../apply` (applies `decisions.json`).
- "Find 100 on Pinterest" (`POST /api/references/search/:g`): the engine reads Pinterest search pages itself (pins in the page data), using the search phrases from the group's `style-notes.md`, downloads into `_review`, then queues a Codex `reference-check` job (prompt `prompts/reference-check.md`) that looks at every image next to the team's photos and writes `decisions.json`; afterJob applies it. If Pinterest returns nothing to the engine (no sign-in), the section says so; Claude can then search in the signed-in browser pane and post links to `/add`.
- A space section also lists the waiting images of that space found under the styles (`from` = their own folder; approve/set aside go to that folder).
- Sections can be deleted from the page and brought back (`/candidates/:g/hide|show`, saved in `_candidates/_sections.json`); files are never deleted by this.

## Vendors, mood boards, render rounds (23 Nov)
- Once (migration flags in `.engine/migrations.json`): old `Vendors/*` and `Library/*` (except taxonomy.json) moved to `_archive/2026-11-23/` (Sanath: "remove all the vendor data"; CRM vendor records untouched). Sanath's six vendor sites added as sources and collected on the first start. Typologies got the missing rooms (foyer, pooja, utility for all; family lounge + study for 4–5 BHK; 5 BHK renamed "5 BHK Duplex" with staircase, upper lounge, home theatre, terrace); single-view bedrooms got a second view. Nothing removed.
- `engine/vendorimport.mjs`: `Vendors/_sources.json`. Shopify stores (objectry, magari, josmostudio) are read by the engine from `/products.json` (price, compare-at, sizes parsed from the text, material, lead time, colours, availability, up to 4 photos as image slots); other sites (thehouseofthings, phantomhands, gulmoharlane) → Codex `vendor-scrape` → `Vendors/<v>/_scrape/products.json` → same import. Only furniture/lighting/decor (+rugs, cushions) by `kindOf()`. Then `vendor-tag` jobs (40 products each, photos attached) write `_tag/tags.json`: style scores 0–1 per style, rooms, colours, materials; the first batch also reads the shipping policy → `vendor.shipping` and `transport_charge_inr` on each product. Product fields added: transport_charge_inr, transport_note, availability, compare_at_inr. `POST /api/assets/:id/aside` hides a product from boards.
- New vendors: "Find new vendors" → Codex `vendor-discover` (studies 12 team photos) → `Vendors/_discover/candidates.json` + sample photos → the team approves (becomes a source, catalogue collected) or sets aside. Schedule `Vendors/_schedule.json` {vendors, pinterest: off|daily|weekly}, default off; checked hourly; the Pinterest one runs the signed-in search for every style; all finds wait for approval.
- `engine/moodboard.mjs` + `src/pages/MoodBoards.jsx` (tab "Mood boards"): one board per typology × style (primary or combination; no secondary-only) × room, `Moodboards/<t>/<s>/<r>/board.json` (1600×1000 canvas items: image/product/colour/text with x,y,w,h,z; image links rebuilt on read), made on demand: best team photo for the style + space (pool ranks), up to 8 products whose tags fit (primary ≥ 0.55, secondary ≥ 0.3, room), palette from product colours or a per-style default. Editor: drag, resize, add products (filtered by tag, or all), team photos, uploads, colours, text; autosave; "Suggest again" keeps a copy.
- Render: `render-board` job (prompts/render-board.md): typology base render of the chosen frame (style's own or general; without one Codex composes the view), reference photos, product photos, palette, the style's learning. Rounds in `rounds.json` + `renders/round-NN.png`. The team draws numbered boxes on a round (0–1 coords) with notes + an overall note → `round-NN-marked.png` (drawn in the browser) → next round starts from the previous render and changes only those. Notes become "Don't" lines and an approved round a "Do" line in `Moodboards/_learning/<primary>.md`; the last 25 lines go into every render prompt of that style.
- 24 Nov: photos were missing for Josmo (0/98) and Objectry (80/192): the image server refused rapid downloads. Downloads are now paced (350 ms) and retried (2 s, 6 s, 15 s); product photo links are kept on the asset (`src_images`); "Collect again" fills missing photos. Shopify photos asked at width 1000.
- 24 Nov: Codex could not read the non-Shopify sites (its sandbox: TLS errors, downloads refused). The engine now reads them itself (`kind: 'web'`): walks the vendor's category pages (+ ?page=N, /type/, /collection/, max 150) and product pages (max 1500), reading schema.org Product JSON-LD (name, price, sku, images), og:image, same-site gallery images, the "Dimensions" text and "Material:". Gulmohar Lane and Phantom Hands (no prices: "On request") work this way. The House of Things shows a Cloudflare bot check to everything: reported, not forced; needs the vendor's catalogue file.
- 25 Nov (Sanath): an asset needs no fixed views. Vendor photos are saved in the vendor's order as `images/photo-01…12` (older front/axo/side/context files renamed to their place on the next collection); `full()` returns `photos`; `missingOf` no longer lists views; the Asset page shows a gallery, views folded under "Add or replace photos by view (optional)".
- 25 Nov: rating version 2 (`ai.tagVersion: 2`): each vendor-tag batch (30 products) gets 12 of the team's reference photos (`studyPhotos`) + every style's `style-notes.md`; Codex scores the six styles against THOSE photos and adds `best_styles`, `not_for`, `why`, `contexts` (where a designer would use it). Once (migration `retag1125`): queued old tag jobs cancelled, every product re-rated, every site collected again for all photos. `POST /api/vendors-retag` does it by hand.
- 25 Nov: the Library showed blank cards: it asked for all ~1,600 full-size photos (PNGs up to 1.5 MB, on Google Drive) at once and none finished. Now: `/thumb/<path>` makes a 400 px JPEG once with `sharp` (4 at a time) and caches it in `%TEMP%/AccordDesignEngine-thumbs` (not the Drive); falls back to the full file without sharp. Asset `thumb` links use it; `api.js fix()` adds the key to `/thumb/` links like `/files/`. The Library shows 60 cards at a time ("Show more"), images lazy-loaded.
- 25 Nov: the engine stopped answering during the re-collection: every product save cleared the library cache, so each request re-read ~1,700 asset.json files (and listed every photo folder) on Google Drive, synchronously. Now `saveAsset` updates the cache in place, photo-folder listings are remembered (`listDir`, forgotten by `forgetDir` on writes), `afterJob` only clears the cache after jobs that write asset files themselves, and the Vendors page counts photos from the remembered listings.
- 26 Nov: Objectry refused the catalogue request that named itself 'AccordDesignEngine' (0 products read; its browser still worked). Shopify catalogue requests now use browser headers and retry (3 s, 10 s, 30 s), and say why when they fail.
- 26 Nov (Sanath): products without any photo are removed from the library: once (migration noPhoto1126) moved to _archive/2026-11-26-no-photo/ (`A.archiveNoPhoto`), then Objectry collected again (`vendorImport.importOne`). A new product is only added when at least one of its photos downloads (status counts 'left out (no photo)'); it is tried again on the next collection.
- 26 Nov (Sanath): every asset has a 1st, 2nd and 3rd style preference (`ranks` in summaries, `ranksBy`): the team's own (`a.ranks`, set on the Asset page, `PUT /api/assets/:id/ranks`, empty = back to Codex) wins, else Codex's `ai.ranks` (vendor-tag prompt asks for them; else top 3 scores), else the three highest scores ≥ 0.3. Library cards show '1st X · 2nd Y · 3rd Z' and have a '1st preference' filter.
- 26 Nov (Sanath): a primary style's section lists its combinations with EVERY other style as secondary (4 primaries × 5 = 20; never itself). Migration allBlends1126 adds the missing blends (folder, brief, style.md) via addBlend(); the Typology section no longer shows the style 'on its own' (only if it already has base renders); mood boards list combinations only (a pure board already made stays reachable). A combination without its own base render uses its primary's, then the general one (typology styleFile(); projects, mood-board renders).
- 26 Nov (Sanath): the typology's style-less base renders are called the **Template** (empty base layer of every space; every style renders on it). It is the first section of a typology page (one card → the same rooms-and-frames page, route /typology/:id/general); the 'Without a style' section is gone. Borrowed frames say 'From the template' or 'From the primary style' (fallbackFrom).

## 26 Nov — mood boards per frame, opened from the typology
- "Mood boards" is gone from the top menu. On a typology style page (e.g. 4 BHK → Contemporary + Modern) each frame card opens its own mood board at `/moodboards/<typology>/<style>/<room>~<frame>`, already set to that typology, style, room and frame.
- Board key `room~frame`; stored at `Moodboards/<t>/<s>/<room>/<frame>/board.json` with its own rounds/renders. The first time a frame is opened it copies an existing room-level board, else it is composed fresh (title includes the frame).
- Render on a frame board always renders that frame: the base is the style's base render of the frame, else the template frame, else Codex composes the view. The frame picker only shows on old room-level boards.
- The frame card on a style page still has a small label to add/replace the style's base render.

## 30 Nov — Codex queue: Run per job, Pause all / Resume
- Codex jobs page: a line shows the queue's state (running by itself, paused by the team, waiting for the Codex usage limit, or waiting to restart), with the running and waiting counts.
- **Run** on each waiting job starts it at once, even when the queue is paused, waiting for the usage limit, or both slots are busy (`POST /api/jobs/:id/run`).
- **Pause all** (`POST /api/queue/pause`): nothing starts by itself; running jobs are stopped and put back in the queue (they restart from the beginning when run; files already written are kept). The pause is kept across restarts in `.engine/queue.json`. **Resume queue** (`POST /api/queue/resume`) clears it and the usage-limit wait. `GET /api/queue` gives the state; `/api/summary` has `held` and the Overview shows a note.
- Why jobs sat in the queue: `maxParallelJobs` is 2, and vendor-tag/-scrape jobs can run for 90–180 min, holding both slots; a Codex usage limit also pauses the queue (an hour if Codex gives no time), and that was not shown on the Jobs page.
- 30 Nov (later): "Run starts, then the job comes back to waiting" was the Codex usage limit, not a fault in the link to Codex: Codex refused at once ("try again at 5:41 PM") and the engine put the job back. A job put back for the limit now carries `waitNote` (shown in orange on the job), and Run during a usage-limit wait asks first ("Run it anyway?", `{ force: true }`).
- 30 Nov (evening): waiting jobs start by themselves whenever a slot is free (unless the team paused the queue). Three fixes: (1) during a Codex usage-limit wait the engine tries one job every 15 min (`LIMIT_RECHECK`; env `LIMIT_RECHECK_MS` for tests) and any job that gets an answer from Codex ends the wait, because Codex often frees up before the time it gives (on 30 Nov it said 5:41 PM but accepted jobs at 3:52 PM); (2) a 30 s safety-net timer calls `pump()`; (3) `.engine/jobs.json` keeps only the last 6,000 characters of each log (whole log in `.engine/jobs/<id>/log.txt`), so saving it no longer stalls the engine for 20–30 s after every job (it had grown to 5.7 MB).

## 30 Nov — speed: why pages were slow, and what changed
Measured on a copy the size of the real one (1,700 products, 6 vendors, 225 reference photos, 182 renders), counting Google Drive file operations per request (each one is slow on the Drive):
| Request | Before | After |
|---|---|---|
| Typology page `/api/typologies/4bhk` | 4,439 Drive ops, 14.2 s | 0, 0.03 s |
| Vendors list | 1,716 ops, 6.0 s | 0, 0.006 s |
| Library list `/api/assets` (polled every 15 s) | 1,708 ops, 6.0 s | 0, 0.04 s |
| Survey / survey takers | 647 / 320 ops, 2.1 / 1.0 s | 0, under 0.01 s |
| References, Mood boards, Typologies, Vocabulary | 130–360 ops, 0.4–1.2 s each | 0, under 0.04 s |
| All 33 page requests | 13,195 ops, 44 s | 10 ops, 0.3 s |
Causes and fixes:
- **No memory of the Drive.** New `engine/drivecache.mjs` (installed at the top of server.mjs): remembers folder listings (and answers "does this file exist?" from them), small text files (.json .md .txt .csv) and file dates, for files inside Design_Model only. Any write, copy, rename, delete or new folder by the engine forgets the affected entries at once; entries older than 60 s (`DRIVE_CACHE_MS`) are answered at once and re-read in the background, so files added on the Drive by hand show within about a minute. A finished Codex job forgets its folder. Engine page: "Google Drive memory" card with **Re-read the Drive now** (`POST /api/drive-cache/clear`, also resets the asset index); `GET /api/drive-cache` gives counts. Tests: `/tmp`-style unit checks in the session; the smoke test calls the clear endpoint after writing files straight into the folder (they stand for files added by hand).
- **Taxonomy read per product.** `assets.mjs` read and flattened `Library/taxonomy.json` for every product shown (1,700× per list). Now kept 10 s with a lookup map; dropped when the taxonomy is saved.
- **`ensure()` created folders that already existed** (a Drive operation each time): now checks first.
- **Sidebar Codex check** started `codex --version` every 15 s on every page: now at most every 2 min (20 s after a failure).
- **One-product Codex jobs re-read the whole library**: asset-tag / asset-standardise now refresh only that product's folder.
- **Big answers uncompressed**: JSON over 16 KB is sent gzip-compressed (library list 1.28 MB → about 66 KB on the test copy).
- **Full-size images in grids**: typology frames, style covers, project strips, vocabulary photos, room thumbnails, library grid, mood board photo picker and the frame's base render now show the 400 px preview (`small()` in `src/api.js` turns `/files/…` into `/thumb/…`), lazy-loaded; the full image opens on click. A 4 BHK style page was about 18 MB of renders.
- **Browser caching**: `/files/…?v=<date>` and `/thumb/…?v=` links are kept by the browser (the link changes when the file does); other thumbnails for an hour (was a week, which could show an old preview).

## 1 Dec — render language (trained from all reference photos), ceiling choice, render brief
- **Training:** Claude studied all 225 team reference photos (Reference_Images = the same photos as Style_Data), room by room on sheets of six, and wrote the **render language** into `Design_Model/Render_Language/`:
  - `site.md`: Yamuna Sky City; the sea view through every window, with the horizon at camera eye level and exposure balanced.
  - `composition.md`: camera eye, layers, focal point, crops, by room.
  - `placement.md`: one `## ` section per room kind (living, lounge, dining, kitchen, bedroom, bathroom, powder, foyer, passage, staircase, study, pooja, utility, balcony, terrace, home-theatre). Placement is driven by human behaviour, with distances, rugs and orientation to the sea. Pooja, utility, study, home theatre, staircase and terrace have no photos yet: general guidance, marked as such.
  - `lighting.md`: general layers plus five moods (golden-hour default, morning, monsoon, blue-hour, night).
  - `styling.md`: object vocabulary, grouping rules, local Mangaluru/Konkan touches, never-list.
  - `styles/*.md`: one per style (contemporary, modern, mid-century-modern, traditional, farm-house, biophilic).
  - `options.json`: 17 ceilings and 5 lights, with the render text for each, and a default ceiling per primary style.
  - `ceilings.md`, `sources.md` (photos per room and style) and `trained.json`.

  A copy ships in `app/engine/defaults/Render_Language` and is seeded when the folder is missing.
- **Engine:** `engine/renderlang.mjs`. Sections are found by `## name`. `compile()` builds one text for each render, containing:
  - site and sea view (or "no sea" if the brief turns it off);
  - composition: general, plus the room's line;
  - the room's placement;
  - light: general, plus the chosen mood;
  - the chosen ceiling;
  - styling;
  - the primary style in full, plus the secondary's essence;
  - the board's notes.

  `prompts/render-board.md` has `{{language}}`. The room id maps to a section via `spaceOf()` (bath-* → bathroom, bedroom-*/master-bedroom → bedroom, lounges → lounge…).
- **Board brief:** `board.json.brief` holds `{ceiling, light, sea, notes}`.
  - `PUT /api/moodboards/:t/:s/:r/brief`.
  - `GET …/language`: exactly what the next render is told.
  - The GET board response returns `brief`, `options` and `language` meta.
  - Defaults: the style's ceiling (contemporary/modern → perimeter-cove, MCM → timber-planks, traditional → cornice-rose), golden hour, sea on.
- **UI:** a "Render brief" card under the canvas (MoodBoards.jsx `RenderBrief`) with:
  - a Ceiling select (ceilings that suit the board's primary style listed first, with their description);
  - Light and atmosphere;
  - the sea-view checkbox;
  - notes;
  - "Show what the render is told";
  - "Train again".
- **Train again:** `POST /api/render-language/train` archives the current files to `Render_Language/_history/<time>/` and queues Codex job `render-language` (prompt `render-language.md`: re-read every photo in index.csv, keep file names, section names and option ids, rewrite in place, write trained.json). It has a 180-min timeout. `afterTrain` checks the files, puts back the last good version of any unreadable one, and fails the job. Only one training job runs at a time.

## Mood board as a node editor, and products chosen for render boxes (1 Dec)
- **Node view** (`MoodBoards.jsx` `NodeCanvas`): the board is a node graph on a dark dotted canvas.
  - A **Scene** node (the frame's base render, the render brief, counts of what is connected, the Render button) and a **Final render** node (the latest round; "Mark up and change elements" scrolls to it).
  - **Reference / Image / Asset / Note / Colour** nodes, each with ×-delete, a Connected pill and an output port (●). Drag a port onto the Scene to connect; click a wire to disconnect. Delete/Backspace removes the selected node.
  - Scroll zooms at the pointer; drag the background to pan; − / % / + / Fit / Tidy up buttons.
  - Saved as `board.json` `links` (ids wired into the Scene) and `scene {x,y}`; `version: 2` boards from `compose()` start in a node layout. Old boards without `links` count everything as connected.
  - `renderJob` uses only connected items (`on()` filter) for references, products, palette and notes. Render saves the board first if a change is pending.
- **Product picker** (`ProductPicker`): chips per top-level library group (Furniture, Lighting…) with counts, a sub-group select, search, "Show all, not only this style". `GET …/groups` gives `{id,name,path,depth,leaf,fit,all}` per taxonomy node; `…/products?group=` filters by category prefix, `?like=<assetId>` gives the same kind (Replace).
  - Used for adding asset nodes, **Replace with another product** (keeps the node, its place and its wires) and per render box.
  - References/images: **Replace photo** (team photos or an upload).
- **Render boxes with a product**: each box on a round can carry `product {assetId}` (Lighting shows every fixture). The engine stores `{assetId,name,vendor,category,kind,thumb,price_inr}`, attaches the product's image to the next render ("product for box N") and tells Codex to put THIS product in the box. Learning gets "Do (room): the team chose X (kind)". A checkbox (on by default) also adds the chosen products to the board as connected asset nodes.
- Smoke: wires/scene kept, only connected nodes rendered, groups + same kind, box product in the next render.

## Codex signed out: jobs wait instead of failing (2 Dec)
- **What happened:** on 2 Dec, 12:18–13:13 IST, Codex on the engine laptop was signed out. Every job ended with `ERROR: unexpected status 401 Unauthorized: Missing bearer or basic authentication` (292 failures: 280 asset-tag, 6 reference-check, 5 vendor-tag, 1 render-board). The engine treated each one as a job failure, so it emptied the queue at one job every ~20 s and wasted each job's one retry. Jobs worked again after the restart at 13:16.
- **Now (`server.mjs`):** `AUTH` / `authErr()` look only at the error lines at the end of the log (not the echoed prompt).
  - On a 401 / not-logged-in error the job goes back to the queue with a `waitNote`, with no retry used.
  - The queue waits with `pauseReason = 'Codex is signed out'`, and `authTimer` asks `codex login status` every minute (`AUTH_RECHECK_MS`). When Codex says it is logged in, the queue carries on.
  - If Codex cannot say (an older CLI without `login status`), one job is tried every 10 min. Only a clear "Not logged in" counts as signed out.
  - `codexCheck()` (the sidebar health) reports signed out; Run on a job answers 409 with the reason; Resume clears the wait.
- **Retry fix:** a retry now carries `ext`, the board frame and `first` (the shipping-policy flag). The vendor-tag retry used to crash with "could not retry: Cannot read properties of undefined (reading 'split')".
- **Run failed jobs again:** `POST /api/jobs/requeue-failed` (`{all:true}` for all failed jobs, otherwise only signed-out ones). One per target (`jobKey`); targets done or waiting since are skipped; malformed records (no cwd/prompt) are skipped. Button on the Codex jobs page.
  - Migration `authRequeue1202` ran it once at start for the signed-out failures: 94 back in the queue, 198 skipped.
- **UI:** the Codex jobs page and the Overview say "Codex is signed out: run `codex login` on the engine laptop".
