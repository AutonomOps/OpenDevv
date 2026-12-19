/**
 * opendevv/app/views/askcodeModel.ts
 *
 * The Ask Code chat's Quick Look without the store: the widgets the empty chat offers as Quick Look chips, and the
 * ones "Explore more" offers under the latest Quick Look result. Plain functions over plain data, so the unit tests
 * run them without a browser.
 */

/** The Quick Look widgets, in the order the chips show them. */
export const STARTERS = ['agent.graph-stats', 'arch.subsystems', 'arch.hubs', 'quality.health'];

/** What the selection reads of a chat message (AskMsg in ask-code/src/controller.ts). */
export interface ChatEntry {
  role: string;
  widgetId?: string;
}

/**
 * The Quick Look widgets "Explore more" offers under the last message of a conversation: the ones it has not shown
 * yet, in chip order. None while a request runs, and none unless the last message is a Quick Look result, so typed
 * questions, answers and other widgets carry no row, and an older result loses its row to the newer one.
 */
export function exploreMore(msgs: readonly ChatEntry[], busy: boolean): string[] {
  const last = msgs[msgs.length - 1];
  if (busy || !last || last.role !== 'widget' || !STARTERS.includes(last.widgetId || '')) return [];
  const shown = new Set(msgs.filter((m) => m.role === 'widget').map((m) => m.widgetId));
  return STARTERS.filter((id) => !shown.has(id));
}
