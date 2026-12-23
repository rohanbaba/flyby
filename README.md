# Flyby

Turn your flight history into a cinematic video of your travels.

Flyby reads your flight log (Flighty's CSV export, or a simple spreadsheet),
lets you pick a year, a date range or a trip, and renders a video: a 3D globe,
glowing routes drawing themselves flight by flight, a camera that follows each
journey, and a closing summary of how far you went.

## Try it in your browser

**https://rohanbaba.github.io/flyby/** works on desktop, Android and iPhone.
Type in your flights (or import a CSV), pick a style, preview it live, then tap
*Create video*. The video is made on your device; your data is never uploaded.

Adding flights by hand is quick: type a city or airport code, and the next
flight starts where the last one landed. Dates are optional: drag flights up
and down until they are in the order you flew. Your flights are saved
on your device only (see the [privacy policy](https://rohanbaba.github.io/flyby/privacy.html)),
and the Size tab has smaller video files for sharing.

## Looks

| Look | Kind | What you see |
|---|---|---|
| `earth` | Satellite | Day & night: sunlit side, city lights, clouds |
| `clear` | Satellite | Day & night, no clouds: sunlit side and city lights, clear sky |
| `daylight` | Satellite | Daylight: sun everywhere, with clouds |
| `sunny` | Satellite | Daylight, no clouds: sun everywhere, clear sky |
| `night` | Satellite | City lights: the whole earth at night |
| `terrain` | Terrain | Terrain: atlas colors with mountains |
| `relief` | Terrain | Relief: mountains carved in stone |
| `neon` | Digital | Dots: land as glowing dots |
| `outline` | Digital | Outline: coasts and borders in light |
| `hologram` | Digital | Hologram: see-through globe with scan lines |
| `hex` | Digital | Hex tiles: land built from hexagons |
| `blueprint` | Digital | Blueprint: technical drawing with a grid |
| `map` | Digital | Country map: every country in its own color |

Every look comes with its own colors. To change them, pick a preset with
`--color`: `cyan`, `gold`, `aurora`, `sunset`, `mono`, `blue`, `violet`,
`crimson` or `lime`. Change single colors with `--custom`, alone or on top of a
preset, for example `--custom route=ff0055,plane=ffffff`. The parts are `route`,
`routeEnd`, `plane`, `text`, `land`, `sea`, `glow` and `background`. Satellite
and terrain pictures keep their real land and sea.

Every look comes in two themes: `--theme dark` (default) or `--theme light`.

Pick what flies along each route with `--marker`: `plane` (default), `dot`,
`rocket`, `paper` (paper plane), `bird` or `hero` (a caped flying hero).

Set the motion with `--speed` (`0.5` is half as fast, `2` twice as fast) and
`--camera`: `route` (default) frames each route, then the plane flies it;
`follow` travels with the plane, with no pause between flights.

Choose what appears on screen with `--show` and `--hide` (brand, title,
counter, codes, date, distance, airline, flightNumber, progress, labels,
stats, summary, safeArea), `--names city|airport|code`, `--units km|mi`,
`--airline name|code` (IndiGo 6E5099 or 6E5099) and `--brand logo|text` (the
Flyby logo or the name in letters). For example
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
as `21:9`, or an exact size with `--size 1080x1920`. Reels keep their text
clear of Instagram's own buttons; use `--hide safeArea` to use the full height.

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

See [docs/roadmap.md](docs/roadmap.md) for what's next.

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
web/           the interface, for the website and the phone apps
test/          automatic tests
assets/        Earth imagery and brand files
docs/          how it is built, the file format, the roadmap
scripts/       data build scripts
output/        rendered videos (git-ignored)
```

## How it works

The scene is built with three.js and runs in a headless Chromium. Every frame
is a pure function of time, so the renderer steps through the video frame by
frame, screenshots each one and pipes it to ffmpeg. Renders are exactly
repeatable. The website and the phone apps play the same scene live and record
it with the device's own video encoder.

More in [docs/architecture.md](docs/architecture.md).

## Tests

```bash
npm test             # the rules, in about a second
npm run test:app     # uses the app in Chrome's and Safari's engines
```

## Credits

- Earth imagery: NASA Blue Marble and Black Marble (public domain).
- Airport data: [OurAirports](https://ourairports.com/data/) (public domain).
- Terrain and relief imagery: [Natural Earth](https://www.naturalearthdata.com/) (public domain).
- Coastlines and countries: [Natural Earth](https://www.naturalearthdata.com/) via world-atlas (public domain).
- Fonts: Inter and Space Grotesk (SIL Open Font License).

## License

MIT
