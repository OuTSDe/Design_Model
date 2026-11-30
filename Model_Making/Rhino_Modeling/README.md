# Accord – typology Rhino models (Yamuna Sky City)

Built 27 Nov 2026 from `CAD_File/Yamuna Sky City Project Files.dwg` and `List_Of_Space/Typology_Rooms_and_Frames.md`.

## Models (this folder)
| File | Flat used from the CAD | Frames |
|---|---|---|
| `Accord_2BHK.3dm` | Typical floor 6–32, flat F3 (2 BHK, 1560 sft) | 16 |
| `Accord_3BHK.3dm` | Typical floor 6–32, flat F4 (3 BHK, 2363 sft) | 20 |
| `Accord_4BHK.3dm` | Typical floor 45–50, flat F1 (4 BHK Sky Residence, 8297 sft) | 30 |
| `Accord_5BHK_Duplex.3dm` | Duplex 43rd (lower, z=0) + 44th (upper, z=3000), flat F3 | 38 |

Units mm. Floor-to-floor 3000, slab 150, clear height 2850, door/window head 2100, window sill 900, railing 1050.
Each flat is rotated so its long side runs along X and centred on the origin.

Layers per typology: Walls · Lintels & sills · Glass · Railing · Low walls · Floor slab · Floor by room (one 2 mm floor surface per room, named "Floor - <room>", for material assignment) · Ceiling · Stair (placeholder, duplex only) · Cameras (hidden) · Room labels (hidden).

Every render frame is a **Named View** (`Typology_Room_F01_View`). Open the Named Views panel and double-click to jump to a camera. Hide the Ceiling layer for top-down or cut-away views.

## Views (`../Typology_View`)
`Typology_View/<typology>/<NN_Room>/<frame>.png`: one 1920×1080 Arctic-mode capture per frame. `00_Overview` holds a cut-away axonometric and a plan. `<typology>_frames.json` lists every frame with its camera, target, lens, source CAD room and any notes.

## Proxies (not drawn in the CAD, placed by rule and flagged in the JSON `notes`)
- **Pooja:** the wall nearest the dining zone.
- **Utility:** the washing-machine (WM) spot, or the laundry in 4 BHK.
- **Passage:** the circulation outside the bedroom doors.
- **Powder room, and extra bathrooms where there is no attached toilet:** these reuse the common or servant toilets.
- **4 BHK Study:** uses the mini theatre / den.
- **Duplex Terrace:** uses the double-height balcony.
- **Duplex stair:** a straight placeholder flight in the stair void.

## Re-running
The scripts are in `scripts/`. Use Rhino 8 with Python 3 and `# r: shapely`.
- `accord_model.py` reads the DWG linework: wall line-pairs, hatches, door swings, sliding-door blocks, windows and rails. From these it builds the rooms and isolates one flat by flood-fill from a seed point.
- `accord_frames.py` parses the room/frame list and plans the cameras, scoring each one by ray-casting across the lens field of view.
- `accord_build.py` and `run_typology.py` build the 3D geometry, the Named Views and the captures, and save the `.3dm` files.
- `_work/` holds debug captures only and can be deleted.

## Doors, windows and sliding units (added 27 Nov 2026)
`scripts/accord_openings.py` (called from `run_typology.run`) adds joinery to every model. It uses the CAD door swings and the window and sliding-door strips. Walls, sills and lintels are unchanged.

| Layer | What it holds |
|---|---|
| Doors - frames | 40 mm wooden frames (jambs and head) in each door opening up to 2100 mm. |
| Doors - leaves | 40 mm leaves with levers, open 90° on the hinge and swing side drawn in the CAD. |
| Doors - leaves (closed) | The same leaves shut. Hidden; swap layers for closed-door renders. |
| Windows - frames | Bathroom and utility top-hung ventilators (windows up to 700 mm) and fixed glazing. |
| Sliding - frames | Two-track aluminium sliding windows (900–2400 mm, 2–3 panels, 900–2100 mm high) and balcony sliding doors (2–4 panels, full height, heavy bottom rail). |
| Glass | 6 mm glass of the joinery above. |
| Glass (plain, before joinery) | The earlier single panes, kept but hidden. |

Counts:

| Typology | Hinged doors | Sliding windows | Sliding doors | Ventilators | Fixed glazing |
|---|---|---|---|---|---|
| 2 BHK | 7 | 0 | 3 | 3 | 0 |
| 3 BHK | 7 | 2 | 4 | 4 | 0 |
| 4 BHK | 18 (19 leaves) | 5 | 10 | 5 | 2 |
| 5 BHK duplex | 30 (both floors) | 8 | 8 | 5 | 4 |

Openings with no door swing in the CAD stay open as archways (for example 3 of the 3 BHK's 600–680 mm openings).

All frame images, `<frame>` and `<frame>_VC`, were retaken with the joinery in place.
