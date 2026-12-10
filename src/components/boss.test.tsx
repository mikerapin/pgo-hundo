import { render, screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { loadFixture } from '../test/loadFixture';
import type { Boss } from '../data/schema';
import { BossBox } from './BossBox';
import { CompactList } from './CompactList';
import { SectionView } from './SectionView';

const find = (fx: string, name: string): Boss => {
  const b = loadFixture(fx).bosses.find((x) => x.name === name);
  if (!b) throw new Error(`${name} missing in ${fx}`);
  return b;
};
const text = (b: Boss) => render(<BossBox boss={b} />).container.textContent ?? '';

describe('BossBox', () => {
  it('shows Regidrago hundo and weather', () => {
    const t = text(find('normal-day', 'Regidrago'));
    for (const s of ['1699', 'lowest 1614', 'Windy', '2124', '★ Shiny available']) expect(t).toContain(s);
  });
  it('Dynamax Eevee has no weather boost', () => {
    const t = text(find('normal-day', 'Dynamax Eevee'));
    expect(t).toContain('No weather boost in Max Battles');
    expect(t).toContain('1-star Max Battle');
    expect(t).not.toContain('lowest 7');
  });
  it('Mega Falinks shows the floor note and no lowest', () => {
    const t = text(find('super-mega-raid-day', 'Mega Falinks'));
    expect(t).toContain('Super Mega raids give higher IVs than normal raids. Exact floor numbers are not available.');
    expect(t).not.toContain('lowest');
  });
  it('Mega Slowbro names the catch', () => {
    expect(text(find('normal-day', 'Mega Slowbro'))).toContain('You catch Slowbro');
  });
  it('normal raids have no floor note', () => {
    expect(text(find('normal-day', 'Regidrago'))).not.toContain('floor');
  });
  it('is a group named by the boss, with a sized sprite', () => {
    // A boss can show twice on one page (live now and in a coming-up fold), so name ids must not repeat.
    const b = find('normal-day', 'Regidrago');
    render(<><BossBox boss={b} /><BossBox boss={b} /></>);
    const boxes = screen.getAllByRole('group', { name: 'Regidrago' });
    expect(boxes).toHaveLength(2);
    expect(boxes[0].getAttribute('aria-labelledby')).not.toBe(boxes[1].getAttribute('aria-labelledby'));
    const img = boxes[0].querySelector('img')!;
    expect([img.getAttribute('width'), img.getAttribute('height')]).toEqual(['84', '84']);
  });
});

describe('CompactList', () => {
  it('shows Kartana region', () => {
    const { container } = render(<CompactList bosses={[find('go-fest-2026-sunday', 'Kartana')]} />);
    expect(container.textContent).toContain('Northern Hemisphere only');
    expect(container.textContent).toContain('2101');
    expect(container.textContent).toContain('★ Shiny available');
  });
  it('labels each row value for screen readers', () => {
    const b = find('normal-day', 'Regidrago');
    const { container } = render(<CompactList bosses={[b]} />);
    const [hundo, weather] = [...container.querySelectorAll('.crow .cnums > div')].map((d) => d.textContent);
    expect(hundo).toMatch(/^Hundo\s*1699/);
    expect(weather).toMatch(/^Weather\s*2124/);
  });
});

describe('SectionView keys', () => {
  it('keeps the DOM node for a surviving boss', () => {
    const fx = loadFixture('go-tour-kalos').bosses;
    const A = fx.find((b) => b.name === "Calem's Hat Pikachu")!;
    const B = fx.find((b) => b.name === "Serena's Hat Pikachu")!;
    const sec = (bosses: Boss[]) => ({ id: 's', title: 'T', span: null, bosses, compact: true, blockId: null });
    const { container, rerender } = render(<SectionView section={sec([A, B])} />);
    const row = () => container.querySelector(`[data-boss-id="${B.id}"]`);
    const before = row();
    expect(before).not.toBeNull();
    rerender(<SectionView section={sec([B])} />);
    expect(row()).toBe(before);
  });
});
