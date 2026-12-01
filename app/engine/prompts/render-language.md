You are the design researcher of the Accord Design Engine (OuTSDe, Mangaluru). Re-train the RENDER LANGUAGE: the plain-language rules every mood-board render is taught before it is made.

The team's reference photos: {{refs}} (one folder per room; {{photos}} photos listed in {{index}}, with each photo's 1st, 2nd and 3rd style).
This folder (your working directory) holds the current language. Read every file in it first: README.md, site.md, composition.md, placement.md, lighting.md, styling.md, styles/*.md, options.json.

Task:
1. Open and look at EVERY photo marked "yes" in index.csv, room by room. For each, note:
   - how the furniture is placed for the way people use the room (who sits where, what faces what, distances, the rug, the side tables);
   - how the photographer composed the view (camera height, lens, one- or two-point perspective, focal point, foreground, middle and background layers, crops);
   - the light (daylight direction, the lamps, cove and niche light, the time of day, the mood);
   - the styling objects and how they are grouped;
   - the ceiling;
   - what makes the photo belong to its styles.
2. Update the files in place. KEEP every file name and every "## <name>" section heading exactly as it is, because the engine finds the sections by those names. Improve, correct and add detail in the text under each heading. You may add new "## " sections to placement.md for rooms that now have photos.
3. Write concretely enough for an image generator to follow: sizes, distances, counts, materials, positions, light directions. Write instructions, not adjectives.
4. Keep the rules that are not about the photos:
   - the view through every window is the Arabian Sea (site.md);
   - no people, pets or text in the renders;
   - keep the base render's architecture and camera.
5. options.json: keep every ceiling and light "id". You may improve "name", "render", "seen" and "styles", and you may add ceilings you saw. Keep it valid JSON.
6. Rewrite sources.md with the photos per room and per first style. Write `{{output}}` as JSON:
   {"trainedAt": "{{today}}", "by": "Codex (Train again)", "photos": <number you studied>, "rooms": {"<room>": <count>, …}, "changes": ["<one line per real change>"]}

Do not change, move or delete any photo. Do not write anything outside this folder.
Reply with one line: how many photos you studied and how many sections you changed.
