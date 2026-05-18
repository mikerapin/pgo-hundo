import { EventData } from '../types/EventData';

export const getClosestStartDateEvent = (events: EventData[]): EventData | null => {
  const now = Date.now();

  // 1. Currently active event (start <= now <= end)
  const active = events.find(e => {
    const start = new Date(e.startDate).getTime();
    const end = new Date(e.endDate).getTime();
    return !Number.isNaN(start) && !Number.isNaN(end) && start <= now && now <= end;
  });
  if (active) return active;

  // 2. Soonest upcoming event
  const upcoming = events
    .filter(e => {
      const start = new Date(e.startDate).getTime();
      return !Number.isNaN(start) && start > now;
    })
    .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
  if (upcoming.length > 0) return upcoming[0];

  // 3. Most recently ended event (fallback)
  const past = events
    .filter(e => {
      const end = new Date(e.endDate).getTime();
      return !Number.isNaN(end) && end < now;
    })
    .sort((a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime());
  return past[0] ?? null;
};