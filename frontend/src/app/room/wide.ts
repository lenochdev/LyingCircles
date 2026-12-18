/** Whether the page has its columns next to each other, see board.ts. */
export function isWide(): boolean {
  return matchMedia('(min-width: 80rem)').matches;
}
