/**
 * opendevv/mascot/idle.ts
 *
 * Idle time for the mascot scheduler (scheduler.ts). Decorative scenes are built only in idle periods, and only once
 * input has been quiet for QUIET_MS: this module tracks the last key, input, pointer or wheel event and asks the
 * browser for idle periods, while the scheduler decides what to build in them. It imports nothing from the scheduler,
 * which hands requestIdle its pass instead.
 */

/**
 * Decorative scenes wait this long after the last key, input, pointer or wheel event: a build cannot be interrupted.
 * (On software WebGL, where one takes seconds, decorative scenes are not built at all: see the scheduler.)
 */
export const QUIET_MS = 400;
export let lastInput = -Infinity;
export let idleQueued = false;

/**
 * Asks for an idle period for decorative builds, once input has been quiet for QUIET_MS.
 * `pass` (the scheduler's) runs in it; while a request is queued, later calls add nothing.
 */
export function requestIdle(pass: (now: number, idle: IdleDeadline) => void): void {
  if (idleQueued) return;
  idleQueued = true;
  const wait = lastInput + QUIET_MS - performance.now();
  if (wait > 0) {
    setTimeout(() => {
      idleQueued = false;
      requestIdle(pass);
    }, wait);
    return;
  }
  const run = (deadline: IdleDeadline): void => {
    idleQueued = false;
    pass(performance.now(), deadline);
  };
  // A busy page still gets its icons within a second or two. Safari has no requestIdleCallback: a timer stands in,
  // and like a request that timed out it starts one build.
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 2000 });
  else {
    setTimeout(() => {
      const end = performance.now() + 8;
      run({ didTimeout: true, timeRemaining: () => Math.max(0, end - performance.now()) });
    }, 16);
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  // Typing and pointing come first: decorative scenes wait until input has been quiet for QUIET_MS.
  const touched = (): void => {
    lastInput = performance.now();
  };
  ['keydown', 'input', 'pointerdown', 'pointermove', 'wheel'].forEach((type) =>
    window.addEventListener(type, touched, { capture: true, passive: true }),
  );
}
