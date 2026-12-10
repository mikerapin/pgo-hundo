/** GETs JSON with a 30-second timeout, trying once more 2 seconds after any failure. */
export async function getJson(url: string, headers: Record<string, string> = {}): Promise<{ body: unknown; headers: Headers }> {
	let last: unknown;
	for (let i = 0; i < 2; i++) {
		if (i) await new Promise((r) => setTimeout(r, 2000));
		try {
			const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
			if (!res.ok) {
				// Unread bodies hold the connection open.
				await res.body?.cancel();
				throw new Error(`HTTP ${res.status}`);
			}
			return { body: await res.json(), headers: res.headers };
		} catch (e) {
			last = e;
		}
	}
	throw last;
}
