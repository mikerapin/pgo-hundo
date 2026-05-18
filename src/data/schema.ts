import { z } from 'zod';
import { Weather } from '../const/weather';

const datePattern = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

const EventPokemonSchema = z.object({
  id: z.number().int().positive(),
  searchKey: z.string().optional(),
  regularHundo: z.number().int().positive(),
  weatherHundo: z.number().int().nonnegative(),
  canBeShiny: z.boolean(),
  shadow: z.boolean().optional(),
  primal: z.boolean().optional(),
  origin: z.boolean().optional(),
  weather: z.array(z.nativeEnum(Weather)),
});

const EventDataSchema = z.object({
  name: z.string().min(1),
  startDate: z.string().regex(datePattern, 'Expected "YYYY-MM-DD HH:MM:SS"'),
  endDate: z.string().regex(datePattern, 'Expected "YYYY-MM-DD HH:MM:SS"'),
  dmaxEvent: z.boolean(),
  gmaxEvent: z.boolean(),
  raidEvent: z.boolean(),
  pokemon: z.array(EventPokemonSchema).min(1),
});

export const EventMetadataSchema = EventDataSchema.omit({ pokemon: true });

export const EventDataObjectSchema = z.object({
  lastUpdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected "YYYY-MM-DD"'),
  events: z.array(EventDataSchema).min(1),
});
