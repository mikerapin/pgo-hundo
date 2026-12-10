import { afterEach, describe, expect, it, vi } from 'vitest';
import { getJson } from './http.ts';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('getJson', () => {
	it('waits 2 seconds before its one retry, and cancels the failed body', async () => {
		vi.useFakeTimers();
		const cancel = vi.fn().mockResolvedValue(undefined);
		const fetch = vi.fn()
			.mockResolvedValueOnce({ ok: false, status: 502, body: { cancel } })
			.mockResolvedValueOnce({ ok: true, status: 200, headers: new Headers({ 'last-modified': 'x' }), json: async () => [1] });
		vi.stubGlobal('fetch', fetch);
		const got = getJson('https://example.test/a.json');
		await vi.advanceTimersByTimeAsync(1999);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(cancel).toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(fetch).toHaveBeenCalledTimes(2);
		const { body, headers } = await got;
		expect(body).toEqual([1]);
		expect(headers.get('last-modified')).toBe('x');
	});
	it('throws the last error after two failures', async () => {
		vi.useFakeTimers();
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
		const got = expect(getJson('https://example.test/a.json')).rejects.toThrow('down');
		await vi.advanceTimersByTimeAsync(2000);
		await got;
	});
});
