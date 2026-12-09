import {
  addLocalDays, clockOffset, fmtClock, fmtDay, fmtDayTime, fmtSpan, fmtWeekday, isLive, parseWhen, sameLocalDay,
} from './time';

const at = (h: number, m = 0) => new Date(2026, 11, 9, h, m);

describe('parseWhen', () => {
  it('reads an offset-less string as local wall-clock time', () => {
    expect(parseWhen('2026-12-09T18:00')).toEqual(new Date(2026, 11, 9, 18, 0));
    expect(parseWhen('2026-12-09T18:00:30')).toEqual(new Date(2026, 11, 9, 18, 0, 30));
  });
  it('honors an explicit offset', () => {
    expect(parseWhen('2026-07-12T14:00Z').toISOString()).toBe('2026-07-12T14:00:00.000Z');
    expect(parseWhen('2026-07-12T14:00-04:00').toISOString()).toBe('2026-07-12T18:00:00.000Z');
    expect(parseWhen('2026-07-12T14:00+02:00').toISOString()).toBe('2026-07-12T12:00:00.000Z');
  });
});

describe('isLive', () => {
  const w = { start: '2026-12-09T18:00', end: '2026-12-09T19:00' };
  it('is live from start up to, not including, end', () => {
    expect(isLive(w, at(17, 59))).toBe(false);
    expect(isLive(w, at(18))).toBe(true);
    expect(isLive(w, at(19))).toBe(false);
  });
  it('is live indefinitely once started when end is null', () => {
    expect(isLive({ start: w.start, end: null }, at(23))).toBe(true);
    expect(isLive({ start: w.start, end: null }, at(17))).toBe(false);
  });
});

describe('formatters', () => {
  it('fmtClock', () => {
    expect(fmtClock(at(18, 12))).toBe('6:12 PM');
    expect(fmtClock(at(10))).toBe('10:00 AM');
    expect(fmtClock(at(0))).toBe('12:00 AM');
    expect(fmtClock(at(12))).toBe('12:00 PM');
  });
  it('fmtWeekday', () => {
    expect(fmtWeekday(new Date(2026, 1, 28), 'long')).toBe('Saturday');
    expect(fmtWeekday(new Date(2026, 1, 28), 'short')).toBe('Sat');
  });
  it('fmtDay and fmtDayTime', () => {
    expect(fmtDay(at(5))).toBe('Wed Dec 9');
    expect(fmtDayTime(new Date(2026, 11, 15, 22, 0))).toBe('Tue Dec 15, 10:00 PM');
  });
  it('fmtSpan', () => {
    expect(fmtSpan(at(13), at(14))).toBe('1 to 2 PM');
    expect(fmtSpan(at(10), at(13))).toBe('10 AM to 1 PM');
    expect(fmtSpan(at(11), at(12))).toBe('11 AM to 12 PM');
    expect(fmtSpan(at(18), at(20, 30))).toBe('6 to 8:30 PM');
    expect(fmtSpan(at(18, 30), at(20))).toBe('6:30 to 8 PM');
  });
});

describe('local days', () => {
  it('addLocalDays keeps the wall clock across a DST change', () => {
    expect(sameLocalDay(addLocalDays(new Date(2026, 10, 14, 11, 5), 1), new Date(2026, 10, 15, 23, 0))).toBe(true);
    expect(addLocalDays(new Date(2026, 10, 14, 11, 5), 1).getHours()).toBe(11);
    // US spring-forward (TZ is pinned to America/New_York by `npm test`)
    const next = addLocalDays(new Date(2026, 2, 7, 10, 0), 1);
    expect([next.getDate(), next.getHours()]).toEqual([8, 10]);
  });
  it('sameLocalDay is false across midnight', () => {
    expect(sameLocalDay(at(23, 59), new Date(2026, 11, 10, 0, 0))).toBe(false);
  });
});

describe('clockOffset', () => {
  const real = new Date(2026, 5, 1, 9, 30);
  it('shifts the real clock to the ?now value', () => {
    expect(new Date(real.getTime() + clockOffset('?now=2026-12-09T18:12', real))).toEqual(new Date(2026, 11, 9, 18, 12));
  });
  it('is 0 when absent or invalid, and warns only when invalid', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(clockOffset('', real)).toBe(0);
    expect(clockOffset('?x=1', real)).toBe(0);
    expect(warn).not.toHaveBeenCalled();
    expect(clockOffset('?now=garbage', real)).toBe(0);
    expect(clockOffset('?now=2026-13-45T25:61', real)).toBe(0);
    expect(clockOffset('?now=', real)).toBe(0);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });
});
