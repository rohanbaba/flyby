<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/flyby-logo-dark.svg">
  <img src="assets/brand/flyby-logo-light.svg" alt="Flyby" width="220">
</picture>

### See everywhere you've flown.

Flyby turns your flight history into a video on a 3D globe.

**[Make yours in the browser](https://rohanbaba.github.io/flyby/)**
&nbsp;·&nbsp; [Looks](#thirteen-looks)
&nbsp;·&nbsp; [Command line](docs/command-line.md)
&nbsp;·&nbsp; [How it works](#how-it-works)

[![tests](https://github.com/rohanbaba/flyby/actions/workflows/tests.yml/badge.svg)](https://github.com/rohanbaba/flyby/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

<img src="docs/images/film.webp" alt="A Flyby video: a plane draws a glowing route from Mumbai to Dubai and on to London over a turning Earth" width="840">

</div>

## Why Flyby

- **Made on your device.** No account, no server, no tracking. Your flights
  are never uploaded. [Privacy policy](https://rohanbaba.github.io/flyby/privacy.html)
- **Ready to post.** Reels and Stories, feed posts, squares and YouTube. In
  Reels, the words stay clear of Instagram's own buttons.
- **Fast to fill.** Type a city, and the next flight starts where the last one
  landed. Or import your [Flighty](https://flighty.com) export or any
  [spreadsheet](docs/csv-format.md). Dates are optional.
- **Yours to direct.** Thirteen looks, your own colors, the speed, the camera,
  and every word on screen can be changed or hidden.
- **Free and open source.**

## How to make one

1. Open **[rohanbaba.github.io/flyby](https://rohanbaba.github.io/flyby/)** on a phone or a computer.
2. Add your flights.
3. Pick a look and watch it change live.
4. Tap **Create my Reel**, then save or share it.

<div align="center">
<img src="docs/images/app.webp" alt="Four screens of Flyby on a phone: the welcome screen, adding flights, choosing a look, and a ring of light closing around the video while it is made" width="840">
</div>

The iPhone and Android apps are being tested and are not in the stores yet.
Their code is in the [`app` branch](https://github.com/rohanbaba/flyby/tree/app).

## Thirteen looks

Real satellite imagery, painted terrain, or a globe drawn in light. Each one
comes in dark and light, with its own colors or yours.

<div align="center">
<img src="docs/images/looks.webp" alt="The same flight in all thirteen looks: five satellite, two terrain and six digital" width="840">
</div>

## Command line

Renders the same film on your computer, at any size. Needs
[Node.js](https://nodejs.org) 20 or newer and [ffmpeg](https://ffmpeg.org).

```bash
git clone https://github.com/rohanbaba/flyby.git
cd flyby
npm install
npx playwright install chromium
npm run render -- --input data/sample/sample-flights.csv --look earth
```

The video lands in `output/`. For your own flights, put the file in
`data/private/`, which git ignores, so your travel history stays out of the repo:

```bash
npm run render -- --input data/private/flights.csv --year 2026 --look earth --format reel
```

All options are in [docs/command-line.md](docs/command-line.md).

## How it works

```mermaid
flowchart LR
  A[Your flights] --> B[Read, check, put in order]
  B --> C["The scene: renderAt(t)"]
  C --> D[Live preview]
  C --> E["Video encoder on your device"]
  C --> F["Command line: ffmpeg"]
```

The globe is built with [three.js](https://threejs.org). Every frame depends
only on its time, so the preview and the finished video always match. The
website and the apps record it with the device's own video encoder. The command
line steps through it in a headless browser and hands each frame to ffmpeg.

| Folder | What is inside |
|---|---|
| `src/ingest` | reading flights, order, airports, search |
| `src/scenes` | the film: globe, routes, camera, words |
| `src/render` | the command line |
| `web` | the interface of the website and the apps |
| `test` | automatic tests |
| `scripts` | rebuild the airports, maps, logos and these pictures |

More in [docs/architecture.md](docs/architecture.md), and what comes next in
[docs/roadmap.md](docs/roadmap.md).

## Working on it

```bash
npm run serve:web    # build the website and run it on your computer
npm test             # the rules, in about a second
npm run test:app     # uses the app in Chrome's and Safari's engines
```

The browser tests need `npx playwright install chromium webkit` once. Found a
bug or have an idea? [Open an issue](https://github.com/rohanbaba/flyby/issues).
Please leave personal flight details out of it, because issues are public.

## Credits

Earth imagery by NASA (Blue Marble and Black Marble). Terrain, coastlines and
countries by [Natural Earth](https://www.naturalearthdata.com/), via world-atlas.
Airports by [OurAirports](https://ourairports.com/data/). All public domain.
Set in Inter and Space Grotesk (SIL Open Font License).

Flyby is not connected to Flighty, Instagram or any airline.

## License

[MIT](LICENSE)

---

More tools like this: [rohanbaba.github.io](https://rohanbaba.github.io/)
