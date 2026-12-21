# Flyby handover

Everything a new session (or person) needs to pick up the work. Written at
the end of the first build session, December 2026.

## What Flyby is

A tool that turns someone's flight history into a cinematic, shareable video:
a 3D globe, routes drawing themselves flight by flight, a camera that follows
each journey, running totals and a closing summary ("2.1× around the Earth").

Input is Flighty's CSV export or any simple spreadsheet (see
`docs/csv-format.md`). The long-term plan is a web app and then phone apps,
see `docs/roadmap.md`.

Repo: https://github.com/rohanbaba/flyby (public, MIT).

## Owner preferences

- **Looks come first.** It has to look beautiful and cinematic. Offer options
  (styles, markers, what to show) rather than one fixed design.
- **Never credit Claude** in commits or PRs (no co-author lines, no footers).
- **No em dashes** anywhere.
- **Privacy:** flight data never leaves the device or enters the repo.
- Dates were judged unimportant, so they are off by default (but available).
- Wants it usable on Android, iOS and desktop, ideally from the website.
- Logo: the first six concepts were rejected. A neutral prompt to generate
  new ideas with another tool is at the end of this file.

## Current state (what works)

### Command line renderer (`src/render/cli.mjs`)
- Reads a CSV, filters by `--year`, `--from`/`--to` or `--trip`.
- Looks: `neon` (dotted globe, cyan), `aurum` (dotted, gold), `earth`
  (NASA Blue Marble + city lights at night, procedural clouds).
- Markers: `plane` (default), `dot`, `rocket`, `paper`, `bird`, `hero`.
- Sizes: `wide`, `reel`, `feed`, `square`, any ratio, or `--size WxH`.
- What to show: `--show` / `--hide` items, `--names city|airport|code`,
  `--units km|mi`. Items: brand, title, counter, codes, date, distance,
  airline, flightNumber, progress, labels, stats, summary.
- `--stills 5,20,60` renders PNG frames for quick visual checks.
- Speed on the cloud machine (no GPU, software WebGL): about 4 frames/s at
  1080p, so a 75 s video takes about 10 minutes.

### Web app (`web/`, built into `site/`)
- Load a CSV or sample flights, choose year/trip/dates, title, look, marker,
  size, quality, max length and every show/hide option. Live preview with
  play and scrub.
- "Create video" records an H.264 MP4 on the device with WebCodecs and
  mp4-muxer, then offers Download and (on phones) Share. Tested in headless
  Chromium: a 37 s 720p video took about 2 minutes without a GPU.
- Deployed by `.github/workflows/pages.yml` on every push to `main`.
  **GitHub Pages must be switched on once by the owner:** repo Settings,
  Pages, Source: GitHub Actions. Then re-run the workflow. The site will be at
  https://rohanbaba.github.io/flyby/

## How it works

- `src/ingest/`: CSV parsing (`csv.js`) and flight cleanup, filtering and
  totals (`flights.js`). Column names are matched loosely (see `ALIASES`).
- `src/scenes/` (runs in a browser, three.js):
  - `main.js`: builds the scene; `renderAt(t)` draws any moment. Every frame
    is a pure function of time, so renders are repeatable.
  - `timeline.js`: when each flight happens on screen.
  - `globe.js`: dotted globe and realistic Earth (custom shaders).
  - `hud.js`: all text, drawn on a 2D canvas so the browser can record it.
  - `markers.js`: plane and friends as SVG paths, laid flat along the route,
    drawn after the bloom pass so they stay crisp.
  - `looks.js`, `options.js`, `formats.js`: presets and settings.
- `src/render/cli.mjs`: serves the scene, drives headless Chromium with
  Playwright, screenshots each frame and pipes it to ffmpeg.
- `scripts/`: builds `data/generated/airports.json` (OurAirports, with
  friendly city names from `city-overrides.json`), `land-dots.json`
  (Natural Earth) and the web app.

## Setting up on the Mac (to render on its GPU)

```bash
cd ~/Software                      # or wherever the flyby folder should live
git clone https://github.com/rohanbaba/flyby.git
cd flyby
npm install
npx playwright install chromium
brew install ffmpeg                # if not installed
npm run render -- --input data/sample/sample-flights.csv --stills 5,30
npm run render -- --input data/sample/sample-flights.csv
```

On macOS the renderer launches Chromium with `--use-angle=metal` so WebGL
uses the GPU. **This is untested.** First job on the Mac: time a render and
compare with about 4 frames/s here. If it is not faster, try launching with
`headless: false` or the full Chromium channel in `cli.mjs`, since some
headless builds fall back to software rendering. The web app on the Mac uses
the GPU through the browser in any case.

Put the real Flighty export in `data/private/` (git-ignored) and render with
`--input data/private/<file>.csv`.

## Next steps (in rough priority order)

1. **Real data.** Test with the owner's Flighty CSV. The Flighty column names
   are a best guess; adjust `ALIASES` in `src/ingest/flights.js` if needed.
   Check canceled and diverted flights.
2. **Pages live.** Confirm https://rohanbaba.github.io/flyby/ works on an
   iPhone and an Android phone, including Create video and Share. Add a
   MediaRecorder fallback if a browser lacks VideoEncoder.
3. **Visual polish** (seen in the first video):
   - On short hops, older routes glow nearly as bright as the current one;
     dim old routes more when the camera is close.
   - During long camera moves the active route can briefly leave the frame.
   - In 4:5 the flight card slightly overlaps the globe.
   - Long-haul arcs can loop high off the top of the frame.
   - Procedural clouds are soft; could use more detail.
4. **Trips as chapters:** group multi-leg journeys (short layovers) into one
   card and one camera move.
5. **Music** and sound design (needs licensed or generated audio).
6. **More customization:** colors, fonts, speed, intro/outro text, name and
   photo on the closing card.
7. **Logo** (see prompt below), then app icon and social preview image.
8. **Phone apps** later: wrap the web app, add a share target so a Flighty
   export can be sent straight to Flyby.

## Logo prompt (no design direction on purpose)

```
I'm building an app called Flyby. It takes a person's personal flight
history (exported from flight-tracking apps like Flighty, or from a simple
spreadsheet), lets them choose the trips or time period they care about,
and turns those flights into a short, cinematic, shareable video of their
travels. It starts as an open-source tool and will grow into a consumer app
for people who love to travel and want to relive and share their journeys.

Please design a logo and app icon for Flyby. Think about what the product
is, who it's for and how it should feel, then come up with your own
concept. It should work as an app icon at small sizes and as a full logo
with the name. Show me a few distinct directions and explain the thinking
behind each.
```
