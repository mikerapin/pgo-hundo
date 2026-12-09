// Times in data without an offset are the player's local wall-clock time.
// Groups: year, month, day, hour, minute, optional second, optional offset.
const WHEN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/;
const fields = (m: RegExpExecArray) => m.slice(1, 7).map((x) => Number(x ?? 0));

export function parseWhen(s: string): Date {
  const m = WHEN.exec(s);
  if (!m || m[7]) return new Date(s);
  const [y, mo, d, h, mi, sec] = fields(m);
  return new Date(y, mo - 1, d, h, mi, sec);
}

// A time parseWhen reads as written: it parses, and no part (Feb 30, 25:00) rolls over.
// The rollover check runs in UTC, so a local time inside the player's DST gap still passes.
export function isWhen(s: string): boolean {
  const m = WHEN.exec(s);
  if (!m || Number.isNaN(parseWhen(s).getTime())) return false;
  const [y, mo, d, h, mi, sec] = fields(m);
  const u = new Date(Date.UTC(y, mo - 1, d, h, mi, sec));
  return u.getUTCFullYear() === y && u.getUTCMonth() === mo - 1 && u.getUTCDate() === d
    && u.getUTCHours() === h && u.getUTCMinutes() === mi && u.getUTCSeconds() === sec;
}

export function isLive(w: { start: string; end: string | null }, now: Date): boolean {
  return parseWhen(w.start) <= now && (w.end === null || now < parseWhen(w.end));
}

function parts(d: Date, opts: Intl.DateTimeFormatOptions): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', opts).formatToParts(d)) out[p.type] = p.value;
  return out;
}

const clockParts = (d: Date) => {
  const p = parts(d, { hour: 'numeric', minute: '2-digit', hour12: true });
  return { hm: `${p.hour}:${p.minute}`, short: p.minute === '00' ? p.hour : `${p.hour}:${p.minute}`, ampm: p.dayPeriod };
};

export function fmtClock(d: Date): string {
  const c = clockParts(d);
  return `${c.hm} ${c.ampm}`;
}

export const fmtWeekday = (d: Date, style: 'long' | 'short'): string => parts(d, { weekday: style }).weekday;

export function fmtDay(d: Date): string {
  const p = parts(d, { weekday: 'short', month: 'short', day: 'numeric' });
  return `${p.weekday} ${p.month} ${p.day}`;
}

export const fmtDayTime = (d: Date): string => `${fmtDay(d)}, ${fmtClock(d)}`;

export function fmtSpan(start: Date, end: Date): string {
  const a = clockParts(start);
  const b = clockParts(end);
  return a.ampm === b.ampm ? `${a.short} to ${b.short} ${b.ampm}` : `${a.short} ${a.ampm} to ${b.short} ${b.ampm}`;
}

export const sameLocalDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const addLocalDays = (d: Date, n: number): Date =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());

// `?now=YYYY-MM-DDTHH:MM` (local, or any time bosses.json allows) → ms to add to the real clock; 0 when absent or invalid.
export function clockOffset(search: string, realNow: Date): number {
  const v = new URLSearchParams(search).get('now');
  if (v === null) return 0;
  if (isWhen(v)) return parseWhen(v).getTime() - realNow.getTime();
  console.warn(`Ignoring ?now=${v}: use YYYY-MM-DDTHH:MM.`);
  return 0;
}
