# SOAI Notes Hub

An interactive 3D notes library for SOAI. Lecture notes, slide decks and question papers are discovered live from a public Google Drive folder and presented as a scroll-driven WebGL experience, with a full subject workspace and an in-browser PDF reader.

**Live folder:** [SOAI MATERIAL](https://drive.google.com/drive/folders/186fxyuGl_kNW9ogLg_B7_fXepHrVATSJ) — anything added to or renamed in this folder shows up on the site without a rebuild.

## Highlights

- **3D hero and scroll journey** — a procedural liquid-chrome star reacts to the pointer, then the scroll drives a rainbow chrome transition into a chrome spine, where smoked-glass notebook cards spiral into place.
- **Notebook library** — every top-level subfolder of the Drive folder becomes a notebook card. Clicking a card expands it into a full-screen glass transition that lands on `/subjects/[slug]`.
- **Subject workspace** — categories built from the Drive folders, in-notebook search, and actions for Preview, Download and Open in Drive.
- **PDF reader** — pdf.js with page navigation, zoom, fullscreen, download, open in Drive and a Google Drive preview fallback. The file is streamed through a same-origin proxy with HTTP Range support, so large PDFs load page by page.
- **Global search** — press `/` or `⌘K` anywhere (or visit `/search`) to search subjects, codes, units and file names across the whole library.
- **No hardcoded content** — subjects, categories, file names and links all come from Drive at request time. New uploads appear automatically.
- **Resilient by design** — loading skeletons, error and empty states, a friendly 404, reduced-motion support and tuned quality on small or low-power devices.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · three.js with @react-three/fiber and @react-three/drei · GSAP ScrollTrigger · pdf.js · Tailwind CSS v4 · lucide-react.

Fonts (Geist and Instrument Serif, both OFL) are self-hosted from `public/fonts`. All 3D geometry, lighting and materials are procedural — there are no model, texture or HDR files.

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
  experience/        three.js scene: star geometry, spine, glass cards, layout math
  home/              HomeClient — scroll timeline, overlays, library index
  subject/           SubjectWorkspace and DocumentViewer (pdf.js)
  Nav, SearchPanel, NotebookTransition, SiteFooter
lib/                 drive.ts (Drive access), library.ts (model and search), journey (scroll keyframes)
public/              self-hosted fonts and the pdf.js worker
scripts/             copy-pdf-worker.mjs and patch-next-workers.mjs (run on postinstall and prebuild)
```

## Motion and performance notes

- The scroll timeline in `components/home/HomeClient.tsx` is pinned to page progress; `lib/journey.ts` holds the keyframes, and `components/experience/layout.ts` holds the responsive composition math.
- The renderer caps pixel ratio, drops to a lighter star mesh on small screens, pauses when the canvas is off-screen and disposes geometry and materials on unmount.
- `prefers-reduced-motion` removes idle motion and shortens transitions.
- The scroll spacer gives way to plain links under the canvas, so the library stays usable with a keyboard. Cards are focusable, the search overlay traps focus and closes on `Esc`, and the reader supports arrow keys, `+`/`-` and `Esc`.

## Deploying to Vercel

1. Import the repository in Vercel. The framework is detected automatically; no build settings need to change.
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

- Fonts: [Geist](https://vercel.com/font) and [Instrument Serif](https://github.com/Instrument/instrument-serif) (SIL Open Font License).
- PDF rendering: [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0).
- 3D: [three.js](https://threejs.org/), [React Three Fiber](https://r3f.docs.pmnd.rs/), [drei](https://drei.docs.pmnd.rs/).
- Scroll motion: [GSAP](https://gsap.com/).
