import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deliver, diffProblems, formatAlert, sendTelegram, withFatal } from './alerts.ts';
import type { Problem } from './problems.ts';
import { NoPokedex, OverridesInvalid } from './run.ts';

const p = (id: string, message = `msg ${id}`) => ({ id, message });
const LINK = 'https://mikerapin.github.io/pgo-hundo/';
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});
const outputFile = () => join(mkdtempSync(join(tmpdir(), 'gh-output-')), 'out');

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
		expect(formatAlert([p('a')], [p('b')])).toBe(`msg a\n\nCleared: msg b\n\n${LINK}`);
	});
	it('prints only the first line of a resolved problem, both lines of an opened one, and a blank line between problems', () => {
		const two = (id: string) => p(id, `first ${id}\nsecond ${id}`);
		expect(formatAlert([two('a'), p('c')], [two('b')])).toBe(`first a\nsecond a\n\nmsg c\n\nCleared: first b\n\n${LINK}`);
		expect(formatAlert([], [two('b')])).not.toContain('second b');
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
	const sprites = { id: 'sprites', message: "Couldn't download 2 sprite(s), so those bosses show no picture.\nClears by itself on a later run." };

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
	it('on a failed send, saves the new problems as unsent, prints a GitHub error, and sets alert_failed', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const save = vi.fn();
		const out = outputFile();
		await expect(deliver([], [p('a')], 0, save, { ...env, GITHUB_OUTPUT: out })).resolves.toBeUndefined();
		expect(save).toHaveBeenCalledWith([{ ...p('a'), unsent: true }]);
		expect(log.mock.calls.map((c) => c[0])).toEqual([`msg a\n\n${LINK}`, '::error::Telegram alert failed: HTTP 500']);
		expect(readFileSync(out, 'utf8')).toBe('alert_failed=true\n');
	});
	it('treats a timeout like any failed send', async () => {
		// Node's DOMException is an Error; jsdom's, in this test run, isn't.
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })));
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const save = vi.fn();
		await deliver([], [p('a')], 0, save, env);
		expect(save).toHaveBeenCalledWith([{ ...p('a'), unsent: true }]);
		expect(log).toHaveBeenLastCalledWith('::error::Telegram alert failed: The operation was aborted due to timeout');
	});
	it('in CI, counts missing secrets as a failed send', async () => {
		const fetch = vi.fn();
		vi.stubGlobal('fetch', fetch);
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const save = vi.fn();
		const out = outputFile();
		for (const secrets of [{}, { TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '' }]) {
			await deliver([], [p('a')], 0, save, { ...secrets, CI: 'true', GITHUB_OUTPUT: out });
		}
		expect(fetch).not.toHaveBeenCalled();
		expect(save).toHaveBeenLastCalledWith([{ ...p('a'), unsent: true }]);
		expect(log).toHaveBeenLastCalledWith('::error::Telegram secrets are missing; alerts are not being sent.');
		expect(readFileSync(out, 'utf8')).toBe('alert_failed=true\nalert_failed=true\n');
		// With nothing to send, there's nothing to fail.
		await deliver([p('a')], [p('a')], 0, save, { CI: 'true', GITHUB_OUTPUT: out });
		expect(readFileSync(out, 'utf8')).toBe('alert_failed=true\nalert_failed=true\n');
	});
	it('keeps a raid drop and its baseline through a failed send, then sends it on the next run', async () => {
		const drop = { id: 'drop:raids', message: 'Live raid bosses fell from 12 to 2.', baseline: 12 };
		const kept = p('k');
		const gone = p('g');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 500 }).mockResolvedValue({ ok: true, status: 200 });
		vi.stubGlobal('fetch', fetch);
		let saved: Problem[] = [];
		const save = (ps: Problem[]) => (saved = ps);

		await deliver([kept, gone], [kept, drop], 0, save, env);
		expect(saved).toEqual([kept, gone, { ...drop, unsent: true }]);

		// The next run still sees the drop (checks.ts reads its baseline from here) and sends it, with the fix it missed.
		await deliver(saved, [kept, drop], 0, save, env);
		const text = JSON.parse(fetch.mock.calls[1][1].body).text;
		expect(text).toContain(drop.message);
		expect(text).toContain(`Cleared: ${gone.message}`);
		expect(saved).toEqual([kept, drop]);
	});
	it('says nothing about an unsent problem that went away', () => {
		expect(diffProblems([{ ...p('a'), unsent: true }], [])).toEqual({ opened: [], resolved: [] });
	});
	it('opens a sprites problem when downloads failed, and resolves it once they work', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const save = vi.fn();
		await deliver([p('a')], [p('a')], 2, save, {});
		expect(save).toHaveBeenLastCalledWith([p('a'), sprites]);
		expect(log).toHaveBeenLastCalledWith(`${sprites.message}\n\n${LINK}`);
		await deliver([p('a'), sprites], [p('a')], 0, save, {});
		expect(save).toHaveBeenLastCalledWith([p('a')]);
		expect(log).toHaveBeenLastCalledWith(`Cleared: Couldn't download 2 sprite(s), so those bosses show no picture.\n\n${LINK}`);
		log.mockRestore();
	});
});

describe('withFatal', () => {
	const env = { TELEGRAM_BOT_TOKEN: 'tok', TELEGRAM_CHAT_ID: '1' };
	const sent = (fetch: ReturnType<typeof vi.fn>) => fetch.mock.calls.map((c) => JSON.parse(c[1].body).text);

	it('alerts a fatal error once, keeps the other problems, and says when it is fixed', async () => {
		const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
		vi.stubGlobal('fetch', fetch);
		let saved: Problem[] = [p('a')];
		const save = (x: Problem[]) => {
			saved = x;
		};
		const err = new OverridesInvalid('0.until: not a valid time');
		await deliver(saved, withFatal(saved, err), 0, save, env);
		await deliver(saved, withFatal(saved, err), 0, save, env);
		expect(sent(fetch)).toEqual([`${err.message}\n\n${LINK}`]);
		expect(saved).toEqual([p('a'), { id: 'fatal:OverridesInvalid', message: err.message }]);
		await deliver(saved, [p('a')], 0, save, env);
		expect(sent(fetch)[1]).toBe(`Cleared: ${err.message.split("\n")[0]}\n\n${LINK}`);
	});

	it('replaces an earlier fatal error with a new one', () => {
		const first = withFatal([p('a')], new OverridesInvalid('x'));
		expect(withFatal(first, new NoPokedex()).map((x) => x.id)).toEqual(['a', 'fatal:NoPokedex']);
	});
});
