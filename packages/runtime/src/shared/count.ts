/** Use the same English count label in engine events and their rendered summaries. */
export function countLabel(count: number, singular: string, plural = singular + 's'): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
