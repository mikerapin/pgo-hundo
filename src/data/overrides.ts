import { z } from 'zod';
import { isWhen } from '../lib/time.ts';

// Times are local YYYY-MM-DDTHH:MM like ScrapedDuck's, or end in Z.
const when = z.string().refine(isWhen, 'not a valid time');
const Tier = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(5), z.literal(6), z.enum(['mega', 'super-mega', 'primal', 'elite'])]);
const Cp = z.strictObject({ min: z.number().nullable(), max: z.number(), boostedMin: z.number().nullable(), boostedMax: z.number().nullable() });
const Max = z.enum(['dynamax', 'gigantamax']);

const Remove = z.strictObject({
  action: z.literal('remove'), boss: z.string(), start: when.optional(), until: when, note: z.string().optional(),
});
const Edit = z.strictObject({
  action: z.literal('edit'),
  boss: z.string(),
  start: when.optional(),
  set: z.strictObject({
    shiny: z.boolean().optional(), tier: Tier.optional(), start: when.optional(), end: when.nullable().optional(),
    form: z.string().optional(), catchForm: z.string().optional(), ivFloor: z.number().int().min(0).max(15).optional(), cp: Cp.optional(),
  }),
  until: when,
  note: z.string().optional(),
});
const Add = z
  .strictObject({
    action: z.literal('add'),
    boss: z.string(),
    battle: z.enum(['raid', 'max']),
    tier: Tier,
    max: Max.nullable().optional(),
    start: when,
    end: when,
    event: z.string().optional(),
    block: z.strictObject({ name: z.string(), start: when, end: when }).optional(),
    region: z.string().nullable().optional(),
    costume: z.string().nullable().optional(),
    shiny: z.boolean().default(false),
    note: z.string().optional(),
  })
  .refine((a) => a.event || !a.block, { message: 'block needs an event', path: ['block'] });
const Alias = z.strictObject({ action: z.literal('alias'), source: z.string(), name: z.string(), boss: z.string() });

export const OverridesSchema = z.array(z.discriminatedUnion('action', [Remove, Edit, Add, Alias]));
export type Overrides = z.infer<typeof OverridesSchema>;

export type OverrideEntry = Overrides[number];
export type EditEntry = z.infer<typeof Edit>;
export type RemoveEntry = z.infer<typeof Remove>;
export type AddEntry = z.infer<typeof Add>;
export type AliasEntry = z.infer<typeof Alias>;
export type EditSet = EditEntry['set'];

export const aliasesFrom = (o: Overrides): Record<string, string> =>
  Object.fromEntries(o.flatMap((e) => (e.action === 'alias' ? [[e.name, e.boss]] : [])));

// An undated boss's id ends in the UTC minute it was first seen, which restarts once it leaves the board
// (a remove does that), so an id-keyed entry for one also matches an undated boss with the same id stem.
const FIRST_SEEN = /:\d{4}-\d\d-\d\dT\d\d:\d\dZ$/;
const stem = (id: string) => (FIRST_SEEN.test(id) ? id.replace(FIRST_SEEN, '') : null);
export const idNames = (id: string, b: { id: string; end: string | null }): boolean =>
  b.id === id || (b.end === null && stem(id) !== null && stem(id) === stem(b.id));
