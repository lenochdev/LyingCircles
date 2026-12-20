import { BELOW, breakAt, fit } from './role-token';

describe('role tokens', () => {
  // Every letter half an em wide, a space too.
  const width = (text: string) => text.length * 0.5;

  it('splits long words at a syllable near the middle', () => {
    const split = (word: string) => {
      const at = breakAt(word);
      return at === undefined ? word : `${word.slice(0, at)}-${word.slice(at)}`;
    };
    expect(split('Dorfbewohner')).toBe('Dorfbe-wohner');
    expect(split('Nachtwächter')).toBe('Nacht-wächter');
    expect(split('Wolfsjunges')).toBe('Wolfs-junges');
    expect(split('Stonemason')).toBe('Stone-mason');
    expect(split('Schafspelz')).toBe('Schafs-pelz');
    expect(split('Seer')).toBe('Seer');
  });

  it('sets short names large and on one line', () => {
    expect(fit(['Seer'], width)).toEqual({ size: 30, across: 92 });
    expect(fit(['Werewolf'], width).size).toBe(23);
  });

  it('lets two words take two lines', () => {
    expect(fit(['Lead', 'Wolf'], width)).toEqual({ size: 30, across: 84 });
  });

  it('keeps a name below an icon to the lower part of the token', () => {
    expect(fit(['Seer'], width, BELOW)).toEqual({ size: 24, across: 86 });
    const two = fit(['Is', 'the', 'Drunk'], width, BELOW);
    expect(two.size * 0.95 * 2).toBeLessThanOrEqual(BELOW.down);
    expect(two.across).toBe(72);
  });

  it('splits a word that would otherwise be tiny', () => {
    const found = fit(['Dorfbewohner'], width);
    expect(found.text).toBe('Dorfbe\u00adwohner');
    expect(found.size).toBeGreaterThanOrEqual(20);
  });
});
