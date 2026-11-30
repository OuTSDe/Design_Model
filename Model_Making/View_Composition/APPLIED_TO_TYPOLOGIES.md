# View composition applied to the typology frames (updated 27 Nov 2026, 225 photos)

Source: the 225 reference photos in `Design_Model/Style_Data` (the same photos as `sd-NNN`). There is one record per photo in `View_Composition/<Space>/sd-NNN.json`. The medians are summarised in `SUMMARY.md`.
Code: `Rhino_Modeling/scripts/accord_compose.py`. It re-reads all records on each run.

## What was retaken
- **Composed views:** all 104 frames of the 4 typologies were recomposed as named views `<frame>_VC` in each `Accord_<typology>.3dm`. These replace the earlier `_VC` set, which was based on only 3 photos.
- **Images:** `Typology_View/<typology>/<NN_Room>/Composed/<frame>_VC.png`.
- **Data:** `Typology_View/<typology>/<typology>_frames_composed.json`. Each frame records its rule, its source records, its perspective type and notes.
- **Unchanged:** the original frames (named views without `_VC`, the images directly in each room folder and `*_frames.json`), as INSTRUCTIONS.md asks.

## Rules (medians of room views per space)
| Typology rooms | Photo spaces used | Height mm | Lens mm | Pitch | Aspect | One-point share |
|---|---|---|---|---|---|---|
| Living, family / upper lounge, theatre | Living (65) | 1100 | 28 | 0° | 2:3 | 48% |
| Foyer, staircase | Foyer + Passage (19) | 1300 | 24 | 0° | 2:3 | 89% |
| Dining | Dining (17) | 1200 | 28 | 0° | 2:3 | 47% |
| Kitchen, utility | Kitchen (26) | 1250 | 24 | 0° | 2:3 | 42% |
| Bedrooms | Master bedroom + Bedroom 2 (16) | 1250 (1000 from the bed) | 24 | −3° | 2:3 | 38% |
| Bathrooms, powder | Powder room + Master bathroom (20) | 1350 | 26 | −1.5° | 4:5 | 90% |
| Passage | Passage (13) | 1300 | 24 | 0° | 4:5 | 92% |
| Balcony, terrace | Balcony (4) | 1425 | 22 | −4.5° | 1:1 | 50% |
| Pooja | Dining + Living | 1175 | 28 | 0° | 2:3 | 48% |
| Study | Study + Living | 1100 | 28 | 0° | 2:3 | 48% |

## How each frame is composed
- **Verticals straight:** every composed view is saved in two-point perspective. Where the rule has a pitch, the target is lowered, the way a photographer corrects a downward-looking shot.
- **One-point (square-on):** the camera faces the subject wall square on, at up to the photo distance, with the subject on a third where the room allows.
- **Two-point (diagonal corner view):** the camera stands 22–58° off the wall normal, as far back as the room allows, with a clear foreground.
- **Choosing between them:**
  - Spaces with a one-point share of 60% or more are always square on.
  - Mixed spaces alternate by frame: F01 diagonal, F02 square on, F03 diagonal, and so on.
- **"From …" frames** (bed, entrance, desk, screen, upper landing) keep their camera spot. They are turned square on, or about 30° for a diagonal; if that faces a wall closer than 2 m, the original direction is kept.
- **Small rooms:** the lens widens below the photo median, down to 16 mm, so the frame still shows the wall coverage the photos show.

## Open points
- Weak frames worth a manual tweak in Rhino:
  - The very tight bathrooms (1.2–2 m deep).
  - Duplex: Staircase "From the upper landing" and the Terrace frames.
  - Balconies that look out to open sky.
- Space labels in the records were read from the photos, so a few may differ from the folder names in `Reference_Images` (Foyer and Study were split out of Passage and Living).
