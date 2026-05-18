import { EventDataObjectSchema } from './schema';

const VALID_POKEMON = { id: 1, regularHundo: 1000, weatherHundo: 1250, canBeShiny: false, weather: [] };

const VALID_EVENT = {
  name: 'Test',
  startDate: '2026-01-01 10:00:00',
  endDate: '2026-01-07 22:00:00',
  raidEvent: true,
  dmaxEvent: false,
  gmaxEvent: false,
  pokemon: [VALID_POKEMON],
};

describe('EventDataObjectSchema', () => {
  it('accepts a valid events object', () => {
    expect(EventDataObjectSchema.safeParse({ lastUpdate: '2026-01-01', events: [VALID_EVENT] }).success).toBe(true);
  });

  it('rejects an empty events array', () => {
    expect(EventDataObjectSchema.safeParse({ lastUpdate: '2026-01-01', events: [] }).success).toBe(false);
  });

  it('rejects a missing lastUpdate', () => {
    expect(EventDataObjectSchema.safeParse({ events: [VALID_EVENT] }).success).toBe(false);
  });

  it('rejects a malformed lastUpdate date', () => {
    expect(EventDataObjectSchema.safeParse({ lastUpdate: 'January 1 2026', events: [VALID_EVENT] }).success).toBe(false);
  });

  it('rejects a pokemon with id of zero', () => {
    const event = { ...VALID_EVENT, pokemon: [{ ...VALID_POKEMON, id: 0 }] };
    expect(EventDataObjectSchema.safeParse({ lastUpdate: '2026-01-01', events: [event] }).success).toBe(false);
  });

  it('rejects a pokemon with regularHundo of zero', () => {
    const event = { ...VALID_EVENT, pokemon: [{ ...VALID_POKEMON, regularHundo: 0 }] };
    expect(EventDataObjectSchema.safeParse({ lastUpdate: '2026-01-01', events: [event] }).success).toBe(false);
  });
});
