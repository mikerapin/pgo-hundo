import { afterEach, describe, expect, it, vi } from 'vitest';
import { diffProblems, formatAlert, sendTelegram } from './alerts.ts';

const p = (id: string, message = `msg ${id}`) => ({ id, message });
const LINK = 'https://github.com/mikerapin/pgo-hundo/blob/main/data/overrides.json';
afterEach(() => vi.unstubAllGlobals());

describe('diffProblems', () => {
	it('opens nothing when the ids match', () => {
		expect(diffProblems([p('a'), p('b')], [p('b', 'changed'), p('a')])).toEqual({ opened: [], resolved: [] });
	});
	it('splits new and gone problems', () => {
		expect(diffProblems([p('a'), p('b')], [p('b'), p('c')])).toEqual({ opened: [p('c')], resolved: [p('a')] });
	});
});

describe('formatAlert', () => {
	it('returns null when nothing changed', () => expect(formatAlert([], [])).toBeNull());
	it('lists opened, then fixed, then the link', () => {
		expect(formatAlert([p('a')], [p('b')])).toBe(`msg a\nFixed: msg b\n${LINK}`);
	});
	it('stays under 4,000 characters with 500 problems and says how many it dropped', () => {
		const many = Array.from({ length: 500 }, (_, i) => p(`x${i}`, `Problem number ${i} with some padding text to take room`));
		const t = formatAlert(many, [])!;
		expect(t.length).toBeLessThanOrEqual(4000);
		expect(t.endsWith(`\n${LINK}`)).toBe(true);
		const shown = t.split('\n').filter((l) => l.startsWith('Problem')).length;
		expect(t).toContain(`…and ${500 - shown} more.`);
		expect(shown).toBeGreaterThan(0);
	});
});

describe('sendTelegram', () => {
	it('prints instead of sending when env is unset or empty', async () => {
		const fetch = vi.fn();
		vi.stubGlobal('fetch', fetch);
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		await sendTelegram('hi', { TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '' });
		await sendTelegram('hi', { TELEGRAM_BOT_TOKEN: 't' });
		expect(fetch).not.toHaveBeenCalled();
		expect(log).toHaveBeenCalledWith('hi');
		log.mockRestore();
	});
	it('posts to the bot URL with chat_id', async () => {
		const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
		vi.stubGlobal('fetch', fetch);
		await sendTelegram('hi', { TELEGRAM_BOT_TOKEN: 'tok', TELEGRAM_CHAT_ID: '42' });
		const [url, init] = fetch.mock.calls[0];
		expect(url).toContain('/bottok/sendMessage');
		expect(JSON.parse(init.body)).toMatchObject({ chat_id: '42', text: 'hi' });
	});
	it('gives up after 15 seconds', async () => {
		const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
		vi.stubGlobal('fetch', fetch);
		const timeout = vi.spyOn(AbortSignal, 'timeout');
		await sendTelegram('hi', { TELEGRAM_BOT_TOKEN: 'tok', TELEGRAM_CHAT_ID: '42' });
		expect(timeout).toHaveBeenCalledWith(15000);
		expect(fetch.mock.calls[0][1].signal).toBe(timeout.mock.results[0].value);
		timeout.mockRestore();
	});
	it('throws on a non-2xx response without leaking the token', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));
		const err = await sendTelegram('hi', { TELEGRAM_BOT_TOKEN: 'secret', TELEGRAM_CHAT_ID: '1' }).catch((e) => e);
		expect(err.message).toContain('401');
		expect(err.message).not.toContain('secret');
	});
});
