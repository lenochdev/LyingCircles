/** Whether the page has its columns next to each other, see board.ts. */
export function isWide(): boolean {
  return matchMedia('(min-width: 80rem)').matches;
}

/** Whether a column has room for the rules below the tools of a leader. */
export function isTall(): boolean {
  return matchMedia('(min-height: 56rem)').matches;
}
