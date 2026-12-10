import { z } from 'zod';
import { isWhen, parseWhen } from '../src/lib/time.ts';
import type { Boss, BossesFile, PgEvent } from '../src/data/schema.ts';
import { isFeatured, kindFor, lastDay, makeBoss, overlaps, perDay, slug } from './board.ts';
import { cpAt } from './cp.ts';
import { parseName } from './normalize.ts';
import type { PokedexEntry } from './pokedex.ts';
import type { Problem } from './problems.ts';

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
type Dex = Record<string, PokedexEntry>;

export const aliasesFrom = (o: Overrides): Record<string, string> =>
	Object.fromEntries(o.flatMap((e) => (e.action === 'alias' ? [[e.name, e.boss]] : [])));

const ms = (s: string | null) => (s === null ? Infinity : parseWhen(s).getTime());

export function applyOverrides(
	board: Pick<BossesFile, 'bosses' | 'events'>,
	o: Overrides,
	dex: Dex,
	now: Date,
): { bosses: Boss[]; events: PgEvent[]; problems: Problem[] } {
	let bosses = structuredClone(board.bosses);
	const events = structuredClone(board.events);
	const problems: Problem[] = [];
	const aliases = aliasesFrom(o);
	const seen = new Map<string, number>();

	o.forEach((e, i) => {
		if (e.action === 'alias') return;
		// Ids name what the entry does, not where it sits, so reordering the file doesn't reopen its problems.
		const key = `override:${e.action}:${e.boss}`;
		const n = (seen.get(key) ?? 0) + 1;
		seen.set(key, n);
		const problem = (message: string) => problems.push({ id: n > 1 ? `${key}:${n}` : key, message });
		if (ms(e.action === 'add' ? e.end : e.until) <= now.getTime()) return;

		if (e.action === 'add') {
			const p = parseName(e.boss, dex, aliases);
			if (!p) {
				problem(`Couldn't match "${e.boss}" in an override to a Pokémon, so that override does nothing.\nFix at a computer: correct the name or add an alias in data/overrides.json.`);
				return;
			}
			// Like a ScrapedDuck event, a featured one with daily hours becomes one event, and one boss, per day.
			let windows: { start: string; end: string; ev?: PgEvent }[] = [{ start: e.start, end: e.end }];
			const name = e.event;
			if (name) {
				const kind = kindFor(name, '', lastDay(e.end) !== e.start.slice(0, 10)) ?? 'other';
				windows = (isFeatured(kind) ? perDay(name, e.start, e.end) : windows).map((w) => {
					const id = `${slug(name)}-${w.start.slice(0, 10)}`;
					let ev = events.find((x) => x.name === name && (x.id === id || overlaps(x, w)));
					if (!ev) {
						ev = { id, name, kind, start: w.start, end: w.end, featured: isFeatured(kind), blocks: [] };
						events.push(ev);
					}
					return { start: w.start, end: w.end, ev };
				});
			}
			// A block belongs to the day's event that holds it.
			let blockEv: PgEvent | undefined;
			let blockId: string | null = null;
			if (e.block) {
				const bl = e.block;
				blockEv = windows.find(({ ev }) => ev && ms(bl.start) >= ms(ev.start) && ms(bl.end) <= ms(ev.end))?.ev;
				if (!blockEv) problem(`Override #${i + 1} puts block "${bl.name}" outside its event's hours, so the block isn't shown.\nFix at a computer: correct its times in data/overrides.json.`);
				else {
					blockId = `${blockEv.id}-${slug(bl.name)}`;
					if (!blockEv.blocks.some((x) => x.id === blockId)) blockEv.blocks.push({ id: blockId, ...bl });
				}
			}
			for (const w of windows) {
				const boss: Boss = {
					...makeBoss(
						{ ...p, max: e.max ?? p.max, costume: e.costume ?? p.costume },
						{
							battle: e.battle, tier: e.tier, start: w.start, end: w.end, eventIds: w.ev ? [w.ev.id] : [], shiny: e.shiny,
							blockId: w.ev === blockEv ? blockId : null, region: e.region,
						},
						dex,
					),
					source: 'override',
				};
				const at = bosses.findIndex((b) => b.id === boss.id);
				if (at < 0) bosses.push(boss);
				else bosses[at] = boss;
			}
			return;
		}

		const from = e.start ? ms(e.start) : -Infinity;
		const hit = (b: Boss) =>
			(e.boss.includes(':') ? b.id === e.boss : b.form === e.boss) && ms(b.start) < ms(e.until) && from < ms(b.end);
		const hits = bosses.filter(hit);
		if (!hits.length) {
			problem(`Override #${i + 1} (${e.action} ${e.boss}) didn't match any boss on the board, so it does nothing.\nFix at a computer: check the form or id in data/overrides.json.`);
			return;
		}
		if (e.action === 'remove') {
			bosses = bosses.filter((b) => !hits.includes(b));
			return;
		}
		const { ivFloor, cp, ...rest } = e.set;
		for (const b of hits) {
			// The next run finds an undated boss again by its form and open end, so changing those would restart it.
			const locked = b.end === null ? (['end', 'form', 'catchForm'] as const).filter((k) => rest[k] != null) : [];
			if (locked.length) {
				problem(`Override #${i + 1} can't change ${locked.join(' and ')} on ${b.name} while its end date is open, so that change wasn't made.\nFix at a computer: remove the boss and add it again, or use an alias, in data/overrides.json.`);
				continue;
			}
			if ((rest.form !== undefined || rest.catchForm !== undefined) && (!dex[rest.form ?? b.form] || !dex[rest.catchForm ?? b.catchForm])) {
				problem(`Unknown form "${rest.form ?? b.form}" or "${rest.catchForm ?? b.catchForm}" in override #${i + 1}, so the boss was left unchanged.\nFix at a computer: correct the form in data/overrides.json.`);
				continue;
			}
			Object.assign(b, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)), { source: 'override' });
			if (rest.form !== undefined || rest.catchForm !== undefined || rest.tier !== undefined || rest.start !== undefined) {
				if (!dex[b.form] || !dex[b.catchForm]) {
					problem(`Unknown form "${b.form}" or "${b.catchForm}" in override #${i + 1}, so the boss was not rebuilt.\nFix at a computer: correct the form in data/overrides.json.`);
				} else {
					// Same formula as a new boss, so a later `add` of it replaces this one.
					const r = makeBoss(
						{ key: b.form, catchKey: b.catchForm, shadow: b.shadow, max: b.max, costume: b.costume },
						{ battle: b.battle, tier: b.tier, start: b.start, end: b.end, eventIds: [], shiny: b.shiny },
						dex,
					);
					if (bosses.some((x) => x !== b && x.id === r.id)) {
						problem(`Override #${i + 1} would give ${r.name} the same id as another boss, so it kept its old id.\nFix at a computer: look for a duplicate in data/overrides.json.`);
					} else b.id = r.id;
					if (rest.form !== undefined || rest.catchForm !== undefined) Object.assign(b, { name: r.name, catchName: r.catchName, sprite: r.sprite, weather: r.weather, cp: r.cp });
				}
			}
			const stats = dex[b.form]?.catchStats;
			if (ivFloor !== undefined) {
				if (stats) {
					b.cp.min = cpAt(stats, ivFloor, 20);
					b.cp.boostedMin = b.battle === 'max' ? null : cpAt(stats, ivFloor, 25);
				} else problem(`Unknown form "${b.form}" in an override, so ivFloor was not applied.\nFix at a computer: correct the form in data/overrides.json.`);
			}
			if (cp) b.cp = { ...cp };
		}
	});

	return { bosses, events, problems };
}
