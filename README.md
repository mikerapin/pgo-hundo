# PGo Hundo

A static site that shows the 100% IV (hundo) CP values for Pokémon GO raid bosses and event spawns.

## Development

- `npm run dev` starts a dev server at http://localhost:5173/pgo-hundo/.
- `npm run check` type-checks with `tsc --noEmit`.
- `npm test` runs the Vitest suite.
- `npm run build` builds to `dist/`.
- `npm run preview` serves the production build locally.

### URL parameters

- `?fixture=<name>` loads `public/fixtures/<name>.json` instead of the default data in `public/data/bosses.json`.
- `?now=<ISO timestamp>` pretends it is that moment, so you can check how the page looks at a different time.

## Credits

Fonts: Pixelify Sans and VT323, served from Fontsource under the SIL Open Font License.

Not affiliated with Scopely, Nintendo, or The Pokémon Company.
