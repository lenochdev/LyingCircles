import { Arg, I18n } from '../../core/i18n';
import { Result } from '../../room/results';
import { countVotes, tally } from '../../room/tally';
import { Nomination, Poll } from './protocol';

/**
 * How a finished nomination went, in words: who nominated whom, how many votes it
 * got and from whom, and what the game masters made of it. Without the votes if
 * they are secret to the viewer.
 */
export function nominationResult(
  n: Nomination,
  name: (id: string) => string,
  i18n: I18n,
  secret: boolean,
): Result {
  const t = (key: string, args?: Record<string, Arg>) => i18n.t(key, args);
  const target = n.target ? name(n.target) : t('games.led.dayLog.leader');
  const by = n.by ? name(n.by) : t('games.led.dayLog.byLeader');
  const hands =
    n.hands
      .map(name)
      .sort((a, b) => a.localeCompare(b))
      .join(', ') || t('games.led.dayLog.none');
  const title = n.exile ? t('games.led.dayLog.exileOf', { name: target }) : target;
  const verdict =
    n.verdict === 'accepted' || n.verdict === 'rejected' ? t(`games.led.dayLog.${n.verdict}`) : '';
  return {
    title: `${title}: ${secret ? t('games.led.dayLog.secret') : countVotes(n.votes, i18n)}`,
    lines: [
      [
        t(n.exile ? 'games.led.dayLog.called' : 'games.led.dayLog.nominated', { by }),
        secret ? '' : t('games.led.dayLog.hands', { names: hands }),
      ]
        .filter(Boolean)
        .join(' '),
      verdict,
    ].filter(Boolean),
  };
}

/** How a finished poll went: the question, or which of the day it was, and the count. */
export function pollResult(
  poll: Poll,
  index: number,
  answer: (id: string) => string,
  i18n: I18n,
): Result {
  return {
    title: poll.text || i18n.t('games.led.dayLog.ballot', { n: index + 1 }),
    lines: tally(poll.votes, answer, i18n),
  };
}
