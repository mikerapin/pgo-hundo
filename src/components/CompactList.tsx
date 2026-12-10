import type { Boss } from '../data/schema';
import { spriteUrl, Weathers } from './BossBox';

export function CompactList({ bosses }: { bosses: Boss[] }) {
  return (
    <div class="compact">
      <div class="compact-head" aria-hidden="true"><span>Hundo</span><span>Weather</span></div>
      {bosses.map((b) => (
        <div key={b.id} class="crow" data-boss-id={b.id}>
          <img class="spr" width={48} height={48} src={spriteUrl(b)} alt="" style={{ imageRendering: 'pixelated' }} />
          <div class="cmain">
            <div class="cname">
              <span class="nm">{b.name}</span>
              {b.shiny && <span class="shiny"> ★ Shiny available</span>}
              {b.region && <span class="tag tag-region"> {b.region}</span>}
            </div>
            <div class="cnums">
              <div>
                <span class="vh">Hundo </span>
                <span class="num">{b.cp.max}</span>
                {b.cp.min != null && <span class="lo"> low <span class="num">{b.cp.min}</span></span>}
              </div>
              <div>
                <span class="vh">Weather </span>
                {b.battle === 'max' ? (
                  <span class="nob">No weather boost in Max Battles</span>
                ) : (
                  <>
                    <span class="num w">{b.cp.boostedMax}</span>
                    {b.cp.boostedMin != null && <span class="lo"> low <span class="num">{b.cp.boostedMin}</span></span>}
                    <div><Weathers boss={b} /></div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
