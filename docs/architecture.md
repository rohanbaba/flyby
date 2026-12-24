# How Flyby is built

One codebase makes the website, the iPhone app, the Android app and the
command line. The globe, the titles and the flight rules are written once, so
a video looks the same wherever it is made. Everything runs on the device:
there is no server, no account and no tracking.

```
src/ingest    flight rules: reading files, order, airports, search
src/scenes    the video: globe, camera, text. renderAt(t) draws any moment
src/render    the command line: renders with a browser and ffmpeg
web           the interface, used by the website and both apps
app           the iPhone and Android projects around it (Capacitor), in the app branch
data, assets  airports, maps and the logo
test          automatic tests
```

## Rules that keep it easy to change

- **Layers point one way.** `src` never uses `web` or `app`. `web` uses `src`.
  Only `app/platform.js` knows about phones. A test checks this.
- **One place per device difference.** `web/platform.js` (website) and
  `app/platform.js` (phones) offer the same functions: storage, saving,
  sharing, haptics, the Back button. The build swaps one for the other.
- **The scene is a pure function of time.** `renderAt(t)` depends only on `t`
  and the chosen options, so the preview and the recording always match.
- **Saved data has a version.** `web/store.js` upgrades old data, keeps what it
  doesn't understand and never overwrites data from a newer version. To change
  the format: raise `VERSION`, add one function to `upgrades`, add a test.
- **The brand lives in `src/brand.js`.** `npm run brand` redraws every logo,
  icon and splash screen from it.

## The interface (`web`)

| File | Job |
|---|---|
| `app.js` | starts the parts and connects them |
| `state.js` | what the app knows right now |
| `store.js` | what is kept between visits |
| `library.js` | your flights: load, import, change |
| `filters.js` | which flights are in the video |
| `flights-ui.js` | the form and the list of flights |
| `controls.js` | look, colors, motion, text and size |
| `preview.js` | builds and plays the live preview |
| `recorder.js` | frames in, MP4 out. Knows nothing about flights |
| `export.js` | the Create, Save and Share buttons |
| `ring.js` | the ring of light while a video is made |
| `settings.js`, `theme.js` | the Settings screen, light and dark |
| `plan.js` | what is free and what is paid (today: all free) |
| `motion.js` | movement shared by everything on screen |
| `sheet.js`, `dialog.js`, `welcome.js` | phone panels, questions, first screen |
| `tour.js`, `flyover.js` | the guided tour, the plane behind the logo |

## Movement

`motion.js` holds the shared pieces: the sliding highlight, pulling a panel
down, the light and dark reveal, the check mark. The rest is CSS. Everything
stands still for people who asked their device for less motion.

## Adding an account or paid extras later

Nothing of this is switched on. The places for it are ready:

- **Paid extras.** Add names to `PAID` in `web/plan.js`. An option is named
  `look:hologram` or `speed:2`: it then shows a lock and opens the offer by
  itself. For anything else, ask `plan.allowed('sync')` in the code. Buying
  goes through `store` in `app/platform.js` (`owned`, `buy`, `restore`), which
  is where Apple's and Google's payments plug in. Without a store nothing is
  ever locked, so the website stays free until it has one.
- **An account.** Give `account` in `platform.js` a `panel()` that returns what
  to show. Settings puts it at the top.
- **Saving flights online.** Every flight has a lasting `id` and saved data has
  a version, so two devices can be merged without doubles.

The privacy policy must change before any of these go live.

## Recording

The device's own video encoder is used, through WebCodecs. Some devices accept
settings that then never produce a frame, so each setting is tried for real
first. The file is written in parts that the system can move out of memory,
with the index at the start so it plays right away.

`src/scenes/smooth.js` smooths the edges in the picture. A shader that makes an
invalid number (such as `pow` of something just below zero) turns the whole
frame black once glow is added, so keep such values clamped.

## Tests

- `npm test`: the rules, in about a second.
- `npm run test:app`: uses the built app like a person would, in Chrome's
  engine (Android) and Safari's (iPhone), and makes real videos.
