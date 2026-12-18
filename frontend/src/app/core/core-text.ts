import { Text } from './i18n';

/** An error that people may read, in every language. */
export class TextError extends Error {
  constructor(readonly text: Text) {
    super(text.key ?? text.en);
  }
}

/** What to tell people about an error: its own text, or that something went wrong. */
export function errorText(error: unknown): Text {
  return error instanceof TextError ? error.text : { key: 'common.failed' };
}
