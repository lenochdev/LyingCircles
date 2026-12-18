import MessageFormat from '@messageformat/core';
import { Token, parse } from '@messageformat/parser';
import { TEST_TEXTS } from './i18n.testing';

type Tree = { [key: string]: string | Tree };

function flat(tree: Tree, at = '', out = new Map<string, string>()): Map<string, string> {
  for (const [key, value] of Object.entries(tree)) {
    const path = at ? `${at}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else flat(value, path, out);
  }
  return out;
}

function args(tokens: Token[], out = new Set<string>()): Set<string> {
  for (const token of tokens) {
    if (token.type === 'argument' || token.type === 'function') out.add(token.arg);
    if (token.type === 'plural' || token.type === 'select' || token.type === 'selectordinal') {
      out.add(token.arg);
      for (const c of token.cases) args(c.tokens, out);
    }
  }
  return out;
}

describe('The texts in public/i18n', () => {
  const en = flat(TEST_TEXTS.en);
  const de = flat(TEST_TEXTS.de);

  it('have the same keys in every language', () => {
    expect([...de.keys()].sort()).toEqual([...en.keys()].sort());
  });

  it('are valid ICU messages with the same values to fill in', () => {
    for (const [lang, texts] of [
      ['en', en],
      ['de', de],
    ] as const) {
      const mf = new MessageFormat(lang);
      for (const [key, message] of texts) {
        expect(() => mf.compile(message), `${lang} ${key}`).not.toThrow();
        // An ASCII apostrophe before a brace quotes it in ICU. Write ’ instead.
        expect(message, `${lang} ${key}`).not.toMatch(/'[{}#']/);
      }
    }
    for (const [key, message] of en) {
      const want = [...args(parse(message))].sort();
      expect([...args(parse(de.get(key) ?? ''))].sort(), key).toEqual(want);
    }
  });
});
