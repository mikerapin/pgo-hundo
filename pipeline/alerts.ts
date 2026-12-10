import { appendFileSync } from 'node:fs';
import type { Problem } from './problems.ts';

// Each alert ends with the edit page, where its problem can be fixed.
const LINK = 'https://hundo.confusing.space/edit';
const LIMIT = 4000;

/** A problem saved as unsent never went out: it opens again, and its going away isn't news. */
export function diffProblems(prev: Problem[], next: Problem[]): { opened: Problem[]; resolved: Problem[] } {
	const sent = prev.filter((p) => !p.unsent);
	const had = new Set(sent.map((p) => p.id));
	const has = new Set(next.map((p) => p.id));
	return { opened: next.filter((p) => !had.has(p.id)), resolved: sent.filter((p) => !has.has(p.id)) };
}

export function formatAlert(opened: Problem[], resolved: Problem[]): string | null {
	// A message's first line says what happened and its second what happens next or what to do, so a cleared one (fixed, or no longer true) repeats only the first.
	const lines = [...opened.map((p) => p.message), ...resolved.map((p) => `Cleared: ${p.message.split('\n')[0]}`)];
	if (!lines.length) return null;
	const tail = `\n\n${LINK}`;
	let n = lines.length;
	const text = () => lines.slice(0, n).join('\n\n') + (n < lines.length ? `\n\n…and ${lines.length - n} more.` : '') + tail;
	while (text().length > LIMIT && n > 0) n--;
	return text();
}

class NoSecrets extends Error {
	constructor() {
		super('Telegram secrets are missing; alerts are not being sent.');
	}
}

/** Sends the text to the Telegram chat. Without the secrets it prints the text instead, except in CI, where it throws. */
export async function sendTelegram(text: string, env: Record<string, string | undefined> = process.env): Promise<void> {
	const token = env.TELEGRAM_BOT_TOKEN;
	const chat = env.TELEGRAM_CHAT_ID;
	if (!token || !chat) {
		if (env.CI) throw new NoSecrets();
		console.log(text);
		return;
	}
	const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ chat_id: chat, text }),
		signal: AbortSignal.timeout(15000),
	});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

/**
 * Sends the alert for the change from `prev` to `next`, plus a `sprites` problem when downloads failed, then saves
 * the problems. A failed send prints the text and a GitHub error, sets the step output alert_failed=true (so the job
 * ends red), and saves the earlier problems plus the new ones marked unsent, so the next run sends the alert again
 * and a new problem's state (the drop:raids baseline) survives.
 */
export async function deliver(
	prev: Problem[],
	next: Problem[],
	spritesFailed: number,
	save: (problems: Problem[]) => void,
	env: Record<string, string | undefined> = process.env,
): Promise<void> {
	const problems = spritesFailed
		? [...next, { id: 'sprites', message: `Couldn't download ${spritesFailed} sprite(s), so those bosses show no picture.\nClears by itself on a later run.` }]
		: next;
	const { opened, resolved } = diffProblems(prev, problems);
	const text = formatAlert(opened, resolved);
	if (text) {
		try {
			await sendTelegram(text, env);
		} catch (e) {
			console.log(text);
			console.log(e instanceof NoSecrets ? `::error::${e.message}` : `::error::Telegram alert failed: ${e instanceof Error ? e.message : e}`);
			if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, 'alert_failed=true\n');
			save([...prev.filter((p) => !opened.some((o) => o.id === p.id)), ...opened.map((p) => ({ ...p, unsent: true as const }))]);
			return;
		}
	}
	// Problems carried over from an earlier run can still be marked unsent; they went out with this alert.
	const saved = problems.map(({ unsent: _, ...p }) => p);
	if (JSON.stringify(saved) !== JSON.stringify(prev)) save(saved);
}

/**
 * The problems to save after a fatal error: the last run's, with this error in place of any earlier one. Diffed like
 * the rest, so a run that keeps failing the same way alerts once.
 */
export const withFatal = (prev: Problem[], e: Error): Problem[] => [
	...prev.filter((p) => !p.id.startsWith('fatal:')),
	{ id: `fatal:${e.name}`, message: e.message },
];
