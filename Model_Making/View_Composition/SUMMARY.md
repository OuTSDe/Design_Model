# View composition – summary of the 225 reference photos (Style_Data)

Read 27 Nov 2026 from `Design_Model/Style_Data/<Style>/image_NNN/` (same photos as `sd-NNN`). One record per photo in `<Space>/sd-NNN.json`; sd-001, sd-027 and sd-161 are the original hand-made records and were left unchanged.

Values are medians of **room** views (vignettes and details excluded where a space has at least 3 room views).

| Space | Photos (room / vignette) | Lens mm (range) | Camera height mm (range) | Pitch ° | Horizon y | One-point share | Verticals straight | Most common aspect | Main composition |
|---|---|---|---|---|---|---|---|---|---|
| Living | 98 (65 / 32) | 28 (20–40) | 1100 (850–1800) | 0 | 0.55 | 46% | 98% | 2:3 (33), 4:5 (21) | diagonal, centred symmetry |
| Kitchen | 29 (26 / 3) | 24 (24–35) | 1250 (1050–1450) | 0 | 0.50 | 42% | 100% | 2:3 (11), 9:16 (6) | leading lines, diagonal |
| Dining | 22 (17 / 5) | 28 (24–35) | 1200 (1150–1500) | 0 | 0.50 | 47% | 94% | 2:3 (8), 3:4 (7) | diagonal, frame within frame |
| Master bedroom | 18 (13 / 5) | 24 (20–28) | 1250 (1100–1500) | -3 | 0.48 | 38% | 100% | 2:3 (7), 3:4 (4) | diagonal, leading lines |
| Powder room | 17 (16 / 1) | 26 (20–35) | 1375 (1200–1500) | -4 | 0.42 | 88% | 100% | 4:5 (6), 2:3 (4) | centred, centred symmetry |
| Passage | 16 (13 / 3) | 24 (20–28) | 1300 (1250–1400) | 0 | 0.50 | 92% | 100% | 4:5 (4), 3:4 (4) | leading lines, centred |
| Foyer | 11 (6 / 5) | 24 (24–35) | 1275 (1250–1450) | -1.5 | 0.47 | 83% | 100% | 4:5 (3), 2:3 (3) | leading lines, centred |
| Master bathroom | 4 (4 / 0) | 26 (24–28) | 1350 (1300–1400) | 0 | 0.46 | 100% | 100% | 3:4 (1), 4:5 (1) | frame within frame, centred |
| Bedroom 2 | 4 (3 / 1) | 24 (24–28) | 1250 (1150–1400) | -3 | 0.50 | 33% | 100% | 9:16 (2), 2:3 (2) | diagonal, leading lines |
| Balcony | 4 (4 / 0) | 22 (20–28) | 1425 (1300–1450) | -4.5 | 0.43 | 50% | 100% | 1:1 (1), 9:16 (1) | diagonal, leading lines |
| Study | 2 (0 / 2) | 34 (28–40) | 1125 (1100–1150) | 0 | 0.55 | 50% | 100% | 3:4 (1), 9:16 (1) | centred symmetry, diagonal |

## What this means for the typology cameras
- **Room frames are wide, not editorial:** the median room view is 24–28 mm. The 35–50 mm "editorial" look is only used for vignettes (median vignette lens 35 mm, height 1050 mm in Living).
- **Camera height:** 1.1 m (living) to 1.25–1.4 m (kitchen, bedrooms, bathrooms, passages). This is lower than a standing eye but higher than the 0.9–1.05 m of the first three records.
- **Verticals are kept straight** in about 95% of room views. Where the camera looks slightly down (bedrooms, bathrooms, balconies: −3° to −5°), the verticals are corrected; in Rhino that is Two-Point Perspective with the target slightly lower.
- **Two families of view:**
  - Square-on, on axis (one-point): passages, foyers, bathrooms and powder rooms (83–100%).
  - A mix of square-on and diagonal corner views (two-point) in living, dining, kitchen and bedrooms (about 40–47% one-point).
- **Portrait 2:3 is the default;** 4:5 for powder rooms, passages and foyers.

Applied to the Rhino typology frames by `Rhino_Modeling/scripts/accord_compose.py` (composed set `<frame>_VC`). See `APPLIED_TO_TYPOLOGIES.md`.
