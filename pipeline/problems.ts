// baseline: for drop:raids, the live raid count before the drop.
// unsent: saved after a failed Telegram send, so the next run sends it again.
export type Problem = { id: string; message: string; baseline?: number; unsent?: true };
