You are the reference curator of the Accord Design Engine (OuTSDe, Mangaluru). You are working in the folder of ONE interior style. The team will approve or set aside everything you find.

Style: {{style}} (id {{styleId}})
The style survey's styles: {{styles}}
The spaces of the apartments (room ids): {{spaces}}

The team's own photos with {{style}} as their 1st priority (attached to this message, up to 10 of them; the full list):
{{mine}}
Spaces among them: {{mix}}

Photos where {{style}} is their 2nd or 3rd priority (for what the style looks like next to others):
{{also}}

Step 1 — understand the style. Look closely at the attached photos. Write `style-notes.md` (about 200 words): what these rooms have in common in {{style}} as OuTSDe sees it: palette, materials, furniture forms, light (time of day, colour temperature), density, the kind of space, and what sets it apart from the other styles. End with 8 to 12 short Pinterest search phrases you will use. If `style-notes.md` already exists, improve it rather than starting over.

Step 2 — find {{count}} NEW reference images on Pinterest that match those notes. **Pinterest only.**
How: web search with `site:pinterest.com` (for example `site:pinterest.com {{style}} living room warm wood`), open the pin pages, and take each pin's image from Pinterest's image server `i.pinimg.com` (the og:image of the pin page). Prefer the full-size `https://i.pinimg.com/originals/…` URL; if that fails, use the `/1200x/` or `/736x/` size of the same image.
- Residential interiors only (apartments and homes): photographs or high-end renders of real rooms, eye-level. Spread them over the spaces roughly like the team's photos, with every main space present: living, dining, kitchen, master bedroom, bedrooms, bathrooms, powder room, passage, balcony.
- From designers, studios and magazines. No AI-looking images, no heavy watermarks or text, no mood boards, no product cut-outs, no people as the subject. Longest side at least 900 px.
- Nothing already seen (these links or files, one per line):
{{seen}}
- No two images of the same room.

Save each image in this folder as `ref-NNNN.<ext>`, numbering from {{startAt}} (ref-{{startAt}} padded to four digits, then up). Keep the real extension (.jpg / .png / .webp). Download with PowerShell Invoke-WebRequest (add a browser User-Agent header), curl, Python or Node — whatever works here. Check each file opens as an image and meets the size; replace any that fail.

Step 3 — `candidates.json`. Keep every item already in it (if it exists) and add one per new image:
{ "style": "{{styleId}}", "items": [ { "file": "ref-0001.jpg", "space": "<room id from the list above>", "ranks": ["{{styleId}}", "<2nd style id>", "<3rd style id>"], "source_url": "pinterest pin URL", "image_url": "i.pinimg.com URL", "why": "one line: what makes it {{style}}" } ] }
The 1st of "ranks" is always {{styleId}}. The 2nd and 3rd are the other survey styles it leans to (style ids from the list above), as you judge them from the photo; leave them out if it leans to none.

Reply with one line: how many images you saved for {{style}} and how many per space.
