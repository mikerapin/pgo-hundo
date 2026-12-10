import { z } from 'zod';
import { isWhen, parseWhen } from '../lib/time.ts';

// YYYY-MM-DDTHH:MM[:SS], local unless it ends in Z or ±HH:MM, and a real moment (no 25:00, no Feb 30).
const when = z.string().refine(isWhen, 'not a valid time');

const Weather = z.enum(['sunny', 'rain', 'partly-cloudy', 'cloudy', 'windy', 'snow', 'fog']);
const EventKind = z.enum([
  'raid-hour', 'raid-day', 'raid-weekend', 'max-monday', 'max-battle-day', 'max-battle-weekend',
  'super-mega-raid-day', 'shadow-raid-day', 'go-tour', 'go-fest', 'wild-area', 'other',
]);
const Tier = z.union([
  z.literal(1), z.literal(2), z.literal(3), z.literal(5), z.literal(6),
  z.enum(['mega', 'super-mega', 'primal', 'elite']),
]);

const Block = z.object({ id: z.string(), name: z.string().nullable(), start: when, end: when });

const PgEvent = z.object({
  id: z.string(), name: z.string(), kind: EventKind, start: when, end: when, featured: z.boolean(),
  blocks: z.array(Block),
});

const Boss = z.object({
  id: z.string(),
  battle: z.enum(['raid', 'max']),
  tier: Tier,
  shadow: z.boolean(),
  max: z.enum(['dynamax', 'gigantamax']).nullable(),
  form: z.string(),
  catchForm: z.string(),
  name: z.string(),
  catchName: z.string().nullable(),
  sprite: z.number(),
  shiny: z.boolean(),
  weather: z.array(Weather),
  cp: z.object({
    min: z.number().nullable(), max: z.number(),
    boostedMin: z.number().nullable(), boostedMax: z.number().nullable(),
  }),
  start: when,
  end: when.nullable(),
  source: z.enum(['auto', 'override', 'extracted']),
  eventIds: z.array(z.string()),
  blockId: z.string().nullable(),
  region: z.string().nullable(),
  costume: z.string().nullable(),
});

export const BossesFileSchema = z
  .object({
    updatedAt: when,
    sources: z.record(z.string(), z.object({ fetchedAt: z.string(), lastModified: z.string().optional() })),
    bosses: z.array(Boss),
    events: z.array(PgEvent),
  })
  .superRefine((f, ctx) => {
    const blocksByEvent = new Map(f.events.map((e) => [e.id, new Set(e.blocks.map((b) => b.id))]));
    const seen = new Set<string>();
    f.bosses.forEach((b, i) => {
      if (seen.has(b.id)) ctx.addIssue({ code: 'custom', path: ['bosses', i, 'id'], message: `duplicate boss id ${b.id}` });
      seen.add(b.id);
      if (b.end !== null && parseWhen(b.end) <= parseWhen(b.start))
        ctx.addIssue({ code: 'custom', path: ['bosses', i, 'end'], message: 'end must be after start' });
      if (b.blockId !== null && !b.eventIds.some((id) => blocksByEvent.get(id)?.has(b.blockId!)))
        ctx.addIssue({ code: 'custom', path: ['bosses', i, 'blockId'], message: `unknown blockId ${b.blockId}` });
    });
  });

export type BossesFile = z.infer<typeof BossesFileSchema>;
export type Boss = z.infer<typeof Boss>;
export type PgEvent = z.infer<typeof PgEvent>;
export type Block = z.infer<typeof Block>;
export type Weather = z.infer<typeof Weather>;
export type EventKind = z.infer<typeof EventKind>;
export type Tier = z.infer<typeof Tier>;
