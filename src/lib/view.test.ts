import type { Boss, BossesFile } from '../data/schema';
import { loadFixture } from '../test/loadFixture';
import { blockPreview, buildView, filterView, type Section, type View } from './view';

const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi);
const titles = (ss: Section[]) => ss.map((s) => s.title);
const names = (ss: Section[]) => ss.flatMap((s) => s.bosses.map((b) => b.name));
const section = (v: View, title: string) => v.sections.find((s) => s.title === title)!;
const folds = (v: View) => v.folds.map(({ what, when }) => ({ what, when }));
const allSections = (v: View) => [
  ...v.sections, ...v.folds.flatMap((f) => f.sections), ...(v.tomorrow?.sections ?? []), ...v.comingUp.flatMap((f) => f.sections),
];
const ROTATION = ['5-star raid', 'Mega raid', 'Shadow 5-star raid', '3-star raid', '1-star raid'];

describe('buildView: normal day', () => {
  const data = loadFixture('normal-day');

  it('orders rotation sections and shows when raids change', () => {
    const v = buildView(data, at(2026, 12, 10, 12, 30));
    expect(titles(v.sections)).toEqual(ROTATION);
    expect(v.sections.map((s) => s.id)).toEqual(ROTATION.map((t) => `main-${t.replace(/ /g, '-').toLowerCase()}`));
    expect(v.sections.map((s) => s.span)).toEqual([null, null, null, null, null]);
    expect(v.banner).toEqual({ kind: 'rotation', at: 'Tue Dec 15, 10:00 PM' });
    expect([v.folds, v.tabs, v.jump, v.tomorrow, v.empty]).toEqual([[], null, [], null, false]);
    // Section order comes from the rules, not from the file.
    expect(titles(buildView({ ...data, bosses: [...data.bosses].reverse() }, at(2026, 12, 10, 12, 30)).sections)).toEqual(ROTATION);
  });

  it('puts Raid Hour first, once, with its own span and banner', () => {
    const v = buildView(data, at(2026, 12, 9, 18, 12));
    const s = v.sections[0];
    expect({ title: s.title, span: s.span, n: s.bosses.length, compact: s.compact, id: s.id })
      .toEqual({ title: 'Raid Hour', span: '6 to 7 PM', n: 7, compact: true, id: 'main-raid-hour' });
    expect(v.banner).toEqual({ kind: 'event', event: 'Raid Hour', until: '7:00 PM' });
    expect(titles(v.sections.slice(1))).toEqual(ROTATION);
    expect(names([section(v, '5-star raid')])).toEqual(['Regidrago']);
    expect(v.folds).toEqual([]);
  });

  it('gives the rotation banner the earliest end, or none when no live boss has one', () => {
    const v = buildView(data, at(2026, 12, 16, 12)); // only the undated 3-star and 1-star are live
    expect([v.banner, v.empty]).toEqual([{ kind: 'none' }, false]);
    const d = loadFixture('normal-day');
    d.bosses.find((b) => b.name === 'Mega Slowbro')!.end = '2026-12-13T22:00';
    expect(buildView(d, at(2026, 12, 10, 12, 30)).banner).toEqual({ kind: 'rotation', at: 'Sun Dec 13, 10:00 PM' });
  });

  it('drops Raid Hour at 7:00 PM sharp', () => {
    const v = buildView(data, at(2026, 12, 9, 19));
    expect(titles(v.sections)).not.toContain('Raid Hour');
    expect(v.banner.kind).toBe('rotation');
  });

  it('compacts a section only past 4 bosses', () => {
    const raidHour = (keep: number) => {
      const d = loadFixture('normal-day');
      let k = 0;
      d.bosses = d.bosses.filter((b) => !b.eventIds.includes('raid-hour-2026-12-09') || k++ < keep);
      return buildView(d, at(2026, 12, 9, 18, 12)).sections[0];
    };
    expect([raidHour(4).compact, raidHour(5).compact]).toEqual([false, true]);
  });

  it('is empty before the rotation starts, with the next event coming up', () => {
    const v = buildView(data, at(2026, 12, 9, 5));
    expect(v.empty).toBe(true);
    expect(v.sections).toEqual([]);
    expect(v.banner).toEqual({ kind: 'none' });
    expect(v.comingUp[0].what).toBe('Raid Hour');
  });

  it('puts Max Monday first', () => {
    const v = buildView(data, at(2026, 12, 14, 9, 40));
    expect(v.sections[0].title).toBe('Max Monday');
    expect(v.sections[0].span).toBe('6 AM to 9 PM');
    expect(v.sections[0].bosses.map((b) => [b.name, b.cp.boostedMax])).toEqual([['Dynamax Eevee', null]]);
    expect(v.banner).toEqual({ kind: 'event', event: 'Max Monday', until: '9:00 PM' });
  });

  it('lists coming-up events by start, naming a lone boss', () => {
    const now = at(2026, 12, 10, 12, 30);
    const v = buildView(data, now);
    expect(v.comingUp[0]).toMatchObject({ what: 'Max Monday: Dynamax Eevee', when: 'Mon Dec 14, 6:00 AM to 9:00 PM' });
    expect(v.comingUp.map((f) => f.what)).toEqual(['Max Monday: Dynamax Eevee', 'Raid Hour: Ho-Oh']);
    expect(v.comingUp[1].sections.map((s) => s.id)).toEqual(['soon-raid-hour-2026-12-16-5-star-raid']);
    expect(buildView({ ...data, events: [...data.events].reverse() }, now).comingUp.map((f) => f.what))
      .toEqual(['Max Monday: Dynamax Eevee', 'Raid Hour: Ho-Oh']);
  });

  it('gives a window that spans days both of its dates', () => {
    const d = loadFixture('normal-day');
    d.events.push({ id: 'lugia', name: 'Lugia in 5-star Raid Battles', kind: 'other', start: '2026-12-16T06:00', end: '2026-12-22T22:00', featured: false, blocks: [] });
    const v = buildView(d, at(2026, 12, 10, 12, 30));
    expect(v.comingUp.map((f) => f.when)).toEqual([
      'Mon Dec 14, 6:00 AM to 9:00 PM', 'Wed Dec 16, 6:00 AM to Tue Dec 22, 10:00 PM', 'Wed Dec 16, 6:00 PM to 7:00 PM',
    ]);
  });

  it('looks 14 days ahead, inclusive', () => {
    const soon = (d: Date) => buildView(data, d).comingUp.map((f) => f.when);
    const dec16 = 'Wed Dec 16, 6:00 PM to 7:00 PM';
    expect(soon(at(2026, 12, 2, 18))).toContain(dec16); // exactly 14 days out
    expect(soon(at(2026, 12, 2, 17, 59))).not.toContain(dec16);
  });

  it('is stale past 48 hours since the update', () => {
    // updatedAt 2026-12-09T20:17Z is 3:17 PM in New York.
    expect(buildView(data, at(2026, 12, 12, 12)).stale).toBe(true);
    expect(buildView(data, at(2026, 12, 10, 12, 30)).stale).toBe(false);
    expect(buildView(data, at(2026, 12, 11, 15, 16)).stale).toBe(false);
    expect(buildView(data, at(2026, 12, 11, 15, 18)).stale).toBe(true);
    expect(buildView(data, at(2026, 12, 10, 12, 30)).updatedAt.toISOString()).toBe('2026-12-09T20:17:00.000Z');
  });
});

describe('buildView: GO Tour', () => {
  const data = loadFixture('go-tour-kalos');

  it('shows the headline, the live hour, then the rest of the day', () => {
    const v = buildView(data, at(2026, 2, 28, 13, 20));
    expect(v.sections.map(({ title, span, blockId }) => ({ title, span, blockId }))).toEqual([
      { title: 'Super Mega raid', span: 'all day', blockId: null },
      { title: 'Mega raid', span: '1 to 2 PM', blockId: 'go-tour-kalos-sat-h13' },
      { title: '5-star raid', span: 'all day', blockId: null },
      { title: '1-star raid', span: 'all day', blockId: null },
    ]);
    expect(names([section(v, 'Mega raid')])).toEqual(['Mega Gardevoir', 'Mega Gallade']);
    expect(v.banner).toEqual({ kind: 'featured', event: 'GO Tour: Kalos', focus: 'Mega Gardevoir and Mega Gallade', until: '2:00 PM' });
    expect(v.folds).toEqual([]);
  });

  it('has no tabs or jump buttons with a single block', () => {
    const d = loadFixture('go-tour-kalos');
    const sat = d.events.find((e) => e.id === 'go-tour-kalos-sat')!;
    sat.blocks = sat.blocks.filter((bl) => bl.id === 'go-tour-kalos-sat-h13');
    const v = buildView(d, at(2026, 2, 28, 13, 20));
    expect([v.tabs, v.jump]).toEqual([null, []]);
    expect(section(v, 'Mega raid').span).toBe('1 to 2 PM');
  });

  it('falls back to the block or event name when no boss supplies the focus', () => {
    const d = loadFixture('go-tour-kalos');
    for (const b of d.bosses.filter((x) => x.blockId === 'go-tour-kalos-sat-h13')) b.start = '2026-02-28T13:30';
    const v = buildView(d, at(2026, 2, 28, 13, 20));
    expect(v.banner).toMatchObject({ focus: 'Gardevoir, Gallade', until: '2:00 PM' });
    expect(titles(v.sections)).not.toContain('Mega raid');

    const m = loadFixture('max-battle-day');
    for (const b of m.bosses.filter((x) => x.eventIds.length)) b.start = '2026-12-12T15:00';
    expect(buildView(m, at(2026, 12, 12, 14, 40)).banner).toMatchObject({ focus: 'Max Battle Day' });
  });

  it('has block tabs and jump buttons', () => {
    const v = buildView(data, at(2026, 2, 28, 13, 20));
    expect(v.tabs!.items.length).toBe(9);
    expect(v.tabs!.items.map((i) => i.state)).toEqual(['past', 'past', 'past', 'now', ...Array(5).fill('future')]);
    expect(v.tabs!.liveId).toMatch(/-h13$/);
    expect(v.tabs!.eventId).toBe('go-tour-kalos-sat');
    expect(v.tabs!.label).toBe('Schedule, Saturday');
    expect(v.tabs!.items[3]).toEqual({ id: 'go-tour-kalos-sat-h13', label: 'Gardevoir, Gallade', time: '1 to 2 PM', state: 'now' });
    expect(v.jump).toEqual([
      { sectionId: 'main-super-mega-raid', label: 'Super Mega' },
      { sectionId: 'main-mega-raid', label: 'Mega' },
      { sectionId: 'main-5-star-raid', label: '5-star' },
      { sectionId: 'main-1-star-raid', label: '1-star' },
    ]);
  });

  it('folds Sunday under Tomorrow: all-day sections, then each block with its hours', () => {
    const v = buildView(data, at(2026, 2, 28, 13, 20));
    expect(v.tomorrow!.what).toBe('GO Tour: Kalos, Sunday');
    expect(v.tomorrow!.when).toBe('Sun Mar 1, 10 AM to 8:30 PM');
    const t = v.tomorrow!.sections;
    expect(t.map((s) => [s.title, s.span])).toEqual([
      ['5-star raid', 'all day'], ['Super Mega raid', 'all day'], ['1-star raid', 'all day'],
      ['Mega raid', '10 to 11 AM'], ['Mega raid', '11 AM to 12 PM'], ['Mega raid', '12 to 1 PM'], ['Mega raid', '1 to 2 PM'],
      ['Mega raid', '2 to 3 PM'], ['Mega raid', '3 to 4 PM'], ['Mega raid', '4 to 5 PM'], ['Mega raid', '5 to 6 PM'],
      ['5-star raid', '6 to 8:30 PM'], ['Primal raid', '6 to 8:30 PM'],
    ]);
    expect(t[3]).toMatchObject({ id: 'tomorrow-mega-raid', blockId: 'go-tour-kalos-sun-h10' });
    expect(names([t[3]])).toEqual(['Mega Sceptile', 'Mega Blaziken', 'Mega Swampert']);
    expect(names(t)).toHaveLength(data.bosses.filter((b) => b.eventIds.includes('go-tour-kalos-sun')).length);
    expect(v.comingUp).toEqual([]);
    // Blocks go by start time, not file order.
    const d = loadFixture('go-tour-kalos');
    d.events.find((e) => e.id === 'go-tour-kalos-sun')!.blocks.reverse();
    expect(buildView(d, at(2026, 2, 28, 13, 20)).tomorrow!.sections.map((s) => s.span)).toEqual(t.map((s) => s.span));
  });

  it('gives coming-up events their block hours too', () => {
    const soon = buildView(data, at(2026, 2, 26, 12)).comingUp[0];
    expect(soon.what).toBe('GO Tour: Kalos');
    const h10 = soon.sections.find((s) => s.span === '10 to 11 AM')!;
    expect([h10.title, names([h10])]).toEqual(['Mega raid', ['Mega Charizard X', 'Mega Charizard Y']]);
  });

  it('keeps other blocks out of the main column even when their bosses are live', () => {
    const d = loadFixture('go-tour-kalos');
    d.bosses.find((b) => b.name === 'Mega Kangaskhan')!.start = '2026-02-28T10:00';
    const v = buildView(d, at(2026, 2, 28, 13, 20));
    expect(names(v.sections)).not.toContain('Mega Kangaskhan');
    expect(names([section(v, 'Mega raid')])).toEqual(['Mega Gardevoir', 'Mega Gallade']);
  });

  it('moves the list, the banner, and the pressed tab together at 2:00 PM', () => {
    const v = buildView(data, at(2026, 2, 28, 14));
    expect(names([section(v, 'Mega raid')])).toEqual(['Mega Kangaskhan']);
    expect(v.tabs!.items[4].state).toBe('now');
    expect(v.tabs!.items[3].state).toBe('past');
    expect(v.banner).toMatchObject({ focus: 'Mega Kangaskhan', until: '3:00 PM' });
  });

  it('keeps section ids unique across the view', () => {
    const v = buildView(data, at(2026, 2, 28, 13, 20));
    const ids = allSections(v).map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(['main-mega-raid', 'tomorrow-mega-raid']));

    // A live-block section can share a title with an all-day one.
    const d = loadFixture('go-tour-kalos');
    d.bosses.find((b) => b.name === 'Mega Gallade')!.tier = 5;
    const w = buildView(d, at(2026, 2, 28, 13, 20));
    expect(w.sections.map((s) => s.id)).toEqual([
      'main-super-mega-raid', 'main-5-star-raid', 'main-mega-raid', 'main-5-star-raid-2', 'main-1-star-raid',
    ]);
    const wIds = allSections(w).map((s) => s.id);
    expect(new Set(wIds).size).toBe(wIds.length);
    expect(w.jump).toEqual([
      { sectionId: 'main-super-mega-raid', label: 'Super Mega' },
      { sectionId: 'main-5-star-raid', label: '5-star' },
      { sectionId: 'main-mega-raid', label: 'Mega' },
      { sectionId: 'main-1-star-raid', label: '1-star' },
    ]);
  });
});

describe('buildView: GO Wild Area', () => {
  const now = at(2026, 11, 14, 11, 5);

  it('leads with Gigantamax and Dynamax, no tabs, Sunday tomorrow', () => {
    const v = buildView(loadFixture('go-wild-area'), now);
    expect(titles(v.sections)).toEqual(['Gigantamax, 6-star', 'Dynamax, 5-star', '5-star raid', '3-star raid']);
    expect(v.tabs).toBeNull();
    expect(v.jump).toEqual([]);
    expect(names(v.tomorrow!.sections)).toEqual(expect.arrayContaining(['Reshiram', 'Black Kyurem']));
    expect(v.comingUp.some((f) => f.what.startsWith('GO Wild Area'))).toBe(false);
    expect(v.banner).toEqual({ kind: 'featured', event: 'GO Wild Area: Global', focus: 'Gigantamax Duraludon', until: '6:00 PM' });
  });

  const moveSunday = (start: string, end: string): BossesFile => {
    const d = loadFixture('go-wild-area');
    const sun = d.events.find((e) => e.id === 'wild-area-sun')!;
    for (const x of [sun, ...d.bosses.filter((b) => b.eventIds.includes(sun.id))]) Object.assign(x, { start, end });
    return d;
  };

  it('finds tomorrow by calendar day, not within 24 hours', () => {
    const v = buildView(moveSunday('2026-11-15T20:00', '2026-11-15T23:00'), now); // about 33 h away
    expect(v.tomorrow).toMatchObject({ id: 'tomorrow', what: 'GO Wild Area: Global, Sunday', when: 'Sun Nov 15, 8 to 11 PM' });
    const later = buildView(moveSunday('2026-11-16T05:00', '2026-11-16T18:00'), now);
    expect(later.tomorrow).toBeNull();
    expect(later.comingUp.map((f) => f.what)).toEqual(['GO Wild Area: Global']);
    const other = loadFixture('go-wild-area');
    other.events.find((e) => e.id === 'wild-area-sun')!.name = 'GO Wild Area: City';
    expect(buildView(other, now).tomorrow).toBeNull();
  });
});

describe('buildView: GO Fest', () => {
  it('names a busy block and compacts its long list', () => {
    const v = buildView(loadFixture('go-fest-2026-sunday'), at(2026, 7, 12, 14, 30));
    expect(v.banner).toMatchObject({ kind: 'featured', focus: 'Verdant Anomaly', until: '4:00 PM' });
    const five = section(v, '5-star raid');
    expect([five.compact, five.bosses.length]).toEqual([true, 19]);
    expect(five.bosses.find((b) => b.name === 'Kartana')!.region).toContain('Northern Hemisphere');
    expect(titles(v.sections)).toEqual(['Super Mega raid', '5-star raid', 'Mega raid', '1-star raid']);
    expect(section(v, 'Mega raid').compact).toBe(false);
  });
});

describe('buildView: featured days with the rotation folded', () => {
  it('names every boss of the first section when there are no blocks', () => {
    const d = loadFixture('max-battle-day');
    d.bosses.find((b) => b.name === 'Dynamax Sobble')!.tier = 6;
    const v = buildView(d, at(2026, 12, 12, 14, 40));
    expect(v.sections[0].bosses).toHaveLength(2);
    expect(v.banner).toMatchObject({ focus: 'Gigantamax Inteleon and Dynamax Sobble' });
  });

  it('Max Battle Day folds the raids', () => {
    const v = buildView(loadFixture('max-battle-day'), at(2026, 12, 12, 14, 40));
    expect(folds(v)).toEqual([{ what: 'Raids', when: '5 bosses' }]);
    expect(titles(v.folds[0].sections)).toEqual(ROTATION);
    expect(v.folds[0].sections[0].id).toBe('fold-raids-5-star-raid');
    expect(v.banner).toEqual({ kind: 'featured', event: 'Max Battle Day', focus: 'Gigantamax Inteleon', until: '5:00 PM' });
    expect(titles(v.sections)).toEqual(['Gigantamax, 6-star', 'Dynamax, 1-star']);
  });

  it('Super Mega Raid Day calls them other raids', () => {
    const data = loadFixture('super-mega-raid-day');
    const now = at(2026, 12, 19, 15, 5);
    const v = buildView(data, now);
    expect(v.sections[0].title).toBe('Super Mega raid');
    expect(v.sections[0].bosses.map((b) => [b.name, b.cp.min])).toEqual([['Mega Falinks', null]]);
    expect(folds(v)).toEqual([{ what: 'Other raids', when: '5 bosses' }]);

    // Max Battles outside the event get their own fold.
    const falinks = data.bosses.find((b) => b.name === 'Mega Falinks')!;
    const max: Boss = { ...falinks, id: 'max:1:TEST', battle: 'max', tier: 1, max: 'dynamax', name: 'Dynamax Test', eventIds: [] };
    expect(folds(buildView({ ...data, bosses: [...data.bosses, max] }, now)))
      .toEqual([{ what: 'Other raids', when: '5 bosses' }, { what: 'Max Battles', when: '1 boss' }]);
  });
});

describe('buildView: a featured event with no bosses yet', () => {
  const d = loadFixture('max-battle-day');
  const tbd = { ...d, bosses: d.bosses.filter((b) => !b.eventIds.length) };

  it('keeps the regular raids in front and names the event only in the banner', () => {
    const v = buildView(tbd, at(2026, 12, 12, 14, 40));
    expect(v.banner).toEqual({ kind: 'event', event: 'Max Battle Day', until: '5:00 PM', tba: true });
    expect(titles(v.sections)).toEqual(ROTATION);
    expect([v.folds, v.blockFolds, v.tabs, v.jump, v.tomorrow, v.empty]).toEqual([[], [], null, [], null, false]);
  });

  it('lists it in coming up with no sections', () => {
    expect(buildView(tbd, at(2026, 12, 11, 12)).comingUp).toEqual([
      { id: 'max-battle-day-2026-12-12', what: 'Max Battle Day', when: 'Sat Dec 12, 2:00 PM to 5:00 PM', sections: [] },
    ]);
  });
});

describe('blockPreview', () => {
  const data = loadFixture('go-tour-kalos');
  const now = at(2026, 2, 28, 13, 20);
  const preview = (h: string, n = now) => blockPreview(data, 'go-tour-kalos-sat', `go-tour-kalos-sat-${h}`, n);

  it('says when a block starts or ended, and holds only its bosses', () => {
    const later = preview('h15');
    expect(later.status).toBe('Starts at 3:00 PM. Not live yet.');
    expect(later.sections.map(({ id, title, span, blockId }) => ({ id, title, span, blockId })))
      .toEqual([{ id: 'preview-mega-raid', title: 'Mega raid', span: '3 to 4 PM', blockId: 'go-tour-kalos-sat-h15' }]);
    expect(names(later.sections)).toEqual(['Mega Venusaur', 'Mega Blastoise']);
    expect(preview('h10').status).toBe('Ended at 11:00 AM. No longer live.');
    expect(preview('h13').status).toBeNull();
    expect(preview('h13', at(2026, 2, 28, 14)).status).toBe('Ended at 2:00 PM. No longer live.');
  });
});

describe('filterView', () => {
  it('finds Ho-Oh in the main column and in tomorrow', () => {
    const v = filterView(buildView(loadFixture('go-tour-kalos'), at(2026, 2, 28, 18, 30)), 'ho-oh');
    expect(names(v.sections)).toEqual(['Ho-Oh']);
    expect(v.sections[0].compact).toBe(false);
    expect(names(v.tomorrow!.sections)).toEqual(['Ho-Oh']);
    expect(v.tomorrow!.open).toBe(true);
  });

  it('ignores case and opens the fold that holds the match', () => {
    const v = filterView(buildView(loadFixture('max-battle-day'), at(2026, 12, 12, 14, 40)), 'REGIDRAGO');
    expect(v.sections).toEqual([]);
    expect(v.folds.map(({ what, when, open }) => ({ what, when, open }))).toEqual([{ what: 'Raids', when: '1 boss', open: true }]);
    expect(names(v.folds[0].sections)).toEqual(['Regidrago']);
  });

  it('filters coming up and drops events with no match', () => {
    const v = filterView(buildView(loadFixture('normal-day'), at(2026, 12, 10, 12, 30)), 'ho-oh');
    expect(v.sections).toEqual([]);
    expect(v.comingUp.map(({ what, open }) => ({ what, open }))).toEqual([{ what: 'Raid Hour: Ho-Oh', open: true }]);
  });

  it('ignores accents and matches the caught form', () => {
    const data = loadFixture('normal-day');
    const base = data.bosses.find((b) => b.name === 'Pyukumuku')!;
    const extra: Boss[] = [
      { ...base, id: 'raid:3:FLABEBE', name: 'Flabébé' },
      { ...base, id: 'raid:mega:TEST', tier: 'mega', name: 'Mega Test', catchName: 'Flabébé' },
    ];
    const v = filterView(buildView({ ...data, bosses: [...data.bosses, ...extra] }, at(2026, 12, 10, 12, 30)), 'flabebe');
    expect(names(v.sections).sort()).toEqual(['Flabébé', 'Mega Test']);
  });

  it('returns the view unchanged for an empty query and never mutates its input', () => {
    const v = buildView(loadFixture('go-tour-kalos'), at(2026, 2, 28, 13, 20));
    expect(filterView(v, '')).toBe(v);
    const before = structuredClone(v);
    filterView(v, 'gallade');
    expect(v).toEqual(before);
  });

  it("finds bosses in the featured event's other blocks, under the block's name and status", () => {
    const v = buildView(loadFixture('go-tour-kalos'), at(2026, 2, 28, 13, 20));
    const later = filterView(v, 'kangaskhan');
    expect(later.sections).toEqual([]);
    expect(later.folds.map(({ what, when, open }) => ({ what, when, open })))
      .toEqual([{ what: 'Kangaskhan', when: 'Starts at 2:00 PM', open: true }]);
    expect(later.folds[0].sections.map(({ title, span }) => ({ title, span }))).toEqual([{ title: 'Mega raid', span: '2 to 3 PM' }]);
    expect(names(later.folds[0].sections)).toEqual(['Mega Kangaskhan']);
    expect(folds(filterView(v, 'charizard'))).toEqual([{ what: 'Charizard X and Y', when: 'Ended at 11:00 AM' }]);
    const ids = allSections(filterView(v, 'mega')).map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps jump buttons only for sections that remain', () => {
    const v = filterView(buildView(loadFixture('go-tour-kalos'), at(2026, 2, 28, 13, 20)), 'gallade');
    expect(names(v.sections)).toEqual(['Mega Gallade']);
    expect(v.jump).toEqual([{ sectionId: 'main-mega-raid', label: 'Mega' }]);
    expect(v.folds).toEqual([]); // the live block isn't repeated as a fold
  });
});
