// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * A small event emitter.
 *
 *   const events = new Emitter();
 *   events.on('saved', (doc) => render(doc)).on('saved', log);
 *   events.emit('saved', doc);
 *
 * Listeners run in the order they were added and receive the arguments given to emit.
 */
export class Emitter {
  #listeners = new Map();

  on(event, fn) {
    if (typeof fn !== 'function') throw new TypeError('listener must be a function');
    const list = this.#listeners.get(event) || [];
    list.push(fn);
    this.#listeners.set(event, list);
    return this;
  }

  emit(event, ...args) {
    const list = this.#listeners.get(event);
    if (!list) return;
    // A listener added or removed while emitting does not change this round.
    for (const fn of [...list]) fn.apply(this, args);
  }

  listenerCount(event) {
    return (this.#listeners.get(event) || []).length;
  }
}
