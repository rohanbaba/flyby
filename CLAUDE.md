# Flyby: notes for Claude

Read `docs/HANDOVER.md` first. It has the full context, decisions and next steps.

## Rules (from the owner, always apply)

- Never add Claude as a contributor or co-author. No `Co-Authored-By` lines,
  no "Generated with" footers in commits or pull requests.
- Commit as `rohanbaba <35833009+rohanbaba@users.noreply.github.com>`.
- Never use em dashes in anything: code, comments, docs, commit messages,
  UI text. Use commas, colons, periods or parentheses instead.
- Real flight data stays in `data/private/` (git-ignored). The repo is public:
  never commit personal travel history, names or emails.
- Only commit assets with clear licenses (NASA public domain, OurAirports,
  Natural Earth, OFL fonts). Generate anything else in code.
- Looks are the top priority: check visual changes by rendering stills
  (`npm run render -- --input data/sample/sample-flights.csv --stills 5,20,60`)
  and looking at them before calling a change done.

## Commands

- `npm run render -- --help` for all video options
- `npm run build:web` builds the web app into `site/`; `npm run serve:web` serves it
- `npm run build:data` rebuilds airport and land data (needs network)
