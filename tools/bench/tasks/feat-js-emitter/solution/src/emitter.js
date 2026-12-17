// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * A small event emitter.
 *
 *   const events = new Emitter();
 *   events.on('saved', (doc) => render(doc)).on('saved', log);
 *   events.once('closed', cleanup);
 *   events.emit('saved', doc); // true when a listener ran
 *   events.off('saved', log);
 *
 * Listeners run in the order they were added and receive the arguments given to emit.
 */
export class Emitter {
  /** event -> [{ fn, once }] */
  #listeners = new Map();

  #add(event, fn, once) {
    if (typeof fn !== 'function') throw new TypeError('listener must be a function');
    const list = this.#listeners.get(event) || [];
    list.push({ fn, once });
    this.#listeners.set(event, list);
    return this;
  }

  on(event, fn) {
    return this.#add(event, fn, false);
  }

  once(event, fn) {
    return this.#add(event, fn, true);
  }

  off(event, fn) {
    const list = this.#listeners.get(event);
    if (!list) return this;
    if (fn === undefined) {
      this.#listeners.delete(event);
      return this;
    }
    const index = list.findIndex((entry) => entry.fn === fn);
    if (index >= 0) list.splice(index, 1);
    if (!list.length) this.#listeners.delete(event);
    return this;
  }

  emit(event, ...args) {
    const list = this.#listeners.get(event);
    if (!list || !list.length) return false;
    // A listener added or removed while emitting does not change this round.
    for (const entry of [...list]) {
      if (entry.once) {
        const index = list.indexOf(entry);
        if (index < 0) continue;
        list.splice(index, 1);
        if (!list.length) this.#listeners.delete(event);
      }
      entry.fn.apply(this, args);
    }
    return true;
  }

  listenerCount(event) {
    return (this.#listeners.get(event) || []).length;
  }
}
