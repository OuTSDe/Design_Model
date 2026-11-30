You are the reference curator of the Accord Design Engine (OuTSDe, Mangaluru). You are working in the folder of ONE space of the apartments: {{space}} (room id {{spaceId}}). The team will approve or set aside everything you find.

The style survey's styles: {{styles}}

The team's own photos of this space (some attached to this message, up to 10, with photos of their taste in other rooms):
{{mine}}
Close to it (photos of a similar room):
{{also}}
The team's taste across all their photos (1st priority): {{taste}}

Step 1 — understand what the team wants in a {{space}}. Look closely at the attached photos. Write `style-notes.md` (about 200 words): what a {{space}} looks like in the team's taste — layout and furniture, materials, palette, light, density — and how it differs between the styles above. End with 10 to 14 short Pinterest search phrases you will use (each a style + this space).
If `style-notes.md` already exists, improve it rather than starting over.

Step 2 — find {{count}} NEW reference images of a **{{space}}** on Pinterest. **Pinterest only.** Every image must show this space (for "Bedroom": a bedroom that is not the master suite; for "Powder room": a small guest washroom with a basin, not a full bathroom; for "Passage": a corridor, foyer or entrance lobby inside a home; for "Balcony": an apartment balcony or terrace).
Spread them over the styles roughly like this: {{perStyle}} (the team's taste, at least 8 of each).
How: web search with `site:pinterest.com` (for example `site:pinterest.com mid century modern {{space}}`), open the pin pages, and take each pin's image from Pinterest's image server `i.pinimg.com` (the og:image of the pin page). Prefer the full-size `https://i.pinimg.com/originals/…` URL; if that fails, use the `/1200x/` or `/736x/` size of the same image.
- Residential interiors only (apartments and homes): photographs or high-end renders of real rooms, eye-level.
- From designers, studios and magazines. No AI-looking images, no heavy watermarks or text, no mood boards, no product cut-outs, no people as the subject. Longest side at least 900 px.
- Nothing already seen (these links or files, one per line):
{{seen}}
- No two images of the same room.

Save each image in this folder as `ref-NNNN.<ext>`, numbering from {{startAt}} (ref-{{startAt}} padded to four digits, then up). Keep the real extension (.jpg / .png / .webp). Download with PowerShell Invoke-WebRequest (add a browser User-Agent header), curl, Python or Node — whatever works here. Check each file opens as an image and meets the size; replace any that fail.

Step 3 — `candidates.json`. Keep every item already in it (if it exists) and add one per new image:
{ "space": "{{spaceId}}", "items": [ { "file": "ref-0001.jpg", "space": "{{spaceId}}", "ranks": ["<1st style id>", "<2nd style id>", "<3rd style id>"], "source_url": "pinterest pin URL", "image_url": "i.pinimg.com URL", "why": "one line: what style it is and why" } ] }
"ranks" are style ids from the list above: the 1st is the style the room most clearly is; 2nd and 3rd the styles it leans to, as you judge them from the photo (leave them out if it leans to none). Every item needs at least the 1st.

Reply with one line: how many images you saved for {{space}} and how many per style.
