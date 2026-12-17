// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
/**
 * debounce(fn, wait) returns a function that postpones calling fn until `wait` milliseconds have passed since it
 * was last called. Every call restarts the wait. When fn finally runs it receives the arguments and `this` of the
 * last call made before it ran.
 *
 *   debounced.cancel()   drops the pending call, if any; fn does not run for it
 *   debounced.flush()    runs the pending call now and returns fn's result (undefined when nothing is pending)
 *   debounced.pending()  true while a call is waiting to run
 */
export function debounce(fn, wait = 0) {
  if (typeof fn !== 'function') throw new TypeError('debounce expects a function');
  let timer = null;
  let lastArgs = null;
  let lastThis = null;

  function run() {
    timer = null;
    const args = lastArgs;
    const self = lastThis;
    lastArgs = lastThis = null;
    return fn.apply(self, args);
  }

  function debounced(...args) {
    lastArgs = args;
    lastThis = this;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(run, wait);
  }

  debounced.cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    lastArgs = lastThis = null;
  };
  debounced.flush = () => {
    if (timer === null) return undefined;
    clearTimeout(timer);
    return run();
  };
  debounced.pending = () => timer !== null;
  return debounced;
}
