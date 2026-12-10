export type Stats = { atk: number; def: number; sta: number };

export const CPM = { 20: 0.5974, 25: 0.667934 };

export function cpAt(stats: Stats, iv: number, level: 20 | 25): number {
	const cpm = CPM[level];
	const cp = ((stats.atk + iv) * Math.sqrt(stats.def + iv) * Math.sqrt(stats.sta + iv) * cpm * cpm) / 10;
	return Math.max(10, Math.floor(cp));
}

/** Raid range at level 20, plus level 25 when weather boosted. `floor` is the minimum IV (null when unknown). */
export function bossCp(
	stats: Stats,
	opts: { floor: number | null; boosted: boolean },
): { min: number | null; max: number; boostedMin: number | null; boostedMax: number | null } {
	const { floor, boosted } = opts;
	return {
		min: floor === null ? null : cpAt(stats, floor, 20),
		max: cpAt(stats, 15, 20),
		boostedMin: boosted && floor !== null ? cpAt(stats, floor, 25) : null,
		boostedMax: boosted ? cpAt(stats, 15, 25) : null,
	};
}
