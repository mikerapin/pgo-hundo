import type { Problem } from './problems.ts';

const LINK = 'https://github.com/mikerapin/pgo-hundo/blob/main/data/overrides.json';
const LIMIT = 4000;

export function diffProblems(prev: Problem[], next: Problem[]): { opened: Problem[]; resolved: Problem[] } {
	const had = new Set(prev.map((p) => p.id));
	const has = new Set(next.map((p) => p.id));
	return { opened: next.filter((p) => !had.has(p.id)), resolved: prev.filter((p) => !has.has(p.id)) };
}

export function formatAlert(opened: Problem[], resolved: Problem[]): string | null {
	const lines = [...opened.map((p) => p.message), ...resolved.map((p) => `Fixed: ${p.message}`)];
	if (!lines.length) return null;
	const tail = `\n${LINK}`;
	let n = lines.length;
	const text = () => lines.slice(0, n).join('\n') + (n < lines.length ? `\n…and ${lines.length - n} more.` : '') + tail;
	while (text().length > LIMIT && n > 0) n--;
	return text();
}

export async function sendTelegram(text: string, env: Record<string, string | undefined> = process.env): Promise<void> {
	const token = env.TELEGRAM_BOT_TOKEN;
	const chat = env.TELEGRAM_CHAT_ID;
	if (!token || !chat) {
		console.log(text);
		return;
	}
	const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ chat_id: chat, text }),
		signal: AbortSignal.timeout(15000),
	});
	if (!res.ok) throw new Error(`Telegram sendMessage failed with status ${res.status}`);
}

/**
 * Sends the alert for the change from `prev` to `next`, plus a `sprites` problem when downloads failed, then saves
 * the problems. A failed send only warns and skips the save, so the next run sends the alert again.
 */
export async function deliver(
	prev: Problem[],
	next: Problem[],
	spritesFailed: number,
	save: (problems: Problem[]) => void,
	env: Record<string, string | undefined> = process.env,
): Promise<void> {
	const problems = spritesFailed
		? [...next, { id: 'sprites', message: `Couldn't download ${spritesFailed} sprite(s); those bosses show no picture until the next run.` }]
		: next;
	const { opened, resolved } = diffProblems(prev, problems);
	const text = formatAlert(opened, resolved);
	if (text) {
		try {
			await sendTelegram(text, env);
		} catch (e) {
			console.warn(`Couldn't send the Telegram alert (${e instanceof Error ? e.message : e}); the next run sends it again.`);
			return;
		}
	}
	if (JSON.stringify(problems) !== JSON.stringify(prev)) save(problems);
}
