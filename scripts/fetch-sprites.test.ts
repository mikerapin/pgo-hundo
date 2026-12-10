import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchSprites } from './fetch-sprites.mjs';

afterEach(() => vi.unstubAllGlobals());

describe('fetchSprites', () => {
	it('returns the ids it couldn’t download, after trying the rest', async () => {
		const pub = mkdtempSync(join(tmpdir(), 'sprites-'));
		for (const d of ['data', 'fixtures', 'sprites']) mkdirSync(join(pub, d));
		writeFileSync(join(pub, 'data', 'bosses.json'), JSON.stringify({ bosses: [{ sprite: 1 }, { sprite: 2 }, { sprite: 3 }] }));
		writeFileSync(join(pub, 'sprites', '1.png'), '');
		const fetch = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ ok: false, status: 404 });
		vi.stubGlobal('fetch', fetch);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'log').mockImplementation(() => {});
		expect(await fetchSprites(pub)).toEqual([2, 3]);
		expect(fetch).toHaveBeenCalledTimes(2);
		vi.restoreAllMocks();
	});
});
