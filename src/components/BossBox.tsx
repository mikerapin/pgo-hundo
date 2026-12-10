import { useId } from 'preact/hooks';
import type { Boss } from '../data/schema';
import { WEATHER } from './weather';

export const spriteUrl = (b: Boss) => `${import.meta.env.BASE_URL}sprites/${b.sprite}.png`;
const glow = (b: Boss) => (b.shadow ? 'glow-shadow' : b.max ? 'glow-max' : '');

export function Weathers({ boss }: { boss: Boss }) {
  return (
    <span class="weathers">
      {boss.weather.map((w) => (
        <span key={w} class="weather"><span class="wi" aria-hidden="true">{WEATHER[w].icon}</span> <span class="wl">{WEATHER[w].label}</span></span>
      ))}
    </span>
  );
}

export function BossBox({ boss }: { boss: Boss }) {
  const { cp } = boss;
  const nameId = useId();
  const tags = [
    boss.shadow ? <span class="tag tag-shadow digits">{`${boss.tier}-star shadow`}</span> : null,
    boss.max ? <span class="tag tag-max digits">{`${boss.tier}-star Max Battle`}</span> : null,
    boss.costume ? <span class="tag">{boss.costume}</span> : null,
    boss.region ? <span class="tag tag-region">{boss.region}</span> : null,
  ];
  return (
    <div class="box boss" data-boss-id={boss.id} role="group" aria-labelledby={nameId}>
      <img class={`spr ${glow(boss)}`} width={84} height={84} src={spriteUrl(boss)} alt="" style={{ imageRendering: 'pixelated' }} />
      <div>
        <div class="nm" id={nameId}>{boss.name}</div>
        <div class="sub">
          {boss.catchName && <div>You catch {boss.catchName}</div>}
          <div class="tags">{tags}</div>
          {boss.shiny && <div class="shiny">★ Shiny available</div>}
        </div>
      </div>
      <div class="nums">
        <div>
          <div class="lab">Hundo</div>
          <div class="num">{cp.max}</div>
          {cp.min != null && <div class="lo">lowest <span class="num">{cp.min}</span></div>}
        </div>
        {boss.battle === 'max' ? (
          <div>
            <div class="lab">Weather</div>
            <div class="nob">No weather boost in Max Battles</div>
          </div>
        ) : (
          <div>
            <div class="lab"><Weathers boss={boss} /></div>
            <div class="num w">{cp.boostedMax}</div>
            {cp.boostedMin != null && <div class="lo">lowest <span class="num">{cp.boostedMin}</span></div>}
          </div>
        )}
      </div>
      {boss.tier === 'super-mega' && (
        <div class="nob floor-note">Super Mega raids give higher IVs than normal raids. Exact floor numbers are not available.</div>
      )}
    </div>
  );
}
