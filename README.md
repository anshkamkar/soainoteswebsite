# SOAI Notes Hub

An interactive 3D notes library for SOAI. Lecture notes, slide decks and question papers are discovered live from a public Google Drive folder and presented as a scroll-driven WebGL installation, with a full subject workspace and an in-browser PDF reader.

**Live folder:** [SOAI MATERIAL](https://drive.google.com/drive/folders/186fxyuGl_kNW9ogLg_B7_fXepHrVATSJ) — anything added to or renamed in this folder shows up on the site without a rebuild.

## Highlights

- **3D hero and scroll journey** — a procedural liquid-chrome star reacts to the pointer; scroll drives its chromatic expansion and a full-screen dispersion shader, then reveals the notebook library behind it.
- **Chrome spine and glass spiral** — the library is built around a real anatomical spine model (a downloaded GLB, finished in polished chrome) and smoked-glass notebooks arranged as one genuine 3D helical staircase. The whole formation rotates around the spine and rises as you scroll; each notebook slides forward and squares up as it reaches the focus slot, then settles back as the next one arrives. Scrolling up reverses the motion.
- **Notebook library** — every top-level subfolder of the Drive folder becomes a notebook panel. Clicking one pulls it toward the camera, expands it through a full-screen glass transition and lands on `/subjects/[slug]`.
- **Subject workspace** — categories built from the Drive folders, in-notebook search, and actions for Preview, Download and Open in Drive.
- **PDF reader** — pdf.js with page navigation, zoom, fullscreen, download, open in Drive and a Google Drive preview fallback. The file is streamed through a same-origin proxy with HTTP Range support, so large PDFs load page by page.
- **Global search** — press `/` or `⌘K` anywhere (or visit `/search`) to search subjects, codes, units and file names across the whole library.
- **No hardcoded content** — subjects, categories, file names and links all come from Drive at request time. New uploads appear automatically.
- **Resilient by design** — loading skeletons, error and empty states, a friendly 404, reduced-motion support and tuned quality on small or low-power devices.

## Stack

Next.js 16 (App Router, webpack build) · React 19 · TypeScript · three.js with @react-three/fiber and @react-three/drei · GSAP ScrollTrigger · pdf.js · Tailwind CSS v4 · lucide-react.

Fonts (Geist and Instrument Serif, both OFL) are self-hosted from `public/fonts`. The 3D spine model and studio HDRI are stored in `public/assets`; all other scene geometry (the hero star, dust, glass notebooks) is generated in code.

## 3D assets

All runtime files are served from this repository with root-relative `/assets/...` paths. Nothing is hotlinked or fetched from a third-party host in the browser.

| Asset | Local path | Source | Author | Licence | Format |
| --- | --- | --- | --- | --- | --- |
| Central spine | `public/assets/models/human-spine.glb` | [Grab3D — Human Spine](https://grab3d.com/models/anatomy/human-spine) | Grab3D | CC0 1.0 | GLB (light variant, 357,725 triangles) |
| Studio HDRI (desktop) | `public/assets/env/studio_small_09_2k.hdr` | [Poly Haven — Studio Small 09](https://polyhaven.com/a/studio_small_09) | Poly Haven | CC0 1.0 | Radiance HDR, 2K equirectangular |
| Studio HDRI (low-power) | `public/assets/env/studio_small_09_1k.hdr` | Same as above | Poly Haven | CC0 1.0 | Radiance HDR, 1K equirectangular |

**Spine preparation:** the downloaded GLB was welded and simplified from 357,725 to 160,972 triangles with meshoptimizer (`@gltf-transform/cli` and `@gltf-transform/functions`), then stripped of its textures and UVs so it can be re-materialled at runtime. Its proportions and orientation are unchanged; the browser loads the bundled local copy and assigns a `MeshPhysicalMaterial` (metalness 1, low roughness, HDRI environment). Grab3D describes the source as an AI-assisted base mesh (Meshy) that was cleaned up and checked in Blender, and dedicates it to the public domain. The original licence text is kept at `public/assets/models/human-spine-LICENSE.txt`.

**HDRI preparation:** both HDR files are the unmodified Poly Haven downloads. At runtime `Studio.tsx` adds a few soft violet and cool-blue glows to the lower hemisphere, filters the map with `PMREMGenerator`, and assigns it to `scene.environment`. Low-power devices load the 1K copy.

Full credit and licence notes are in [`public/assets/CREDITS.md`](public/assets/CREDITS.md).

## How the Drive sync works

`lib/drive.ts` reads the folder tree through the Google Drive API v3 when `GOOGLE_DRIVE_API_KEY` is set. Without a key it falls back to parsing the public folder listing, so the site works out of the box on a public folder. Responses are cached in memory.

`lib/library.ts` turns the folder tree into the library model:

| Drive layout | On the site |
| --- | --- |
| Top-level folder inside the root (e.g. `NOTES/SEM1/DS`) | Subject, with code and slug derived from its name |
| Subfolder inside a subject (e.g. `NOTES`, `QPs`) | Category chips in the subject workspace |
| File name (`UNIT 3 DSAI`, `MIDSEM`, `UNIT I PPT`) | Parsed for paper type and unit, used by search and labels |
| PDF | Previewable in the reader; other files link to Drive |

Each subject gets a deterministic slug and an index number. Files placed outside any subject folder are listed under "Unfiled" at the end of the library.

## Getting started

Requires Node.js 22.13 or newer.

```bash
npm install        # also copies the pdf.js worker into public/
cp .env.example .env.local   # optional: add GOOGLE_DRIVE_API_KEY
npm run dev        # http://localhost:3000
```

Production build:

```bash
npm run build
npm start
```

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `GOOGLE_DRIVE_API_KEY` | No | Server-side Drive API key. Without it, the public folder listing is parsed instead. |
| `GOOGLE_DRIVE_FOLDER_ID` | No | Index a different folder. Defaults to the SOAI MATERIAL folder. |

The key is only read on the server and never reaches the browser. To create one, enable the Google Drive API in Google Cloud Console, make an API key and restrict it to that API. The folder must be shared as "Anyone with the link can view".

No environment variable is needed for the 3D assets: they are static files in `public/assets` and come with the repository.

## Routes

| Route | Description |
| --- | --- |
| `/` | 3D hero, scroll journey and notebook library |
| `/subjects/[slug]` | Subject workspace. `?file=<id>` deep-links to a resource and opens the reader |
| `/search` | Full search results page (the overlay on `/` uses the same API) |
| `/about` | How the library works and how to add files |
| `/api/search?q=` | Ranked search over subjects and resources |
| `/api/files/[id]` | Same-origin PDF proxy (Range aware). Only IDs present in the indexed folder are served |

Pages revalidate every 5 minutes, so Drive changes appear without a redeploy.

## Project structure

```
app/                 routes, API handlers, global styles
components/
  experience/        three.js scene: chrome star, chromatic portal shader, chrome spine loader, helical glass notebooks, HDRI studio lighting, layout math
  home/              HomeClient — scroll timeline, overlays, library index
  subject/           SubjectWorkspace and DocumentViewer (pdf.js)
  Nav, SearchPanel, NotebookTransition, SiteFooter
lib/                 drive.ts (Drive access), library.ts (model and search), journey (scroll keyframes)
public/assets/       downloaded spine GLB, studio HDRIs and CREDITS.md
public/fonts/        self-hosted Geist and Instrument Serif
public/pdf.worker.min.mjs  copied by scripts/copy-pdf-worker.mjs
scripts/             copy-pdf-worker.mjs and patch-next-workers.mjs (run on postinstall and prebuild)
```

## Motion and performance notes

- One fixed WebGL canvas renders the whole journey. `lib/journey.ts` holds the scroll keyframes, `components/experience/layout.ts` holds the responsive composition math, and GSAP ScrollTrigger feeds page progress to the scene and the DOM overlays.
- **Hero and transition:** `geometry.ts` builds the twisted, fluted star surface with a metalness-1 physical material (`ChromeStar.tsx`). `ChromaticPortal.tsx` is a full-screen shader that samples the same liquid field at three radial scales for R, G and B, then opens a star-shaped aperture to reveal the library.
- **Spine:** `SpineSculpture.tsx` loads `/assets/models/human-spine.glb`, centres it, normalises its height and applies the chrome material. It renders from the local file, so no texture network requests are needed. The old procedural spine code has been removed.
- **Helix:** `LibraryScene.tsx` places notebook `i` at angle `i × 2π/n` and a matching height on one helix. Scroll advances the helix rotation linearly by one full turn over the library phase, so every notebook reaches the camera-facing focus slot once and scroll reversal is exact. The spine sits inside the same rotating, rising group. Focus weight is a continuous function of the panel's angle: near the front it adds radius toward the camera, a small rightward shift, extra scale, and turns the panel to face the viewer. No card is independently repositioned, so the staircase never collapses.
- **Notebooks:** each is an extruded glass slab with a thin polished rim, a subtle transmission glass material (`MeshPhysicalMaterial`), a flowing inner smoke shader, and a 1536 × 960 canvas texture for its number, code, subject name, resource count and Open indicator. Anisotropic filtering keeps the text sharp when the panel scales up. Lettering and smoke fade on the far side of the helix so background titles never ghost through the focus panel.
- **Studio:** `Studio.tsx` loads the bundled HDR, adds controlled violet/blue accented glows and filters it with PMREM. The background is an almost black, deep-violet shader centred behind the spine.
- **Quality:** the renderer uses a device pixel ratio up to 2 on capable machines (1.25 on low-power devices), ACES filmic tone mapping, antialiasing, anisotropic text textures, and high-resolution geometry. Low-power devices get the 1K HDRI, fewer dust particles and lighter star geometry. Geometry, canvas textures, materials and PMREM targets are disposed on unmount.
- **Reduced motion:** `prefers-reduced-motion` removes idle drift and bob and shortens page transitions; scroll-driven placement still works.
- The scroll spacer gives way to plain links under the canvas, so the library stays usable with a keyboard. Cards are focusable, the search overlay traps focus and closes on `Esc`, and the reader supports arrow keys, `+`/`-` and `Esc`.

## Deploying to Vercel

1. Import the repository in Vercel. The framework is detected automatically; no build settings need to change. The spine GLB, HDRIs and fonts are committed under `public/` and are deployed as static assets with the app.
2. Optionally add `GOOGLE_DRIVE_API_KEY` under Project → Settings → Environment Variables. Without it the site still works through the public-folder fallback.
3. Deploy. PDFs are streamed on demand at runtime through `/api/files/[id]`, so no extra storage or CORS configuration is needed.

The Drive folder must stay visible to "Anyone with the link". If it is made private, either share it again or add a key and share the folder with the service that owns it.

## Freebuff Sites (Cloudflare Workers)

The build script uses `next build --webpack` on purpose. The OpenNext adapter used by Freebuff Sites cannot bundle the Turbopack client-reference manifests that Next 16.5 emits, and its bundled server hits a dynamic `require()` in Next's `getMiddlewareConfig()` that Workers do not support. `scripts/patch-next-workers.mjs` runs on `postinstall` and `prebuild` and removes that `require` (the app has no Node middleware).

- `freebuff.open-next.config.ts` and `freebuff.wrangler.jsonc` are generated by Freebuff Sites. Keep them in the repo.
- To publish, run the Next.js prepare step from the Sites tools, then deploy the manifest in `freebuff-sites-build/`.
- Local check with the Workers runtime: `npx wrangler dev --config freebuff.wrangler.jsonc --port 8788` (the `freebuff.wrangler.jsonc` file is ready to use; it warns about missing Durable Object bindings, which is expected).
- Pages revalidate through the R2 incremental cache binding that Sites attaches (`NEXT_INC_CACHE_R2_BUCKET`).

## Credits

- Spine model: [Grab3D — Human Spine](https://grab3d.com/models/anatomy/human-spine), CC0 1.0 (see `public/assets/CREDITS.md` for changes).
- Studio HDRI: [Poly Haven — Studio Small 09](https://polyhaven.com/a/studio_small_09), CC0 1.0.
- Fonts: [Geist](https://vercel.com/font) and [Instrument Serif](https://github.com/Instrument/instrument-serif) (SIL Open Font License).
- PDF rendering: [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0).
- 3D: [three.js](https://threejs.org/), [React Three Fiber](https://r3f.docs.pmnd.rs/), [drei](https://drei.docs.pmnd.rs/).
- Scroll motion: [GSAP](https://gsap.com/).
