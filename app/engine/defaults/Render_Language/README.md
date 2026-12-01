# Render language

This is what the renders are taught before they are made. The language was written from a study of all 225 team reference photos: how each room's furniture is placed for the way people use it, how the photographers composed the views, how the light and atmosphere are built, how the styling objects are chosen and grouped, and what each style looks like. Every mood-board render reads it.

| File | What it holds | Sent with a render |
|---|---|---|
| `site.md` | Yamuna Sky City, and the sea view through every window | always |
| `composition.md` | camera eye, layers, focal point, crops; by room | `general` + the room's line |
| `placement.md` | furniture placement and human behaviour, one section per room | the room's section |
| `lighting.md` | light layers + the five light moods | `general` + the chosen light |
| `styling.md` | styling objects and how they are composed | always |
| `styles/*.md` | one per style: character, materials, placement, lighting, styling, ceilings, avoid | the primary in full + the secondary's essence |
| `options.json` | the **Ceiling** and **Light** choices on the mood board, with the text sent for each | the chosen ceiling |
| `ceilings.md` | a readable list of the ceiling types | — |
| `sources.md`, `trained.json` | which photos it came from, and when it was trained | — |

**Editing:** change any text here and the next render uses it (sections start with `## ` and the engine finds them by name, so keep the names).
**Train again** (on any mood board's Render brief): Codex re-reads every photo in `Reference_Images` and rewrites these files; the current files are first copied to `_history/<date>/`.
**What the team taught from earlier renders** (feedback rounds) stays in `Moodboards/_learning/` and is sent too.
