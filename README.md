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

## Credits

Fonts: Pixelify Sans and VT323, served from Fontsource under the SIL Open Font License.

Not affiliated with Scopely, Nintendo, or The Pokémon Company.
