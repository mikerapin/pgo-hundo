import type { Banner } from '../lib/view';

export function NowBox({ banner }: { banner: Banner }) {
  if (banner.kind === 'none') return null;
  return (
    <div class="box now">
      {banner.kind === 'featured' && (
        <>
          <span class="ev">{banner.event}</span>{' '}
          {banner.focus} until <b class="digits">{banner.until}</b>
        </>
      )}
      {banner.kind === 'event' && (banner.tba
        ? (
          <>
            {banner.event}: full details not announced yet. Ends at <b class="digits">{banner.until}</b>.
          </>
        )
        : (
          <>
            {banner.event} ends at <b class="digits">{banner.until}</b>
          </>
        ))}
      {banner.kind === 'rotation' && (
        <>
          Raids change <b class="digits">{banner.at}</b>
        </>
      )}
    </div>
  );
}
