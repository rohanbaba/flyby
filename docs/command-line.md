# Command line

```bash
npm run render -- --input <your file>.csv [options]
```

`npm run render -- --help` lists every option. Videos are written to `output/`.

## Your flights

In Flighty, open Settings and export your flights as CSV. Any spreadsheet works
too: see [csv-format.md](csv-format.md). Keep real data in `data/private/`,
which git ignores.

Choose which flights with `--year 2026`, `--from` and `--to` (dates), or
`--trip "Japan 2026"`. Name the video with `--title`.

## Look

| `--look` | Kind | What you see |
|---|---|---|
| `earth` | Satellite | Sunlit side, city lights, clouds |
| `clear` | Satellite | Sunlit side and city lights, clear sky |
| `daylight` | Satellite | Sun everywhere, with clouds |
| `sunny` | Satellite | Sun everywhere, clear sky |
| `night` | Satellite | The whole Earth at night |
| `terrain` | Terrain | Atlas colors with mountains |
| `relief` | Terrain | Mountains carved in stone |
| `neon` | Digital | Land as glowing dots (default) |
| `outline` | Digital | Coasts and borders in light |
| `hologram` | Digital | See-through globe with scan lines |
| `hex` | Digital | Land built from hexagons |
| `blueprint` | Digital | Technical drawing with a grid |
| `map` | Digital | Every country in its own color |

- `--theme dark` (default) or `light`
- `--marker plane` (default), `dot`, `rocket`, `paper`, `bird` or `hero`

## Colors

Every look has its own colors. Pick a preset with `--color`: `cyan`, `gold`,
`aurora`, `sunset`, `mono`, `blue`, `violet`, `crimson` or `lime`.

Change single colors with `--custom`, alone or on top of a preset:

```bash
npm run render -- --input data/sample/sample-flights.csv --custom route=ff0055,plane=ffffff
```

The parts are `route`, `routeEnd`, `plane`, `text`, `land`, `sea`, `glow` and
`background`. Satellite and terrain pictures keep their real land and sea.

## Motion

- `--speed 0.5` is half as fast, `2` twice as fast
- `--camera route` (default) shows each whole route, `follow` travels with the plane
- `--max 60` sets the longest length in seconds (default 90)

## Words on screen

Use `--show` and `--hide` with any of `brand`, `title`, `counter`, `codes`,
`date`, `distance`, `airline`, `flightNumber`, `progress`, `labels`, `stats`,
`summary` and `safeArea`. Everything is on except `date`.

- `--names city` (Mumbai), `airport` (full name) or `code` (BOM)
- `--airline name` (IndiGo 6E5099) or `code` (6E5099)
- `--units km` or `mi`
- `--brand logo` or `text`

```bash
npm run render -- --input data/sample/sample-flights.csv --show date --hide airline --names code
```

## Size

- `--format wide` (16:9, default), `reel` (9:16), `feed` (4:5), `square` (1:1),
  or any ratio such as `21:9`
- `--size 1080x1920` for exact pixels, `--height` for the short side, `--fps`

Reels keep their words clear of Instagram's own buttons. `--hide safeArea` uses
the full height.

## A quick look first

Render a few moments as pictures instead of a whole video:

```bash
npm run render -- --input data/sample/sample-flights.csv --stills 5,20,60
```
