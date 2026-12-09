import { fmtDayTime } from '../lib/time';

export function StaleBanner({ updatedAt }: { updatedAt: Date }) {
  return (
    <div class="box stale" role="status">
      This data may be out of date. Last updated <span class="digits">{fmtDayTime(updatedAt)}</span>.
    </div>
  );
}
