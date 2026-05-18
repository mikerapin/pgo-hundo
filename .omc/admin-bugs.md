# Admin UI — Known Issues

Captured from code review scan on 2026-05-18. Fixes for the two criticals were applied in the same session.

---

## Fixed

- **[CRITICAL] Stale `editIndex` after delete** — Deleting a row before the currently-edited row left `editIndex` pointing at the wrong event. Fixed: `handleDeleteConfirm` now decrements `editIndex` when `deleteIndex < editIndex`. (`Admin/index.tsx`)
- **[CRITICAL] PokemonRow key used array index** — Removing a middle row reused keys, corrupting internal state (query, suggestions, sprite). Fixed: added stable `rowId: string` (UUID) to `PokemonDraft` and `emptyPokemonDraft`. (`PokemonRow/index.tsx`, `EventForm/index.tsx`)

---

## Open — Major

- **Import overwrites without confirmation** — Clicking "Import events.json ↑" immediately replaces the full event list with no prompt. An accidental click destroys unsaved edits. Consider adding a "Are you sure?" modal or merging instead of replacing. (`Admin/index.tsx:handleImport`)

- **`pokemonToDraft` loses sprite and name on edit** — When opening an existing event for editing, `name` and `spriteUrl` are reset to `''` because `EventPokemon` doesn't store them. The Pokémon sprite preview is blank until the user re-searches. Options: persist `name`/`spriteUrl` on `EventPokemon`, or re-fetch on mount in the row. (`EventForm/index.tsx:pokemonToDraft`)

- **Pokemon list fetched per PokemonRow mount** — `getPokemonsList({ limit: 2000 })` fires once per row whenever a new `PokemonRow` mounts. Move the list into a shared context or module-level cache so it fetches at most once per session. (`PokemonRow/index.tsx:useEffect`)

- **PokeAPI list may truncate at 2000** — There are currently ~1300 Pokémon but the count grows with each generation. Verify `getPokemonsList` returns all entries or increase the limit / paginate. (`PokemonRow/index.tsx:55`)

---

## Open — Minor

- **Keyboard navigation missing for suggestion listbox** — The suggestions use `role="listbox"` / `role="option"` but arrow keys and Enter don't move focus into the list. Keyboard-only users can't select a suggestion. (`PokemonRow/index.tsx:showSuggestions`)

- **`downloadJson` may fail silently on Safari** — `URL.revokeObjectURL` is called synchronously after `a.click()`. Safari processes downloads asynchronously so revoking immediately can cancel the download. Wrap in `setTimeout(..., 0)`. (`util/download.ts`)

- **`fromDatetimeLocal` appends `:00` unconditionally** — If a browser ever includes seconds in the datetime-local value (e.g., `2026-05-18T10:30:45`), the result becomes `2026-05-18 10:30:45:00`, which breaks the schema regex. Slice to 16 chars before replacing. (`EventForm/index.tsx:fromDatetimeLocal`)

- **No date sanity validation** — The form allows `endDate < startDate` without an error. Add a cross-field check in `handleSubmit`. (`EventForm/index.tsx:handleSubmit`)

- **Duplicate event names not checked** — Two events with the same name and start date produce a colliding React key (`event.name + event.startDate`) and may cause silent key collisions in the table. Add uniqueness validation or use a UUID row key in the table too. (`Admin/index.tsx:105`)

- **`issue.path[0] as keyof FieldErrors` silently drops type safety** — `path` can be a number for nested arrays; the cast discards that. Narrow explicitly with `typeof key === 'string'`. (`EventForm/index.tsx:~70`)

---

## Open — Nit

- `formatDate` loses the time component even though dates carry `HH:MM:SS`. The table shows only the date; add a tooltip or second row if time is relevant.
- `AdminAuth` reads `sessionStorage` synchronously in `useState` initializer — fine for client-only but would break SSR if introduced later.
- Security: `VITE_ADMIN_PASSWORD` is a UX gate, not real auth — it's bundled in the client JS and trivially bypassable. Document it as intentional so future maintainers don't mistake it for a security boundary.
