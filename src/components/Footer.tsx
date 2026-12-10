import { fmtDayTime } from '../lib/time';

export function Footer({ updatedAt }: { updatedAt: Date }) {
  return (
    <footer class="foot">
      <span class="upd">
        Last updated: <span class="digits">{fmtDayTime(updatedAt)}</span>
      </span>
      <br />
      Events from ScrapedDuck and LeekDuck.com. Stats from pokemon-go-api and PvPoke. Sprites from PokeAPI.
      <br />
      Not affiliated with Scopely, Nintendo, or The Pokémon Company.
    </footer>
  );
}
