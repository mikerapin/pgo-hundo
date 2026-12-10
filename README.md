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

### The workflow

`.github/workflows/update-and-deploy.yml` runs `npm run update-data`, checks and tests, builds, commits any changed data as `github-actions[bot]`, and deploys to GitHub Pages. It runs:

- Every 6 hours, at minute 17 (UTC).
- On every push to `main` except the bot's own data commits. A push that changes `data/overrides.json` runs it.
- By hand: open the **Actions** tab, pick **Update data and deploy**, and choose **Run workflow**.

If `update-data` fails, the job stops before the build, the commit, and the deploy, and the live site keeps its last deploy. GitHub emails you about the failed run.

### Telegram notifications

The pipeline sends new problems to a Telegram chat. To set it up:

1. Create a bot with @BotFather and note the bot token.
2. Message the bot, then find your chat id.
3. Run `gh secret set TELEGRAM_BOT_TOKEN` and paste the token at the prompt.
4. Run `gh secret set TELEGRAM_CHAT_ID` and paste the chat id at the prompt.

Paste values only into those prompts. Without the secrets, the pipeline prints the message to the job log instead.

### Fixing data with overrides

`data/overrides.json` is an array of entries, applied in order. Times are local `YYYY-MM-DDTHH:MM`, or end in `Z` for UTC. An entry stops applying after its `until` (or `end`) passes. `boss` is a form key, or a boss id when it contains `:`.

Drop a boss that shouldn't show:

```json
{ "action": "remove", "boss": "SNORLAX", "until": "2026-12-20T10:00", "note": "Not in this raid." }
```

Change fields on a boss (`shiny`, `tier`, `start`, `end`, `form`, `catchForm`, `ivFloor`, `cp`):

```json
{ "action": "edit", "boss": "SNORLAX", "set": { "shiny": true }, "until": "2026-12-20T10:00" }
```

A boss with no end date yet keeps its place from run to run by its form, so an edit can't change its `end`, `form`, or `catchForm`. Use `remove` plus `add` instead, or an alias.

Add a boss the sources missed:

```json
{ "action": "add", "boss": "Snorlax", "battle": "raid", "tier": 5, "start": "2026-12-18T10:00", "end": "2026-12-18T11:00", "shiny": true }
```

With an `event` such as `"Max Battle Weekend"` that runs over several days, the add becomes one event and one boss per day, with the same hours each day.

Teach the matcher a name it can't resolve:

```json
{ "action": "alias", "source": "Hisuian Zorua", "name": "Zorua (Hisui)", "boss": "ZORUA_HISUIAN" }
```

Hundo CP is `floor((Atk+15)·√(Def+15)·√(Sta+15)·CPM²/10)`, with CPM 0.5974 at level 20 and 0.667934 at level 25 (weather boosted).

## Credits

Data: ScrapedDuck, PvPoke, the Pokémon GO game master, and PokeAPI.

Fonts: Pixelify Sans and VT323, served from Fontsource under the SIL Open Font License.

Not affiliated with Scopely, Nintendo, or The Pokémon Company.
