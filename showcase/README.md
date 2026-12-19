# Afterlight breakdown reel

This folder renders `out/afterlight_breakdown.mp4`, a layered breakdown reel at 1920×1080, 30 fps and about 84.5 s long (v3 = v2 breakdown + walkthrough + flashlight). Frames are rendered offline from the three.js scene in the repo root. `out/` holds the v3 master (Git LFS, 112 MB), the v2 master, 720p previews of v3/v2/v1, contact sheets and the verification data; the v1 1080p master (169 MB) is not in the repo.

## Files
| File | Purpose |
|---|---|
| `layers.js` | Injected into the page after `Afterlight ready`. It patches the engine's RawShaderMaterials in place by adding `bd*` uniforms. It also exposes `window.bd` (`apply(state)`, camera, drips, `render`, `capture`). |
| `timeline.mjs` | Holds the layer list and per-frame state, time and camera. Edit the labels, order and durations here. |
| `render.mjs` | Drives Edge (or Chrome) through playwright-core and writes `frames/raw/f_%05d.png`. Use `--stills` to write one tuning still per layer to `frames/stills/`. |
| `encode.mjs` | Encodes the mp4 with drawtext labels, extracts `out/contact/*` and `out/contact_sheet.jpg`, and writes the F0 diff to `out/f0_diff.json`. |
| `explore.mjs` | Probe script. It prints section bounds and renders each section on its own in clay (`node explore.mjs each`). |

## Run
```
npx vite --port 8090 --strictPort        # in the repo root, separate terminal
cd showcase && npm install               # playwright-core only, no browser download
node render.mjs                          # ~8 min on RTX 4090
node encode.mjs                          # ~3 min
```
Environment overrides: `AFTERLIGHT_URL` (default `http://localhost:8090/?qa&hdr=0&quality=high`) and `AFTERLIGHT_CHANNEL` (default `msedge`).

## How the layers work
- **Geometry sections.** `src/main.js` has a small debug-only change. `buildStaticWorld`/`buildBatchGeometry` now record the source section of each vertex range in `geometry.userData.sourceSections`. `layers.js` turns that into a `bdSection` vertex attribute. The fragment shader discards pixels above `bdRevealY[section]`, which produces the rising build sweep. Scree is instanced and uses slot 22.
- **Clay.** `bdClay` mixes the surface output to a neutral grey. The grey is lit by a hemisphere light plus a key light (`bdKey`). SSAO from the engine's `ao` pass stays on, which gives the contact darkening. The sky is set to flat grey (`bdSkyClay`).
- **Look-dev terms.** These uniforms multiply or mix individual terms of the surface shader:
  - `bdSun`: sun term
  - `bdIndirect`: flat ambient mixed to the baked irradiance atlas and probes
  - `bdDetail`: geometric normal mixed to the detail normal
  - `bdSpec`: sun specular, IBL Fresnel and water Fresnel
  - `bdRefl`: environment and planar mirror weight
  - `bdContact`: contact-shadow decals
  - `bdDust`: dust mote alpha
- **Engine settings.** The engine's own settings are animated too: `gi`, `air`, `reflections`, `dust`, `halo` (bloom), `bodycam`, `grain`, `fringe`, `distort`, `sharpness` and `motion`.
- **Final state.** All `bd*` uniforms at 1 (`bdClay` at 0) give the untouched engine output.
- **Loop closure.** The breakdown runs in scene time T0−D…T0. Its last frame uses the same camera, settings and time as F0, and the same `pipeline.frame` (mod 1024). The final state is held for 4.5 s so TAA and auto exposure settle.

## v2
v2 uses `timeline2.mjs`, `render2.mjs` and `encode2.mjs`; the v1 scripts are kept for reference.
```
node render2.mjs --check 128     # stability numbers + AA reference stills
node render2.mjs --samples 128   # ~27 min -> frames/raw2
node encode2.mjs                 # master, 720p preview, contact sheet, f0_diff.json
```
- **Frames.** Every frame is an accumulated still (`bd.renderStill`). It uses 128 stratified jitters through the engine's stationary resolve. Averaging is tone-aware (the `bdK` compression) so that edges against bright windows keep their coverage.
- **Grain.** The film-grain phase is pinned (`bdTick`).
- **Offline quality.** `bd.offlineQuality()` renders the atmosphere/AO pass and the mirrors at full resolution.
- **Cut-outs.** Alpha cut-outs and broken-glass holes sample with a cubic B-spline.
- **Wipes.** Look-dev layers wipe left to right in a 2D canvas (`bd.compose`), with a #7FD4FF divider.

## v3 walkthrough (current deliverable, appended after the v2 "Final" hold)
```
node render3.mjs --preview 8     # 8-sample animatic -> frames/preview3
node render3.mjs --check 128     # static-pose shimmer -> out/stability_v3.json
node render3.mjs --samples 128   # ~16 min -> frames/raw3
node encode3.mjs                 # v2 frames 0..1785 + raw3 -> master, 720p preview, contact_sheet_walk.jpg, walk_check.json
```
- `timeline3.mjs` holds the synthetic inputs (W / analog stick, mouse deltas per frame). `bd.simulate` runs the engine's own `WalkMotion.integrate` at 1/120 s and records camera poses; `bd.renderMoving` accumulates N jittered samples with the camera interpolated over a 180° shutter.
- `bdAdapt` lets auto exposure adapt frame to frame (the still path otherwise snaps it). A torch drive gives the torch's wrist smoothing one real dt per output frame.
- Segment A walks from the spawn (== F0) into the drained pool and looks around; segment B starts in the foyer facing the dark infirmary, switches the torch on and walks in.

## Caveat
The layer breakdown depends on `geometry.userData.sourceSections`, written by `buildStaticWorld`/`buildBatchGeometry` in `src/main.js`. Keep it if you refactor that code.
