import { afterEach, describe, expect, it, vi } from 'vitest';
import { deliver, diffProblems, formatAlert, sendTelegram } from './alerts.ts';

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

describe('deliver', () => {
	const env = { TELEGRAM_BOT_TOKEN: 'tok', TELEGRAM_CHAT_ID: '1' };
	const sprites = { id: 'sprites', message: "Couldn't download 2 sprite(s); those bosses show no picture until the next run." };

	it('saves the problems after the alert is sent, and only when they changed', async () => {
		const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
		vi.stubGlobal('fetch', fetch);
		const save = vi.fn();
		await deliver([], [p('a')], 0, save, env);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(save).toHaveBeenCalledWith([p('a')]);
		save.mockClear();
		await deliver([p('a')], [p('a')], 0, save, env);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(save).not.toHaveBeenCalled();
	});
	it('skips the save when the send fails, so the next run sends it again', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const save = vi.fn();
		await expect(deliver([], [p('a')], 0, save, env)).resolves.toBeUndefined();
		expect(save).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledWith(expect.stringContaining('500'));
		warn.mockRestore();
	});
	it('opens a sprites problem when downloads failed, and resolves it once they work', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const save = vi.fn();
		await deliver([p('a')], [p('a')], 2, save, {});
		expect(save).toHaveBeenLastCalledWith([p('a'), sprites]);
		expect(log).toHaveBeenLastCalledWith(`${sprites.message}\n${LINK}`);
		await deliver([p('a'), sprites], [p('a')], 0, save, {});
		expect(save).toHaveBeenLastCalledWith([p('a')]);
		expect(log).toHaveBeenLastCalledWith(`Fixed: ${sprites.message}\n${LINK}`);
		log.mockRestore();
	});
});
