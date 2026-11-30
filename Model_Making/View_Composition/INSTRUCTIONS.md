# Taking the view from the reference images (photographer's composition)

**Purpose.** For every reference photo in `Design_Model/Reference_Images`, write down how the photographer composed it: lens, camera height, tilt, position, perspective, framing, layers and light. Record the numbers in the units the Rhino typology cameras use (mm, 35 mm-equivalent lens, degrees). A camera in `Model_Making/Rhino_Modeling` can then be set to match the photo, and the renders get the same feel as the references.

- **Source:** `Reference_Images/<Space>/sd-NNN - 1st … .jpg` (225 photos; the list is in `Reference_Images/index.csv`).
- **Output:** `Model_Making/View_Composition/<Space>/sd-NNN.json`, one file per photo, plus one row per photo in `View_Composition/view_composition_index.csv`.
- **Template:** `composition_template.json`. Copy it, fill it in, and delete nothing; write `null` if a value can't be read.
- **Worked examples:** `Living/sd-001.json`, `Living/sd-027.json`, `Living/sd-161.json`.

Spaces and photo counts: Living 101 · Kitchen 28 · Passage 28 · Dining 21 · Powder room 18 · Master bedroom 16 · Bedroom 2 5 · Balcony 5 · Master bathroom 3.

---

## 1. Rules
1. **Do not move, rename or edit the photos.** Only read them. The JSON records go in this folder, never in `Reference_Images`.
2. **Every number is an estimate.** Write how you got it in the matching `*_basis` field. Put `high`, `medium` or `low` in `confidence`.
3. **Positions in the frame are fractions:** `x` from the left edge (0–1) and `y` from the top edge (0–1). So `y 0.54` is a line just below the middle.
4. **Units:** mm for lengths and heights, degrees for angles, a 35 mm-equivalent focal length for the lens (the same "Lens length" Rhino uses).
5. **Room heights to assume if nothing says otherwise:** clear height 2850, door/window head 2100, window sill 900. These match the Rhino models.
6. If a photo is a close-up or vignette (a lamp, a shelf), still record it, but set `view_type` to `detail`. Its camera is not used for room frames.

## 2. Read the photo in this order

### Step 1: Image
Record the pixel size, aspect (`4:5`, `2:3`, `3:2`, `16:9`, `1:1`) and orientation.

### Step 2: Perspective and the horizon line
- Extend the lines that run *into* the room (floor joints, counter edges, ceiling edges, shelf tops) and see where they meet. Those are the vanishing points.
  - **One-point:** the camera faces a wall square on. All receding lines meet at one point, and lines along the back wall stay horizontal.
  - **Two-point:** the camera looks into a corner. Horizontals recede left and right to two points.
  - **Three-point:** the verticals also lean (the camera is tilted up or down).
- **The horizon line** is the horizontal line through the vanishing point(s). It is always at the camera's eye height. Record it as `horizon_y`.
- **Check:** above the horizon you see the *underside* of horizontal surfaces (shelves, ceiling); below it you see their *tops* (tables, counters, floor). The horizon is where that flips.

### Step 3: Camera height (mm)
The horizon cuts through every object in the room at the camera's height. Read where it crosses something of known height:

| Object | Height (mm) |
|---|---|
| Sofa seat / bed top | 420–500 |
| Coffee table | 350–450 |
| Sofa back / armchair back | 750–850 |
| Dining table / sideboard / desk | 720–760 |
| Kitchen counter / vanity | 850–900 |
| Bar / breakfast counter / window sill | 900–1100 |
| Light switch | 1200 |
| Door / window head | 2100 |

Example: if the horizon sits just above a kitchen counter top and you can't see the counter surface, the camera is at about 900–1000. Write that reasoning in `height_basis`.

### Step 4: Tilt (pitch) and vertical correction
- **Verticals parallel** (wall edges, door jambs and shelf sides perfectly upright): `pitch_deg` = 0. Set `vertical_correction` to `true` (the photographer kept the camera level or used a shift lens). In Rhino this is a level camera (`tgt_z = cam_z`) with **Two-point perspective** on.
- **Verticals converge downwards** (lean in at the bottom): the camera is tilted down. **Converging upwards:** tilted up.
- If tilted, estimate the pitch from how far the horizon sits from the image centre: `pitch ≈ atan((0.5 − horizon_y) × image_height_mm / f)`. Here `image_height_mm` is 24 for landscape or 36 for portrait, and `f` is the 35 mm-equivalent lens.
- If the horizon sits well off centre *and* the verticals are still parallel, the photographer used shift or a crop, not tilt. Record `shift_or_crop: true`.
- `roll_deg` is non-zero only if the horizon itself is tilted (rare in professional work).

### Step 5: Lens (35 mm-equivalent) and field of view
Use the visual cues first, then refine with the formula where you can.

| Band | Lens (mm) | How it looks |
|---|---|---|
| ultra-wide | 14–18 | Stretched corners, big foreground, room looks larger than it is (real-estate style) |
| wide | 20–24 | Whole room in view, noticeable depth, near furniture looks big |
| natural | 28–35 | Close to what the eye sees; furniture proportions look true |
| editorial | 40–55 | Flattened depth, back wall feels close, a "vignette" of the room |
| tele | 70+ | Strong compression, details only |

- **Formula (where an object of known width is square to the camera):** `HFOV = 2·atan(W_frame / (2·D))` and `f = (sensor_width/2) / tan(HFOV/2)`. Here `W_frame` is the real width the frame covers at that wall, `D` is the camera distance to that wall, and `sensor_width` is 36 for landscape or 24 for portrait. `W_frame` comes from a known object, e.g. a 900 mm door that spans 20% of the width gives `W_frame ≈ 4500`.
- Record `lens_mm_35eq`, `lens_band`, `hfov_deg` and `lens_basis`.

### Step 6: Camera position in the room
- `distance_to_subject_mm`: how far the camera stands from the main wall or subject. Estimate it from the known widths above.
- `position_in_room`: e.g. "in the doorway", "against the opposite wall", "centre of the room, behind the coffee table", "corner, looking along the diagonal".
- `facing`: what the camera looks at, e.g. "the panelled TV wall", "towards the windows", "into the kitchen from the living".
- `offset_from_axis`: whether the camera sits on the room's centre line or to one side, and by roughly how much.

### Step 7: Framing
- `subject`: the one thing the photo is about, and its position `{x, y}` in the frame.
- `composition_rule`: `rule of thirds`, `centred symmetry`, `golden ratio`, `diagonal`, `frame within frame` or `leading lines` (more than one is allowed).
- `layers`: what is in the foreground, midground and background. Note what the frame edge **crops** (e.g. "coffee table cut at the bottom edge", "armchair half out of frame on the right").
- `visible_share`: roughly what fraction of the frame is ceiling, walls and floor (they add up to about 1).
- `leading_lines`, `negative_space` and `balance` (where the visual weight sits).

### Step 8: Light and mood
- `key_light`: direction (from the left / right / behind the camera / backlit) and the source (window, lamp, cove).
- `quality` (soft / hard), `contrast` (low key / balanced / high key), `colour_temp_k` (warm about 2700–3200, neutral about 4000, daylight about 5500–6500) and `time_of_day`.
- `depth_of_field`: `deep` (everything sharp) or `shallow` (back wall soft), with a guessed f-number.

### Step 9: Rhino camera recipe
Translate the photo into settings for the matching typology frame.
- `lens`: `lens_mm_35eq`.
- `cam_z`: floor level + `height_mm` (floor level is 0, or 3000 on the duplex upper floor).
- `tgt_z`: equal to `cam_z` if `pitch_deg` = 0; otherwise `cam_z − tan(pitch)·distance`.
- `two_point_perspective`: `true` when `vertical_correction` is `true`.
- `aspect` and `render_px`: the photo's aspect, e.g. 4:5 → 1600×2000.
- `recipe`: one sentence on where to stand and what to face. For example: "Stand ~4.5 m back from the kitchen joinery, on its centre line, camera at counter height, level, 40 mm."
- `fits_frames`: which frames in `List_Of_Space/Typology_Rooms_and_Frames.md` this view suits, e.g. `["Living · Towards the windows", "Family lounge · Main view"]`. Pick only frames of the same space type.

### Step 10: Check
- Open the Rhino Named View for one frame the photo fits, and set lens, height, tilt and two-point perspective as recorded.
- Capture it at the photo's aspect and lay it over the photo at 50% opacity. The horizon and the main vanishing point should line up within about 5% of the frame. If they don't, correct the record and lower `confidence`.
- Write what you checked in `checked` (or `"not yet"`).

## 3. After all photos are done
Add one row per photo to `view_composition_index.csv`. Then summarise per space: the median lens, camera height, pitch and aspect, and the most common composition rule. Put this in `SUMMARY.md` here. That summary is what the typology cameras in `Rhino_Modeling` (`*_frames.json`: `cam`, `tgt`, `lens`) should be compared against. **Do not change those frames from here.** Note the suggested changes in `SUMMARY.md` for the team to approve.

> **Early finding from the three Living examples:** the references are shot from about 1.0–1.3 m, level (verticals straight), with a 35–50 mm lens, square on to a wall, in portrait 4:5 or 2:3. The current typology frames use a 1.4 m camera aimed down to 1.15 m with a 22 mm lens in 16:9. Check whether that holds across all 225 photos before changing anything.

## 4. Prompt for Codex / an AI agent (copy as is)
```
Read Model_Making/View_Composition/INSTRUCTIONS.md and follow it exactly.
For each photo listed in Reference_Images/index.csv that has no record yet in
Model_Making/View_Composition/<Space>/<Photo>.json, open the image, fill a copy of
composition_template.json (steps 1–9), save it, and append its row to
view_composition_index.csv. Do not edit, move or rename any photo. Work space by
space; stop after 30 photos and report what was done and any photo you could not read.
```
