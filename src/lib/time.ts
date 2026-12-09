// Times in data without an offset are the player's local wall-clock time.
const HAS_OFFSET = /(Z|[+-]\d{2}:?\d{2})$/;
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

export function parseWhen(s: string): Date {
  const m = LOCAL.exec(s);
  if (m && !HAS_OFFSET.test(s)) {
    const [y, mo, d, h, mi, sec] = m.slice(1).map((x) => Number(x ?? 0));
    return new Date(y, mo - 1, d, h, mi, sec);
  }
  return new Date(s);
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

// `?now=YYYY-MM-DDTHH:MM` (local) → ms to add to the real clock; 0 when absent or invalid.
export function clockOffset(search: string, realNow: Date): number {
  const v = new URLSearchParams(search).get('now');
  if (!v || !LOCAL.test(v)) return 0;
  const d = parseWhen(v);
  const [, , mo, day, h, mi] = LOCAL.exec(v)!.map(Number);
  // Out-of-range parts roll over to a real date; reject them.
  if (d.getMonth() !== mo - 1 || d.getDate() !== day || d.getHours() !== h || d.getMinutes() !== mi) return 0;
  return d.getTime() - realNow.getTime();
}
