/** A provider can repeat a call within one response. Collapse both the
 * assistant transcript and the dispatch list before running any side effects.
 * A later response is independent, even if a local model recycles IDs.
 */
export function uniqueToolCalls<T>(blocks: T[], identity: (block: T) => unknown): T[] {
  const seen = new Map<string, T>();
  return blocks.filter(block => {
    const id = identity(block);
    // Some compatible servers don't issue IDs. Equal arguments alone do
    // not establish a replay (for instance two intentional appends).
    if (typeof id !== 'string' || !id.trim()) return true;
    if (!seen.has(id)) {
      seen.set(id, block);
      return true;
    }
    if (JSON.stringify(seen.get(id)) !== JSON.stringify(block))
      throw new Error('The model returned conflicting tool calls with the same ID. No tools ran for this response.');
    return false;
  });
}
