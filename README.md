# PGo Hundo

A static site that shows the 100% IV (hundo) CP values for Pokémon GO raid bosses and event spawns.

## Development

- `npm run dev` starts a dev server at http://localhost:5173/pgo-hundo/.
- `npm run check` type-checks with `tsc --noEmit`.
- `npm test` runs the Vitest suite.
- `npm run build` builds to `dist/`.
- `npm run preview` serves the production build locally.
- `node scripts/fetch-sprites.mjs` downloads the PokeAPI sprite for every boss in `public/fixtures/` and `public/data/` that `public/sprites/` lacks.

### URL parameters

- `?fixture=<name>` loads `public/fixtures/<name>.json` instead of the default data in `public/data/bosses.json`.
- `?now=YYYY-MM-DDTHH:MM` pretends it is that local time, so you can check how the page looks at a different time. The clock keeps running from there.

## How data gets here

`npm run update-data` runs the pipeline in `pipeline/` (Node 24 or later, no build step). It builds `public/data/bosses.json` from these sources:

- ScrapedDuck, a scraper of the LeekDuck raid and event pages, for the current bosses and events.
- The Pokémon GO game master, through PvPoke and a community Pokédex, for base stats and types.
- PokeAPI, for sprite IDs.

A scheduled GitHub Actions job runs it on a regular cadence. Entries the sources get wrong are fixed in `data/overrides.json`, and anything the pipeline can't resolve is written to `data/problems.json`.

Hundo CP is `floor((Atk+15)·√(Def+15)·√(Sta+15)·CPM²/10)`, with CPM 0.5974 at level 20 and 0.667934 at level 25 (weather boosted).

## Credits

Data: ScrapedDuck, PvPoke, the Pokémon GO game master, and PokeAPI.

Fonts: Pixelify Sans and VT323, served from Fontsource under the SIL Open Font License.

Not affiliated with Scopely, Nintendo, or The Pokémon Company.
