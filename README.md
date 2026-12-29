# PGo Hundo

A static site that shows the 100% IV (hundo) CP values, normal and weather boosted, for the Pokémon GO raid and Max Battle bosses that are live now and coming up. It lives at https://pgohundo.com/. The old address, https://mikerapin.github.io/pgo-hundo/, and www.pgohundo.com redirect there.

Two buttons in the header change the look, and the browser remembers each choice. **Light / Dark** starts from the device setting. **Digital / Clean** starts on Digital, the pixel fonts; Clean switches to IBM Plex Sans, with IBM Plex Mono for the CP values and the clock.

## Development

- `npm run dev` starts a dev server at http://localhost:5173/.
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

If `update-data` hits a fatal error (an invalid `data/overrides.json`, no usable Pokédex, a board that fails validation, or a crash), it publishes no new data and the live site keeps its last data. It writes only `data/problems.json`, so the error sends one Telegram alert rather than one every run. The job still builds, commits, and deploys, so code pushes go live. Then it ends red, and GitHub emails you. The job also ends red when a Telegram alert fails to send; the alert text is in the **Update data** step's log, and the next run sends it again.

### Telegram notifications

The pipeline sends a Telegram message when a problem opens and again when it clears, not on every run. Each problem takes two lines: what happened and what the site shows, then what happens next. That second line says the problem clears by itself, that it's cosmetic, "Fix on the edit page:" and what to change there, or "Fix at a computer:" for the few problems the edit page can't fix. When a problem clears, because it was fixed or no longer applies, the message repeats only its first line, after "Cleared:". An event with no bosses listed alerts once when it's found and again if it starts with none. Each message ends with a link to the edit page. To set it up:

1. Create a bot with @BotFather and note the bot token.
2. Send the bot any message. Then run this in a terminal. It asks for the token and prints your chat id:

   ```sh
   printf "Bot token: "; read -rs T; echo; curl -s "https://api.telegram.org/bot$T/getUpdates" | jq ".result[-1].message.chat.id"; unset T
   ```

3. Run `gh secret set TELEGRAM_BOT_TOKEN` and paste the token at the prompt.
4. Run `gh secret set TELEGRAM_CHAT_ID` and paste the chat id at the prompt.

Paste values only into those prompts. Without the secrets, a local run prints the message instead. In GitHub Actions, missing secrets count as a failed alert, and the job ends red.

### Fixing data with overrides

`data/overrides.json` is an array of entries, applied in order. Times are local `YYYY-MM-DDTHH:MM`, or end in `Z` for UTC. The pipeline reads local times as US Eastern (`npm run update-data` sets `TZ=America/New_York`); the site still shows bosses in each player’s local time. An entry stops applying after its `until` (or `end`) passes. `boss` is a form key, or a boss id when it contains `:`. While ScrapedDuck is down, the site keeps its last published data, so override changes wait until it is back; the Telegram alert says so.

Drop a boss that shouldn't show:

```json
{ "action": "remove", "boss": "SNORLAX", "until": "2026-12-20T10:00", "note": "Not in this raid." }
```

Change fields on a boss (`shiny`, `tier`, `start`, `end`, `form`, `catchForm`, `ivFloor`, `cp`):

```json
{ "action": "edit", "boss": "SNORLAX", "set": { "shiny": true }, "until": "2026-12-20T10:00" }
```

A boss with no end date yet keeps its place from run to run by its form, so an edit can't change its `end`, `form`, or `catchForm`. Use `remove` plus `add` instead, or an alias. Its id ends in the UTC minute it was first seen (`raid:1:BAGON:2026-12-10T03:17Z`), and that minute restarts if it leaves the board, as it does once removed. An entry keyed by that id still matches it, by the id without the minute.

Add a boss the sources missed:

```json
{ "action": "add", "boss": "Snorlax", "battle": "raid", "tier": 5, "start": "2026-12-18T10:00", "end": "2026-12-18T11:00", "shiny": true }
```

With an `event` such as `"Max Battle Weekend"` that runs over several days, the add becomes one event and one boss per day, with the same hours each day.

A costume in a name, like `Wooloo wearing Holiday Attire` or `Party Hat Gengar`, shows as a tag on the boss, which keeps its species' CP. In front of the name, only the words in `COSTUME_WORD` in `pipeline/normalize.ts` count as a costume. Any other name the matcher doesn't know opens a problem.

Teach the matcher a name it can't resolve. `name` is the raw ScrapedDuck name, and `boss` is the form key it means:

```json
{ "action": "alias", "source": "scrapedduck", "name": "Zorua (Hisui)", "boss": "ZORUA_HISUIAN" }
```

Hundo CP is `floor((Atk+15)·√(Def+15)·√(Sta+15)·CPM²/10)`, with CPM 0.5974 at level 20 and 0.667934 at level 25 (weather boosted).

## Edit page

`https://pgohundo.com/edit` fixes data from your phone. It lists the open problems, shows each boss with its **Your fix** or **From source** label, and saves changes to `data/overrides.json`. Each Telegram alert links to it.

To set it up, make a token the page uses to save:

1. On GitHub, go to **Settings**, **Developer settings**, **Personal access tokens**, **Fine-grained tokens**, then **Generate new token**.
2. Under **Repository access**, choose **Only select repositories** and pick `pgo-hundo`.
3. Under **Permissions**, set **Contents** to **Read and write**.
4. Set the expiration to 30 days.
5. Generate the token and paste it into the edit page when it asks.

Open the page in Safari or Chrome. Telegram's in-app browser keeps its own storage and doesn't remember the token. In Telegram, set links to open in your browser.

A save makes one commit to `main`. The workflow publishes it in a few minutes.

The token stays in your browser. Anyone who has it can change any file in the repo except the workflow files, and that includes the pipeline code the Action runs, which has access to the Telegram secrets. Treat it like a password. To revoke it, go to **Settings**, **Developer settings**, **Fine-grained tokens**, then choose **Revoke**.

## Releases

Code releases get semantic version tags, `vMAJOR.MINOR.PATCH`, on `main`:

- Major: a redesign, or a change to the `bosses.json` format.
- Minor: a new feature.
- Patch: a fix.

The bot's data commits aren't tagged. `v2.0.0` is this rewrite; `v1-final` marks the last version of the original hand-edited site.

## Credits

Data: ScrapedDuck, PvPoke, the Pokémon GO game master, and PokeAPI.

Fonts: Pixelify Sans and VT323 from Fontsource, and IBM Plex Sans and IBM Plex Mono from Google Fonts, all under the SIL Open Font License and served from `public/fonts/`.

Not affiliated with Scopely, Nintendo, or The Pokémon Company.
