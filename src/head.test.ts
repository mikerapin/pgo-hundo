import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';

// The head script in index.html sets the theme and font before the first paint; run it as the page would.
const html = readFileSync('index.html', 'utf8');
const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];
const run = () => new Function(script)();
const font = () => document.documentElement.dataset.font;

afterEach(() => {
  delete document.documentElement.dataset.font;
  delete document.documentElement.dataset.theme;
});

describe('head script', () => {
  it('starts in Digital and keeps a saved Clean', () => {
    run();
    expect(font()).toBe('digital');
    localStorage.setItem('pgo-hundo-font', 'clean');
    run();
    expect(font()).toBe('clean');
    localStorage.setItem('pgo-hundo-font', 'bogus');
    run();
    expect(font()).toBe('digital');
  });
});
