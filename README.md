# Flyby

Turn your flight history into a cinematic video of your travels.

Flyby reads your flight log (Flighty's CSV export, or a simple spreadsheet),
lets you pick a year, a date range or a trip, and renders a video: a 3D globe,
glowing routes drawing themselves flight by flight, a camera that follows each
journey, and a closing summary of how far you went.

## Try it in your browser

**https://rohanbaba.github.io/flyby/** works on desktop, Android and iPhone.
Load your CSV, pick your flights and a style, preview it live, then tap
*Create video*. The video is made on your device; your data is never uploaded.

## Looks

| Look    | Style                                                         |
|---------|---------------------------------------------------------------|
| `neon`  | Dark globe drawn in glowing dots, cyan routes (default)       |
| `aurum` | The dotted globe in warm gold and amber                       |
| `earth` | Realistic Earth: NASA imagery, city lights at night, clouds   |

Pick what flies along each route with `--marker`: `plane` (default), `dot`,
`rocket`, `paper` (paper plane), `bird` or `hero` (a caped flying hero).

Choose what appears on screen with `--show` and `--hide` (brand, title,
counter, codes, date, distance, airline, flightNumber, progress, labels,
stats, summary), `--names city|airport|code` and `--units km|mi`. For example
`--show date --hide airline --names code`.

## Command line quick start

Needs Node.js 20+ and ffmpeg.

```bash
npm install
npx playwright install chromium     # one time, for the headless browser

# Render the sample data
npm run render -- --input data/sample/sample-flights.csv

# Your own flights for 2026, realistic Earth, vertical for stories
npm run render -- --input data/private/flighty.csv --year 2026 --look earth --format reel
```

Sizes: `--format wide` (16:9, default), `reel` (9:16 for Reels, Stories,
TikTok, Shorts), `feed` (4:5 Instagram feed), `square` (1:1), any ratio such
as `21:9`, or an exact size with `--size 1080x1920`.

Videos are written to `output/`. Run `npm run render -- --help` for every option.

To check the look quickly without rendering a whole video, render a few frames:

```bash
npm run render -- --input data/sample/sample-flights.csv --stills 5,20,60
```

## Your data

1. In the Flighty app, open Settings and export your flights as CSV.
2. Save the file to `data/private/` (this folder is git-ignored, so your
   travel history never ends up in the repo).
3. Render with `--input data/private/<your file>.csv`.

Not using Flighty? Any spreadsheet works. See [docs/csv-format.md](docs/csv-format.md).

See [docs/roadmap.md](docs/roadmap.md) for what's next, including a
browser version that works on Android and iOS.

## Project layout

```
data/
  private/     your real exports (git-ignored)
  sample/      fake sample data
  generated/   airport coordinates and land map (rebuild: npm run build:data)
src/
  ingest/      reading and cleaning flight logs
  scenes/      the 3D globe, routes, camera and on-screen text (runs in a browser)
  render/      command line tool: drives a headless browser and encodes the video
assets/        Earth imagery and brand files
docs/          notes
scripts/       data build scripts
output/        rendered videos (git-ignored)
```

## How it works

The scene is built with three.js and runs in a headless Chromium. Every frame
is a pure function of time, so the renderer steps through the video frame by
frame, screenshots each one and pipes it to ffmpeg. Renders are exactly
repeatable, and the same scene can later power a live, interactive preview.

## Credits

- Earth imagery: NASA Blue Marble and Black Marble (public domain).
- Airport data: [OurAirports](https://ourairports.com/data/) (public domain).
- Coastlines: [Natural Earth](https://www.naturalearthdata.com/) via world-atlas (public domain).
- Fonts: Inter and Space Grotesk (SIL Open Font License).

## License

MIT
